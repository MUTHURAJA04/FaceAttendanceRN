import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import {
  createIndentTransaction,
  deleteIndentTransaction,
  fetchBrandsAndOutlets,
  fetchIndentTransactions,
  fetchInventoryItems,
  submitIndentReview,
} from '../services/inventoryApi';

const STATUS_BADGE = {
  Submitted: { wrap: 'bg-[#0C83C6]/20 border-[#0C83C6]/50', text: 'text-[#38BDF8]' },
  Approved: { wrap: 'bg-[#10B981]/20 border-[#10B981]/50', text: 'text-[#34D399]' },
  Processed: { wrap: 'bg-[#10B981]/20 border-[#10B981]/50', text: 'text-[#34D399]' },
  'Partially Approved': { wrap: 'bg-[#F59E0B]/20 border-[#F59E0B]/50', text: 'text-[#FBBF24]' },
  Rejected: { wrap: 'bg-[#EF4444]/20 border-[#EF4444]/50', text: 'text-[#F87171]' },
};

const IndentRow = memo(function IndentRow({ txn, currentUserName, onPress }) {
  const badge = STATUS_BADGE[txn.status] || { wrap: 'bg-[#2D3748] border-[#475569]', text: 'text-[#CBD5E1]' };
  const items = txn.items || [];
  const totalQty = items.reduce((s, i) => s + (Number(i.quantity) || 0), 0);
  const emergencyCount = items.filter(i => i.isEmergency).length;
  const requester = txn.requestedBy || txn.processedBy || 'Admin';
  const isOwnIndent =
    requester.trim().toLowerCase() === String(currentUserName || '').trim().toLowerCase();
  const displayRequester = isOwnIndent ? 'You' : requester;
  const byPrefix =
    txn.status === 'Submitted' || txn.hasExplicitRequester ? 'Requested by ' : 'Reviewed by ';
  const isSelfSubmitted = txn.status === 'Submitted' && isOwnIndent;
  const actionLabel =
    txn.status === 'Submitted'
      ? isSelfSubmitted
        ? 'View Details →'
        : 'Review →'
      : 'View Summary →';

  return (
    <TouchableOpacity
      onPress={() => onPress(txn)}
      activeOpacity={0.85}
      className="bg-[#1A202C] rounded-xl p-3.5 mb-2.5 border border-[#2D3748]"
    >
      {/* Row 1: Indent Number + URGENT + Status Pill */}
      <View className="flex-row items-center justify-between gap-2">
        <View className="flex-row items-center gap-2 flex-1">
          <Text className="text-white text-sm font-bold" numberOfLines={1}>
            {txn.indentNumber}
          </Text>
          {emergencyCount > 0 && (
            <View className="px-1.5 py-0.5 rounded bg-[#EF4444]/15 border border-[#EF4444]/40">
              <Text className="text-[#F87171] text-[9px] font-bold">URGENT</Text>
            </View>
          )}
        </View>
        <View className={`px-2 py-0.5 rounded-full border ${badge.wrap}`}>
          <Text className={`text-[10px] font-bold ${badge.text}`}>{txn.status}</Text>
        </View>
      </View>

      {/* Row 2: Outlet → Target Outlet left, Date & Time right */}
      <View className="flex-row items-center justify-between gap-2 mt-1.5">
        <Text className="text-[#E2E8F0] text-xs font-semibold flex-1" numberOfLines={1}>
          {txn.outletName || txn.brandName || 'All Outlets'}
          {txn.targetOutletName ? ` → ${txn.targetOutletName}` : ''}
        </Text>
        <Text className="text-[#94A3B8] text-[11px] shrink-0">
          {txn.date}, {txn.time}
        </Text>
      </View>

      {/* Row 3: Requested by / Reviewed by on full width so it is never cut off */}
      <Text className="text-[#94A3B8] text-[11px] mt-1">
        {byPrefix}
        <Text className="text-[#CBD5E1] font-semibold">{displayRequester}</Text>
      </Text>

      {/* Row 3: Optional Note */}
      {!!txn.remark && (
        <Text className="text-[#94A3B8] text-[11px] mt-1" numberOfLines={1}>
          <Text className="text-[#CBD5E1] font-semibold">Note: </Text>
          {txn.remark}
        </Text>
      )}

      {/* Divider + Footer */}
      <View className="flex-row justify-between items-center mt-2 pt-2 border-t border-[#2D3748]">
        <Text className="text-[#94A3B8] text-[11px] font-medium">
          {items.length} {items.length === 1 ? 'item' : 'items'} • {totalQty} qty
        </Text>
        <Text className="text-[#38BDF8] text-xs font-bold">{actionLabel}</Text>
      </View>
    </TouchableOpacity>
  );
});

