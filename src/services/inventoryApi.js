import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

const INVENTORY_SUPABASE_URL = 'https://otgpesgofzsvwpgtvlpd.supabase.co';
const INVENTORY_SUPABASE_KEY = 'sb_publishable_QHe0ehpp4bjd-qsGfL9mnw_mSS4Lpcy';

export const inventorySupabase = createClient(INVENTORY_SUPABASE_URL, INVENTORY_SUPABASE_KEY, {
  auth: {
    storage: AsyncStorage,
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
});

function capitalizeFirst(str) {
  if (!str) return '';
  const trimmed = String(str).trim();
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

function parseOutletIdList(val) {
  if (!val) return [];
  const trimmed = String(val).trim();
  if (!trimmed) return [];
  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : [];
    } catch {
      return [];
    }
  }
  return trimmed.split(',').map(s => s.trim()).filter(Boolean);
}

export async function fetchBrandsAndOutlets({
  businessId,
  email,
  phone,
  staffId,
  assignedBrandIds = [],
  assignedOutletIds = [],
} = {}) {
  let explicitBrandIds = Array.isArray(assignedBrandIds)
    ? assignedBrandIds.filter(Boolean)
    : [];
  let explicitOutletIds = Array.isArray(assignedOutletIds)
    ? assignedOutletIds.filter(Boolean)
    : [];

  // Always check live staff.allowed_brand_ids / allowed_outlet_ids from Supabase so web edits apply immediately
  if (staffId || phone || email) {
    let staffRow = null;
    if (staffId) {
      const { data } = await inventorySupabase
        .from('staff')
        .select('outlet_id, allowed_brand_ids, allowed_outlet_ids')
        .eq('id', staffId)
        .maybeSingle();
      staffRow = data;
    }
    if (!staffRow && phone) {
      const digits10 = String(phone).replace(/\D+/g, '').slice(-10);
      if (digits10.length === 10) {
        const { data } = await inventorySupabase
          .from('staff')
          .select('outlet_id, allowed_brand_ids, allowed_outlet_ids')
          .ilike('phone_number', `%${digits10}`)
          .limit(1)
          .maybeSingle();
        staffRow = data;
      }
    }
    if (!staffRow && email) {
      const { data } = await inventorySupabase
        .from('staff')
        .select('outlet_id, allowed_brand_ids, allowed_outlet_ids')
        .eq('email', String(email).trim().toLowerCase())
        .limit(1)
        .maybeSingle();
      staffRow = data;
    }
    if (staffRow) {
      if (Array.isArray(staffRow.allowed_brand_ids) && staffRow.allowed_brand_ids.length > 0) {
        explicitBrandIds = staffRow.allowed_brand_ids.filter(Boolean);
      }
      if (Array.isArray(staffRow.allowed_outlet_ids) && staffRow.allowed_outlet_ids.length > 0) {
        explicitOutletIds = staffRow.allowed_outlet_ids.filter(Boolean);
      } else if (staffRow.outlet_id && explicitOutletIds.length === 0) {
        explicitOutletIds = [staffRow.outlet_id];
      }
    }
  }

  let resolvedBusinessId = businessId || null;
  if (!resolvedBusinessId && email) {
    const { data: userRow } = await inventorySupabase
      .from('users')
      .select('id')
      .eq('email', String(email).trim().toLowerCase())
      .maybeSingle();
    if (userRow?.id) resolvedBusinessId = userRow.id;
  }

  let brandsQuery = inventorySupabase
    .from('brands')
    .select('id, brand_name')
    .order('brand_name');

  if (explicitBrandIds.length > 0) {
    brandsQuery = brandsQuery.in('id', explicitBrandIds);
  } else if (resolvedBusinessId) {
    brandsQuery = brandsQuery.or(
      `owner_id.eq.${resolvedBusinessId},profile_id.eq.${resolvedBusinessId}`,
    );
  }

  const brandsRes = await brandsQuery;
  let brands = brandsRes.data || [];
  let brandIds = brands.map(b => b.id).filter(Boolean);

  // If user only has explicit outlet IDs (no brand IDs / business match), derive their brand_ids from those outlets
  if (brandIds.length === 0 && explicitOutletIds.length > 0) {
    const { data: assignedOutletRows } = await inventorySupabase
      .from('outlets')
      .select('brand_id')
      .in('id', explicitOutletIds);
    const derivedBrandIds = Array.from(
      new Set((assignedOutletRows || []).map(r => r.brand_id).filter(Boolean)),
    );
    if (derivedBrandIds.length > 0) {
      brandIds = derivedBrandIds;
      const { data: derivedBrands } = await inventorySupabase
        .from('brands')
        .select('id, brand_name')
        .in('id', derivedBrandIds)
        .order('brand_name');
      brands = derivedBrands || [];
    }
  }

  if ((explicitBrandIds.length > 0 || resolvedBusinessId) && brandIds.length === 0 && explicitOutletIds.length === 0) {
    return { brands: [], outlets: [], allBrandOutlets: [], indentOutletIds: [], warehouseBrandIds: [] };
  }

  // Fetch all outlets for the user's brands so we can evaluate Central Warehouse & Transfer links
  let outletsQuery = inventorySupabase
    .from('outlets')
    .select('id, brand_id, name, is_central_warehouse, transfer_from_outlet_id, transfer_to_outlet_id')
    .order('name');

  if (brandIds.length > 0) {
    outletsQuery = outletsQuery.in('brand_id', brandIds);
  } else if (explicitOutletIds.length > 0) {
    outletsQuery = outletsQuery.in('id', explicitOutletIds);
  }

  const outletsRes = await outletsQuery;
  const seenIds = new Set();
  const allBrandOutlets = (outletsRes.data || []).filter(o => {
    if (!o?.id || seenIds.has(o.id)) return false;
    seenIds.add(o.id);
    return true;
  });

  const explicitOutletSet = new Set(explicitOutletIds);
  const assignedOutlets =
    explicitOutletIds.length > 0
      ? allBrandOutlets.filter(o => explicitOutletSet.has(o.id))
      : allBrandOutlets;

  // Expand visible indent outlets via Central Warehouse & bidirectional From/To transfer rules
  const indentOutletSet = new Set(assignedOutlets.map(o => o.id));
  const warehouseBrandSet = new Set();

  for (const o of assignedOutlets) {
    if (o.is_central_warehouse && o.brand_id) {
      warehouseBrandSet.add(o.brand_id);
    }
    for (const linkedId of parseOutletIdList(o.transfer_from_outlet_id)) {
      indentOutletSet.add(linkedId);
    }
    for (const linkedId of parseOutletIdList(o.transfer_to_outlet_id)) {
      indentOutletSet.add(linkedId);
    }
  }

  // Also check reverse transfer links from other outlets in the same brands
  for (const other of allBrandOutlets) {
    const fromIds = parseOutletIdList(other.transfer_from_outlet_id);
    const toIds = parseOutletIdList(other.transfer_to_outlet_id);
    if (fromIds.some(id => indentOutletSet.has(id)) || toIds.some(id => indentOutletSet.has(id))) {
      indentOutletSet.add(other.id);
    }
  }

  const brandMap = new Map(brands.map(b => [b.id, b.brand_name]));
  const outletMap = new Map(allBrandOutlets.map(o => [o.id, o.name]));
  const outletsWithRules = allBrandOutlets.map(o => {
    const bName = brandMap.get(o.brand_id) || 'Unknown Brand';
    const fromNames = parseOutletIdList(o.transfer_from_outlet_id).map(id => outletMap.get(id) || id);
    const toNames = parseOutletIdList(o.transfer_to_outlet_id).map(id => outletMap.get(id) || id);
    const rules = [];
    if (o.is_central_warehouse) rules.push('Central Warehouse');
    if (fromNames.length > 0) rules.push(`Transfer From [${fromNames.join(', ')}]`);
    if (toNames.length > 0) rules.push(`Transfer To [${toNames.join(', ')}]`);
    return `${bName} → ${o.name}: ${rules.length > 0 ? rules.join(' + ') : 'Standard Outlet'}`;
  });

  return {
    brands,
    outlets: assignedOutlets,
    allBrandOutlets,
    indentOutletIds: Array.from(indentOutletSet),
    warehouseBrandIds: Array.from(warehouseBrandSet),
    outletsWithRules,
  };
}

