import { Linking } from 'react-native';
import { tokenCache } from '../utils/tokenCache';

const LOGTO_ENDPOINT = 'https://authlapi.up.railway.app';
const LOGTO_APP_ID = 'cb34lf5zfoc3s5jmskvga';
const LOGTO_SCOPES = 'openid profile email phone roles custom_data offline_access';

const STORAGE_KEY = 'logto_native_session_v1';
const PENDING_OAUTH_KEY = 'logto_pending_oauth_v1';
export const OAUTH_REDIRECT_URL = 'faceattendance://oauth-native-callback';

// Minimal pure-JS SHA-256 for PKCE S256 (Hermes-safe, zero native deps)
const K256 = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

function sha256Bytes(ascii) {
  const bytes = [];
  for (let i = 0; i < ascii.length; i++) {
    bytes.push(ascii.charCodeAt(i) & 0xff);
  }
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while ((bytes.length % 64) !== 56) bytes.push(0);
  const hi = Math.floor(bitLen / 0x100000000);
  const lo = bitLen >>> 0;
  bytes.push((hi >>> 24) & 0xff, (hi >>> 16) & 0xff, (hi >>> 8) & 0xff, hi & 0xff);
  bytes.push((lo >>> 24) & 0xff, (lo >>> 16) & 0xff, (lo >>> 8) & 0xff, lo & 0xff);

  const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const W = new Array(64);
  const rrot = (n, x) => (x >>> n) | (x << (32 - n));

  for (let i = 0; i < bytes.length; i += 64) {
    for (let t = 0; t < 16; t++) {
      const j = i + t * 4;
      W[t] = (bytes[j] << 24) | (bytes[j + 1] << 16) | (bytes[j + 2] << 8) | bytes[j + 3];
    }
    for (let t = 16; t < 64; t++) {
      const s0 = rrot(7, W[t - 15]) ^ rrot(18, W[t - 15]) ^ (W[t - 15] >>> 3);
      const s1 = rrot(17, W[t - 2]) ^ rrot(19, W[t - 2]) ^ (W[t - 2] >>> 10);
      W[t] = (W[t - 16] + s0 + W[t - 7] + s1) | 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let t = 0; t < 64; t++) {
      const S1 = rrot(6, e) ^ rrot(11, e) ^ rrot(25, e);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K256[t] + W[t]) | 0;
      const S0 = rrot(2, a) ^ rrot(13, a) ^ rrot(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) | 0;
      h = g; g = f; f = e; e = (d + temp1) | 0;
      d = c; c = b; b = a; a = (temp1 + temp2) | 0;
    }
    H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
    H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
  }

  const out = [];
  for (const h of H) {
    out.push((h >>> 24) & 0xff, (h >>> 16) & 0xff, (h >>> 8) & 0xff, h & 0xff);
  }
  return out;
}

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function base64UrlEncodeBytes(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += B64_CHARS[b0 >> 2];
    out += B64_CHARS[((b0 & 3) << 4) | (b1 >> 4)];
    if (i + 1 < bytes.length) out += B64_CHARS[((b1 & 15) << 2) | (b2 >> 6)];
    if (i + 2 < bytes.length) out += B64_CHARS[b2 & 63];
  }
  return out.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function randomUrlSafe(len = 48) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
  let out = '';
  for (let i = 0; i < len; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function parseQueryParams(url) {
  const queryString = url?.split('?')[1]?.split('#')[0] || '';
  const result = {};
  if (!queryString) return result;
  for (const part of queryString.split('&')) {
    if (!part) continue;
    const eqIdx = part.indexOf('=');
    const key = eqIdx >= 0 ? part.slice(0, eqIdx) : part;
    const val = eqIdx >= 0 ? part.slice(eqIdx + 1) : '';
    try {
      result[decodeURIComponent(key)] = decodeURIComponent(val.replace(/\+/g, ' '));
    } catch {
      result[key] = val;
    }
  }
  return result;
}

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function decodeBase64ToUtf8(b64) {
  const clean = b64.replace(/[^A-Za-z0-9+/]/g, '');
  const bytes = [];
  for (let i = 0; i < clean.length; i += 4) {
    const c1 = BASE64_CHARS.indexOf(clean[i]);
    const c2 = BASE64_CHARS.indexOf(clean[i + 1]);
    const c3 = i + 2 < clean.length ? BASE64_CHARS.indexOf(clean[i + 2]) : -1;
    const c4 = i + 3 < clean.length ? BASE64_CHARS.indexOf(clean[i + 3]) : -1;
    if (c1 < 0 || c2 < 0) break;
    // eslint-disable-next-line no-bitwise
    bytes.push((c1 << 2) | (c2 >> 4));
    if (c3 >= 0) {
      // eslint-disable-next-line no-bitwise
      bytes.push(((c2 & 15) << 4) | (c3 >> 2));
    }
    if (c4 >= 0) {
      // eslint-disable-next-line no-bitwise
      bytes.push(((c3 & 3) << 6) | c4);
    }
  }
  let pctEncoded = '';
  for (let i = 0; i < bytes.length; i++) {
    pctEncoded += '%' + ('00' + bytes[i].toString(16)).slice(-2);
  }
  return decodeURIComponent(pctEncoded);
}

function decodeJwtPayload(token) {
  try {
    if (!token || typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length < 2) return null;
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(decodeBase64ToUtf8(b64));
  } catch {
    return null;
  }
}

function toBoolFlag(val, fallback = false) {
  if (val === false || val === 'false' || val === 0) return false;
  if (val === true || val === 'true' || val === 1) return true;
  return fallback;
}

export function resolveLogtoModuleAccess(info) {
  const modules =
    info?.custom_data?.mobile_access_modules ??
    info?.custom_data?.attendance_app?.mobile_access_modules ??
    info?.custom_data?.['fire-os_app']?.mobile_access_modules ??
    info?.mobile_access_modules;
  if (modules && typeof modules === 'object' && !Array.isArray(modules)) {
    return {
      attendance: toBoolFlag(modules.attendance, false),
      inventory: toBoolFlag(modules.inventory, false),
      cash: toBoolFlag(modules.cash, false),
    };
  }

  return {
    attendance: false,
    inventory: false,
    cash: false,
  };
}

export function buildLogtoUser(info) {
  if (!info || !info.sub) return null;
  const role =
    info.custom_data?.attendance_app?.role ||
    info.custom_data?.role ||
    (Array.isArray(info.roles) && info.roles[0]) ||
    'BRANCH_STAFF';

  return {
    id: info.sub,
    fullName: info.name || info.username || info.email || 'Staff',
    primaryEmailAddress: info.email ? { emailAddress: info.email } : null,
    phone: info.phone_number || null,
    publicMetadata: {
      role,
      branch_id: info.custom_data?.branch_id || null,
      business_id: info.custom_data?.['fire-os_app']?.business_id || null,
      staff_id: info.custom_data?.['fire-os_app']?.staff_id || null,
      brand_ids: Array.isArray(info.custom_data?.['fire-os_app']?.brand_ids)
        ? info.custom_data['fire-os_app'].brand_ids
        : Array.isArray(info.custom_data?.attendance_app?.brand_ids)
          ? info.custom_data.attendance_app.brand_ids
          : [],
      outlet_ids: Array.isArray(info.custom_data?.['fire-os_app']?.outlet_ids)
        ? info.custom_data['fire-os_app'].outlet_ids
        : [],
      roles: Array.isArray(info.roles) ? info.roles : [],
      access: resolveLogtoModuleAccess(info),
    },
  };
}

async function fetchLogtoUserInfo(accessToken) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`${LOGTO_ENDPOINT}/oidc/me`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Logto userinfo failed (${res.status})`);
    }
    return res.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function startLogtoSignIn() {
  const codeVerifier = randomUrlSafe(64);
  const state = randomUrlSafe(32);
  const codeChallenge = base64UrlEncodeBytes(sha256Bytes(codeVerifier));

  await tokenCache.saveToken(
    PENDING_OAUTH_KEY,
    JSON.stringify({ codeVerifier, state }),
  );

  const params = new URLSearchParams({
    client_id: LOGTO_APP_ID,
    redirect_uri: OAUTH_REDIRECT_URL,
    response_type: 'code',
    scope: LOGTO_SCOPES,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    state,
    prompt: 'login',
  }).toString();

  await Linking.openURL(`${LOGTO_ENDPOINT}/oidc/auth?${params}`);
}

export async function completeLogtoCallback(callbackUrl) {
  const pendingRaw = await tokenCache.getToken(PENDING_OAUTH_KEY);
  if (!pendingRaw) return null;

  const { codeVerifier, state: expectedState } = JSON.parse(pendingRaw);
  const params = parseQueryParams(callbackUrl);

  if (params.error) {
    await tokenCache.clearToken(PENDING_OAUTH_KEY);
    throw new Error(params.error_description || params.error);
  }

  if (!params.code) {
    throw new Error('Authorization code missing from Logto callback.');
  }

  if (expectedState && params.state && params.state !== expectedState) {
    throw new Error('OAuth state mismatch. Please try signing in again.');
  }

  const tokenBody = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: LOGTO_APP_ID,
    code: params.code,
    redirect_uri: OAUTH_REDIRECT_URL,
    code_verifier: codeVerifier,
  }).toString();

  const tokenRes = await fetch(`${LOGTO_ENDPOINT}/oidc/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: tokenBody,
  });

  const tokenJson = await tokenRes.json();
  if (!tokenRes.ok || !tokenJson?.access_token) {
    throw new Error(
      tokenJson?.error_description || tokenJson?.error || 'Failed to exchange Logto authorization code.',
    );
  }

  const rawUserInfo = await fetchLogtoUserInfo(tokenJson.access_token);
  const idClaims = decodeJwtPayload(tokenJson.id_token);
  const userInfo = {
    ...(idClaims || {}),
    ...(rawUserInfo || {}),
    custom_data: {
      ...(idClaims?.custom_data || {}),
      ...(rawUserInfo?.custom_data || {}),
    },
  };
  const user = buildLogtoUser(userInfo);
  if (!user) {
    throw new Error('Logto did not return valid user details.');
  }

  const expiresInSec = Number(tokenJson.expires_in || 3600);
  const sessionData = {
    authMode: 'logto',
    accessToken: tokenJson.access_token,
    refreshToken: tokenJson.refresh_token || null,
    idToken: tokenJson.id_token || null,
    expiresAt: Date.now() + expiresInSec * 1000,
    user,
  };

  await tokenCache.saveToken(STORAGE_KEY, JSON.stringify(sessionData));
  await tokenCache.clearToken(PENDING_OAUTH_KEY);
  return sessionData;
}