const INVENTORY_CACHE_KEY = '@inventory_cache_v1';

const IndentProductRow = memo(function IndentProductRow({
  item,
  sel,
  onToggleCheck,
  onToggleEmergency,
  onChangeQty,
  onStepQty,
}) {
  const checked = Boolean(sel?.checked);
  const isEmergency = Boolean(sel?.isEmergency);
  const quantity = sel?.quantity !== undefined ? String(sel.quantity) : String(item.replenishmentQuantity || 10);
  const disabled = item.isActive === false;

  return (
    <View className={`bg-[#1A202C] rounded-xl p-3 mb-2 border ${checked ? 'border-[#0C83C6]/70' : 'border-[#2D3748]'} ${disabled ? 'opacity-50' : ''}`}>
      <View className="flex-row items-center">
        <TouchableOpacity
          disabled={disabled}
          onPress={() => onToggleCheck(item)}
          className={`w-6 h-6 rounded-md border items-center justify-center mr-3 ${
            checked ? 'bg-[#0C83C6] border-[#0C83C6]' : 'border-[#475569]'
          }`}
        >
          {checked && <Text className="text-white text-xs font-bold">✓</Text>}
        </TouchableOpacity>

        <TouchableOpacity
          disabled={disabled}
          onPress={() => onToggleCheck(item)}
          activeOpacity={0.75}
          className="flex-1 pr-2"
        >
          <Text className="text-white text-sm font-semibold" numberOfLines={1}>{item.productName}</Text>
          <Text className="text-[#94A3B8] text-[11px]">{item.packageUnit}</Text>
        </TouchableOpacity>

        {checked && (
          <TouchableOpacity
            disabled={disabled}
            onPress={() => onToggleEmergency(item)}
            className={`px-2 py-1 rounded-md border ${
              isEmergency ? 'bg-[#EF4444]/20 border-[#EF4444]' : 'border-[#2D3748]'
            }`}
          >
            <Text className={`text-[10px] font-bold ${isEmergency ? 'text-[#F87171]' : 'text-[#64748B]'}`}>URG</Text>
          </TouchableOpacity>
        )}
      </View>

      {checked && (
        <View className="flex-row items-center justify-between mt-3 pt-2.5 border-t border-[#2D3748]">
          <Text className="text-[#CBD5E1] text-xs font-semibold">
            Qty ({item.unit || 'qty'})
          </Text>
          <View className="flex-row items-center gap-2">
            <TouchableOpacity
              disabled={disabled}
              onPress={() => onStepQty(item, -1)}
              activeOpacity={0.75}
              className="w-9 h-9 rounded-lg bg-[#111318] border border-[#334155] items-center justify-center"
            >
              <Text className="text-white text-lg font-bold leading-none">−</Text>
            </TouchableOpacity>
            <TextInput
              editable={!disabled && checked}
              value={quantity}
              onChangeText={v => onChangeQty(item, v)}
              keyboardType="numeric"
              style={{
                paddingVertical: 0,
                paddingHorizontal: 6,
                textAlignVertical: 'center',
                includeFontPadding: false,
                height: 36,
                minWidth: 64,
              }}
              className="bg-[#111318] text-white rounded-lg border border-[#334155] text-center text-sm font-bold"
            />
            <TouchableOpacity
              disabled={disabled}
              onPress={() => onStepQty(item, 1)}
              activeOpacity={0.75}
              className="w-9 h-9 rounded-lg bg-[#111318] border border-[#334155] items-center justify-center"
            >
              <Text className="text-white text-lg font-bold leading-none">+</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </View>
  );
});

export default function InventoryManagementScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const currentUserName = user?.fullName || 'Admin';

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [items, setItems] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [brands, setBrands] = useState([]);
  const [outlets, setOutlets] = useState([]);
  const [search, setSearch] = useState('');
  const [hideCompleted, setHideCompleted] = useState(false);

  // Raise Indent Modal
  const [allBrandOutlets, setAllBrandOutlets] = useState([]);
  const [indentModalOpen, setIndentModalOpen] = useState(false);
  const [indentOutletId, setIndentOutletId] = useState('');
  const [indentTargetOutletId, setIndentTargetOutletId] = useState('');
  const [indentSearch, setIndentSearch] = useState('');
  const [indentSortAsc, setIndentSortAsc] = useState(true);
  const [indentSelections, setIndentSelections] = useState({});
  const [indentRemark, setIndentRemark] = useState('');
  const [submittingIndent, setSubmittingIndent] = useState(false);

  // View / Review Indent Modal
  const [selectedTxn, setSelectedTxn] = useState(null);
  const [lineDecisions, setLineDecisions] = useState({});
  const [submittingReview, setSubmittingReview] = useState(false);

  const loadAll = useCallback(async (isPullRefresh = false) => {
    if (isPullRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    try {
      const meta = await fetchBrandsAndOutlets({
        businessId: user?.publicMetadata?.business_id,
        email: user?.primaryEmailAddress?.emailAddress,
        phone: user?.phone,
        staffId: user?.publicMetadata?.staff_id,
        assignedBrandIds: user?.publicMetadata?.brand_ids,
        assignedOutletIds: user?.publicMetadata?.outlet_ids,
      });
      const brandIds = (meta.brands || []).map(b => b.id).filter(Boolean);
      const outletIds = (meta.indentOutletIds?.length ? meta.indentOutletIds : (meta.outlets || []).map(o => o.id)).filter(Boolean);
      const warehouseBrandIds = (meta.warehouseBrandIds || []).filter(Boolean);
      const [inv, txns] = await Promise.all([
        fetchInventoryItems({ brandIds, outletIds }),
        fetchIndentTransactions({ brandIds, outletIds, warehouseBrandIds }),
      ]);

      console.log('[INVENTORY][Android]', {
        user: user?.fullName || user?.phone,
        selectedNow: {
          brands: meta.brands.map(b => b.brand_name),
          outlets: meta.outlets.map(o => o.name),
        },
        outletsWithRules: meta.outletsWithRules || [],
        visibleIndents: txns.map(
          t =>
            `${t.indentNumber} | ${t.outletName || 'N/A'}${t.targetOutletName ? ` → ${t.targetOutletName}` : ''} | ${t.status}`,
        ),
      });
      setBrands(meta.brands);
      setOutlets(meta.outlets);
      setAllBrandOutlets(meta.allBrandOutlets || meta.outlets || []);
      setItems(inv);
      setTransactions(txns);
    } catch (e) {
      Alert.alert('Inventory Error', e?.message || 'Could not load indents.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [
    user?.fullName,
    user?.primaryEmailAddress?.emailAddress,
    user?.phone,
    user?.publicMetadata?.business_id,
    user?.publicMetadata?.staff_id,
    user?.publicMetadata?.brand_ids,
    user?.publicMetadata?.outlet_ids,
  ]);

  useEffect(() => {
    loadAll(false);
  }, [loadAll]);

  const handleRefresh = useCallback(() => {
    loadAll(true);
  }, [loadAll]);

  const pendingCount = useMemo(
    () => transactions.filter(t => t.status === 'Submitted').length,
    [transactions],
  );

  const filteredTxns = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter(t => {
      if (hideCompleted && t.status !== 'Submitted') return false;
      if (!q) return true;
      return (
        t.indentNumber.toLowerCase().includes(q) ||
        (t.outletName || '').toLowerCase().includes(q) ||
        (t.status || '').toLowerCase().includes(q)
      );
    });
  }, [transactions, search, hideCompleted]);

  const lastIndentRejectedNames = useMemo(() => {
    const lastRejected = filteredTxns.find(
      t => t.status === 'Rejected' || (t.items || []).some(i => i.decision === 'Reject'),
    );
    if (!lastRejected) return [];
    if (lastRejected.status === 'Rejected') {
      return (lastRejected.items || []).map(i => i.productName).filter(Boolean);
    }
    return (lastRejected.items || [])
      .filter(i => i.decision === 'Reject')
      .map(i => i.productName)
      .filter(Boolean);
  }, [filteredTxns]);

  const sortedIndentProducts = useMemo(() => {
    const q = indentSearch.trim().toLowerCase();
    return items
      .filter(
        i =>
          !q ||
          i.productName.toLowerCase().includes(q) ||
          i.packageUnit.toLowerCase().includes(q),
      )
      .slice()
      .sort((a, b) => {
        const aDis = a.isActive === false ? 1 : 0;
        const bDis = b.isActive === false ? 1 : 0;
        if (aDis !== bDis) return aDis - bDis;
        const cmp = (a.productName || '').localeCompare(b.productName || '');
        return indentSortAsc ? cmp : -cmp;
      });
  }, [items, indentSearch, indentSortAsc]);

  const getTargetOutletsForSource = useCallback(
    sourceId => {
      const pool = allBrandOutlets.length > 0 ? allBrandOutlets : outlets;
      const src = pool.find(o => o.id === sourceId);
      const sameBrand = pool.filter(
        o => o.id !== sourceId && Boolean(src?.brand_id) && o.brand_id === src?.brand_id,
      );
      const transferToIds = String(src?.transfer_to_outlet_id || '')
        .split(',')
        .map(s => s.trim())
        .filter(Boolean);
      return [...sameBrand].sort((a, b) => {
        const aScore = (a.is_central_warehouse ? 2 : 0) + (transferToIds.includes(a.id) ? 1 : 0);
        const bScore = (b.is_central_warehouse ? 2 : 0) + (transferToIds.includes(b.id) ? 1 : 0);
        return bScore - aScore;
      });
    },
    [allBrandOutlets, outlets],
  );

  const openRaiseIndent = useCallback(() => {
    setIndentSelections({});
    const initialFrom = outlets[0]?.id || '';
    setIndentOutletId(initialFrom);
    const validTargets = getTargetOutletsForSource(initialFrom);
    setIndentTargetOutletId(validTargets[0]?.id || '');
    setIndentSearch('');
    setIndentRemark('');
    setIndentModalOpen(true);
  }, [outlets, getTargetOutletsForSource]);

  const toggleProductCheck = useCallback(item => {
    setIndentSelections(prev => {
      const cur = prev[item.id] || { checked: false, quantity: String(item.replenishmentQuantity || 10), isEmergency: false };
      return { ...prev, [item.id]: { ...cur, checked: !cur.checked } };
    });
  }, []);

  const toggleProductEmergency = useCallback(item => {
    setIndentSelections(prev => {
      const cur = prev[item.id] || { checked: false, quantity: String(item.replenishmentQuantity || 10), isEmergency: false };
      return { ...prev, [item.id]: { ...cur, checked: true, isEmergency: !cur.isEmergency } };
    });
  }, []);

  const changeProductQty = useCallback((item, v) => {
    setIndentSelections(prev => {
      const cur = prev[item.id];
      if (!cur?.checked) return prev;
      const cleaned = v.replace(/[^0-9]/g, '');
      return { ...prev, [item.id]: { ...cur, quantity: cleaned } };
    });
  }, []);

  const stepProductQty = useCallback((item, delta) => {
    setIndentSelections(prev => {
      const cur = prev[item.id];
      if (!cur?.checked) return prev;
      const currentNum = Number(cur.quantity || item.replenishmentQuantity || 10) || 1;
      const nextNum = Math.max(1, currentNum + delta);
      return { ...prev, [item.id]: { ...cur, quantity: String(nextNum) } };
    });
  }, []);

  const renderIndentProduct = useCallback(
    ({ item }) => (
      <IndentProductRow
        item={item}
        sel={indentSelections[item.id]}
        onToggleCheck={toggleProductCheck}
        onToggleEmergency={toggleProductEmergency}
        onChangeQty={changeProductQty}
        onStepQty={stepProductQty}
      />
    ),
    [indentSelections, toggleProductCheck, toggleProductEmergency, changeProductQty, stepProductQty],
  );

  const handleSubmitIndent = useCallback(async () => {
    const selectedItems = items
      .filter(i => i.isActive !== false && indentSelections[i.id]?.checked && Number(indentSelections[i.id]?.quantity) > 0)
      .map(i => ({
        productId: i.id,
        productName: i.productName,
        packageUnit: i.packageUnit,
        quantity: Number(indentSelections[i.id].quantity),
        unit: i.unit,
        isEmergency: Boolean(indentSelections[i.id].isEmergency),
      }));

    if (selectedItems.length === 0) {
      Alert.alert('No Items Selected', 'Select at least one product with a quantity greater than 0.');
      return;
    }

    setSubmittingIndent(true);
    try {
      const outletObj = outlets.find(o => o.id === indentOutletId);
      const pool = allBrandOutlets.length > 0 ? allBrandOutlets : outlets;
      const targetOutletObj = pool.find(o => o.id === indentTargetOutletId);
      const brandObj = brands.find(b => b.id === outletObj?.brand_id);
      const created = await createIndentTransaction({
        brandId: brandObj?.id || null,
        brandName: brandObj?.brand_name || '',
        outletId: outletObj?.id || null,
        outletName: outletObj?.name || '',
        targetOutletId: targetOutletObj?.id || null,
        targetOutletName: targetOutletObj?.name || '',
        items: selectedItems,
        requestedBy: currentUserName,
        remark: indentRemark,
      });
      setTransactions(prev => [created, ...prev]);
      setIndentModalOpen(false);
    } catch (e) {
      Alert.alert('Indent Failed', e?.message || 'Could not submit indent.');
    } finally {
      setSubmittingIndent(false);
    }
  }, [items, indentSelections, outlets, allBrandOutlets, indentOutletId, indentTargetOutletId, brands, currentUserName, indentRemark]);

  const openTxnReview = useCallback(txn => {
    setSelectedTxn(txn);
    const map = {};
    (txn.items || []).forEach((it, idx) => {
      map[idx] = {
        decision: it.decision || 'Full',
        allocatedQty: it.allocatedQty !== undefined ? String(it.allocatedQty) : String(it.quantity),
        reason: it.reason || '',
      };
    });
    setLineDecisions(map);
  }, []);

  const isSelfRaisedPending = useMemo(() => {
    if (!selectedTxn || selectedTxn.status !== 'Submitted') return false;
    const ownerName = String(selectedTxn.requestedBy || selectedTxn.processedBy || '').trim().toLowerCase();
    const me = String(currentUserName || '').trim().toLowerCase();
    return Boolean(ownerName && me && ownerName === me);
  }, [selectedTxn, currentUserName]);

  const isFinalizedTxn = useMemo(
    () => Boolean(selectedTxn && ['Processed', 'Approved', 'Partially Approved', 'Rejected'].includes(selectedTxn.status)),
    [selectedTxn],
  );

  const isReadOnlyReview = isSelfRaisedPending || isFinalizedTxn;

  const handleSubmitReview = useCallback(async () => {
    if (!selectedTxn || isReadOnlyReview) return;
    setSubmittingReview(true);
    try {
      const reviewedItems = (selectedTxn.items || []).map((it, idx) => ({
        ...it,
        decision: lineDecisions[idx]?.decision || 'Full',
        allocatedQty: Number(lineDecisions[idx]?.allocatedQty ?? it.quantity),
        reason: lineDecisions[idx]?.reason || '',
      }));
      const nextStatus = await submitIndentReview({
        transactionId: selectedTxn.id,
        reviewedItems,
        reviewedBy: currentUserName,
      });
      setTransactions(prev =>
        prev.map(t => (t.id === selectedTxn.id ? { ...t, status: nextStatus, items: reviewedItems } : t)),
      );
      setSelectedTxn(null);
    } catch (e) {
      Alert.alert('Review Failed', e?.message || 'Could not update indent.');
    } finally {
      setSubmittingReview(false);
    }
  }, [selectedTxn, lineDecisions, currentUserName, isReadOnlyReview]);

  const handleDeleteTxn = useCallback(() => {
    if (!selectedTxn) return;
    Alert.alert('Delete Indent', `Delete ${selectedTxn.indentNumber}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteIndentTransaction(selectedTxn.id);
            setTransactions(prev => prev.filter(t => t.id !== selectedTxn.id));
            setSelectedTxn(null);
          } catch (e) {
            Alert.alert('Delete Failed', e?.message || 'Could not delete indent.');
          }
        },
      },
    ]);
  }, [selectedTxn]);

  const renderTxn = useCallback(
    ({ item }) => <IndentRow txn={item} currentUserName={currentUserName} onPress={openTxnReview} />,
    [currentUserName, openTxnReview],
  );

  return (
    <View className="flex-1 bg-[#111318]" style={{ paddingTop: insets.top }}>
      {/* Header */}
      <View className="px-4 pt-3 pb-3 flex-row items-center border-b border-[#1E293B]">
        <TouchableOpacity
          onPress={() => navigation.openDrawer()}
          className="w-10 h-10 rounded-full bg-[#1A202C] items-center justify-center mr-3"
        >
          <Text className="text-white text-lg">☰</Text>
        </TouchableOpacity>
        <View className="flex-1">
          <Text className="text-white text-lg font-bold">Inventory Indents</Text>
          <Text className="text-[#94A3B8] text-xs">Raise & review stock indents</Text>
        </View>
      </View>

      {/* Search + Raise Indent */}
      <View className="px-4 pt-3 pb-2 flex-row gap-2">
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search indents..."
          placeholderTextColor="#64748B"
          className="flex-1 bg-[#1A202C] text-white rounded-xl px-3.5 py-2.5 border border-[#2D3748] text-sm"
        />
        <TouchableOpacity
          onPress={openRaiseIndent}
          className="px-4 rounded-xl bg-[#0C83C6] items-center justify-center"
        >
          <Text className="text-white text-xs font-bold">+ Indent</Text>
        </TouchableOpacity>
      </View>

      {/* Segmented Filter: All Indents vs Hide Completed */}
      <View className="px-4 pb-3">
        <View className="flex-row bg-[#1A202C] p-1 rounded-xl border border-[#2D3748]">
          <TouchableOpacity
            onPress={() => setHideCompleted(false)}
            activeOpacity={0.85}
            className={`flex-1 py-1.5 rounded-lg items-center justify-center ${
              !hideCompleted ? 'bg-[#0C83C6]' : ''
            }`}
          >
            <Text className={`text-xs font-bold ${!hideCompleted ? 'text-white' : 'text-[#94A3B8]'}`}>
              All ({transactions.length})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setHideCompleted(true)}
            activeOpacity={0.85}
            className={`flex-1 py-1.5 rounded-lg items-center justify-center ${
              hideCompleted ? 'bg-[#0C83C6]' : ''
            }`}
          >
            <Text className={`text-xs font-bold ${hideCompleted ? 'text-white' : 'text-[#94A3B8]'}`}>
              Hide Completed ({pendingCount})
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {loading ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator size="large" color="#0C83C6" />
        </View>
      ) : (
        <FlatList
          data={filteredTxns}
          extraData={hideCompleted}
          keyExtractor={t => t.id}
          renderItem={renderTxn}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor="#38BDF8"
              colors={['#0C83C6']}
            />
          }
          initialNumToRender={12}
          maxToRenderPerBatch={10}
          windowSize={7}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 + insets.bottom }}
          ListEmptyComponent={<Text className="text-[#64748B] text-center mt-10">No indents found</Text>}
        />
      )}

      {/* Full-Screen Raise Indent Modal */}
      <Modal visible={indentModalOpen} animationType="slide" onRequestClose={() => setIndentModalOpen(false)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          className="flex-1 bg-[#111318]"
          style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}
        >
          <View className="px-4 py-3 flex-row items-center justify-between border-b border-[#1E293B]">
            <Text className="text-white text-lg font-bold">Raise New Indent</Text>
            <TouchableOpacity onPress={() => setIndentModalOpen(false)} className="px-3 py-1.5 rounded-lg bg-[#1A202C]">
              <Text className="text-[#94A3B8] text-xs font-bold">✕ Close</Text>
            </TouchableOpacity>
          </View>

          <View className="px-4 pt-3">
            {lastIndentRejectedNames.length > 0 && (
              <View className="bg-[#EF4444]/15 border border-[#EF4444]/40 rounded-xl px-3 py-2 mb-3">
                <Text className="text-[#F87171] text-xs font-semibold">
                  Last Rejected: {lastIndentRejectedNames.join(', ')}
                </Text>
              </View>
            )}

            {(outlets.length > 0 || allBrandOutlets.length > 0) && (
              <View className="mb-2.5 gap-2">
                <View className="flex-row items-center gap-2">
                  <Text className="text-[#94A3B8] text-[10px] font-bold uppercase w-10">
                    From
                  </Text>
                  <View className="flex-1">
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      keyboardShouldPersistTaps="handled"
                      contentContainerStyle={{ gap: 8 }}
                    >
                      {(outlets.length > 0 ? outlets : allBrandOutlets).map(o => (
                        <TouchableOpacity
                          key={o.id}
                          onPress={() => {
                            setIndentOutletId(o.id);
                            const nextTargets = getTargetOutletsForSource(o.id);
                            if (!nextTargets.some(t => t.id === indentTargetOutletId)) {
                              setIndentTargetOutletId(nextTargets[0]?.id || '');
                            }
                          }}
                          className={`px-3 py-1.5 rounded-full border ${
                            indentOutletId === o.id ? 'bg-[#0C83C6] border-[#0C83C6]' : 'bg-[#1A202C] border-[#2D3748]'
                          }`}
                        >
                          <Text className={`text-xs font-semibold ${indentOutletId === o.id ? 'text-white' : 'text-[#94A3B8]'}`}>
                            {o.name}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  </View>
                </View>

                <View className="flex-row items-center gap-2">
                  <Text className="text-[#F59E0B] text-[10px] font-bold uppercase w-10">
                    To
                  </Text>
                  <View className="flex-1">
                    {getTargetOutletsForSource(indentOutletId).length > 0 ? (
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        keyboardShouldPersistTaps="handled"
                        contentContainerStyle={{ gap: 8 }}
                      >
                        {getTargetOutletsForSource(indentOutletId).map(o => (
                          <TouchableOpacity
                            key={o.id}
                            onPress={() => setIndentTargetOutletId(o.id)}
                            className={`px-3 py-1.5 rounded-full border ${
                              indentTargetOutletId === o.id ? 'bg-[#D97706] border-[#D97706]' : 'bg-[#1A202C] border-[#2D3748]'
                            }`}
                          >
                            <Text className={`text-xs font-semibold ${indentTargetOutletId === o.id ? 'text-white' : 'text-[#94A3B8]'}`}>
                              {o.name}{o.is_central_warehouse ? ' ★' : ''}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </ScrollView>
                    ) : (
                      <Text className="text-[#64748B] text-xs italic">No other outlet in brand</Text>
                    )}
                  </View>
                </View>
              </View>
            )}

            <View className="flex-row gap-2 mb-3">
              <TextInput
                value={indentSearch}
                onChangeText={setIndentSearch}
                placeholder="Search products..."
                placeholderTextColor="#64748B"
                className="flex-1 bg-[#1A202C] text-white rounded-xl px-3.5 py-2.5 border border-[#2D3748] text-sm"
              />
              <TouchableOpacity
                onPress={() => setIndentSortAsc(v => !v)}
                className="px-3 rounded-xl bg-[#1A202C] border border-[#2D3748] items-center justify-center"
              >
                <Text className="text-[#CBD5E1] text-xs font-semibold">{indentSortAsc ? 'A-Z' : 'Z-A'}</Text>
              </TouchableOpacity>
            </View>
          </View>

          <FlatList
            data={sortedIndentProducts}
            keyExtractor={i => i.id}
            initialNumToRender={15}
            maxToRenderPerBatch={12}
            windowSize={7}
            removeClippedSubviews
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 12 }}
            renderItem={renderIndentProduct}
          />

          <View className="px-4 py-3 border-t border-[#1E293B] bg-[#111318]">
            <TextInput
              value={indentRemark}
              onChangeText={setIndentRemark}
              placeholder="Optional indent remark..."
              placeholderTextColor="#64748B"
              className="bg-[#1A202C] text-white rounded-xl px-3.5 py-2.5 border border-[#2D3748] text-sm mb-3"
            />
            <TouchableOpacity
              disabled={submittingIndent}
              onPress={handleSubmitIndent}
              className="bg-[#0C83C6] rounded-xl py-3.5 items-center"
            >
              <Text className="text-white font-bold">{submittingIndent ? 'Submitting...' : 'Submit Indent'}</Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Full-Screen Indent Review Modal */}
      <Modal visible={Boolean(selectedTxn)} animationType="slide" onRequestClose={() => setSelectedTxn(null)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          className="flex-1 bg-[#111318]"
          style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}
        >
          <View className="px-4 py-3 flex-row items-center justify-between border-b border-[#1E293B]">
            <View>
              <Text className="text-white text-lg font-bold">{selectedTxn?.indentNumber}</Text>
              <Text className="text-[#94A3B8] text-xs">
                {selectedTxn?.outletName || 'All Outlets'}
                {selectedTxn?.targetOutletName ? ` → ${selectedTxn.targetOutletName}` : ''} • {selectedTxn?.date} • {selectedTxn?.time}
              </Text>
            </View>
            <TouchableOpacity onPress={() => setSelectedTxn(null)} className="px-3 py-1.5 rounded-lg bg-[#1A202C]">
              <Text className="text-[#94A3B8] text-xs font-bold">✕ Close</Text>
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={{ padding: 16 }}>
            {isSelfRaisedPending && (
              <View className="bg-[#F59E0B]/15 border border-[#F59E0B]/40 rounded-xl p-3 mb-3">
                <Text className="text-[#FBBF24] text-xs font-semibold">
                  You raised this indent. Waiting for another reviewer to approve or reject.
                </Text>
              </View>
            )}

            {!!selectedTxn?.remark && (
              <View className="bg-[#1A202C] rounded-xl p-3 mb-3 border border-[#2D3748]">
                <Text className="text-[#94A3B8] text-[10px]">REMARK</Text>
                <Text className="text-white text-xs mt-0.5">{selectedTxn.remark}</Text>
              </View>
            )}

            {(selectedTxn?.items || []).map((it, idx) => {
              const dec = lineDecisions[idx]?.decision || 'Full';
              return (
                <View key={it.id || idx} className="bg-[#1A202C] rounded-xl p-3.5 mb-3 border border-[#2D3748]">
                  <View className="flex-row justify-between items-center mb-2">
                    <Text className="text-white text-sm font-bold flex-1">{it.productName}</Text>
                    <Text className="text-[#94A3B8] text-xs">Req: {it.quantity} {it.unit}</Text>
                  </View>

                  {isReadOnlyReview ? (
                    <View className="gap-1">
                      <Text className="text-[#CBD5E1] text-xs font-semibold">
                        {isFinalizedTxn
                          ? `Decision: ${it.decision || 'Full'}${it.allocatedQty !== undefined ? ` (${it.allocatedQty} ${it.unit})` : ''}`
                          : 'Status: Pending approval'}
                      </Text>
                      {!!it.reason && (
                        <Text className="text-[#94A3B8] text-[11px]">Reason: {it.reason}</Text>
                      )}
                    </View>
                  ) : (
                    <>
                      <View className="flex-row gap-2">
                        {['Full', 'Partial', 'Reject'].map(opt => (
                          <TouchableOpacity
                            key={opt}
                            onPress={() => setLineDecisions(m => ({ ...m, [idx]: { ...(m[idx] || {}), decision: opt } }))}
                            className={`flex-1 py-2 rounded-lg border items-center ${
                              dec === opt ? 'bg-[#0C83C6] border-[#0C83C6]' : 'bg-[#111318] border-[#2D3748]'
                            }`}
                          >
                            <Text className={`text-xs font-semibold ${dec === opt ? 'text-white' : 'text-[#94A3B8]'}`}>{opt}</Text>
                          </TouchableOpacity>
                        ))}
                      </View>

                      {dec !== 'Full' && (
                        <View className="mt-2.5 gap-2">
                          {dec === 'Partial' && (
                            <TextInput
                              value={String(lineDecisions[idx]?.allocatedQty ?? '')}
                              onChangeText={v => setLineDecisions(m => ({ ...m, [idx]: { ...(m[idx] || {}), allocatedQty: v } }))}
                              placeholder="Allocated Qty"
                              placeholderTextColor="#64748B"
                              keyboardType="numeric"
                              className="bg-[#111318] text-white rounded-lg px-3 py-2 border border-[#2D3748] text-xs"
                            />
                          )}
                          <TextInput
                            value={String(lineDecisions[idx]?.reason ?? '')}
                            onChangeText={v => setLineDecisions(m => ({ ...m, [idx]: { ...(m[idx] || {}), reason: v } }))}
                            placeholder="Reason (optional)"
                            placeholderTextColor="#64748B"
                            className="bg-[#111318] text-white rounded-lg px-3 py-2 border border-[#2D3748] text-xs"
                          />
                        </View>
                      )}
                    </>
                  )}
                </View>
              );
            })}
          </ScrollView>

          <View className="px-4 py-3 border-t border-[#1E293B] flex-row gap-3">
            <TouchableOpacity
              disabled={submittingReview}
              onPress={handleDeleteTxn}
              className="px-4 bg-[#EF4444]/15 border border-[#EF4444]/40 rounded-xl py-3.5 items-center"
            >
              <Text className="text-[#F87171] font-bold">Delete</Text>
            </TouchableOpacity>
            {!isReadOnlyReview && (
              <TouchableOpacity
                disabled={submittingReview}
                onPress={handleSubmitReview}
                className="flex-1 bg-[#10B981] rounded-xl py-3.5 items-center"
              >
                <Text className="text-white font-bold">{submittingReview ? 'Saving...' : 'Save Review'}</Text>
              </TouchableOpacity>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}