export async function fetchInventoryItems({ brandIds = [], outletIds = [] } = {}) {
  const { data, error } = await inventorySupabase
    .from('inventory_items')
    .select('id, product_name, package_size, unit, package_unit, replenishment_quantity, brand_id, outlet_id, is_active')
    .order('product_name', { ascending: true });

  if (error) throw error;

  const brandSet = new Set((brandIds || []).filter(Boolean));
  const outletSet = new Set((outletIds || []).filter(Boolean));

  const scoped =
    outletSet.size > 0
      ? (data || []).filter(db => db.outlet_id && outletSet.has(db.outlet_id))
      : brandSet.size > 0
        ? (data || []).filter(db => db.brand_id && brandSet.has(db.brand_id))
        : data || [];

  const seenNames = new Set();

  return scoped
    .map(db => {
      const pkgSize = db.package_size || '1';
      const unit = db.unit || 'kg';
      return {
        id: db.id,
        productName: capitalizeFirst(db.product_name),
        unit,
        packageUnit: db.package_unit || `${pkgSize} ${unit}`,
        replenishmentQuantity: Number(db.replenishment_quantity ?? 50),
        brandId: db.brand_id || '',
        outletId: db.outlet_id || '',
        isActive: db.is_active !== undefined ? Boolean(db.is_active) : true,
      };
    })
    .filter(item => {
      const nameKey = item.productName.trim().toLowerCase();
      if (!nameKey) return true;
      const key = `${item.outletId || 'global'}::${nameKey}`;
      if (seenNames.has(key)) return false;
      seenNames.add(key);
      return true;
    });
}