export async function restoreLogtoSession() {
  const raw = await tokenCache.getToken(STORAGE_KEY);
  if (!raw) return null;

  let stored;
  try {
    stored = JSON.parse(raw);
  } catch {
    return null;
  }

  if (!stored?.accessToken) return null;

  try {
    let activeSession = stored;

    if (stored.expiresAt && Date.now() >= stored.expiresAt - 60000 && stored.refreshToken) {
      const refreshBody = new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: LOGTO_APP_ID,
        refresh_token: stored.refreshToken,
      }).toString();

      const refreshRes = await fetch(`${LOGTO_ENDPOINT}/oidc/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: refreshBody,
      });

      if (!refreshRes.ok) {
        if (refreshRes.status === 400 || refreshRes.status === 401) {
          await tokenCache.clearToken(STORAGE_KEY);
          return null;
        }
        return stored;
      }

      const refreshJson = await refreshRes.json();
      activeSession = {
        ...stored,
        accessToken: refreshJson.access_token || stored.accessToken,
        refreshToken: refreshJson.refresh_token || stored.refreshToken,
        idToken: refreshJson.id_token || stored.idToken,
        expiresAt: Date.now() + Number(refreshJson.expires_in || 3600) * 1000,
      };
    }

    const rawUserInfo = await fetchLogtoUserInfo(activeSession.accessToken);
    const idClaims = decodeJwtPayload(activeSession.idToken);
    const userInfo = {
      ...(idClaims || {}),
      ...(rawUserInfo || {}),
      custom_data: {
        ...(idClaims?.custom_data || {}),
        ...(rawUserInfo?.custom_data || {}),
      },
    };
    const updated = {
      ...activeSession,
      user: buildLogtoUser(userInfo) || activeSession.user,
    };
    await tokenCache.saveToken(STORAGE_KEY, JSON.stringify(updated));
    return updated;
  } catch {
    return stored;
  }
}

export async function refreshLogtoToken() {
  const restored = await restoreLogtoSession();
  return restored?.accessToken || null;
}

export async function signOutLogto() {
  const raw = await tokenCache.getToken(STORAGE_KEY);
  try {
    if (raw) {
      const stored = JSON.parse(raw);
      if (stored?.refreshToken) {
        const body = new URLSearchParams({
          client_id: LOGTO_APP_ID,
          token: stored.refreshToken,
          token_type_hint: 'refresh_token',
        }).toString();
        await fetch(`${LOGTO_ENDPOINT}/oidc/token/revocation`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body,
        });
      }
    }
  } catch {
    // Ignore network error on sign out
  } finally {
    await tokenCache.clearToken(STORAGE_KEY);
    await tokenCache.clearToken(PENDING_OAUTH_KEY);
  }
}