export async function fetchIndentTransactions({ brandIds = [], outletIds = [], warehouseBrandIds = [] } = {}) {
  const cleanOutletIds = (outletIds || []).filter(Boolean);
  const cleanBrandIds = (brandIds || []).filter(Boolean);
  const cleanWarehouseBrands = (warehouseBrandIds || []).filter(Boolean);

  const buildQuery = includeTargetCol => {
    let q = inventorySupabase
      .from('inventory_transactions')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100);

    const outletFilter = includeTargetCol
      ? `outlet_id.in.(${cleanOutletIds.join(',')}),target_outlet_id.in.(${cleanOutletIds.join(',')})`
      : `outlet_id.in.(${cleanOutletIds.join(',')})`;

    if (cleanWarehouseBrands.length > 0 && cleanOutletIds.length > 0) {
      q = q.or(`${outletFilter},brand_id.in.(${cleanWarehouseBrands.join(',')})`);
    } else if (cleanWarehouseBrands.length > 0) {
      q = q.in('brand_id', cleanWarehouseBrands);
    } else if (cleanOutletIds.length > 0 && cleanBrandIds.length > 0) {
      q = q.or(`${outletFilter},and(outlet_id.is.null,brand_id.in.(${cleanBrandIds.join(',')}))`);
    } else if (cleanOutletIds.length > 0) {
      q = includeTargetCol ? q.or(outletFilter) : q.in('outlet_id', cleanOutletIds);
    } else if (cleanBrandIds.length > 0) {
      q = q.in('brand_id', cleanBrandIds);
    }
    return q;
  };

  let txnRes = await buildQuery(true);
  if (
    txnRes.error &&
    (txnRes.error.code === '42703' || String(txnRes.error.message || '').includes('target_outlet'))
  ) {
    txnRes = await buildQuery(false);
  }

  if (txnRes.error) throw txnRes.error;
  const brandSet = new Set(cleanBrandIds);
  const outletSet = new Set(cleanOutletIds);
  const warehouseSet = new Set(cleanWarehouseBrands);
  const txns = (txnRes.data || []).filter(db => {
    if (brandSet.size > 0 && db.brand_id && !brandSet.has(db.brand_id)) return false;
    if (outletSet.size === 0) return true;
    if (outletSet.has(db.outlet_id) || (db.target_outlet_id && outletSet.has(db.target_outlet_id))) {
      return true;
    }
    // Legacy fallback for indents without target_outlet_id
    if (!db.target_outlet_id && warehouseSet.has(db.brand_id)) return true;
    return false;
  });
  const txnIds = txns.map(t => t.id).filter(Boolean);

  let itemRows = [];
  if (txnIds.length > 0) {
    const itemsRes = await inventorySupabase
      .from('inventory_transaction_items')
      .select('*')
      .in('transaction_id', txnIds)
      .order('created_at', { ascending: true });
    if (itemsRes.error) throw itemsRes.error;
    itemRows = itemsRes.data || [];
  }

  const itemsByTxn = {};
  for (const row of itemRows) {
    if (!itemsByTxn[row.transaction_id]) itemsByTxn[row.transaction_id] = [];
    itemsByTxn[row.transaction_id].push({
      id: row.id,
      productId: row.product_id || '',
      productName: row.product_name || '',
      packageUnit: row.package_unit || '',
      quantity: Number(row.requested_qty || 0),
      allocatedQty: row.allocated_qty !== null && row.allocated_qty !== undefined ? Number(row.allocated_qty) : undefined,
      unit: row.unit || 'kg',
      decision: row.decision || undefined,
      reason: row.reason || '',
      isEmergency: Boolean(row.is_emergency),
      unavailable: Boolean(row.unavailable),
      remark: row.remark || '',
    });
  }

  return txns.map(db => {
    const items = itemsByTxn[db.id] || [];
    const createdAt = db.created_at || new Date().toISOString();
    const d = new Date(createdAt);
    return {
      id: db.id,
      indentNumber: db.indent_number || `IND-${String(db.id).slice(0, 8)}`,
      date: db.date || d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
      time: db.time || d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true }),
      createdAt,
      brandId: db.brand_id || '',
      brandName: db.brand_name || '',
      outletId: db.outlet_id || '',
      outletName: db.outlet_name || '',
      targetOutletId: db.target_outlet_id || '',
      targetOutletName: db.target_outlet_name || '',
      status: db.status || 'Submitted',
      hasExplicitRequester: Boolean(db.requested_by),
      requestedBy: db.requested_by || db.processed_by || 'Admin',
      processedBy: db.processed_by || 'Admin',
      items,
      remark: items.find(i => i.remark)?.remark || '',
    };
  });
}

export async function createIndentTransaction({
  brandId,
  brandName,
  outletId,
  outletName,
  targetOutletId,
  targetOutletName,
  items,
  requestedBy,
  remark,
}) {
  const now = new Date();
  const dateStr = now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const timeStr = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const seq = Math.floor(100 + Math.random() * 900);
  const indentNumber = `IND-${yyyy}${mm}${dd}-${seq}`;

  const basePayload = {
    indent_number: indentNumber,
    date: dateStr,
    time: timeStr,
    brand_id: brandId || null,
    brand_name: brandName || '',
    outlet_id: outletId || null,
    outlet_name: outletName || '',
    status: 'Submitted',
    processed_by: requestedBy || 'Admin',
    created_at: now.toISOString(),
  };
  const fullPayload = {
    ...basePayload,
    target_outlet_id: targetOutletId || null,
    target_outlet_name: targetOutletName || null,
  };

  let { data: inserted, error } = await inventorySupabase
    .from('inventory_transactions')
    .insert([fullPayload])
    .select('*')
    .single();

  if (
    error &&
    (error.code === '42703' || String(error.message || '').includes('target_outlet'))
  ) {
    const retry = await inventorySupabase
      .from('inventory_transactions')
      .insert([basePayload])
      .select('*')
      .single();
    inserted = retry.data;
    error = retry.error;
  }

  if (error) throw error;

  const itemRows = items.map(item => ({
    transaction_id: inserted.id,
    indent_number: indentNumber,
    product_id: item.productId || '',
    product_name: item.productName || '',
    package_unit: item.packageUnit || '',
    requested_qty: Number(item.quantity) || 0,
    allocated_qty: null,
    pending_qty: Number(item.quantity) || 0,
    unit: item.unit || 'kg',
    decision: null,
    reason: '',
    is_emergency: Boolean(item.isEmergency),
    unavailable: false,
    remark: (remark || '').trim(),
    date: dateStr,
    time: timeStr,
  }));

  const { error: itemsErr } = await inventorySupabase
    .from('inventory_transaction_items')
    .insert(itemRows);

  if (itemsErr) throw itemsErr;

  return {
    id: inserted.id,
    indentNumber,
    date: dateStr,
    time: timeStr,
    createdAt: inserted.created_at || now.toISOString(),
    brandId: brandId || '',
    brandName: brandName || '',
    outletId: outletId || '',
    outletName: outletName || '',
    targetOutletId: targetOutletId || '',
    targetOutletName: targetOutletName || '',
    status: 'Submitted',
    processedBy: requestedBy || 'Admin',
    items,
    remark: (remark || '').trim(),
  };
}

export async function submitIndentReview({ transactionId, reviewedItems, reviewedBy }) {
  const allRejected = reviewedItems.every(i => i.decision === 'Reject');
  const allFull = reviewedItems.every(i => i.decision === 'Full');
  const nextStatus = allRejected ? 'Rejected' : allFull ? 'Processed' : 'Partially Approved';

  const { error: txnErr } = await inventorySupabase
    .from('inventory_transactions')
    .update({ status: nextStatus, processed_by: reviewedBy || 'Admin' })
    .eq('id', transactionId);

  if (txnErr) throw txnErr;

  await Promise.all(
    reviewedItems
      .filter(item => Boolean(item.id))
      .map(item => {
        const reqQty = Number(item.quantity) || 0;
        const allocQty =
          item.decision === 'Reject'
            ? 0
            : item.decision === 'Partial'
            ? Math.max(0, Math.min(reqQty, Number(item.allocatedQty) || 0))
            : reqQty;
        return inventorySupabase
          .from('inventory_transaction_items')
          .update({
            decision: item.decision,
            allocated_qty: allocQty,
            pending_qty: Math.max(0, reqQty - allocQty),
            reason: item.reason || '',
            unavailable: item.decision === 'Reject',
          })
          .eq('id', item.id);
      }),
  );

  return nextStatus;
}

export async function deleteIndentTransaction(id) {
  const { error } = await inventorySupabase
    .from('inventory_transactions')
    .delete()
    .eq('id', id);

  if (error) throw error;
}
