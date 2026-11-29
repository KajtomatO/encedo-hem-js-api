// Cross-binding conformance: walks every operation description (ALL_OPERATIONS),
// so a new operation without an entry in the sample table fails the coverage check.
import { describe, expect, it } from 'vitest';
import { ALL_OPERATIONS } from '../../src/api/operations.js';
import { base64UrlToBytes, bytesToBase64Url, strictBase64ToBytes } from '../../src/codec/base64.js';
import { type CallOptions, type HemClient, type HemClientOptions, HemProtocolError, HemTlsRequiredError, HemUnauthenticatedError, HemValidationError } from '../../src/index.js';
import { ATT_DEVICE_RESULT, ATT_NONCE, ATT_NONCE_B64, attestationJws } from '../support/attestation.js';
import { loggedInClient, loginScopes, operationRequests } from '../support/device.js';
import { FakeFetch, type RecordedRequest } from '../support/fake-fetch.js';
import { claimsOf, fakeToken, issueToken, vectorChallenge } from '../support/login.js';
import { loginVector as v } from '../support/vectors.js';

const KID = '0123456789abcdef0123456789abcdef';
const UPPER_KID = KID.toUpperCase();
const NEW_KID = '00112233445566778899aabbccddeeff';
const IV16 = 'AQEBAQEBAQEBAQEBAQEBAQ==';
/** A 12-byte GCM IV of ones, as firmware 1.3.1 returns it (OAS 12073-12078). */
const IV12 = 'AQEBAQEBAQEBAQEB';
// The identity key is the login challenge's (a passphrase change proves the key derived for that eid).
const CONFIG = {
  iat: 1, uts: 2, eid: v.eid, eid_sign: 'Ag==', user: 'u', email: 'e', hostname: 'h', dnsd: true, trusted_ts: true,
  trusted_backend: false, allow_keysearch: true, policy: [], origin: '*', ctx: 0, ip: '192.168.7.1/24', http_option_hsts: false, http_option_dosprot_mode: 0, spk: 'AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=', nonce: 'BA==',
};
const CONFIG_RESULT = {
  createdAt: 1, updatedAt: 2, eid: strictBase64ToBytes(v.eid), eidSign: Uint8Array.from([2]), user: 'u', email: 'e', hostname: 'h', dnsd: true,
  trustedTime: true, trustedBackend: false, allowKeysearch: true, policy: [], origin: '*', ctx: 0, ip: '192.168.7.1/24', hsts: false, dosProtectionMode: 0,
  spk: new Uint8Array(32).fill(1), nonce: Uint8Array.from([4]),
};
const EPK = 'AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=';
/** Base64 of 32 bytes using `+` and `/`, so the URL-safe form differs. */
const EPK_SPECIAL = btoa(String.fromCharCode(...new Uint8Array(32).fill(0xfb)));
const APP_TOKEN = fakeToken({ sub: 'YXBw', exp: v.iat + 900 });
const STATUS = { ctx: 0, uptime: 1, temp: 30, fls_state: 0, cc_mode: 0 };
/** A reclaim report (OAS 3987-3998) and its parsed form. */
const DEFRAG_WIRE = { used: 1, keys: 2, deleted: 3, deleted_size: 4, invalid: 0, duplicates: 0, reclaimable: true, reclaimable_size: 4, broken: 0, broken_size: 0, reserved: 'idle' };
const DEFRAG_REPORT = { used: 1, keys: 2, deleted: 3, deletedSize: 4, invalid: 0, duplicates: 0, reclaimable: true, reclaimableSize: 4, broken: 0, brokenSize: 0, reserved: 'idle' };
/** The cloud bundle the fake TLS-recovery relay returns; it must reach the device verbatim. */
const BUNDLE = { emp: 'AQ==', key: 'k.k', crt: 'AQI=', extra: 1 };
/** A nonce-less genuine token of three base64 segments (OAS 2614-2619). */
const GENUINE = 'FgGbp8ddkg5JjxKlt36pUNHKKQQ=.MTc5NDU3NjI0MA==.ISxOI2KHwAzn8dhpKIgbE4WQwtbSG6VyxKd7qlP73skw0ebIgEl+NNOnfZbYyAJNfWIn0UioaJPvYjIhw0gmdQ==';
const TLS_RECOVERY_RELAY = { obtainBundle: () => Promise.resolve(BUNDLE) };
/** The attestation-token reply: a compact JWS (OAS 10821-10832). */
const ATT_JWS = attestationJws();
/** The path segment of the attestation nonce, base64url without padding (OAS 8993-9006). */
const ATT_SEGMENT = bytesToBase64Url(ATT_NONCE);

/** A logged-in client for the conformance runs: relays that touch the cloud are replaced. */
const conformanceClient = (fake: FakeFetch, extra: Partial<HemClientOptions> = {}): HemClient => loggedInClient(fake, { tlsRecoveryRelay: TLS_RECOVERY_RELAY, ...extra });

const PROVISION_CONFIG = { user: 'u', email: 'e@x', hostname: 'h', origin: '*', trustedTime: true, trustedBackend: false, allowKeysearch: true };
const SELFTEST = { last_selftest_ts: 0, last_fls_state: 0, last_entropytest_ts: 3, last_kat_ts: 4, fls_state: 0, selftest_ts: 5, cc_mode: 0, fls_raw: 0, repo_stats: { total: 1, deleted: 0, invalid: 0, fragmented: 0, freeslots: 9 } };
const ENTRY = { kid: KID, created: 1, type: 'PKEY,AES256', label: 'k', updated: 2 };
// The 1.3.1 envelope: `invalid` is required (OAS 11338).
const ENVELOPE = { offset: 0, deleted: 0, invalid: 0, total: 1, listed: 1, list: [ENTRY] };
const ENTRY_RESULT = { kid: KID, created: 1, label: 'k', updated: 2, type: { raw: 'PKEY,AES256', flags: ['PKEY'], algorithm: 'AES256', unknown: [] } };
const PAGE_RESULT = { offset: 0, total: 1, listed: 1, deleted: 0, invalid: 0, keys: [ENTRY_RESULT] };
/** An Ed25519 public key of the exact length the import takes (OAS 5021-5031). */
const ED_PUB = new Uint8Array(32).fill(2);
/** The request headers the 1.3.1 preflight allows (OAS 195-199); the library sets no other (REQ-NET-009). */
const ALLOWED_HEADERS = ['content-type', 'authorization', 'content-disposition', 'x-request-id'];
/** A request ID of the 1.3.1 format: 1..64 characters of `[A-Za-z0-9._-]` (OAS 111). */
const REQUEST_ID = 'trace-1.A_z';

/** The HKDF output length the device uses without `hkdf_len` (OAS 12268-12274). */
const HKDF_DEFAULT_BYTES: Record<string, number> = { 'HKDF-SHA2-256': 32, 'HKDF-SHA2-384': 48, 'HKDF-SHA2-512': 64 };

/** `POST /api/crypto/ecdh`: `{ecdh}`, or with `hkdf_args` one `hkdf` output per item, of its length (OAS 12348-12362). */
function ecdhReply(request: RecordedRequest): { body: Record<string, unknown> } {
  const body = request.json() as { alg?: string; hkdf_args?: { hkdf_len?: number }[] };
  if (body.hkdf_args === undefined) return { body: { ecdh: 'ERI=' } };
  const outputs = body.hkdf_args.map((item, i) => btoa(String.fromCharCode(...new Uint8Array(item.hkdf_len ?? HKDF_DEFAULT_BYTES[body.alg ?? ''] ?? 0).fill(i + 1))));
  return { body: { hkdf: outputs } };
}

const b64Of = (data: Uint8Array): string => btoa(String.fromCharCode(...data));

/** PQC replies of the right sizes (OAS 12439-12539, 12735-12745): a 32-byte secret, an ML-KEM-768 and an X-Wing ciphertext, an ML-DSA-65 signature. */
const SS = new Uint8Array(32).fill(19);
const MLKEM768_CT = new Uint8Array(1088).fill(20);
const XWING_CT = new Uint8Array(1120).fill(22);
const MLDSA65_SIGNATURE = new Uint8Array(3309).fill(21);

/** HPKE replies (OAS 12624-12701): DHKEM-X25519 with the requested or default KDF and AEAD, a 32-byte enc, ct = msg + 16, plaintext = ct - 16; X-Wing for an ext_kid pair. */
const HPKE_IDS: Record<string, string> = { 'DHKEM-X25519': '0020', 'X-Wing': '647a', 'HKDF-SHA256': '0001', 'HKDF-SHA384': '0002', 'HKDF-SHA512': '0003', 'AES128-GCM': '0001', 'AES256-GCM': '0002', 'CHACHA20-POLY1305': '0003' };
function hpkeReply(request: RecordedRequest): { body: Record<string, unknown> } {
  const body = request.json() as { ext_kid?: string; kdf?: string; aead?: string; msg?: string; ct?: string };
  const kem = body.ext_kid === undefined ? 'DHKEM-X25519' : 'X-Wing';
  const kdf = body.kdf ?? 'HKDF-SHA256';
  const aead = body.aead ?? (kem === 'X-Wing' ? 'AES256-GCM' : 'AES128-GCM');
  const suite = { mode: 'base', suite: `${HPKE_IDS[kem]}-${HPKE_IDS[kdf]}-${HPKE_IDS[aead]}`, kem, kdf, aead };
  if (request.path.endsWith('/open')) return { body: { ...suite, plaintext: b64Of(new Uint8Array((strictBase64ToBytes(body.ct ?? '')?.length ?? 16) - 16).fill(0x2c)) } };
  const enc = new Uint8Array(kem === 'X-Wing' ? 1120 : 32).fill(0x2d);
  return { body: { ...suite, enc: b64Of(enc), ct: b64Of(new Uint8Array((strictBase64ToBytes(body.msg ?? '')?.length ?? 0) + 16).fill(0x2e)) } };
}
const HPKE_SUITE_X25519 = { mode: 'base', suite: '0020-0001-0001', kem: 'DHKEM-X25519', kdf: 'HKDF-SHA256', aead: 'AES128-GCM' };
const HPKE_SUITE_XWING = { mode: 'base', suite: '647a-0001-0002', kem: 'X-Wing', kdf: 'HKDF-SHA256', aead: 'AES256-GCM' };
const X25519_PUB = new Uint8Array(32).fill(0x2f);

/** `POST /api/crypto/pqc/mlkem/decaps`: the parameter set of the ciphertext's size (OAS 12486-12491). */
function mlkemDecapsReply(request: RecordedRequest): { body: Record<string, unknown> } {
  const size = strictBase64ToBytes((request.json() as { ct: string }).ct)?.length;
  return { body: { alg: ({ 768: 'MLKEM512', 1088: 'MLKEM768', 1568: 'MLKEM1024' } as Record<number, string>)[size ?? 0], ss: b64Of(SS) } };
}

/** `GET /api/crypto/random[/<n>]`: `n` bytes (32 without a length) of 0x2a (OAS 6872-7005). */
function randomReply(request: RecordedRequest): { body: Record<string, unknown> } {
  const n = request.path === '/api/crypto/random' ? 32 : Number(request.path.slice('/api/crypto/random/'.length));
  return { body: { rnd: b64Of(new Uint8Array(n).fill(0x2a)) } };
}

/** `GET /api/logger/key/{nonce}`: the challenge echoed as standard base64 (OAS 8053-8057). */
function loggerChallengeReply(request: RecordedRequest): { body: Record<string, unknown> } {
  return { body: { key: 'AQ==', nonce: b64Of(base64UrlToBytes(request.path.slice('/api/logger/key/'.length))), nonce_signed: 'Aw==' } };
}

/** A 32-byte logger-key challenge and its unpadded base64url path segment (OAS 9050-9062). */
const CHALLENGE = new Uint8Array(32).fill(0x2d);

/** `POST /api/crypto/kdf`: `len` bytes of 0x2b (OAS 12409-12417). */
function kdfReply(request: RecordedRequest): { body: Record<string, unknown> } {
  return { body: { okm: b64Of(new Uint8Array((request.json() as { len: number }).len).fill(0x2b)) } };
}

/** `POST /api/crypto/hmac/otp`: a code of `digits` zeros with the requested step, or a match at the requested step (OAS 11868-11886). */
function otpReply(request: RecordedRequest): { body: Record<string, unknown> } {
  const body = request.json() as { mode: string; digits?: number; counter?: number; time?: number; period?: number; code?: string };
  const step = body.mode === 'HOTP' ? body.counter : Math.floor((body.time ?? 0) / (body.period ?? 30));
  return { body: body.code === undefined ? { code: '0'.repeat(body.digits ?? 6), step } : { verified: true, step } };
}

/** A fake device answering every M1 operation and every login. */
function device(): FakeFetch {
  return new FakeFetch()
    .always('GET', '/api/auth/token', { body: vectorChallenge })
    .always('POST', '/api/auth/token', issueToken())
    .always('POST', '/api/auth/ext/request', { body: { authreq: 'a.b.c', epk: EPK } })
    .always('POST', '/api/auth/ext/token', { body: { token: APP_TOKEN } })
    .always('GET', '/api/auth/init', { body: { ...vectorChallenge, genuine: 'gen' } })
    .always('POST', '/api/auth/init', { body: { instanceid: 'inst', token: fakeToken({ sub: 'U', scope: 'system:config', exp: v.iat + 28800 }) } })
    .always('POST', '/api/auth/ext/init', { body: { request: 'r.e.q', eid: 'AQI=' } })
    .always('POST', '/api/auth/ext/validate', { body: { kid: NEW_KID, code: 'AwQ=' } })
    .always('POST', '/api/auth/ext/mac', { body: { nonce: 'AQ==', mac: 'Ag==', eid: 'Aw==' } })
    .always('GET', '/api/system/status', { body: STATUS })
    .always('GET', '/api/system/version', { body: { hwv: 'h', fwv: 'f', fwk: 'AQI=', fws: 'AwQ=' } })
    .always('GET', '/api/system/checkin', { body: { check: 'chk' } })
    .always('POST', '/api/system/checkin', { body: { status: 'OK' } })
    .always('GET', '/api/system/config', { body: CONFIG })
    .always('POST', '/api/system/config', { body: { updated: true, reboot_required: true, csr: 'MAA=' } })
    .always('GET', '/api/system/selftest', { body: SELFTEST })
    .always('GET', '/api/system/config/attestation', { body: { genuine: GENUINE, crt: 'AQI=' } })
    // The nonce form echoes the path nonce as the first genuine segment (OAS 2898-2903).
    .always('GET', /^\/api\/system\/config\/attestation\/[A-Za-z0-9_-]+$/, (request) => ({ body: { genuine: `${request.path.split('/').at(-1) ?? ''}.${GENUINE}`, crt: 'AQI=' } }))
    .always('POST', '/api/system/config/attestation', { body: { attestation: ATT_JWS } })
    .always('POST', '/api/system/config/provisioning', { status: 200 })
    .always('POST', '/api/system/upgrade/upload_fw', { status: 200 })
    .always('POST', '/api/system/upgrade/upload_ui', { status: 200 })
    .always('GET', '/api/system/upgrade/check_fw', { status: 200 })
    .always('GET', '/api/system/upgrade/check_ui', { status: 200 })
    .always('GET', /^\/api\/system\/upgrade\/(install_fw|install_ui|usbmode)$/, { status: 200 })
    .always('GET', '/api/system/reboot', { status: 200 })
    .always('GET', '/api/system/shutdown', { status: 200 })
    .always('GET', '/api/system/defrag/check', { body: DEFRAG_WIRE })
    .always('GET', '/api/system/defrag/start', { status: 202, body: DEFRAG_WIRE })
    .always('POST', '/api/keymgmt/create', { body: { kid: KID } })
    .always('GET', `/api/keymgmt/get/${KID}`, { body: { updated: 5, pubkey: 'AQID' } })
    .always('GET', /^\/api\/keymgmt\/list/, { body: ENVELOPE })
    .always('POST', '/api/keymgmt/search', { body: ENVELOPE })
    .always('DELETE', `/api/keymgmt/delete/${KID}`, { status: 200 })
    .always('POST', '/api/keymgmt/update', { status: 200 })
    .always('POST', '/api/keymgmt/import', { body: { kid: NEW_KID } })
    .always('POST', '/api/keymgmt/derive', { body: { kid: NEW_KID } })
    .always('POST', '/api/crypto/hmac/hash', { body: { mac: 'BQY=' } })
    .always('POST', '/api/crypto/cipher/wrap', { body: { wrapped: 'BwgJ' } })
    .always('POST', '/api/crypto/cipher/unwrap', { body: { unwrapped: 'CgsM' } })
    .always('POST', '/api/crypto/hmac/verify', { body: { verified: true } })
    .always('POST', '/api/crypto/exdsa/sign', { body: { sign: 'DQ4=' } })
    .always('POST', '/api/crypto/exdsa/verify', { body: { verified: true } })
    .always('POST', '/api/crypto/cipher/encrypt', { body: { ciphertext: 'Dw==', iv: IV12, tag: IV16 } })
    .always('POST', '/api/crypto/cipher/decrypt', { body: { plaintext: 'EA==' } })
    .always('POST', '/api/crypto/ecdh', ecdhReply)
    .always('GET', /^\/api\/crypto\/random/, randomReply)
    .always('POST', '/api/crypto/kdf', kdfReply)
    .always('POST', '/api/crypto/hmac/otp', otpReply)
    .always('POST', '/api/crypto/pqc/mlkem/encaps', { body: { alg: 'MLKEM768', ss: b64Of(SS), ct: b64Of(MLKEM768_CT) } })
    .always('POST', '/api/crypto/pqc/mlkem/decaps', mlkemDecapsReply)
    .always('POST', '/api/crypto/pqc/xwing/encaps', { body: { alg: 'X-Wing', ss: b64Of(SS), ct: b64Of(XWING_CT) } })
    .always('POST', '/api/crypto/pqc/xwing/decaps', { body: { alg: 'X-Wing', ss: b64Of(SS) } })
    .always('POST', /^\/api\/crypto\/hpke\/(seal|open)$/, hpkeReply)
    .always('POST', '/api/crypto/pqc/mldsa/sign', { body: { alg: 'MLDSA65', sign: b64Of(MLDSA65_SIGNATURE) } })
    .always('POST', '/api/crypto/pqc/mldsa/verify', { body: { verified: true } })
    .always('GET', '/api/logger/key', { body: { key: 'AQ==', nonce: 'Ag==', nonce_signed: 'Aw==' } })
    .always('GET', /^\/api\/logger\/key\/[A-Za-z0-9_-]+$/, loggerChallengeReply)
    .always('GET', /^\/api\/logger\/list/, { body: { offset: 1, total: 2, listed: 1, oldest: '0000A1B1', newest: '0000a1b2', current: '0000A1B3', id: ['0000A1B2'] } })
    .always('GET', /^\/api\/storage\//, { status: 200 })
    .always('GET', '/api/logger/0000a1b2', { body: new TextEncoder().encode('a|b\n'), headers: { 'content-type': 'text/plain' } });
}

interface Sample {
  /** Makes the call with `options` as its call options; for the two login steps, an authenticated call that needs a login. */
  run(client: HemClient, options?: CallOptions): Promise<unknown>;
  /** Path the request goes to. */
  path: string;
  /** The JSON body, or `{ raw }` for an octet-stream upload. */
  body: unknown;
  result?: unknown;
}

// One entry per operation description, keyed `<name> <path template>`.
/** The fake listing as `logger.list` returns it: ids in lower case, the statistics kept (OAS 12809-12844). */
const LOG_LIST = { offset: 1, total: 2, listed: 1, ids: ['0000a1b2'], oldest: '0000a1b1', newest: '0000a1b2', current: '0000a1b3' };

const samples: Record<string, Sample> = {
  'auth.challenge /api/auth/token': { run: (c, o) => c.keys.list(undefined, o), path: '/api/auth/token', body: undefined },
  'auth.login /api/auth/token': { run: (c, o) => c.keys.list(undefined, o), path: '/api/auth/token', body: 'proof' },
  'auth.requestApproval /api/auth/ext/request': {
    run: (c, o) => c.auth.requestApproval({ epk: EPK, scope: 'keymgmt:list', note: 'n' }, o),
    path: '/api/auth/ext/request',
    body: { epk: EPK, scope: 'keymgmt:list', note: 'n' },
    result: { authreq: 'a.b.c', epk: EPK },
  },
  'auth.redeemApproval /api/auth/ext/token': {
    run: (c, o) => c.auth.redeemApproval({ authreply: 'reply', scope: 'keymgmt:list' }, o),
    path: '/api/auth/ext/token',
    body: { authreply: 'reply' },
    result: { scope: 'keymgmt:list', scopes: ['keymgmt:list'], role: { kind: 'app', id: 'YXBw' }, expiresAt: v.iat + 900 },
  },
  'auth.initChallenge /api/auth/init': {
    run: (c, o) => c.auth.initChallenge(o),
    path: '/api/auth/init',
    body: undefined,
    result: { eid: v.eid, spk: v.spk, jti: v.jti, exp: v.iat + 60, genuine: 'gen' },
  },
  'auth.provision /api/auth/init': {
    run: (c, o) => c.auth.provision({ userPassphrase: 'u', masterPassphrase: 'm', config: PROVISION_CONFIG }, o),
    path: '/api/auth/init',
    body: 'init',
    result: { instanceid: 'inst', tokenIssued: true },
  },
  'auth.pairingRequest /api/auth/ext/init': {
    run: (c, o) => c.auth.pairingRequest(new Uint8Array(32).fill(1), o),
    path: '/api/auth/ext/init',
    body: { epk: EPK },
    result: { request: 'r.e.q', eid: Uint8Array.from([1, 2]) },
  },
  'auth.pairingReply /api/auth/ext/validate': {
    run: (c, o) => c.auth.pairingReply({ pid: new Uint8Array(32).fill(1), reply: 'r.e.p' }, o),
    path: '/api/auth/ext/validate',
    body: { pid: EPK, reply: 'r.e.p' },
    result: { kid: NEW_KID, code: Uint8Array.from([3, 4]) },
  },
  'auth.identityProof /api/auth/ext/mac': {
    run: (c, o) => c.auth.identityProof(new Uint8Array(32).fill(1), o),
    path: '/api/auth/ext/mac',
    body: { epk: EPK },
    result: { nonce: Uint8Array.from([1]), mac: Uint8Array.from([2]), eid: Uint8Array.from([3]) },
  },
  'system.status /api/system/status': {
    run: (c, o) => c.system.status(o),
    path: '/api/system/status',
    body: undefined,
    result: { initialised: true, clockSet: false, ctx: 0, uptime: 1, temp: 30, flsState: 0, ccMode: 0, trustedTime: true, fwUpgrade: false, keyStorageLocked: false, keyChainBroken: false },
  },
  'system.version /api/system/version': {
    run: (c, o) => c.system.version(o),
    path: '/api/system/version',
    body: undefined,
    result: { hwv: 'h', fwv: 'f', fwk: Uint8Array.from([1, 2]), fws: Uint8Array.from([3, 4]) },
  },
  'system.getCheckin /api/system/checkin': { run: (c, o) => c.system.getCheckin(o), path: '/api/system/checkin', body: undefined, result: 'chk' },
  'system.postCheckin /api/system/checkin': {
    run: (c, o) => c.system.postCheckin('reply', o),
    path: '/api/system/checkin',
    body: { checked: 'reply' },
    result: { status: 'OK' },
  },
  'system.config /api/system/config': { run: (c, o) => c.system.config(o), path: '/api/system/config', body: undefined, result: CONFIG_RESULT },
  'system.updateConfig /api/system/config': {
    run: (c, o) => c.system.updateConfig({ origin: '*', trustedTime: true }, o),
    path: '/api/system/config',
    body: { origin: '*', trusted_ts: true },
    result: { updated: true, rebootRequired: true },
  },
  'system.generateCsr /api/system/config': { run: (c, o) => c.system.generateCsr(o), path: '/api/system/config', body: { gen_csr: true }, result: { csr: Uint8Array.from([0x30, 0]) } },
  'system.importTls /api/system/config': {
    run: (c, o) => c.system.importTls({ crt: Uint8Array.from([1, 2]) }, o),
    path: '/api/system/config',
    body: { tls: { crt: 'AQI=' } },
    result: { rebootRequired: true },
  },
  'system.selftest /api/system/selftest': {
    run: (c, o) => c.system.selftest(o),
    path: '/api/system/selftest',
    body: undefined,
    result: { flsState: 0, selftestTs: 5, lastSelftestTs: 0, lastFlsState: 0, lastEntropytestTs: 3, lastKatTs: 4, ccMode: 0, flsRaw: 0, repoStats: { total: 1, deleted: 0, invalid: 0, fragmented: 0, freeslots: 9 } },
  },
  'system.attestation /api/system/config/attestation': {
    run: (c, o) => c.system.attestation(o),
    path: '/api/system/config/attestation',
    body: undefined,
    result: { genuine: GENUINE, crt: Uint8Array.from([1, 2]) },
  },
  'system.attestation /api/system/config/attestation/{nonce}': {
    run: (c, o) => c.system.attestation({ nonce: ATT_NONCE, ...o }),
    path: `/api/system/config/attestation/${ATT_SEGMENT}`,
    body: undefined,
    result: { genuine: `${ATT_SEGMENT}.${GENUINE}`, crt: Uint8Array.from([1, 2]) },
  },
  'system.attestationToken /api/system/config/attestation (device)': {
    run: (c, o) => c.system.attestationToken({ nonce: ATT_NONCE, aud: 'aud' }, o),
    path: '/api/system/config/attestation',
    body: { nonce: ATT_NONCE_B64, aud: 'aud' },
    result: { token: ATT_JWS, ...ATT_DEVICE_RESULT },
  },
  'system.attestationToken /api/system/config/attestation (kid)': {
    run: (c, o) => c.system.attestationToken({ nonce: ATT_NONCE, aud: 'aud', kid: KID, includeMetadata: true, pop: {} }, o),
    path: '/api/system/config/attestation',
    body: { nonce: ATT_NONCE_B64, aud: 'aud', kid: KID, include_metadata: true, pop_args: {} },
    result: { token: ATT_JWS, ...ATT_DEVICE_RESULT },
  },
  'system.writeAttestationCertificate /api/system/config/provisioning': {
    run: (c, o) => c.system.writeAttestationCertificate({ genuine: 'tok', crt: Uint8Array.from([1, 2]) }, o),
    path: '/api/system/config/provisioning',
    body: { genuine: 'tok', crt: 'AQI=' },
    result: undefined,
  },
  'system.uploadFirmware /api/system/upgrade/upload_fw': {
    run: (c, o) => c.system.uploadFirmware(Uint8Array.from([1, 2, 3]), o),
    path: '/api/system/upgrade/upload_fw',
    body: { raw: Uint8Array.from([1, 2, 3]) },
    result: undefined,
  },
  'system.uploadDashboard /api/system/upgrade/upload_ui': {
    run: (c, o) => c.system.uploadDashboard(Uint8Array.from([4, 5]), o),
    path: '/api/system/upgrade/upload_ui',
    body: { raw: Uint8Array.from([4, 5]) },
    result: undefined,
  },
  'system.checkFirmware /api/system/upgrade/check_fw': { run: (c, o) => c.system.checkFirmware(o), path: '/api/system/upgrade/check_fw', body: undefined, result: { verified: true } },
  'system.checkDashboard /api/system/upgrade/check_ui': { run: (c, o) => c.system.checkDashboard(o), path: '/api/system/upgrade/check_ui', body: undefined, result: { verified: true } },
  'system.installFirmware /api/system/upgrade/install_fw': { run: (c, o) => c.system.installFirmware(o), path: '/api/system/upgrade/install_fw', body: undefined, result: { acknowledged: true } },
  'system.activateDashboard /api/system/upgrade/install_ui': { run: (c, o) => c.system.activateDashboard(o), path: '/api/system/upgrade/install_ui', body: undefined, result: undefined },
  'system.rebootIntoUsbMode /api/system/upgrade/usbmode': { run: (c, o) => c.system.rebootIntoUsbMode(o), path: '/api/system/upgrade/usbmode', body: undefined, result: { acknowledged: true } },
  'system.recoverTls /api/system/config': { run: (c, o) => c.system.recoverTls(o), path: '/api/system/config', body: { tls: BUNDLE }, result: { rebootRequired: true } },
  'system.wipe /api/system/config': { run: (c, o) => c.system.wipe(o), path: '/api/system/config', body: { wipeout: true }, result: { acknowledged: true } },
  'system.bootstrapEpa /api/system/config': {
    run: (c, o) => c.system.bootstrapEpa({ att: { seed: new Uint8Array(32), epoch: 0 } }, o),
    path: '/api/system/config',
    body: { att: { seed: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=', epoch: 0 } },
    result: {},
  },
  'auth.changePassphrase /api/system/config': {
    run: (c, o) => c.auth.changePassphrase('another passphrase', o),
    path: '/api/system/config',
    body: 'rotation',
    result: undefined,
  },
  'system.reboot /api/system/reboot': { run: (c, o) => c.system.reboot(o), path: '/api/system/reboot', body: undefined, result: { acknowledged: true } },
  'system.shutdown /api/system/shutdown': { run: (c, o) => c.system.shutdown(o), path: '/api/system/shutdown', body: undefined, result: { acknowledged: true } },
  'system.defragCheck /api/system/defrag/check': { run: (c, o) => c.system.defragCheck(o), path: '/api/system/defrag/check', body: undefined, result: DEFRAG_REPORT },
  'system.defragStart /api/system/defrag/start': {
    run: (c, o) => c.system.defragStart(o),
    path: '/api/system/defrag/start',
    body: undefined,
    result: { started: true, acknowledged: true, report: DEFRAG_REPORT },
  },
  'keys.create /api/keymgmt/create': {
    run: (c, o) => c.keys.create({ label: 'k', type: 'AES256' }, o),
    path: '/api/keymgmt/create',
    body: { label: 'k', type: 'AES256' },
    result: KID,
  },
  'keys.get /api/keymgmt/get/{kid}': {
    run: (c, o) => c.keys.get(UPPER_KID, o),
    path: `/api/keymgmt/get/${KID}`,
    body: undefined,
    result: { updated: 5, pubkey: Uint8Array.from([1, 2, 3]) },
  },
  'keys.list /api/keymgmt/list': { run: (c, o) => c.keys.list(undefined, o), path: '/api/keymgmt/list', body: undefined, result: PAGE_RESULT },
  'keys.list /api/keymgmt/list/{offset}': { run: (c, o) => c.keys.list({ offset: 3 }, o), path: '/api/keymgmt/list/3', body: undefined, result: PAGE_RESULT },
  'keys.list /api/keymgmt/list/{offset}/{limit}': {
    run: (c, o) => c.keys.list({ offset: 3, count: 5 }, o),
    path: '/api/keymgmt/list/3/5',
    body: undefined,
    result: PAGE_RESULT,
  },
  'keys.list /api/keymgmt/list/{offset}/{limit}/pubkey': {
    run: (c, o) => c.keys.list({ offset: 3, withPubkey: true }, o),
    path: '/api/keymgmt/list/3/15/pubkey',
    body: undefined,
    result: PAGE_RESULT,
  },
  'keys.search /api/keymgmt/search': {
    run: (c, o) => c.keys.search({ descr: Uint8Array.from([1, 2, 3]), match: 'prefix' }, o),
    path: '/api/keymgmt/search',
    body: { descr: '^AQID' },
    result: PAGE_RESULT,
  },
  'keys.delete /api/keymgmt/delete/{kid}': { run: (c, o) => c.keys.delete(UPPER_KID, o), path: `/api/keymgmt/delete/${KID}`, body: undefined, result: undefined },
  'keys.update /api/keymgmt/update': {
    run: (c, o) => c.keys.update({ kid: UPPER_KID, label: 'k', descr: Uint8Array.from([1]) }, o),
    path: '/api/keymgmt/update',
    body: { kid: KID, label: 'k', descr: 'AQ==' },
    result: undefined,
  },
  'keys.import /api/keymgmt/import': {
    run: (c, o) => c.keys.import({ label: 'k', pubkey: ED_PUB, type: 'ED25519' }, o),
    path: '/api/keymgmt/import',
    body: { label: 'k', pubkey: 'AgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgI=', type: 'ED25519' },
    result: NEW_KID,
  },
  'keys.derive /api/keymgmt/derive': {
    run: (c, o) => c.keys.derive({ kid: UPPER_KID, label: 'k', type: 'AES256', peer: { pubkey: Uint8Array.from([2, 3]) } }, o),
    path: '/api/keymgmt/derive',
    body: { kid: KID, label: 'k', type: 'AES256', pubkey: 'AgM=' },
    result: NEW_KID,
  },
  'crypto.hmac /api/crypto/hmac/hash': {
    run: (c, o) => c.crypto.hmac({ kid: UPPER_KID, msg: Uint8Array.from([1]) }, o),
    path: '/api/crypto/hmac/hash',
    body: { kid: KID, msg: 'AQ==' },
    result: Uint8Array.from([5, 6]),
  },
  'crypto.wrap /api/crypto/cipher/wrap': {
    run: (c, o) => c.crypto.wrap({ kid: UPPER_KID, msg: new Uint8Array(16) }, o),
    path: '/api/crypto/cipher/wrap',
    body: { kid: KID, msg: 'AAAAAAAAAAAAAAAAAAAAAA==' },
    result: Uint8Array.from([7, 8, 9]),
  },
  'crypto.unwrap /api/crypto/cipher/unwrap': {
    run: (c, o) => c.crypto.unwrap({ kid: UPPER_KID, msg: new Uint8Array(24) }, o),
    path: '/api/crypto/cipher/unwrap',
    body: { kid: KID, msg: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' },
    result: Uint8Array.from([10, 11, 12]),
  },
  'crypto.hmacVerify /api/crypto/hmac/verify': {
    run: (c, o) => c.crypto.hmacVerify({ kid: UPPER_KID, msg: Uint8Array.from([1]), mac: Uint8Array.from([5, 6]) }, o),
    path: '/api/crypto/hmac/verify',
    body: { kid: KID, msg: 'AQ==', mac: 'BQY=' },
    result: true,
  },
  'crypto.sign /api/crypto/exdsa/sign': {
    run: (c, o) => c.crypto.sign({ kid: UPPER_KID, msg: Uint8Array.from([1]), alg: 'Ed25519' }, o),
    path: '/api/crypto/exdsa/sign',
    body: { kid: KID, msg: 'AQ==', alg: 'Ed25519' },
    result: Uint8Array.from([13, 14]),
  },
  'crypto.encrypt /api/crypto/cipher/encrypt': {
    run: (c, o) => c.crypto.encrypt({ kid: UPPER_KID, msg: Uint8Array.from([1]), alg: 'AES256-GCM' }, o),
    path: '/api/crypto/cipher/encrypt',
    body: { kid: KID, msg: 'AQ==', alg: 'AES256-GCM' },
    result: { ciphertext: Uint8Array.from([15]), iv: new Uint8Array(12).fill(1), tag: new Uint8Array(16).fill(1) },
  },
  'crypto.decrypt /api/crypto/cipher/decrypt': {
    run: (c, o) => c.crypto.decrypt({ kid: UPPER_KID, msg: Uint8Array.from([15]), alg: 'AES256-GCM', iv: new Uint8Array(12).fill(1), tag: new Uint8Array(16).fill(1) }, o),
    path: '/api/crypto/cipher/decrypt',
    body: { kid: KID, msg: 'Dw==', alg: 'AES256-GCM', iv: IV12, tag: IV16 },
    result: Uint8Array.from([16]),
  },
  'crypto.ecdh /api/crypto/ecdh': {
    run: (c, o) => c.crypto.ecdh({ kid: UPPER_KID, peer: { extKid: NEW_KID.toUpperCase() } }, o),
    path: '/api/crypto/ecdh',
    body: { kid: KID, ext_kid: NEW_KID },
    result: Uint8Array.from([17, 18]),
  },
  'crypto.ecdhHkdf /api/crypto/ecdh': {
    run: (c, o) => c.crypto.ecdhHkdf({ kid: UPPER_KID, peer: { extKid: NEW_KID.toUpperCase() }, alg: 'HKDF-SHA2-384', derivations: [{}, { length: 16 }] }, o),
    path: '/api/crypto/ecdh',
    body: { kid: KID, ext_kid: NEW_KID, alg: 'HKDF-SHA2-384', hkdf_args: [{}, { hkdf_len: 16 }] },
    result: [new Uint8Array(48).fill(1), new Uint8Array(16).fill(2)],
  },
  'crypto.random /api/crypto/random': { run: (c, o) => c.crypto.random(undefined, o), path: '/api/crypto/random', body: undefined, result: new Uint8Array(32).fill(0x2a) },
  'crypto.random /api/crypto/random/{n}': { run: (c, o) => c.crypto.random(8192, o), path: '/api/crypto/random/8192', body: undefined, result: new Uint8Array(8192).fill(0x2a) },
  'crypto.kdf /api/crypto/kdf': {
    run: (c, o) => c.crypto.kdf({ kid: UPPER_KID, alg: 'HKDF', length: 16 }, o),
    path: '/api/crypto/kdf',
    body: { kid: KID, alg: 'HKDF', len: 16 },
    result: new Uint8Array(16).fill(0x2b),
  },
  'crypto.otpGenerate /api/crypto/hmac/otp': {
    run: (c, o) => c.crypto.otpGenerate({ kid: UPPER_KID, mode: 'HOTP', counter: 7 }, o),
    path: '/api/crypto/hmac/otp',
    body: { kid: KID, mode: 'HOTP', counter: 7 },
    result: { code: '000000', step: 7 },
  },
  'crypto.otpVerify /api/crypto/hmac/otp': {
    run: (c, o) => c.crypto.otpVerify({ kid: UPPER_KID, mode: 'TOTP', time: 59, code: '287082' }, o),
    path: '/api/crypto/hmac/otp',
    body: { kid: KID, mode: 'TOTP', time: 59, code: '287082' },
    result: { verified: true, step: 1 },
  },
  'crypto.mlkemEncaps /api/crypto/pqc/mlkem/encaps': {
    run: (c, o) => c.crypto.mlkemEncaps({ kid: UPPER_KID }, o),
    path: '/api/crypto/pqc/mlkem/encaps',
    body: { kid: KID },
    result: { alg: 'MLKEM768', sharedSecret: SS, ciphertext: MLKEM768_CT },
  },
  'crypto.mlkemDecaps /api/crypto/pqc/mlkem/decaps': {
    run: (c, o) => c.crypto.mlkemDecaps({ kid: UPPER_KID, ct: new Uint8Array(768) }, o),
    path: '/api/crypto/pqc/mlkem/decaps',
    body: { kid: KID, ct: btoa(String.fromCharCode(...new Uint8Array(768))) },
    result: { alg: 'MLKEM512', sharedSecret: SS },
  },
  'crypto.xwingEncaps /api/crypto/pqc/xwing/encaps': {
    run: (c, o) => c.crypto.xwingEncaps({ kid: UPPER_KID, extKid: NEW_KID.toUpperCase() }, o),
    path: '/api/crypto/pqc/xwing/encaps',
    body: { kid: KID, ext_kid: NEW_KID },
    result: { alg: 'X-Wing', sharedSecret: SS, ciphertext: XWING_CT },
  },
  'crypto.xwingDecaps /api/crypto/pqc/xwing/decaps': {
    run: (c, o) => c.crypto.xwingDecaps({ kid: UPPER_KID, extKid: NEW_KID.toUpperCase(), ct: XWING_CT }, o),
    path: '/api/crypto/pqc/xwing/decaps',
    body: { kid: KID, ext_kid: NEW_KID, ct: b64Of(XWING_CT) },
    result: { alg: 'X-Wing', sharedSecret: SS },
  },
  'crypto.hpkeSeal /api/crypto/hpke/seal (kid)': {
    run: (c, o) => c.crypto.hpkeSeal({ kid: UPPER_KID, msg: Uint8Array.from([1, 2]) }, o),
    path: '/api/crypto/hpke/seal',
    body: { kid: KID, msg: 'AQI=' },
    result: { suite: HPKE_SUITE_X25519, enc: new Uint8Array(32).fill(0x2d), ciphertext: new Uint8Array(18).fill(0x2e) },
  },
  'crypto.hpkeSeal /api/crypto/hpke/seal (kid, ext_kid)': {
    run: (c, o) => c.crypto.hpkeSeal({ kid: UPPER_KID, extKid: NEW_KID.toUpperCase(), msg: Uint8Array.from([1]) }, o),
    path: '/api/crypto/hpke/seal',
    body: { kid: KID, ext_kid: NEW_KID, msg: 'AQ==' },
    result: { suite: HPKE_SUITE_XWING, enc: new Uint8Array(1120).fill(0x2d), ciphertext: new Uint8Array(17).fill(0x2e) },
  },
  'crypto.hpkeSeal /api/crypto/hpke/seal (pubkey)': {
    run: (c, o) => c.crypto.hpkeSeal({ pubkey: X25519_PUB, kem: 'DHKEM-X25519', msg: Uint8Array.from([1]) }, o),
    path: '/api/crypto/hpke/seal',
    body: { pubkey: b64Of(X25519_PUB), kem: 'DHKEM-X25519', msg: 'AQ==' },
    result: { suite: HPKE_SUITE_X25519, enc: new Uint8Array(32).fill(0x2d), ciphertext: new Uint8Array(17).fill(0x2e) },
  },
  'crypto.hpkeOpen /api/crypto/hpke/open (kid)': {
    run: (c, o) => c.crypto.hpkeOpen({ kid: UPPER_KID, enc: new Uint8Array(32), ct: new Uint8Array(18) }, o),
    path: '/api/crypto/hpke/open',
    body: { kid: KID, enc: b64Of(new Uint8Array(32)), ct: b64Of(new Uint8Array(18)) },
    result: { suite: HPKE_SUITE_X25519, plaintext: Uint8Array.from([0x2c, 0x2c]) },
  },
  'crypto.hpkeOpen /api/crypto/hpke/open (kid, ext_kid)': {
    run: (c, o) => c.crypto.hpkeOpen({ kid: UPPER_KID, extKid: NEW_KID.toUpperCase(), enc: new Uint8Array(1120), ct: new Uint8Array(17) }, o),
    path: '/api/crypto/hpke/open',
    body: { kid: KID, ext_kid: NEW_KID, enc: b64Of(new Uint8Array(1120)), ct: b64Of(new Uint8Array(17)) },
    result: { suite: HPKE_SUITE_XWING, plaintext: Uint8Array.from([0x2c]) },
  },
  'crypto.mldsaSign /api/crypto/pqc/mldsa/sign': {
    run: (c, o) => c.crypto.mldsaSign({ kid: UPPER_KID, msg: Uint8Array.from([1]) }, o),
    path: '/api/crypto/pqc/mldsa/sign',
    body: { kid: KID, msg: 'AQ==' },
    result: { alg: 'MLDSA65', signature: MLDSA65_SIGNATURE },
  },
  'crypto.mldsaVerify /api/crypto/pqc/mldsa/verify': {
    run: (c, o) => c.crypto.mldsaVerify({ kid: UPPER_KID, msg: Uint8Array.from([1]), sign: Uint8Array.from([21]) }, o),
    path: '/api/crypto/pqc/mldsa/verify',
    body: { kid: KID, msg: 'AQ==', sign: 'FQ==' },
    result: true,
  },
  'logger.key /api/logger/key': {
    run: (c, o) => c.logger.key(o),
    path: '/api/logger/key',
    body: undefined,
    result: { key: Uint8Array.from([1]), nonce: Uint8Array.from([2]), nonceSigned: Uint8Array.from([3]) },
  },
  'logger.keyChallenge /api/logger/key/{nonce}': {
    run: (c, o) => c.logger.keyChallenge(CHALLENGE, o),
    path: `/api/logger/key/${bytesToBase64Url(CHALLENGE)}`,
    body: undefined,
    result: { key: Uint8Array.from([1]), nonce: CHALLENGE, nonceSigned: Uint8Array.from([3]) },
  },
  'logger.list /api/logger/list': { run: (c, o) => c.logger.list(undefined, o), path: '/api/logger/list', body: undefined, result: LOG_LIST },
  'logger.list /api/logger/list/{offset}': { run: (c, o) => c.logger.list({ offset: 1 }, o), path: '/api/logger/list/1', body: undefined, result: LOG_LIST },
  'logger.list /api/logger/list/{offset}/{limit}': { run: (c, o) => c.logger.list({ offset: 1, limit: 1 }, o), path: '/api/logger/list/1/1', body: undefined, result: LOG_LIST },
  'logger.download /api/logger/{file}': {
    run: async (c, o) => {
      const file = await c.logger.download('0000A1B2', o);
      return { id: file.id, bytes: file.bytes, contentType: file.contentType, text: file.text() };
    },
    path: '/api/logger/0000a1b2',
    body: undefined,
    result: { id: '0000a1b2', bytes: new TextEncoder().encode('a|b\n'), contentType: 'text/plain', text: 'a|b\n' },
  },
  'storage.lock /api/storage/lock': { run: (c, o) => c.storage.lock(1, o), path: '/api/storage/lock', body: undefined, result: undefined },
  'storage.unlock /api/storage/unlock/ro': { run: (c, o) => c.storage.unlock(1, 'ro', o), path: '/api/storage/unlock/ro', body: undefined, result: undefined },
  'storage.unlock /api/storage/unlock/rw': { run: (c, o) => c.storage.unlock(1, 'rw', o), path: '/api/storage/unlock/rw', body: undefined, result: undefined },
  'storage.unlock /api/storage/unlock (ro)': { run: (c, o) => c.storage.unlock(1, 'ro', { plainPath: true, ...o }), path: '/api/storage/unlock', body: undefined, result: undefined },
  'storage.unlock /api/storage/unlock (rw)': { run: (c, o) => c.storage.unlock(1, 'rw', { plainPath: true, ...o }), path: '/api/storage/unlock', body: undefined, result: undefined },
  'crypto.verify /api/crypto/exdsa/verify': {
    run: (c, o) => c.crypto.verify({ kid: UPPER_KID, msg: Uint8Array.from([1]), sign: Uint8Array.from([13, 14]), alg: 'Ed25519' }, o),
    path: '/api/crypto/exdsa/verify',
    body: { kid: KID, msg: 'AQ==', alg: 'Ed25519', sign: 'DQ4=' },
    result: true,
  },
};

// Token scope per operation, as listed in ARCHITECTURE.md §6 ("Protocol bindings" table).
const ARCHITECTURE_SCOPES: Record<string, string | readonly string[] | null> = {
  'auth.challenge': null,
  'auth.login': null,
  'auth.requestApproval': null,
  'auth.redeemApproval': null,
  'auth.initChallenge': null,
  'auth.provision': null,
  'auth.pairingRequest': 'auth:ext:pair',
  'auth.pairingReply': 'auth:ext:pair',
  'auth.identityProof': 'auth:ext:pair',
  'system.status': null,
  'system.version': null,
  'system.getCheckin': null,
  'system.postCheckin': null,
  'system.config': 'system:config',
  'system.updateConfig': 'system:config',
  'system.generateCsr': 'system:config',
  'system.importTls': 'system:config',
  'system.selftest': 'system:config',
  // Any valid token (REQ-AUTH-030): with an empty cache the session logs in for keymgmt:list.
  'system.attestation': 'keymgmt:list',
  // Without kid any valid token; the kid form needs keymgmt:use:<kid> (SCOPES_BY_KEY, OAS 2707-2714).
  'system.attestationToken': 'keymgmt:list',
  'system.writeAttestationCertificate': null,
  'system.uploadFirmware': 'system:upgrade',
  'system.uploadDashboard': 'system:upgrade',
  'system.checkFirmware': 'system:upgrade',
  'system.checkDashboard': 'system:upgrade',
  'system.installFirmware': 'system:upgrade',
  'system.activateDashboard': 'system:upgrade',
  'system.rebootIntoUsbMode': 'system:upgrade',
  'system.recoverTls': 'system:config',
  'system.wipe': 'system:config',
  'system.bootstrapEpa': null,
  'auth.changePassphrase': 'system:config',
  'system.reboot': 'system:config',
  'system.shutdown': 'system:shutdown',
  'system.defragCheck': 'system:config',
  'system.defragStart': 'system:config',
  'keys.create': 'keymgmt:gen',
  'keys.get': `keymgmt:use:${KID}`,
  'keys.search': 'keymgmt:search',
  'keys.list': 'keymgmt:list',
  'keys.delete': 'keymgmt:del',
  'keys.update': 'keymgmt:upd',
  'keys.import': 'keymgmt:imp',
  'keys.derive': 'keymgmt:gen',
  'crypto.hmac': `keymgmt:use:${KID}`,
  'crypto.wrap': `keymgmt:use:${KID}`,
  'crypto.unwrap': `keymgmt:use:${KID}`,
  'crypto.hmacVerify': `keymgmt:use:${KID}`,
  'crypto.sign': `keymgmt:use:${KID}`,
  'crypto.verify': `keymgmt:use:${KID}`,
  'crypto.encrypt': `keymgmt:use:${KID}`,
  'crypto.decrypt': `keymgmt:use:${KID}`,
  'crypto.ecdh': `keymgmt:use:${KID}`,
  'crypto.ecdhHkdf': `keymgmt:use:${KID}`,
  'crypto.mlkemEncaps': `keymgmt:use:${KID}`,
  'crypto.mlkemDecaps': `keymgmt:use:${KID}`,
  // One token holding both key scopes, kid first (OAS 7197-7199, 7275-7276).
  'crypto.xwingEncaps': [`keymgmt:use:${KID}`, `keymgmt:use:${NEW_KID}`],
  'crypto.xwingDecaps': [`keymgmt:use:${KID}`, `keymgmt:use:${NEW_KID}`],
  'crypto.mldsaSign': `keymgmt:use:${KID}`,
  'crypto.mldsaVerify': `keymgmt:use:${KID}`,
  // HPKE: per recipient form (SCOPES_BY_KEY); a kid recipient as listed here (OAS 7376-7386, 7507-7508).
  'crypto.hpkeSeal': `keymgmt:use:${KID}`,
  'crypto.hpkeOpen': `keymgmt:use:${KID}`,
  // Any valid token (REQ-AUTH-030): with an empty cache the session logs in for keymgmt:list.
  'crypto.random': 'keymgmt:list',
  'crypto.kdf': `keymgmt:use:${KID}`,
  'crypto.otpGenerate': `keymgmt:use:${KID}`,
  'crypto.otpVerify': `keymgmt:use:${KID}`,
  'logger.key': 'logger:get',
  'logger.keyChallenge': 'logger:get',
  'logger.list': 'logger:get',
  'logger.download': 'logger:get',
  'storage.lock': 'storage:disk1',
  'storage.unlock': 'storage:disk1',
};

// Operations the reference marks as unauthenticated on a factory-fresh device
// and authenticated afterwards (REQ-SYS-017): config write, attestation,
// self-test, reboot, USB mode, and firmware and dashboard upload, check and
// install. Shutdown always needs a token. Grows as the M3 steps land.
const FRESH_DEVICE_OPERATIONS = new Set([
  'system.updateConfig',
  'system.generateCsr',
  'system.importTls',
  'system.recoverTls',
  'system.selftest',
  'system.attestation',
  'system.attestationToken',
  'system.uploadFirmware',
  'system.uploadDashboard',
  'system.checkFirmware',
  'system.checkDashboard',
  'system.installFirmware',
  'system.activateDashboard',
  'system.rebootIntoUsbMode',
  'system.reboot',
  'crypto.random',
]);

// The request variants of a fresh-device operation that need a token even on a fresh device: the
// attestation token with a kid answers 403 there (OAS 2709-2710).
const NOT_FRESH_VARIANTS = new Set(['system.attestationToken /api/system/config/attestation (kid)']);

// Scopes of the descriptions whose scope differs from their operation's entry above: a path variant
// (the read-write unlock) or a request variant (the HPKE recipient forms, OAS 7374-7386, 7507-7508).
const SCOPES_BY_KEY: Record<string, string | readonly string[]> = {
  'storage.unlock /api/storage/unlock/rw': 'storage:disk1:rw',
  'storage.unlock /api/storage/unlock (rw)': 'storage:disk1:rw',
  'crypto.hpkeSeal /api/crypto/hpke/seal (kid, ext_kid)': [`keymgmt:use:${KID}`, `keymgmt:use:${NEW_KID}`],
  'crypto.hpkeSeal /api/crypto/hpke/seal (pubkey)': 'keymgmt:list',
  'crypto.hpkeOpen /api/crypto/hpke/open (kid, ext_kid)': [`keymgmt:use:${KID}`, `keymgmt:use:${NEW_KID}`],
  'system.attestationToken /api/system/config/attestation (kid)': `keymgmt:use:${KID}`,
};

// Descriptions that take any valid token and no particular scope (REQ-AUTH-030, OAS 252-257).
const ANY_TOKEN_OPERATIONS = new Set([
  'crypto.random /api/crypto/random',
  'crypto.random /api/crypto/random/{n}',
  'crypto.hpkeSeal /api/crypto/hpke/seal (pubkey)',
  'system.attestation /api/system/config/attestation',
  'system.attestation /api/system/config/attestation/{nonce}',
  'system.attestationToken /api/system/config/attestation (device)',
]);

// Operations after which the device closes the connection and restarts
// (REQ-API-013): firmware install, reboot, shutdown, wipe, USB mode, and the
// key-storage reclaim start (its 202; its 200 does not restart).
const RESTART_OPERATIONS = new Set(['system.wipe', 'system.installFirmware', 'system.rebootIntoUsbMode', 'system.reboot', 'system.shutdown', 'system.defragStart']);
/** What a restart operation resolves with when the connection drops after the request: the reclaim start also says it counts as started. */
const DROPPED: Record<string, unknown> = { 'system.defragStart': { started: true, acknowledged: false } };

// A request variant (the HPKE recipient forms) is part of the key: one route, one public method, several scopes.
const operations = ALL_OPERATIONS.map((spec) => ({ spec, key: `${spec.name} ${spec.path}${spec.variant === undefined ? '' : ` (${spec.variant})`}` }));
const isLoginStep = (name: string): boolean => name === 'auth.challenge' || name === 'auth.login';

/** The request of the operation under test. */
function requestOf(fake: FakeFetch, method: string, path: string, name: string): RecordedRequest {
  const matching = fake.requests.filter((r) => r.method === method && r.path === path);
  expect(matching.length, `${name}: a ${method} ${path} request`).toBeGreaterThan(0);
  return matching.at(-1) as RecordedRequest;
}

describe('every operation', () => {
  // verifies: REQ-TEST-001
  it('has an entry in the conformance table', () => {
    expect(operations.map((o) => o.key).filter((key) => !(key in samples))).toEqual([]);
    expect(Object.keys(samples).filter((key) => !operations.some((o) => o.key === key))).toEqual([]);
  });

  // verifies: REQ-TEST-001, REQ-NET-009
  it.each(operations)('$key: method, path, headers, body and response mapping', async ({ spec, key }) => {
    const sample = samples[key] as Sample;
    const fake = device();
    const result = await sample.run(conformanceClient(fake));
    const request = requestOf(fake, spec.method, sample.path, spec.name);

    expect(request.url.href).toBe(`https://my.ence.do${sample.path}`);
    const names = Object.keys(request.headers).sort();
    for (const name of names) expect(ALLOWED_HEADERS, `${key}: header ${name}`).toContain(name);
    expect(names.includes('content-type'), `${key}: Content-Type only with a body`).toBe(request.body !== undefined);
    expect(names.includes('authorization'), `${key}: Authorization only with a scope`).toBe(spec.scope !== null);
    const raw = (sample.body as { raw?: Uint8Array } | undefined)?.raw;
    expect(names.includes('content-disposition'), `${key}: Content-Disposition only on uploads`).toBe(raw instanceof Uint8Array);
    // Without a requestId no request of the call carries X-Request-ID (REQ-NET-014).
    for (const sent of fake.requests) expect(sent.headers['x-request-id'], `${key}: ${sent.method} ${sent.path}`).toBeUndefined();
    if (sample.body === 'proof') expect(Object.keys(request.json() as object)).toEqual(['auth']);
    else if (sample.body === 'init') expect(Object.keys(request.json() as object)).toEqual(['init']);
    else if (sample.body === 'rotation') expect(Object.keys(request.json() as object)).toEqual(['userkey', 'userkey_hmac', 'userkey_nonce']);
    else if (raw instanceof Uint8Array) {
      expect(request.body).toEqual(raw);
      expect(request.headers['content-type']).toBe('application/octet-stream');
      expect(request.headers['content-disposition']).toMatch(/^attachment; filename="[a-z.]+"$/);
    } else expect(request.json()).toEqual(sample.body);
    if (!isLoginStep(spec.name)) expect(result).toEqual(sample.result);
  });
});

describe('request ID', () => {
  // verifies: REQ-NET-014, REQ-NET-009
  it.each(operations)('$key: X-Request-ID on the operation request, never on a login', async ({ spec, key }) => {
    const sample = samples[key] as Sample;
    const fake = device();
    await sample.run(conformanceClient(fake), { requestId: REQUEST_ID });
    // For the login steps the operation is the key list that needed the login; the login itself carries none.
    const request = isLoginStep(spec.name) ? requestOf(fake, 'GET', '/api/keymgmt/list', spec.name) : requestOf(fake, spec.method, sample.path, spec.name);
    expect(request.headers['x-request-id'], key).toBe(REQUEST_ID);
    for (const sent of fake.requests) {
      expect(Object.keys(sent.headers).filter((name) => !ALLOWED_HEADERS.includes(name)), `${key}: ${sent.path}`).toEqual([]);
      // A login (challenge and proof) may serve several calls: it never carries the ID. Any other request of the call carries this one or none.
      if (sent.path === '/api/auth/token') expect(sent.headers['x-request-id'], `${key}: login ${sent.method}`).toBeUndefined();
      else expect([undefined, REQUEST_ID], `${key}: ${sent.method} ${sent.path}`).toContain(sent.headers['x-request-id']);
    }
  });

  // verifies: REQ-NET-014
  it.each(operations.filter((o) => !isLoginStep(o.spec.name)))('$key: an invalid request ID is refused before any request', async ({ key }) => {
    const fake = device();
    const error = await (samples[key] as Sample).run(conformanceClient(fake), { requestId: 'has space' }).then(() => undefined, (e: unknown) => e);
    expect(error, key).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe('requestId');
    expect(fake.requests, key).toHaveLength(0);
  });
});

describe('scopes', () => {
  // verifies: REQ-AUTH-005
  it.each(operations.filter((o) => o.spec.scope !== null))('$key requests the scope listed in ARCHITECTURE.md §6', async ({ spec, key }) => {
    const fake = device();
    await (samples[key] as Sample).run(conformanceClient(fake));
    const expected = SCOPES_BY_KEY[key] ?? ARCHITECTURE_SCOPES[spec.name];
    expect(loginScopes(fake)).toEqual([expected]);
    const request = requestOf(fake, spec.method, (samples[key] as Sample).path, spec.name);
    expect(claimsOf((request.headers['authorization'] as string).replace('Bearer ', ''))['scope']).toEqual(expected);
  });

  // verifies: REQ-AUTH-030
  it('declares "any token" for exactly the operations that take any valid token', () => {
    for (const { spec, key } of operations) expect(spec.scope === 'any', key).toBe(ANY_TOKEN_OPERATIONS.has(key));
  });

  // verifies: REQ-AUTH-005
  it('declares no scope for the operations ARCHITECTURE.md §6 lists as needing none', () => {
    for (const { spec } of operations) {
      const expected = ARCHITECTURE_SCOPES[spec.name];
      expect(spec.scope === null, spec.name).toBe(expected === null);
    }
  });
});

describe('public operations with tokens cached', () => {
  // verifies: REQ-AUTH-012
  it.each(operations.filter((o) => o.spec.scope === null))('$key carries no Authorization header', async ({ spec, key }) => {
    const fake = device();
    const client = conformanceClient(fake);
    await client.keys.list();
    await client.crypto.hmac({ kid: KID, msg: Uint8Array.from([1]) });
    const before = fake.requests.length;
    // For the login steps, a call needing a new scope makes the client log in again.
    await (isLoginStep(spec.name) ? client.keys.search({ descr: Uint8Array.from([1]) }) : (samples[key] as Sample).run(client));
    const requests = fake.requests.slice(before).filter((r) => r.method === spec.method && r.path === (samples[key] as Sample).path);
    expect(requests.length, key).toBeGreaterThan(0);
    for (const request of requests) expect(request.headers['authorization'], key).toBeUndefined();
  });
});

describe('factory-fresh device', () => {
  // verifies: REQ-SYS-017
  it('flags exactly the operations the reference lists as unauthenticated on a fresh device', () => {
    for (const { spec, key } of operations) expect(spec.freshDevice === true, key).toBe(FRESH_DEVICE_OPERATIONS.has(spec.name) && !NOT_FRESH_VARIANTS.has(key));
  });

  // verifies: REQ-SYS-017
  it.each(operations.filter((o) => o.spec.freshDevice))('$key goes without a token and without a login when the device is not initialised', async ({ spec, key }) => {
    // Two status reads: an operation made of two fresh-optional calls (TLS recovery) probes twice, and the TLS
    // import reads the status itself before its probe. The status is a PPA's (`storage`): on a device that is not
    // initialised the TLS import takes only the PPA bootstrap bundle (OAS 2178-2189).
    const fresh = { body: { ...STATUS, storage: ['1000:rw', '0:-'], inited: false } };
    const fake = device().on('GET', '/api/system/status', fresh, fresh);
    const client = conformanceClient(fake);
    await (spec.name === 'system.importTls' ? client.system.importTls({ emp: Uint8Array.from([4]), key: TLS_KEY, crt: Uint8Array.from([1]) }) : (samples[key] as Sample).run(client));
    expect(loginScopes(fake)).toEqual([]);
    const request = requestOf(fake, spec.method, (samples[key] as Sample).path, spec.name);
    expect(request.headers['authorization']).toBeUndefined();
  });
});

describe('restart operations', () => {
  // verifies: REQ-API-013
  it('flags exactly the operations after which the device restarts', () => {
    for (const { spec } of operations) expect(spec.restarts === true, spec.name).toBe(RESTART_OPERATIONS.has(spec.name));
  });

  // verifies: REQ-API-013
  it.each(operations.filter((o) => o.spec.restarts))('$key resolves when the connection drops after the request, and empties the token cache', async ({ spec, key }) => {
    const fake = device().on(spec.method, (samples[key] as Sample).path, new Error('socket hang up'));
    const client = conformanceClient(fake);
    await client.keys.list();
    expect(await (samples[key] as Sample).run(client)).toEqual(DROPPED[spec.name] ?? { acknowledged: false });
    if (spec.name === 'system.wipe') {
      // The wipe also discards the credential: nothing can log in afterwards.
      await expect(client.keys.list()).rejects.toThrow(HemUnauthenticatedError);
      expect(loginScopes(fake)).toEqual(['keymgmt:list', spec.scope]);
    } else {
      await client.keys.list();
      expect(loginScopes(fake)).toEqual(['keymgmt:list', spec.scope, 'keymgmt:list']);
    }
  });
});

// The operations whose result is the device's `verified` verdict (REQ-OPS-004).
const VERIFY_OPERATIONS = new Set(['crypto.hmacVerify', 'crypto.verify', 'crypto.mldsaVerify', 'crypto.otpVerify']);
/** The verdict of a verify call: a boolean, or the `verified` of OTP verify's `{ verified, step? }`. */
const verdictOf = (result: unknown): unknown => (typeof result === 'object' && result !== null ? (result as { verified: unknown }).verified : result);

describe('verify operations', () => {
  // verifies: REQ-OPS-004
  it('require the verified field and none declares an empty response', () => {
    for (const { spec } of operations) {
      if (spec.path.endsWith('/verify')) expect(VERIFY_OPERATIONS.has(spec.name), spec.name).toBe(true);
      if (!VERIFY_OPERATIONS.has(spec.name)) continue;
      expect(spec.required, spec.name).toContain('verified');
      expect(spec.emptyResponse, spec.name).toBeUndefined();
    }
    expect(operations.filter((o) => VERIFY_OPERATIONS.has(o.spec.name))).toHaveLength(VERIFY_OPERATIONS.size);
  });

  // verifies: REQ-OPS-004
  it.each(operations.filter((o) => VERIFY_OPERATIONS.has(o.spec.name)))('$key: verified false gives false, an empty 200 raises', async ({ spec, key }) => {
    const sample = samples[key] as Sample;
    const no = device().on(spec.method, sample.path, { body: { verified: false } });
    expect(verdictOf(await sample.run(conformanceClient(no)))).toBe(false);
    const empty = device().on(spec.method, sample.path, { status: 200 });
    await expect(sample.run(conformanceClient(empty))).rejects.toThrow(HemProtocolError);
  });
});

// The one system description that is TLS-only: the attestation token with a kid (OAS 292-294).
const TLS_ONLY_SYSTEM_VARIANTS = new Set(['system.attestationToken /api/system/config/attestation (kid)']);

describe('plain HTTP', () => {
  // verifies: REQ-NET-003
  it('marks every key-management and crypto operation and the key attestation TLS-only, and no other', () => {
    for (const { spec, key } of operations) expect(spec.tlsOnly, key).toBe(spec.group === 'keymgmt' || spec.group === 'crypto' || TLS_ONLY_SYSTEM_VARIANTS.has(key));
  });

  // verifies: REQ-NET-003
  it.each(operations.filter((o) => !isLoginStep(o.spec.name)))('$key on an http: client', async ({ spec, key }) => {
    const fake = device();
    const client = conformanceClient(fake, { url: 'http://192.168.7.1' });
    const outcome = await (samples[key] as Sample).run(client).then(
      () => 'sent',
      (error: unknown) => error,
    );
    if (spec.tlsOnly) {
      expect(outcome, key).toBeInstanceOf(HemTlsRequiredError);
      expect(fake.requests, key).toHaveLength(0);
    } else {
      expect(outcome, key).toBe('sent');
      expect(fake.requests.every((r) => r.url.protocol === 'http:')).toBe(true);
    }
  });
});

// Request-body fields that carry base64 (strict on firmware 1.3.1, OAS 362-366), and the
// fields that carry text or an opaque token. Every string field a binding sends must be in
// one of the two lists, so a new field has to be classified here.
const BASE64_FIELDS = new Set(['nonce', 'verifier_eph_pub', 'ciphertext', 'msg', 'descr', 'pubkey', 'ctx', 'hkdf_ctx', 'hkdf_salt', 'salt', 'info', 'aad', 'iv', 'tag', 'mac', 'sign', 'epk', 'pid', 'ct', 'enc', 'crt', 'emp', 'userkey', 'userkey_hmac', 'userkey_nonce', 'seed', 'pkey']);
const TEXT_FIELDS = new Set(['aud', 'kid', 'ext_kid', 'label', 'type', 'mode', 'alg', 'kem', 'kdf', 'aead', 'code', 'scope', 'auth', 'init', 'authreply', 'reply', 'origin', 'user', 'email', 'genuine', 'hostname']);
/** Fields made of `.`-separated base64 segments, each strict: the TLS bundle's `"<IV>.<ciphertext>"` (OAS 10440-10447). */
const DOTTED_BASE64_FIELDS = new Set(['key']);
/** A canonical TLS bundle key: base64 of a 16-byte IV, `.`, base64 of a 64-byte ciphertext — 113 characters. */
const TLS_KEY = `${'A'.repeat(21)}Q==.${'B'.repeat(84)}BA==`;
/** Fields whose name is reused for text by one endpoint. */
const TEXT_BY_PATH: Record<string, readonly string[]> = { '/api/auth/ext/request': ['ctx', 'note'] };
/** Values relayed unchanged from the Encedo backend (REQ-API-018): the check-in reply and the TLS-recovery bundle. */
const RELAYED = new Set(['system.postCheckin /api/system/checkin', 'system.recoverTls /api/system/config']);

/** Extra calls that put the optional base64 fields into the bodies. */
const OPTIONAL_FIELD_RUNS: ((client: HemClient) => Promise<unknown>)[] = [
  (c) => c.keys.create({ label: 'k', type: 'AES256', descr: Uint8Array.from([1, 2, 3, 4, 5]) }),
  (c) => c.keys.import({ label: 'k', pubkey: ED_PUB, type: 'ED25519', descr: Uint8Array.from([0xfb, 0xff]) }),
  (c) => c.keys.search({ descr: Uint8Array.from([0xfb]), match: 'suffix' }),
  (c) => c.crypto.encrypt({ kid: KID, msg: Uint8Array.from([0xff]), alg: 'AES256-GCM', aad: Uint8Array.from([0xfe]), peer: { pubkey: Uint8Array.from([0xfb, 0xef]) }, hkdfCtx: Uint8Array.from([0xff]), hkdfSalt: Uint8Array.from([0xfb]) }),
  (c) => c.crypto.ecdhHkdf({ kid: KID, peer: { pubkey: Uint8Array.from([0xfb, 0xef]) }, alg: 'HKDF-SHA2-256', derivations: [{ salt: Uint8Array.from([0xfb]), info: Uint8Array.from([0xff]), length: 16 }] }),
  (c) => c.crypto.kdf({ kid: KID, alg: 'HKDF', length: 32, salt: Uint8Array.from([0xfb, 0xff]), info: Uint8Array.from([0xff, 0xfe]) }),
  (c) => c.crypto.sign({ kid: KID, msg: Uint8Array.from([1, 2]), alg: 'Ed448', ctx: Uint8Array.from([0xff, 0xfe]) }),
  (c) => c.crypto.mldsaSign({ kid: KID, msg: Uint8Array.from([1]), ctx: Uint8Array.from([3]) }),
  (c) => c.crypto.mldsaSign({ kid: KID, msg: new Uint8Array(32).fill(0xfb), ctx: Uint8Array.from([0xff]), mode: 'HashML-DSA-SHA256' }),
  (c) => c.crypto.wrap({ kid: KID, msg: new Uint8Array(16).fill(0xff), iv: new Uint8Array(8).fill(0xfb) }),
  (c) => c.crypto.hpkeSeal({ pubkey: new Uint8Array(32).fill(0xfb), kem: 'DHKEM-X25519', kdf: 'HKDF-SHA512', aead: 'CHACHA20-POLY1305', info: Uint8Array.from([0xff]), aad: Uint8Array.from([0xfb, 0xfe]), msg: Uint8Array.from([0xff]) }),
  (c) => c.crypto.hpkeOpen({ kid: KID, aead: 'AES256-GCM', info: Uint8Array.from([0xfb]), aad: Uint8Array.from([0xff]), enc: new Uint8Array(32).fill(0xfb), ct: new Uint8Array(17).fill(0xff) }),
  (c) => c.system.importTls({ emp: Uint8Array.from([1]), key: TLS_KEY, crt: Uint8Array.from([0xfb]) }),
  (c) => c.system.bootstrapEpa({ tls: { hostname: 'epa.example', pkey: Uint8Array.from([0xfb, 0xff]), crt: Uint8Array.from([0xfe]) }, att: { seed: new Uint8Array(32).fill(0xfb), epoch: 1, crt: Uint8Array.from([0xff]) } }),
  (c) => c.auth.requestApproval({ epk: EPK, scope: 'keymgmt:list', ctx: 'c', note: 'n' }),
  (c) => c.system.attestationToken({ nonce: new Uint8Array(64).fill(0xff), aud: 'a', kid: KID, pop: { verifierEphPub: Uint8Array.from([2, ...new Uint8Array(32).fill(0xfb)]) } }),
  (c) => c.system.attestationToken({ nonce: ATT_NONCE, aud: 'a', kid: KID, pop: { ciphertext: new Uint8Array(1088).fill(0xfb) } }),
  (c) => c.system.attestationToken({ nonce: ATT_NONCE, aud: 'a', kid: KID, pop: { enc: new Uint8Array(65).fill(0xff) } }),
];

/** Every string field of a JSON body, with its name, recursing into objects. */
function stringFields(value: unknown, out: [string, string][] = []): [string, string][] {
  if (typeof value !== 'object' || value === null) return out;
  for (const [name, field] of Object.entries(value)) {
    if (typeof field === 'string') out.push([name, field]);
    else stringFields(field, out);
  }
  return out;
}

/** The base64 fields of the recorded JSON bodies that the strict decoder refuses, and the unclassified fields. */
function base64Problems(fake: FakeFetch): string[] {
  const problems: string[] = [];
  for (const request of fake.requests) {
    if (request.body === undefined || request.headers['content-type'] !== 'application/json') continue;
    for (const [name, text] of stringFields(request.json())) {
      if (TEXT_BY_PATH[request.path]?.includes(name)) continue;
      if (BASE64_FIELDS.has(name)) {
        const encoded = request.path === '/api/keymgmt/search' && name === 'descr' ? text.replace(/^\^|\$$/g, '') : text;
        if (strictBase64ToBytes(encoded) === undefined) problems.push(`${request.path} ${name}: not strict base64`);
      } else if (DOTTED_BASE64_FIELDS.has(name)) {
        if (text.split('.').some((segment) => strictBase64ToBytes(segment) === undefined)) problems.push(`${request.path} ${name}: a segment is not strict base64`);
      } else if (!TEXT_FIELDS.has(name)) problems.push(`${request.path} ${name}: field not classified`);
    }
  }
  return problems;
}

describe('base64 in request bodies', () => {
  // verifies: REQ-API-018
  it.each(operations.filter((o) => !RELAYED.has(o.key)))('$key sends only strict base64', async ({ key }) => {
    const fake = device();
    await (samples[key] as Sample).run(conformanceClient(fake));
    expect(base64Problems(fake)).toEqual([]);
  });

  // verifies: REQ-API-018
  it('the optional base64 fields are strict base64 too', async () => {
    const fake = device();
    const client = conformanceClient(fake);
    for (const run of OPTIONAL_FIELD_RUNS) await run(client);
    expect(base64Problems(fake)).toEqual([]);
    const sent = new Set(fake.requests.flatMap((r) => (r.body !== undefined && r.headers['content-type'] === 'application/json' ? stringFields(r.json()).map(([name]) => name) : [])));
    for (const name of ['descr', 'aad', 'ctx', 'hkdf_ctx', 'hkdf_salt', 'salt', 'info', 'iv', 'emp', 'key', 'crt', 'pubkey', 'msg', 'epk', 'enc', 'kdf', 'aead', 'seed', 'pkey', 'hostname', 'nonce', 'aud', 'verifier_eph_pub', 'ciphertext']) expect(sent, name).toContain(name);
  });

  // verifies: REQ-API-018
  it('a relay epk in a non-canonical form never reaches the device', async () => {
    for (const epk of [EPK.slice(0, -1), `${EPK.slice(0, -2)}F=`, EPK_SPECIAL.replace(/\+/g, '-').replace(/\//g, '_'), ` ${EPK.slice(1)}`]) {
      const fake = device();
      const error = await conformanceClient(fake).auth.requestApproval({ epk, scope: 'keymgmt:list' }).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(HemValidationError);
      expect((error as HemValidationError).parameter).toBe('epk');
      expect(fake.requests).toHaveLength(0);
    }
  });
});

interface Limit {
  name: string;
  /** The parameter named by the validation error. */
  parameter: string;
  /** A call with the boundary value: it is sent. */
  atLimit: (client: HemClient) => Promise<unknown>;
  /** A call with the first value past the boundary: refused before anything is sent. */
  pastLimit: (client: HemClient) => Promise<unknown>;
}

const bytes = (n: number): Uint8Array => new Uint8Array(n);
const chars = (n: number): string => 'x'.repeat(n);

// Every documented hard limit (ARCHITECTURE.md §2 and the reference), each with
// its boundary value and the first value past it. The 7300-byte body limit is
// reached through ML-DSA verify (M2) and is also covered in
// tests/unit/binding-core.test.ts with a synthetic operation.
/** Eight distinct valid scope values with one storage value: the largest set (OAS 265-268). */
const EIGHT_SCOPES = ['keymgmt:list', 'keymgmt:search', 'keymgmt:gen', 'keymgmt:del', 'system:config', 'logger:get', `keymgmt:use:${KID}`, 'storage:disk0'];

const LIMITS: Limit[] = [
  { name: 'kid: 32 hex characters, not 33', parameter: 'kid', atLimit: (c) => c.keys.get(KID), pastLimit: (c) => c.keys.get(`${KID}0`) },
  { name: 'kid: 32 hex characters, not 31', parameter: 'kid', atLimit: (c) => c.keys.get(UPPER_KID), pastLimit: (c) => c.keys.get(KID.slice(1)) },
  { name: 'kid: hex only', parameter: 'kid', atLimit: (c) => c.crypto.hmac({ kid: KID, msg: bytes(1) }), pastLimit: (c) => c.crypto.hmac({ kid: `g${KID.slice(1)}`, msg: bytes(1) }) },
  { name: 'delete kid: 32 hex characters, not 33', parameter: 'kid', atLimit: (c) => c.keys.delete(KID), pastLimit: (c) => c.keys.delete(`${KID}0`) },
  { name: 'label: 1 character, not 0', parameter: 'label', atLimit: (c) => c.keys.create({ label: 'k', type: 'AES256' }), pastLimit: (c) => c.keys.create({ label: '', type: 'AES256' }) },
  { name: 'label: 64 characters, not 65', parameter: 'label', atLimit: (c) => c.keys.create({ label: chars(64), type: 'AES256' }), pastLimit: (c) => c.keys.create({ label: chars(65), type: 'AES256' }) },
  { name: 'label: printable ASCII only', parameter: 'label', atLimit: (c) => c.keys.create({ label: ' ~', type: 'AES256' }), pastLimit: (c) => c.keys.create({ label: 'k\u0007', type: 'AES256' }) },
  { name: 'descr on create: 128 bytes, not 129', parameter: 'descr', atLimit: (c) => c.keys.create({ label: 'k', type: 'AES256', descr: bytes(128) }), pastLimit: (c) => c.keys.create({ label: 'k', type: 'AES256', descr: bytes(129) }) },
  { name: 'descr on create: 1 byte, not 0', parameter: 'descr', atLimit: (c) => c.keys.create({ label: 'k', type: 'AES256', descr: bytes(1) }), pastLimit: (c) => c.keys.create({ label: 'k', type: 'AES256', descr: bytes(0) }) },
  { name: 'descr on update: 128 bytes, not 129', parameter: 'descr', atLimit: (c) => c.keys.update({ kid: KID, label: 'k', descr: bytes(128) }), pastLimit: (c) => c.keys.update({ kid: KID, label: 'k', descr: bytes(129) }) },
  { name: 'label on update: 64 characters, not 65', parameter: 'label', atLimit: (c) => c.keys.update({ kid: KID, label: chars(64), descr: bytes(0) }), pastLimit: (c) => c.keys.update({ kid: KID, label: chars(65), descr: bytes(0) }) },
  { name: 'import pubkey: 32 bytes for ED25519, not 33', parameter: 'pubkey', atLimit: (c) => c.keys.import({ label: 'k', pubkey: bytes(32), type: 'ED25519' }), pastLimit: (c) => c.keys.import({ label: 'k', pubkey: bytes(33), type: 'ED25519' }) },
  { name: 'import pubkey: 32 bytes for ED25519, not 31', parameter: 'pubkey', atLimit: (c) => c.keys.import({ label: 'k', pubkey: bytes(32), type: 'ED25519' }), pastLimit: (c) => c.keys.import({ label: 'k', pubkey: bytes(31), type: 'ED25519' }) },
  { name: 'import pubkey: 2592 bytes for MLDSA87, not 2593', parameter: 'pubkey', atLimit: (c) => c.keys.import({ label: 'k', pubkey: bytes(2592), type: 'MLDSA87' }), pastLimit: (c) => c.keys.import({ label: 'k', pubkey: bytes(2593), type: 'MLDSA87' }) },
  { name: 'import descr: 128 bytes, not 129', parameter: 'descr', atLimit: (c) => c.keys.import({ label: 'k', pubkey: bytes(32), type: 'ED25519', descr: bytes(128) }), pastLimit: (c) => c.keys.import({ label: 'k', pubkey: bytes(32), type: 'ED25519', descr: bytes(129) }) },
  { name: 'import descr: 1 byte, not 0', parameter: 'descr', atLimit: (c) => c.keys.import({ label: 'k', pubkey: bytes(32), type: 'ED25519', descr: bytes(1) }), pastLimit: (c) => c.keys.import({ label: 'k', pubkey: bytes(32), type: 'ED25519', descr: bytes(0) }) },
  { name: 'list offset: 999999999, not 1000000000', parameter: 'offset', atLimit: (c) => c.keys.list({ offset: 999_999_999 }), pastLimit: (c) => c.keys.list({ offset: 1_000_000_000 }) },
  { name: 'search offset: 65535, not 65536', parameter: 'offset', atLimit: (c) => c.keys.search({ descr: bytes(1), offset: 65_535 }), pastLimit: (c) => c.keys.search({ descr: bytes(1), offset: 65_536 }) },
  { name: 'search descr: 128 bytes, not 129', parameter: 'descr', atLimit: (c) => c.keys.search({ descr: bytes(128) }), pastLimit: (c) => c.keys.search({ descr: bytes(129) }) },
  { name: 'derive descr: 128 bytes, not 129', parameter: 'descr', atLimit: (c) => c.keys.derive({ kid: KID, label: 'k', type: 'AES256', peer: { extKid: KID }, descr: bytes(128) }), pastLimit: (c) => c.keys.derive({ kid: KID, label: 'k', type: 'AES256', peer: { extKid: KID }, descr: bytes(129) }) },
  { name: 'derive descr: 1 byte, not 0', parameter: 'descr', atLimit: (c) => c.keys.derive({ kid: KID, label: 'k', type: 'AES256', peer: { extKid: KID }, descr: bytes(1) }), pastLimit: (c) => c.keys.derive({ kid: KID, label: 'k', type: 'AES256', peer: { extKid: KID }, descr: bytes(0) }) },
  { name: 'derive peer: one form, not both', parameter: 'peer', atLimit: (c) => c.keys.derive({ kid: KID, label: 'k', type: 'AES256', peer: { extKid: KID } }), pastLimit: (c) => c.keys.derive({ kid: KID, label: 'k', type: 'AES256', peer: { extKid: KID, pubkey: bytes(1) } as never }) },
  { name: 'derive peer pubkey: 1 byte, not 0', parameter: 'peer.pubkey', atLimit: (c) => c.keys.derive({ kid: KID, label: 'k', type: 'AES256', peer: { pubkey: bytes(1) } }), pastLimit: (c) => c.keys.derive({ kid: KID, label: 'k', type: 'AES256', peer: { pubkey: bytes(0) } }) },
  { name: 'derive peer extKid: 32 hex characters, not 33', parameter: 'peer.extKid', atLimit: (c) => c.keys.derive({ kid: KID, label: 'k', type: 'AES256', peer: { extKid: UPPER_KID } }), pastLimit: (c) => c.keys.derive({ kid: KID, label: 'k', type: 'AES256', peer: { extKid: `${KID}0` } }) },
  { name: 'descr on search: 128 bytes, not 129', parameter: 'descr', atLimit: (c) => c.keys.search({ descr: bytes(128) }), pastLimit: (c) => c.keys.search({ descr: bytes(129) }) },
  { name: 'search limit: 1, not 0', parameter: 'limit', atLimit: (c) => c.keys.search({ descr: bytes(1), limit: 1 }), pastLimit: (c) => c.keys.search({ descr: bytes(1), limit: 0 }) },
  { name: 'search limit: 15, not 16', parameter: 'limit', atLimit: (c) => c.keys.search({ descr: bytes(1), limit: 15 }), pastLimit: (c) => c.keys.search({ descr: bytes(1), limit: 16 }) },
  { name: 'search offset: 0, not -1', parameter: 'offset', atLimit: (c) => c.keys.search({ descr: bytes(1), offset: 0 }), pastLimit: (c) => c.keys.search({ descr: bytes(1), offset: -1 }) },
  { name: 'list count: 1, not 0', parameter: 'count', atLimit: (c) => c.keys.list({ offset: 0, count: 1 }), pastLimit: (c) => c.keys.list({ offset: 0, count: 0 }) },
  { name: 'list count: 15, not 16', parameter: 'count', atLimit: (c) => c.keys.list({ offset: 0, count: 15 }), pastLimit: (c) => c.keys.list({ offset: 0, count: 16 }) },
  { name: 'list offset: 0, not -1', parameter: 'offset', atLimit: (c) => c.keys.list({ offset: 0 }), pastLimit: (c) => c.keys.list({ offset: -1 }) },
  { name: 'hmac msg: 1 byte, not 0', parameter: 'msg', atLimit: (c) => c.crypto.hmac({ kid: KID, msg: bytes(1) }), pastLimit: (c) => c.crypto.hmac({ kid: KID, msg: bytes(0) }) },
  { name: 'hmac msg: 2048 bytes, not 2049', parameter: 'msg', atLimit: (c) => c.crypto.hmac({ kid: KID, msg: bytes(2048) }), pastLimit: (c) => c.crypto.hmac({ kid: KID, msg: bytes(2049) }) },
  { name: 'wrap msg: 16 bytes, not 8', parameter: 'msg', atLimit: (c) => c.crypto.wrap({ kid: KID, msg: bytes(16) }), pastLimit: (c) => c.crypto.wrap({ kid: KID, msg: bytes(8) }) },
  { name: 'wrap msg: 2048 bytes, not 2056', parameter: 'msg', atLimit: (c) => c.crypto.wrap({ kid: KID, msg: bytes(2048) }), pastLimit: (c) => c.crypto.wrap({ kid: KID, msg: bytes(2056) }) },
  { name: 'wrap msg: a multiple of 8', parameter: 'msg', atLimit: (c) => c.crypto.wrap({ kid: KID, msg: bytes(24) }), pastLimit: (c) => c.crypto.wrap({ kid: KID, msg: bytes(20) }) },
  { name: 'wrap iv: 8 bytes, not 7', parameter: 'iv', atLimit: (c) => c.crypto.wrap({ kid: KID, msg: bytes(16), iv: bytes(8) }), pastLimit: (c) => c.crypto.wrap({ kid: KID, msg: bytes(16), iv: bytes(7) }) },
  { name: 'wrap iv: 8 bytes, not 9', parameter: 'iv', atLimit: (c) => c.crypto.wrap({ kid: KID, msg: bytes(16), iv: bytes(8) }), pastLimit: (c) => c.crypto.wrap({ kid: KID, msg: bytes(16), iv: bytes(9) }) },
  { name: 'unwrap msg: a multiple of 8', parameter: 'msg', atLimit: (c) => c.crypto.unwrap({ kid: KID, msg: bytes(32) }), pastLimit: (c) => c.crypto.unwrap({ kid: KID, msg: bytes(28) }) },
  { name: 'unwrap msg: 24 bytes, not 16', parameter: 'msg', atLimit: (c) => c.crypto.unwrap({ kid: KID, msg: bytes(24) }), pastLimit: (c) => c.crypto.unwrap({ kid: KID, msg: bytes(16) }) },
  { name: 'unwrap msg: 2064 bytes, not 2072', parameter: 'msg', atLimit: (c) => c.crypto.unwrap({ kid: KID, msg: bytes(2064) }), pastLimit: (c) => c.crypto.unwrap({ kid: KID, msg: bytes(2072) }) },
  { name: 'unwrap msg: not empty', parameter: 'msg', atLimit: (c) => c.crypto.unwrap({ kid: KID, msg: bytes(24) }), pastLimit: (c) => c.crypto.unwrap({ kid: KID, msg: bytes(0) }) },
  { name: 'hmacVerify mac: 64 bytes, not 65', parameter: 'mac', atLimit: (c) => c.crypto.hmacVerify({ kid: KID, msg: bytes(1), mac: bytes(64) }), pastLimit: (c) => c.crypto.hmacVerify({ kid: KID, msg: bytes(1), mac: bytes(65) }) },
  { name: 'hmacVerify mac: 1 byte, not 0', parameter: 'mac', atLimit: (c) => c.crypto.hmacVerify({ kid: KID, msg: bytes(1), mac: bytes(1) }), pastLimit: (c) => c.crypto.hmacVerify({ kid: KID, msg: bytes(1), mac: bytes(0) }) },
  { name: 'hmacVerify msg: 2048 bytes, not 2049', parameter: 'msg', atLimit: (c) => c.crypto.hmacVerify({ kid: KID, msg: bytes(2048), mac: bytes(1) }), pastLimit: (c) => c.crypto.hmacVerify({ kid: KID, msg: bytes(2049), mac: bytes(1) }) },
  { name: 'sign ctx: 255 bytes, not 256', parameter: 'ctx', atLimit: (c) => c.crypto.sign({ kid: KID, msg: bytes(1), alg: 'Ed448', ctx: bytes(255) }), pastLimit: (c) => c.crypto.sign({ kid: KID, msg: bytes(1), alg: 'Ed448', ctx: bytes(256) }) },
  { name: 'sign ctx: 1 byte, not 0', parameter: 'ctx', atLimit: (c) => c.crypto.sign({ kid: KID, msg: bytes(1), alg: 'Ed448', ctx: bytes(1) }), pastLimit: (c) => c.crypto.sign({ kid: KID, msg: bytes(1), alg: 'Ed448', ctx: bytes(0) }) },
  { name: 'verify ctx: 1 byte, not 0', parameter: 'ctx', atLimit: (c) => c.crypto.verify({ kid: KID, msg: bytes(1), sign: bytes(1), alg: 'Ed25519ctx', ctx: bytes(1) }), pastLimit: (c) => c.crypto.verify({ kid: KID, msg: bytes(1), sign: bytes(1), alg: 'Ed25519ctx', ctx: bytes(0) }) },
  { name: 'sign msg: 2048 bytes, not 2049', parameter: 'msg', atLimit: (c) => c.crypto.sign({ kid: KID, msg: bytes(2048), alg: 'Ed25519' }), pastLimit: (c) => c.crypto.sign({ kid: KID, msg: bytes(2049), alg: 'Ed25519' }) },
  { name: 'verify sign: 1 byte, not 0', parameter: 'sign', atLimit: (c) => c.crypto.verify({ kid: KID, msg: bytes(1), sign: bytes(1), alg: 'Ed25519' }), pastLimit: (c) => c.crypto.verify({ kid: KID, msg: bytes(1), sign: bytes(0), alg: 'Ed25519' }) },
  { name: 'verify ctx: 255 bytes, not 256', parameter: 'ctx', atLimit: (c) => c.crypto.verify({ kid: KID, msg: bytes(1), sign: bytes(1), alg: 'Ed25519ctx', ctx: bytes(255) }), pastLimit: (c) => c.crypto.verify({ kid: KID, msg: bytes(1), sign: bytes(1), alg: 'Ed25519ctx', ctx: bytes(256) }) },
  { name: 'encrypt msg: 2048 bytes, not 2049', parameter: 'msg', atLimit: (c) => c.crypto.encrypt({ kid: KID, msg: bytes(2048), alg: 'AES256-GCM' }), pastLimit: (c) => c.crypto.encrypt({ kid: KID, msg: bytes(2049), alg: 'AES256-GCM' }) },
  { name: 'encrypt alg: no ECB', parameter: 'alg', atLimit: (c) => c.crypto.encrypt({ kid: KID, msg: bytes(32), alg: 'CHACHA20-POLY1305' }), pastLimit: (c) => c.crypto.encrypt({ kid: KID, msg: bytes(32), alg: 'AES256-ECB' as never }) },
  { name: 'decrypt msg: 2064 bytes, not 2065', parameter: 'msg', atLimit: (c) => c.crypto.decrypt({ kid: KID, msg: bytes(2064), alg: 'AES256-GCM', iv: bytes(12), tag: bytes(16) }), pastLimit: (c) => c.crypto.decrypt({ kid: KID, msg: bytes(2065), alg: 'AES256-GCM', iv: bytes(12), tag: bytes(16) }) },
  { name: 'decrypt CBC msg: a multiple of 16', parameter: 'msg', atLimit: (c) => c.crypto.decrypt({ kid: KID, msg: bytes(2064), alg: 'AES256-CBC', iv: bytes(16) }), pastLimit: (c) => c.crypto.decrypt({ kid: KID, msg: bytes(2063), alg: 'AES256-CBC', iv: bytes(16) }) },
  { name: 'decrypt iv: 16 bytes, not 15', parameter: 'iv', atLimit: (c) => c.crypto.decrypt({ kid: KID, msg: bytes(16), alg: 'AES256-CBC', iv: bytes(16) }), pastLimit: (c) => c.crypto.decrypt({ kid: KID, msg: bytes(16), alg: 'AES256-CBC', iv: bytes(15) }) },
  { name: 'decrypt iv: 16 bytes, not 17', parameter: 'iv', atLimit: (c) => c.crypto.decrypt({ kid: KID, msg: bytes(16), alg: 'AES256-CBC', iv: bytes(16) }), pastLimit: (c) => c.crypto.decrypt({ kid: KID, msg: bytes(16), alg: 'AES256-CBC', iv: bytes(17) }) },
  { name: 'decrypt GCM iv: 12 bytes, not 11', parameter: 'iv', atLimit: (c) => c.crypto.decrypt({ kid: KID, msg: bytes(16), alg: 'AES256-GCM', iv: bytes(12), tag: bytes(16) }), pastLimit: (c) => c.crypto.decrypt({ kid: KID, msg: bytes(16), alg: 'AES256-GCM', iv: bytes(11), tag: bytes(16) }) },
  { name: 'decrypt GCM iv: 16 bytes, not 17', parameter: 'iv', atLimit: (c) => c.crypto.decrypt({ kid: KID, msg: bytes(16), alg: 'AES256-GCM', iv: bytes(16), tag: bytes(16) }), pastLimit: (c) => c.crypto.decrypt({ kid: KID, msg: bytes(16), alg: 'AES256-GCM', iv: bytes(17), tag: bytes(16) }) },
  { name: 'decrypt ChaCha20-Poly1305 nonce: 12 bytes, not 16', parameter: 'iv', atLimit: (c) => c.crypto.decrypt({ kid: KID, msg: bytes(16), alg: 'CHACHA20-POLY1305', iv: bytes(12), tag: bytes(16) }), pastLimit: (c) => c.crypto.decrypt({ kid: KID, msg: bytes(16), alg: 'CHACHA20-POLY1305', iv: bytes(16), tag: bytes(16) }) },
  { name: 'decrypt tag: 16 bytes, not 15', parameter: 'tag', atLimit: (c) => c.crypto.decrypt({ kid: KID, msg: bytes(16), alg: 'AES256-GCM', iv: bytes(12), tag: bytes(16) }), pastLimit: (c) => c.crypto.decrypt({ kid: KID, msg: bytes(16), alg: 'AES256-GCM', iv: bytes(12), tag: bytes(15) }) },
  { name: 'decrypt msg: 1 byte, not 0', parameter: 'msg', atLimit: (c) => c.crypto.decrypt({ kid: KID, msg: bytes(1), alg: 'AES256-GCM', iv: bytes(12), tag: bytes(16) }), pastLimit: (c) => c.crypto.decrypt({ kid: KID, msg: bytes(0), alg: 'AES256-GCM', iv: bytes(12), tag: bytes(16) }) },
  { name: 'encrypt aad: 1 byte, not 0', parameter: 'aad', atLimit: (c) => c.crypto.encrypt({ kid: KID, msg: bytes(1), alg: 'AES256-GCM', aad: bytes(1) }), pastLimit: (c) => c.crypto.encrypt({ kid: KID, msg: bytes(1), alg: 'AES256-GCM', aad: bytes(0) }) },
  { name: 'encrypt aad: 256 bytes, not 257', parameter: 'aad', atLimit: (c) => c.crypto.encrypt({ kid: KID, msg: bytes(1), alg: 'CHACHA20-POLY1305', aad: bytes(256) }), pastLimit: (c) => c.crypto.encrypt({ kid: KID, msg: bytes(1), alg: 'CHACHA20-POLY1305', aad: bytes(257) }) },
  { name: 'decrypt aad: 1 byte, not 0', parameter: 'aad', atLimit: (c) => c.crypto.decrypt({ kid: KID, msg: bytes(1), alg: 'AES256-GCM', iv: bytes(12), tag: bytes(16), aad: bytes(1) }), pastLimit: (c) => c.crypto.decrypt({ kid: KID, msg: bytes(1), alg: 'AES256-GCM', iv: bytes(12), tag: bytes(16), aad: bytes(0) }) },
  { name: 'decrypt aad: 256 bytes, not 257', parameter: 'aad', atLimit: (c) => c.crypto.decrypt({ kid: KID, msg: bytes(1), alg: 'AES256-GCM', iv: bytes(12), tag: bytes(16), aad: bytes(256) }), pastLimit: (c) => c.crypto.decrypt({ kid: KID, msg: bytes(1), alg: 'AES256-GCM', iv: bytes(12), tag: bytes(16), aad: bytes(257) }) },
  { name: 'agreed-key hkdfCtx: 1 byte, not 0', parameter: 'hkdfCtx', atLimit: (c) => c.crypto.encrypt({ kid: KID, msg: bytes(1), alg: 'AES256-GCM', peer: { extKid: NEW_KID }, hkdfCtx: bytes(1) }), pastLimit: (c) => c.crypto.encrypt({ kid: KID, msg: bytes(1), alg: 'AES256-GCM', peer: { extKid: NEW_KID }, hkdfCtx: bytes(0) }) },
  { name: 'agreed-key hkdfCtx: 128 bytes, not 129', parameter: 'hkdfCtx', atLimit: (c) => c.crypto.wrap({ kid: KID, msg: bytes(16), peer: { extKid: NEW_KID }, hkdfCtx: bytes(128) }), pastLimit: (c) => c.crypto.wrap({ kid: KID, msg: bytes(16), peer: { extKid: NEW_KID }, hkdfCtx: bytes(129) }) },
  { name: 'agreed-key hkdfCtx: "encedo" allowed, "encedo-" reserved', parameter: 'hkdfCtx', atLimit: (c) => c.crypto.unwrap({ kid: KID, msg: bytes(24), peer: { extKid: NEW_KID }, hkdfCtx: new TextEncoder().encode('encedo') }), pastLimit: (c) => c.crypto.unwrap({ kid: KID, msg: bytes(24), peer: { extKid: NEW_KID }, hkdfCtx: new TextEncoder().encode('encedo-') }) },
  { name: 'agreed-key hkdfSalt: 1 byte, not 0', parameter: 'hkdfSalt', atLimit: (c) => c.crypto.decrypt({ kid: KID, msg: bytes(1), alg: 'AES256-GCM', iv: bytes(12), tag: bytes(16), peer: { extKid: NEW_KID }, hkdfSalt: bytes(1) }), pastLimit: (c) => c.crypto.decrypt({ kid: KID, msg: bytes(1), alg: 'AES256-GCM', iv: bytes(12), tag: bytes(16), peer: { extKid: NEW_KID }, hkdfSalt: bytes(0) }) },
  { name: 'agreed-key hkdfSalt: 128 bytes, not 129', parameter: 'hkdfSalt', atLimit: (c) => c.crypto.wrap({ kid: KID, msg: bytes(16), peer: { extKid: NEW_KID }, hkdfSalt: bytes(128) }), pastLimit: (c) => c.crypto.wrap({ kid: KID, msg: bytes(16), peer: { extKid: NEW_KID }, hkdfSalt: bytes(129) }) },
  { name: 'ecdh pubkey: 70 bytes, not 71', parameter: 'peer.pubkey', atLimit: (c) => c.crypto.ecdh({ kid: KID, peer: { pubkey: bytes(70) }, alg: 'SHA2-256' }), pastLimit: (c) => c.crypto.ecdh({ kid: KID, peer: { pubkey: bytes(71) }, alg: 'SHA2-256' }) },
  // OAS 9038-9048: 1..8192 random bytes per request.
  { name: 'random length: 8192, not 8193', parameter: 'length', atLimit: (c) => c.crypto.random(8192), pastLimit: (c) => c.crypto.random(8193) },
  { name: 'random length: 1, not 0', parameter: 'length', atLimit: (c) => c.crypto.random(1), pastLimit: (c) => c.crypto.random(0) },
  // OAS 12386-12407: KDF length 16..128, salt and info 1..128 bytes, the info prefix encedo- reserved.
  { name: 'kdf length: 16, not 15', parameter: 'length', atLimit: (c) => c.crypto.kdf({ kid: KID, alg: 'SP800-108', length: 16 }), pastLimit: (c) => c.crypto.kdf({ kid: KID, alg: 'SP800-108', length: 15 }) },
  { name: 'kdf length: 128, not 129', parameter: 'length', atLimit: (c) => c.crypto.kdf({ kid: KID, alg: 'HKDF', length: 128 }), pastLimit: (c) => c.crypto.kdf({ kid: KID, alg: 'HKDF', length: 129 }) },
  { name: 'kdf salt: 1 byte, not 0', parameter: 'salt', atLimit: (c) => c.crypto.kdf({ kid: KID, alg: 'HKDF', length: 32, salt: bytes(1) }), pastLimit: (c) => c.crypto.kdf({ kid: KID, alg: 'HKDF', length: 32, salt: bytes(0) }) },
  { name: 'kdf salt: 128 bytes, not 129', parameter: 'salt', atLimit: (c) => c.crypto.kdf({ kid: KID, alg: 'HKDF', length: 32, salt: bytes(128) }), pastLimit: (c) => c.crypto.kdf({ kid: KID, alg: 'HKDF', length: 32, salt: bytes(129) }) },
  { name: 'kdf info: 1 byte, not 0', parameter: 'info', atLimit: (c) => c.crypto.kdf({ kid: KID, alg: 'SP800-108', length: 32, info: bytes(1) }), pastLimit: (c) => c.crypto.kdf({ kid: KID, alg: 'SP800-108', length: 32, info: bytes(0) }) },
  { name: 'kdf info: 128 bytes, not 129', parameter: 'info', atLimit: (c) => c.crypto.kdf({ kid: KID, alg: 'HKDF', length: 32, info: bytes(128) }), pastLimit: (c) => c.crypto.kdf({ kid: KID, alg: 'HKDF', length: 32, info: bytes(129) }) },
  { name: 'kdf info: "encedo" allowed, "encedo-" reserved', parameter: 'info', atLimit: (c) => c.crypto.kdf({ kid: KID, alg: 'HKDF', length: 32, info: new TextEncoder().encode('encedo') }), pastLimit: (c) => c.crypto.kdf({ kid: KID, alg: 'HKDF', length: 32, info: new TextEncoder().encode('encedo-') }) },
  // OAS 11834-11866: TOTP period 15..300, time and counter 0..2^53-1, window 0..10, the code exactly digits digits.
  { name: 'otp period: 15, not 14', parameter: 'period', atLimit: (c) => c.crypto.otpGenerate({ kid: KID, mode: 'TOTP', period: 15, time: 0 }), pastLimit: (c) => c.crypto.otpGenerate({ kid: KID, mode: 'TOTP', period: 14, time: 0 }) },
  { name: 'otp period: 300, not 301', parameter: 'period', atLimit: (c) => c.crypto.otpGenerate({ kid: KID, mode: 'TOTP', period: 300, time: 0 }), pastLimit: (c) => c.crypto.otpGenerate({ kid: KID, mode: 'TOTP', period: 301, time: 0 }) },
  { name: 'otp time: 2^53 - 1, not 2^53', parameter: 'time', atLimit: (c) => c.crypto.otpGenerate({ kid: KID, mode: 'TOTP', time: 2 ** 53 - 1 }), pastLimit: (c) => c.crypto.otpGenerate({ kid: KID, mode: 'TOTP', time: 2 ** 53 }) },
  { name: 'otp counter: 0, not -1', parameter: 'counter', atLimit: (c) => c.crypto.otpGenerate({ kid: KID, mode: 'HOTP', counter: 0 }), pastLimit: (c) => c.crypto.otpGenerate({ kid: KID, mode: 'HOTP', counter: -1 }) },
  { name: 'otp counter: 2^53 - 1, not 2^53', parameter: 'counter', atLimit: (c) => c.crypto.otpGenerate({ kid: KID, mode: 'HOTP', counter: 2 ** 53 - 1 }), pastLimit: (c) => c.crypto.otpGenerate({ kid: KID, mode: 'HOTP', counter: 2 ** 53 }) },
  { name: 'otp window: 10, not 11', parameter: 'window', atLimit: (c) => c.crypto.otpVerify({ kid: KID, mode: 'HOTP', counter: 0, code: '123456', window: 10 }), pastLimit: (c) => c.crypto.otpVerify({ kid: KID, mode: 'HOTP', counter: 0, code: '123456', window: 11 }) },
  { name: 'otp code: 8 digits with digits 8, not 7', parameter: 'code', atLimit: (c) => c.crypto.otpVerify({ kid: KID, mode: 'HOTP', counter: 0, digits: 8, code: '01234567' }), pastLimit: (c) => c.crypto.otpVerify({ kid: KID, mode: 'HOTP', counter: 0, digits: 8, code: '0123456' }) },
  { name: 'ecdhHkdf derivations: 8, not 9', parameter: 'derivations', atLimit: (c) => c.crypto.ecdhHkdf({ kid: KID, peer: { extKid: NEW_KID }, alg: 'HKDF-SHA2-256', derivations: Array.from({ length: 8 }, () => ({})) }), pastLimit: (c) => c.crypto.ecdhHkdf({ kid: KID, peer: { extKid: NEW_KID }, alg: 'HKDF-SHA2-256', derivations: Array.from({ length: 9 }, () => ({})) }) },
  { name: 'ecdhHkdf derivations: 1, not 0', parameter: 'derivations', atLimit: (c) => c.crypto.ecdhHkdf({ kid: KID, peer: { extKid: NEW_KID }, alg: 'HKDF-SHA2-256', derivations: [{}] }), pastLimit: (c) => c.crypto.ecdhHkdf({ kid: KID, peer: { extKid: NEW_KID }, alg: 'HKDF-SHA2-256', derivations: [] }) },
  { name: 'ecdhHkdf length: 16, not 15', parameter: 'derivations[0].length', atLimit: (c) => c.crypto.ecdhHkdf({ kid: KID, peer: { extKid: NEW_KID }, alg: 'HKDF-SHA2-512', derivations: [{ length: 16 }] }), pastLimit: (c) => c.crypto.ecdhHkdf({ kid: KID, peer: { extKid: NEW_KID }, alg: 'HKDF-SHA2-512', derivations: [{ length: 15 }] }) },
  { name: 'ecdhHkdf length: 128, not 129', parameter: 'derivations[0].length', atLimit: (c) => c.crypto.ecdhHkdf({ kid: KID, peer: { extKid: NEW_KID }, alg: 'HKDF-SHA2-256', derivations: [{ length: 128 }] }), pastLimit: (c) => c.crypto.ecdhHkdf({ kid: KID, peer: { extKid: NEW_KID }, alg: 'HKDF-SHA2-256', derivations: [{ length: 129 }] }) },
  { name: 'ecdhHkdf info: 128 bytes, not 129', parameter: 'derivations[0].info', atLimit: (c) => c.crypto.ecdhHkdf({ kid: KID, peer: { extKid: NEW_KID }, alg: 'HKDF-SHA2-256', derivations: [{ info: bytes(128) }] }), pastLimit: (c) => c.crypto.ecdhHkdf({ kid: KID, peer: { extKid: NEW_KID }, alg: 'HKDF-SHA2-256', derivations: [{ info: bytes(129) }] }) },
  { name: 'ecdhHkdf info: "encedo" allowed, "encedo-" reserved', parameter: 'derivations[0].info', atLimit: (c) => c.crypto.ecdhHkdf({ kid: KID, peer: { extKid: NEW_KID }, alg: 'HKDF-SHA2-256', derivations: [{ info: new TextEncoder().encode('encedo') }] }), pastLimit: (c) => c.crypto.ecdhHkdf({ kid: KID, peer: { extKid: NEW_KID }, alg: 'HKDF-SHA2-256', derivations: [{ info: new TextEncoder().encode('encedo-') }] }) },
  { name: 'ecdhHkdf salt: 1 byte, not 0', parameter: 'derivations[0].salt', atLimit: (c) => c.crypto.ecdhHkdf({ kid: KID, peer: { extKid: NEW_KID }, alg: 'HKDF-SHA2-256', derivations: [{ salt: bytes(1) }] }), pastLimit: (c) => c.crypto.ecdhHkdf({ kid: KID, peer: { extKid: NEW_KID }, alg: 'HKDF-SHA2-256', derivations: [{ salt: bytes(0) }] }) },
  { name: 'ecdhHkdf salt: 128 bytes, not 129', parameter: 'derivations[0].salt', atLimit: (c) => c.crypto.ecdhHkdf({ kid: KID, peer: { extKid: NEW_KID }, alg: 'HKDF-SHA2-256', derivations: [{ salt: bytes(128) }] }), pastLimit: (c) => c.crypto.ecdhHkdf({ kid: KID, peer: { extKid: NEW_KID }, alg: 'HKDF-SHA2-256', derivations: [{ salt: bytes(129) }] }) },
  { name: 'ecdh peer: one form, not both', parameter: 'peer', atLimit: (c) => c.crypto.ecdh({ kid: KID, peer: { pubkey: bytes(1) } }), pastLimit: (c) => c.crypto.ecdh({ kid: KID, peer: { extKid: NEW_KID, pubkey: bytes(1) } as never }) },
  { name: 'decaps ct: 768 bytes, not 767', parameter: 'ct', atLimit: (c) => c.crypto.mlkemDecaps({ kid: KID, ct: bytes(768) }), pastLimit: (c) => c.crypto.mlkemDecaps({ kid: KID, ct: bytes(767) }) },
  { name: 'decaps ct: 1568 bytes, not 1569', parameter: 'ct', atLimit: (c) => c.crypto.mlkemDecaps({ kid: KID, ct: bytes(1568) }), pastLimit: (c) => c.crypto.mlkemDecaps({ kid: KID, ct: bytes(1569) }) },
  { name: 'xwingDecaps ct: 1120 bytes, not 1119', parameter: 'ct', atLimit: (c) => c.crypto.xwingDecaps({ kid: KID, extKid: NEW_KID, ct: bytes(1120) }), pastLimit: (c) => c.crypto.xwingDecaps({ kid: KID, extKid: NEW_KID, ct: bytes(1119) }) },
  { name: 'xwingDecaps ct: 1120 bytes, not 1121', parameter: 'ct', atLimit: (c) => c.crypto.xwingDecaps({ kid: KID, extKid: NEW_KID, ct: bytes(1120) }), pastLimit: (c) => c.crypto.xwingDecaps({ kid: KID, extKid: NEW_KID, ct: bytes(1121) }) },
  { name: 'xwingEncaps extKid: another key, not kid', parameter: 'extKid', atLimit: (c) => c.crypto.xwingEncaps({ kid: KID, extKid: NEW_KID }), pastLimit: (c) => c.crypto.xwingEncaps({ kid: KID, extKid: UPPER_KID }) },
  { name: 'xwingEncaps extKid: 32 hex characters, not 33', parameter: 'extKid', atLimit: (c) => c.crypto.xwingEncaps({ kid: KID, extKid: NEW_KID }), pastLimit: (c) => c.crypto.xwingEncaps({ kid: KID, extKid: `${NEW_KID}0` }) },
  // OAS 12559-12622, 12655-12690: the HPKE inputs.
  { name: 'hpkeSeal msg: 2048 bytes, not 2049', parameter: 'msg', atLimit: (c) => c.crypto.hpkeSeal({ kid: KID, msg: bytes(2048) }), pastLimit: (c) => c.crypto.hpkeSeal({ kid: KID, msg: bytes(2049) }) },
  { name: 'hpkeSeal msg: 1 byte, not 0', parameter: 'msg', atLimit: (c) => c.crypto.hpkeSeal({ kid: KID, msg: bytes(1) }), pastLimit: (c) => c.crypto.hpkeSeal({ kid: KID, msg: bytes(0) }) },
  { name: 'hpkeSeal info: 128 bytes, not 129', parameter: 'info', atLimit: (c) => c.crypto.hpkeSeal({ kid: KID, msg: bytes(1), info: bytes(128) }), pastLimit: (c) => c.crypto.hpkeSeal({ kid: KID, msg: bytes(1), info: bytes(129) }) },
  { name: 'hpkeSeal info: 1 byte, not 0', parameter: 'info', atLimit: (c) => c.crypto.hpkeSeal({ kid: KID, msg: bytes(1), info: bytes(1) }), pastLimit: (c) => c.crypto.hpkeSeal({ kid: KID, msg: bytes(1), info: bytes(0) }) },
  { name: 'hpkeSeal aad: 256 bytes, not 257', parameter: 'aad', atLimit: (c) => c.crypto.hpkeSeal({ kid: KID, msg: bytes(1), aad: bytes(256) }), pastLimit: (c) => c.crypto.hpkeSeal({ kid: KID, msg: bytes(1), aad: bytes(257) }) },
  { name: 'hpkeSeal aad: 1 byte, not 0', parameter: 'aad', atLimit: (c) => c.crypto.hpkeSeal({ kid: KID, msg: bytes(1), aad: bytes(1) }), pastLimit: (c) => c.crypto.hpkeSeal({ kid: KID, msg: bytes(1), aad: bytes(0) }) },
  { name: 'hpkeSeal pubkey: 32 bytes for DHKEM-X25519, not 33', parameter: 'pubkey', atLimit: (c) => c.crypto.hpkeSeal({ pubkey: bytes(32), kem: 'DHKEM-X25519', msg: bytes(1) }), pastLimit: (c) => c.crypto.hpkeSeal({ pubkey: bytes(33), kem: 'DHKEM-X25519', msg: bytes(1) }) },
  { name: 'hpkeSeal kem: required with pubkey', parameter: 'kem', atLimit: (c) => c.crypto.hpkeSeal({ pubkey: bytes(32), kem: 'DHKEM-X25519', msg: bytes(1) }), pastLimit: (c) => c.crypto.hpkeSeal({ pubkey: bytes(32), msg: bytes(1) } as never) },
  { name: 'hpkeSeal recipient: one form, not both', parameter: 'pubkey', atLimit: (c) => c.crypto.hpkeSeal({ kid: KID, msg: bytes(1) }), pastLimit: (c) => c.crypto.hpkeSeal({ kid: KID, pubkey: bytes(32), kem: 'DHKEM-X25519', msg: bytes(1) } as never) },
  { name: 'hpkeSeal extKid: another key, not kid', parameter: 'extKid', atLimit: (c) => c.crypto.hpkeSeal({ kid: KID, extKid: NEW_KID, msg: bytes(1) }), pastLimit: (c) => c.crypto.hpkeSeal({ kid: KID, extKid: UPPER_KID, msg: bytes(1) }) },
  { name: 'hpkeOpen ct: 17 bytes, not 16', parameter: 'ct', atLimit: (c) => c.crypto.hpkeOpen({ kid: KID, enc: bytes(32), ct: bytes(17) }), pastLimit: (c) => c.crypto.hpkeOpen({ kid: KID, enc: bytes(32), ct: bytes(16) }) },
  { name: 'hpkeOpen ct: 2064 bytes, not 2065', parameter: 'ct', atLimit: (c) => c.crypto.hpkeOpen({ kid: KID, enc: bytes(32), ct: bytes(2064) }), pastLimit: (c) => c.crypto.hpkeOpen({ kid: KID, enc: bytes(32), ct: bytes(2065) }) },
  { name: 'hpkeOpen enc: 1568 bytes, not 1569', parameter: 'enc', atLimit: (c) => c.crypto.hpkeOpen({ kid: KID, enc: bytes(1568), ct: bytes(17) }), pastLimit: (c) => c.crypto.hpkeOpen({ kid: KID, enc: bytes(1569), ct: bytes(17) }) },
  { name: 'hpkeOpen enc: 1 byte, not 0', parameter: 'enc', atLimit: (c) => c.crypto.hpkeOpen({ kid: KID, enc: bytes(1), ct: bytes(17) }), pastLimit: (c) => c.crypto.hpkeOpen({ kid: KID, enc: bytes(0), ct: bytes(17) }) },
  { name: 'hpkeOpen aad: 256 bytes, not 257', parameter: 'aad', atLimit: (c) => c.crypto.hpkeOpen({ kid: KID, enc: bytes(32), ct: bytes(17), aad: bytes(256) }), pastLimit: (c) => c.crypto.hpkeOpen({ kid: KID, enc: bytes(32), ct: bytes(17), aad: bytes(257) }) },
  { name: 'hpkeOpen info: 1 byte, not 0', parameter: 'info', atLimit: (c) => c.crypto.hpkeOpen({ kid: KID, enc: bytes(32), ct: bytes(17), info: bytes(1) }), pastLimit: (c) => c.crypto.hpkeOpen({ kid: KID, enc: bytes(32), ct: bytes(17), info: bytes(0) }) },
  { name: 'mldsaSign HashML-DSA-SHA256 msg: 32 bytes, not 33', parameter: 'msg', atLimit: (c) => c.crypto.mldsaSign({ kid: KID, msg: bytes(32), mode: 'HashML-DSA-SHA256' }), pastLimit: (c) => c.crypto.mldsaSign({ kid: KID, msg: bytes(33), mode: 'HashML-DSA-SHA256' }) },
  { name: 'mldsaSign HashML-DSA-SHA384 msg: 48 bytes, not 47', parameter: 'msg', atLimit: (c) => c.crypto.mldsaSign({ kid: KID, msg: bytes(48), mode: 'HashML-DSA-SHA384' }), pastLimit: (c) => c.crypto.mldsaSign({ kid: KID, msg: bytes(47), mode: 'HashML-DSA-SHA384' }) },
  { name: 'mldsaSign HashML-DSA-SHA512 msg: 64 bytes, not 65', parameter: 'msg', atLimit: (c) => c.crypto.mldsaSign({ kid: KID, msg: bytes(64), mode: 'HashML-DSA-SHA512' }), pastLimit: (c) => c.crypto.mldsaSign({ kid: KID, msg: bytes(65), mode: 'HashML-DSA-SHA512' }) },
  { name: 'mldsaSign ML-DSA-mu msg: 64 bytes, not 63', parameter: 'msg', atLimit: (c) => c.crypto.mldsaSign({ kid: KID, msg: bytes(64), mode: 'ML-DSA-mu' }), pastLimit: (c) => c.crypto.mldsaSign({ kid: KID, msg: bytes(63), mode: 'ML-DSA-mu' }) },
  { name: 'mldsaSign ML-DSA-mu: no ctx', parameter: 'ctx', atLimit: (c) => c.crypto.mldsaSign({ kid: KID, msg: bytes(64), mode: 'ML-DSA-mu' }), pastLimit: (c) => c.crypto.mldsaSign({ kid: KID, msg: bytes(64), mode: 'ML-DSA-mu', ctx: bytes(1) }) },
  { name: 'mldsaVerify mode: one of the five', parameter: 'mode', atLimit: (c) => c.crypto.mldsaVerify({ kid: KID, msg: bytes(64), sign: bytes(1), mode: 'ML-DSA-mu' }), pastLimit: (c) => c.crypto.mldsaVerify({ kid: KID, msg: bytes(64), sign: bytes(1), mode: 'ML-DSA-MU' as never }) },
  { name: 'mldsaSign ctx: 255 bytes, not 256', parameter: 'ctx', atLimit: (c) => c.crypto.mldsaSign({ kid: KID, msg: bytes(1), ctx: bytes(255) }), pastLimit: (c) => c.crypto.mldsaSign({ kid: KID, msg: bytes(1), ctx: bytes(256) }) },
  { name: 'mldsaSign ctx: 1 byte, not 0', parameter: 'ctx', atLimit: (c) => c.crypto.mldsaSign({ kid: KID, msg: bytes(1), ctx: bytes(1) }), pastLimit: (c) => c.crypto.mldsaSign({ kid: KID, msg: bytes(1), ctx: bytes(0) }) },
  { name: 'mldsaVerify ctx: 1 byte, not 0', parameter: 'ctx', atLimit: (c) => c.crypto.mldsaVerify({ kid: KID, msg: bytes(1), sign: bytes(1), ctx: bytes(1) }), pastLimit: (c) => c.crypto.mldsaVerify({ kid: KID, msg: bytes(1), sign: bytes(1), ctx: bytes(0) }) },
  { name: 'mldsaVerify sign: 4627 bytes, not 4628', parameter: 'sign', atLimit: (c) => c.crypto.mldsaVerify({ kid: KID, msg: bytes(1), sign: bytes(4627) }), pastLimit: (c) => c.crypto.mldsaVerify({ kid: KID, msg: bytes(1), sign: bytes(4628) }) },
  { name: 'mldsaVerify body: 7300 bytes, not more', parameter: 'body', atLimit: (c) => c.crypto.mldsaVerify({ kid: KID, msg: bytes(798), sign: bytes(4627) }), pastLimit: (c) => c.crypto.mldsaVerify({ kid: KID, msg: bytes(2048), sign: bytes(4627) }) },
  { name: 'config user: 63 characters, not 64', parameter: 'user', atLimit: (c) => c.system.updateConfig({ user: chars(63) }), pastLimit: (c) => c.system.updateConfig({ user: chars(64) }) },
  { name: 'config user: printable ASCII only', parameter: 'user', atLimit: (c) => c.system.updateConfig({ user: ' ~' }), pastLimit: (c) => c.system.updateConfig({ user: 'zażółć' }) },
  { name: 'config email: 63 characters, not 64', parameter: 'email', atLimit: (c) => c.system.updateConfig({ email: chars(63) }), pastLimit: (c) => c.system.updateConfig({ email: chars(64) }) },
  { name: 'config email: 1 character, not 0', parameter: 'email', atLimit: (c) => c.system.updateConfig({ email: 'e' }), pastLimit: (c) => c.system.updateConfig({ email: '' }) },
  { name: 'config email: printable ASCII only', parameter: 'email', atLimit: (c) => c.system.updateConfig({ email: 'a@b' }), pastLimit: (c) => c.system.updateConfig({ email: 'a@b\n' }) },
  { name: 'config origin: 127 characters, not 128', parameter: 'origin', atLimit: (c) => c.system.updateConfig({ origin: chars(127) }), pastLimit: (c) => c.system.updateConfig({ origin: chars(128) }) },
  { name: 'config origin: 1 character, not 0', parameter: 'origin', atLimit: (c) => c.system.updateConfig({ origin: '*' }), pastLimit: (c) => c.system.updateConfig({ origin: '' }) },
  { name: 'config origin: printable ASCII only', parameter: 'origin', atLimit: (c) => c.system.updateConfig({ origin: '*.example.com' }), pastLimit: (c) => c.system.updateConfig({ origin: '*\t' }) },
  { name: 'config user: 1 character, not 0', parameter: 'user', atLimit: (c) => c.system.updateConfig({ user: 'u' }), pastLimit: (c) => c.system.updateConfig({ user: '' }) },
  { name: 'config dosProtectionMode: 4, not 5', parameter: 'dosProtectionMode', atLimit: (c) => c.system.updateConfig({ dosProtectionMode: 4 }), pastLimit: (c) => c.system.updateConfig({ dosProtectionMode: 5 }) },
  { name: 'config dosProtectionMode: 0, not -1', parameter: 'dosProtectionMode', atLimit: (c) => c.system.updateConfig({ dosProtectionMode: 0 }), pastLimit: (c) => c.system.updateConfig({ dosProtectionMode: -1 }) },
  { name: 'config settings: one, not none', parameter: 'settings', atLimit: (c) => c.system.updateConfig({ ctx: 1 }), pastLimit: (c) => c.system.updateConfig({}) },
  { name: 'config settings: no wipeout', parameter: 'wipeout', atLimit: (c) => c.system.updateConfig({ ctx: 1 }), pastLimit: (c) => c.system.updateConfig({ wipeout: true } as never) },
  { name: 'tls bundle key: 113 characters, not 112', parameter: 'key', atLimit: (c) => c.system.importTls({ emp: bytes(1), key: TLS_KEY, crt: bytes(1) }), pastLimit: (c) => c.system.importTls({ emp: bytes(1), key: TLS_KEY.slice(0, 112), crt: bytes(1) }) },
  { name: 'tls bundle key: canonical IV segment, not non-zero unused bits', parameter: 'key', atLimit: (c) => c.system.importTls({ emp: bytes(1), key: TLS_KEY, crt: bytes(1) }), pastLimit: (c) => c.system.importTls({ emp: bytes(1), key: `${'A'.repeat(21)}R==${TLS_KEY.slice(24)}`, crt: bytes(1) }) },
  { name: 'tls bundle key: canonical ciphertext segment, not non-zero unused bits', parameter: 'key', atLimit: (c) => c.system.importTls({ emp: bytes(1), key: TLS_KEY, crt: bytes(1) }), pastLimit: (c) => c.system.importTls({ emp: bytes(1), key: `${TLS_KEY.slice(0, 109)}BB==`, crt: bytes(1) }) },
  { name: 'tls bundle key: padding only at the end of a segment', parameter: 'key', atLimit: (c) => c.system.importTls({ emp: bytes(1), key: TLS_KEY, crt: bytes(1) }), pastLimit: (c) => c.system.importTls({ emp: bytes(1), key: `${'A'.repeat(20)}==AA${TLS_KEY.slice(24)}`, crt: bytes(1) }) },
  { name: 'tls bundle key: 16-byte IV, not 18', parameter: 'key', atLimit: (c) => c.system.importTls({ emp: bytes(1), key: TLS_KEY, crt: bytes(1) }), pastLimit: (c) => c.system.importTls({ emp: bytes(1), key: `${'A'.repeat(24)}${TLS_KEY.slice(24)}`, crt: bytes(1) }) },
  { name: 'tls crt: 1 byte, not 0', parameter: 'crt', atLimit: (c) => c.system.importTls({ crt: bytes(1) }), pastLimit: (c) => c.system.importTls({ crt: bytes(0) }) },
  { name: 'attestation crt: 1 byte, not 0', parameter: 'crt', atLimit: (c) => c.system.writeAttestationCertificate({ genuine: 'g', crt: bytes(1) }), pastLimit: (c) => c.system.writeAttestationCertificate({ genuine: 'g', crt: bytes(0) }) },
  { name: 'attestation genuine: not empty', parameter: 'genuine', atLimit: (c) => c.system.writeAttestationCertificate({ genuine: 'g', crt: bytes(1) }), pastLimit: (c) => c.system.writeAttestationCertificate({ genuine: '', crt: bytes(1) }) },
  { name: 'storage slot: 1, not 2', parameter: 'slot', atLimit: (c) => c.storage.lock(1), pastLimit: (c) => c.storage.lock(2 as never) },
  { name: 'storage slot: 0, not -1', parameter: 'slot', atLimit: (c) => c.storage.unlock(0, 'ro'), pastLimit: (c) => c.storage.unlock(-1 as never, 'ro') },
  { name: 'storage access: ro or rw', parameter: 'access', atLimit: (c) => c.storage.unlock(0, 'rw'), pastLimit: (c) => c.storage.unlock(0, 'write' as never) },
  { name: 'pairing epk: 32 bytes, not 31', parameter: 'epk', atLimit: (c) => c.auth.pairingRequest(bytes(32)), pastLimit: (c) => c.auth.pairingRequest(bytes(31)) },
  { name: 'pairing epk: 32 bytes, not 33', parameter: 'epk', atLimit: (c) => c.auth.identityProof(bytes(32)), pastLimit: (c) => c.auth.identityProof(bytes(33)) },
  { name: 'pairing pid: 32 bytes, not 33', parameter: 'pid', atLimit: (c) => c.auth.pairingReply({ pid: bytes(32), reply: 'r' }), pastLimit: (c) => c.auth.pairingReply({ pid: bytes(33), reply: 'r' }) },
  { name: 'pairing reply: not empty', parameter: 'reply', atLimit: (c) => c.auth.pairingReply({ pid: bytes(32), reply: 'r' }), pastLimit: (c) => c.auth.pairingReply({ pid: bytes(32), reply: '' }) },
  { name: 'provision userPassphrase: not empty', parameter: 'userPassphrase', atLimit: (c) => c.auth.provision({ userPassphrase: 'u', masterPassphrase: 'm', config: PROVISION_CONFIG }), pastLimit: (c) => c.auth.provision({ userPassphrase: '', masterPassphrase: 'm', config: PROVISION_CONFIG }) },
  { name: 'provision masterPassphrase: not empty', parameter: 'masterPassphrase', atLimit: (c) => c.auth.provision({ userPassphrase: 'u', masterPassphrase: 'm', config: PROVISION_CONFIG }), pastLimit: (c) => c.auth.provision({ userPassphrase: 'u', masterPassphrase: '', config: PROVISION_CONFIG }) },
  // OAS 9576-9605: provisioning text limits in bytes of UTF-8 (multi-byte cases: tests/unit/provisioning.test.ts).
  { name: 'provision config.user: 63 bytes, not 64', parameter: 'config.user', atLimit: (c) => c.auth.provision({ userPassphrase: 'u', masterPassphrase: 'm', config: { ...PROVISION_CONFIG, user: chars(63) } }), pastLimit: (c) => c.auth.provision({ userPassphrase: 'u', masterPassphrase: 'm', config: { ...PROVISION_CONFIG, user: chars(64) } }) },
  { name: 'provision config.email: 63 bytes, not 64', parameter: 'config.email', atLimit: (c) => c.auth.provision({ userPassphrase: 'u', masterPassphrase: 'm', config: { ...PROVISION_CONFIG, email: chars(63) } }), pastLimit: (c) => c.auth.provision({ userPassphrase: 'u', masterPassphrase: 'm', config: { ...PROVISION_CONFIG, email: chars(64) } }) },
  { name: 'provision config.hostname: 55 bytes, not 56', parameter: 'config.hostname', atLimit: (c) => c.auth.provision({ userPassphrase: 'u', masterPassphrase: 'm', config: { ...PROVISION_CONFIG, hostname: chars(55) } }), pastLimit: (c) => c.auth.provision({ userPassphrase: 'u', masterPassphrase: 'm', config: { ...PROVISION_CONFIG, hostname: chars(56) } }) },
  { name: 'provision config.origin: 127 bytes, not 128', parameter: 'config.origin', atLimit: (c) => c.auth.provision({ userPassphrase: 'u', masterPassphrase: 'm', config: { ...PROVISION_CONFIG, origin: chars(127) } }), pastLimit: (c) => c.auth.provision({ userPassphrase: 'u', masterPassphrase: 'm', config: { ...PROVISION_CONFIG, origin: chars(128) } }) },
  { name: 'provision config.ctx: 0, not -1', parameter: 'config.ctx', atLimit: (c) => c.auth.provision({ userPassphrase: 'u', masterPassphrase: 'm', config: { ...PROVISION_CONFIG, ctx: 0 } }), pastLimit: (c) => c.auth.provision({ userPassphrase: 'u', masterPassphrase: 'm', config: { ...PROVISION_CONFIG, ctx: -1 } }) },
  // OAS 108: the device refuses an image of 3 MiB or more.
  { name: 'firmware image: under 3 MiB', parameter: 'image', atLimit: (c) => c.system.uploadFirmware(bytes(3 * 1024 * 1024 - 1)), pastLimit: (c) => c.system.uploadFirmware(bytes(3 * 1024 * 1024)) },
  { name: 'firmware image: not empty', parameter: 'image', atLimit: (c) => c.system.uploadFirmware(bytes(1)), pastLimit: (c) => c.system.uploadFirmware(bytes(0)) },
  { name: 'firmware filename: firmware.bin or firmware.hex', parameter: 'filename', atLimit: (c) => c.system.uploadFirmware(bytes(1), { filename: 'firmware.hex' }), pastLimit: (c) => c.system.uploadFirmware(bytes(1), { filename: 'fw.bin' as never }) },
  { name: 'dashboard archive: 16 MiB, not more', parameter: 'archive', atLimit: (c) => c.system.uploadDashboard(bytes(16 * 1024 * 1024)), pastLimit: (c) => c.system.uploadDashboard(bytes(16 * 1024 * 1024 + 1)) },
  { name: 'changePassphrase newPassphrase: not empty', parameter: 'newPassphrase', atLimit: (c) => c.auth.changePassphrase('p'), pastLimit: (c) => c.auth.changePassphrase('') },
  { name: 'log list offset: 0, not -1', parameter: 'offset', atLimit: (c) => c.logger.list({ offset: 0 }), pastLimit: (c) => c.logger.list({ offset: -1 }) },
  // OAS 9064-9076: offset and limit at most 9 significant digits, limit at least 1.
  { name: 'log list offset: 999999999, not 1000000000', parameter: 'offset', atLimit: (c) => c.logger.list({ offset: 999_999_999 }), pastLimit: (c) => c.logger.list({ offset: 1_000_000_000 }) },
  { name: 'log list limit: 1, not 0', parameter: 'limit', atLimit: (c) => c.logger.list({ limit: 1 }), pastLimit: (c) => c.logger.list({ limit: 0 }) },
  { name: 'log list limit: 999999999, not 1000000000', parameter: 'limit', atLimit: (c) => c.logger.list({ limit: 999_999_999 }), pastLimit: (c) => c.logger.list({ limit: 1_000_000_000 }) },
  // OAS 9050-9062: a logger-key challenge of 32 to 64 bytes.
  { name: 'logger key challenge: 32 bytes, not 31', parameter: 'challenge', atLimit: (c) => c.logger.keyChallenge(bytes(32)), pastLimit: (c) => c.logger.keyChallenge(bytes(31)) },
  { name: 'logger key challenge: 64 bytes, not 65', parameter: 'challenge', atLimit: (c) => c.logger.keyChallenge(bytes(64)), pastLimit: (c) => c.logger.keyChallenge(bytes(65)) },
  { name: 'log file id: 8 hex characters, not 9', parameter: 'file', atLimit: (c) => c.logger.download('0000a1b2'), pastLimit: (c) => c.logger.download('0000a1b20') },
  { name: 'log file id: 8 hex characters, not 7', parameter: 'file', atLimit: (c) => c.logger.download('0000A1B2'), pastLimit: (c) => c.logger.download('0000a1b') },
  // OAS 263-268, 9199-9226: the 1.3.1 scope grammar (REQ-AUTH-028).
  { name: 'approval scope: a set of 8 values, not 9', parameter: 'scope', atLimit: (c) => c.auth.requestApproval({ epk: EPK, scope: EIGHT_SCOPES }), pastLimit: (c) => c.auth.requestApproval({ epk: EPK, scope: [...EIGHT_SCOPES, 'logger:del'] }) },
  { name: 'approval scope: one grammar value, not empty', parameter: 'scope', atLimit: (c) => c.auth.requestApproval({ epk: EPK, scope: 'keymgmt:list' }), pastLimit: (c) => c.auth.requestApproval({ epk: EPK, scope: '' }) },
  { name: 'approval ctx: 64 bytes, not 65', parameter: 'ctx', atLimit: (c) => c.auth.requestApproval({ epk: EPK, scope: 'keymgmt:list', ctx: chars(64) }), pastLimit: (c) => c.auth.requestApproval({ epk: EPK, scope: 'keymgmt:list', ctx: chars(65) }) },
  // 32 two-byte characters are 64 bytes; one more ASCII character is 65 bytes in 33 characters.
  { name: 'approval ctx: 64 bytes of UTF-8, not 65', parameter: 'ctx', atLimit: (c) => c.auth.requestApproval({ epk: EPK, scope: 'keymgmt:list', ctx: 'é'.repeat(32) }), pastLimit: (c) => c.auth.requestApproval({ epk: EPK, scope: 'keymgmt:list', ctx: `${'é'.repeat(32)}x` }) },
  { name: 'approval ctx: 4-byte characters counted as 4', parameter: 'ctx', atLimit: (c) => c.auth.requestApproval({ epk: EPK, scope: 'keymgmt:list', ctx: '😀'.repeat(16) }), pastLimit: (c) => c.auth.requestApproval({ epk: EPK, scope: 'keymgmt:list', ctx: `${'😀'.repeat(16)}x` }) },
  { name: 'approval ctx: 1 character, not 0', parameter: 'ctx', atLimit: (c) => c.auth.requestApproval({ epk: EPK, scope: 'keymgmt:list', ctx: 'c' }), pastLimit: (c) => c.auth.requestApproval({ epk: EPK, scope: 'keymgmt:list', ctx: '' }) },
  { name: 'approval note: 128 bytes, not 129', parameter: 'note', atLimit: (c) => c.auth.requestApproval({ epk: EPK, scope: 'keymgmt:list', note: chars(128) }), pastLimit: (c) => c.auth.requestApproval({ epk: EPK, scope: 'keymgmt:list', note: chars(129) }) },
  { name: 'approval note: 128 bytes of UTF-8, not 129', parameter: 'note', atLimit: (c) => c.auth.requestApproval({ epk: EPK, scope: 'keymgmt:list', note: '€'.repeat(42) + 'xx' }), pastLimit: (c) => c.auth.requestApproval({ epk: EPK, scope: 'keymgmt:list', note: '€'.repeat(43) }) },
  { name: 'approval note: 1 character, not 0', parameter: 'note', atLimit: (c) => c.auth.requestApproval({ epk: EPK, scope: 'keymgmt:list', note: 'n' }), pastLimit: (c) => c.auth.requestApproval({ epk: EPK, scope: 'keymgmt:list', note: '' }) },
  { name: 'approval epk: base64 of 32 bytes', parameter: 'epk', atLimit: (c) => c.auth.requestApproval({ epk: EPK, scope: 'keymgmt:list' }), pastLimit: (c) => c.auth.requestApproval({ epk: 'AQEB', scope: 'keymgmt:list' }) },
  { name: 'approval epk: padded, not unpadded', parameter: 'epk', atLimit: (c) => c.auth.requestApproval({ epk: EPK, scope: 'keymgmt:list' }), pastLimit: (c) => c.auth.requestApproval({ epk: EPK.slice(0, -1), scope: 'keymgmt:list' }) },
  { name: 'approval epk: standard, not URL-safe alphabet', parameter: 'epk', atLimit: (c) => c.auth.requestApproval({ epk: EPK_SPECIAL, scope: 'keymgmt:list' }), pastLimit: (c) => c.auth.requestApproval({ epk: EPK_SPECIAL.replace(/\+/g, '-').replace(/\//g, '_'), scope: 'keymgmt:list' }) },
  { name: 'approval epk: canonical, unused bits zero', parameter: 'epk', atLimit: (c) => c.auth.requestApproval({ epk: EPK, scope: 'keymgmt:list' }), pastLimit: (c) => c.auth.requestApproval({ epk: `${EPK.slice(0, -2)}F=`, scope: 'keymgmt:list' }) },
  { name: 'approval epk: no whitespace', parameter: 'epk', atLimit: (c) => c.auth.requestApproval({ epk: EPK, scope: 'keymgmt:list' }), pastLimit: (c) => c.auth.requestApproval({ epk: `${EPK.slice(0, 20)}\n${EPK.slice(20)}`, scope: 'keymgmt:list' }) },
  { name: 'redeem authreply: not empty', parameter: 'authreply', atLimit: (c) => c.auth.redeemApproval({ authreply: 'r', scope: 'keymgmt:list' }), pastLimit: (c) => c.auth.redeemApproval({ authreply: '', scope: 'keymgmt:list' }) },
  // OAS 8993-9006, 10745-10819: the attestation nonce, aud and proof arguments (REQ-SYS-036, REQ-SYS-037, REQ-API-019).
  { name: 'attestation nonce: 32 bytes, not 31', parameter: 'nonce', atLimit: (c) => c.system.attestation({ nonce: bytes(32) }), pastLimit: (c) => c.system.attestation({ nonce: bytes(31) }) },
  { name: 'attestation nonce: 64 bytes, not 65', parameter: 'nonce', atLimit: (c) => c.system.attestation({ nonce: bytes(64) }), pastLimit: (c) => c.system.attestation({ nonce: bytes(65) }) },
  { name: 'attestation token nonce: 32 bytes, not 31', parameter: 'nonce', atLimit: (c) => c.system.attestationToken({ nonce: bytes(32), aud: 'a' }), pastLimit: (c) => c.system.attestationToken({ nonce: bytes(31), aud: 'a' }) },
  { name: 'attestation token nonce: 64 bytes, not 65', parameter: 'nonce', atLimit: (c) => c.system.attestationToken({ nonce: bytes(64), aud: 'a' }), pastLimit: (c) => c.system.attestationToken({ nonce: bytes(65), aud: 'a' }) },
  { name: 'attestation token aud: 1 character, not 0', parameter: 'aud', atLimit: (c) => c.system.attestationToken({ nonce: bytes(32), aud: 'a' }), pastLimit: (c) => c.system.attestationToken({ nonce: bytes(32), aud: '' }) },
  { name: 'attestation token aud: 64 characters, not 65', parameter: 'aud', atLimit: (c) => c.system.attestationToken({ nonce: bytes(32), aud: chars(64) }), pastLimit: (c) => c.system.attestationToken({ nonce: bytes(32), aud: chars(65) }) },
  { name: 'attestation token aud: printable ASCII only', parameter: 'aud', atLimit: (c) => c.system.attestationToken({ nonce: bytes(32), aud: ' ~' }), pastLimit: (c) => c.system.attestationToken({ nonce: bytes(32), aud: 'a\u007f' }) },
  { name: 'attestation token kid: 32 hex characters, not 33', parameter: 'kid', atLimit: (c) => c.system.attestationToken({ nonce: bytes(32), aud: 'a', kid: UPPER_KID }), pastLimit: (c) => c.system.attestationToken({ nonce: bytes(32), aud: 'a', kid: `${KID}0` }) },
  { name: 'attestation token pop: with kid, not without', parameter: 'pop', atLimit: (c) => c.system.attestationToken({ nonce: bytes(32), aud: 'a', kid: KID, pop: {} }), pastLimit: (c) => c.system.attestationToken({ nonce: bytes(32), aud: 'a', pop: {} }) },
  { name: 'attestation token includeMetadata: with kid, not without', parameter: 'includeMetadata', atLimit: (c) => c.system.attestationToken({ nonce: bytes(32), aud: 'a', kid: KID, includeMetadata: true }), pastLimit: (c) => c.system.attestationToken({ nonce: bytes(32), aud: 'a', includeMetadata: true }) },
  { name: 'attestation token pop: one member, not two', parameter: 'pop', atLimit: (c) => c.system.attestationToken({ nonce: bytes(32), aud: 'a', kid: KID, pop: { enc: bytes(32) } }), pastLimit: (c) => c.system.attestationToken({ nonce: bytes(32), aud: 'a', kid: KID, pop: { enc: bytes(32), verifierEphPub: bytes(32) } }) },
  { name: 'attestation token pop.verifierEphPub: 70 bytes, not 71', parameter: 'pop.verifierEphPub', atLimit: (c) => c.system.attestationToken({ nonce: bytes(32), aud: 'a', kid: KID, pop: { verifierEphPub: bytes(70) } }), pastLimit: (c) => c.system.attestationToken({ nonce: bytes(32), aud: 'a', kid: KID, pop: { verifierEphPub: bytes(71) } }) },
  { name: 'attestation token pop.verifierEphPub: 1 byte, not 0', parameter: 'pop.verifierEphPub', atLimit: (c) => c.system.attestationToken({ nonce: bytes(32), aud: 'a', kid: KID, pop: { verifierEphPub: bytes(1) } }), pastLimit: (c) => c.system.attestationToken({ nonce: bytes(32), aud: 'a', kid: KID, pop: { verifierEphPub: bytes(0) } }) },
  { name: 'attestation token pop.ciphertext: 1088 bytes, not 1000', parameter: 'pop.ciphertext', atLimit: (c) => c.system.attestationToken({ nonce: bytes(32), aud: 'a', kid: KID, pop: { ciphertext: bytes(1088) } }), pastLimit: (c) => c.system.attestationToken({ nonce: bytes(32), aud: 'a', kid: KID, pop: { ciphertext: bytes(1000) } }) },
  { name: 'attestation token pop.ciphertext: 768 bytes, not 0', parameter: 'pop.ciphertext', atLimit: (c) => c.system.attestationToken({ nonce: bytes(32), aud: 'a', kid: KID, pop: { ciphertext: bytes(768) } }), pastLimit: (c) => c.system.attestationToken({ nonce: bytes(32), aud: 'a', kid: KID, pop: { ciphertext: bytes(0) } }) },
  { name: 'attestation token pop.enc: 1568 bytes, not 1569', parameter: 'pop.enc', atLimit: (c) => c.system.attestationToken({ nonce: bytes(32), aud: 'a', kid: KID, pop: { enc: bytes(1568) } }), pastLimit: (c) => c.system.attestationToken({ nonce: bytes(32), aud: 'a', kid: KID, pop: { enc: bytes(1569) } }) },
  { name: 'attestation token pop.enc: 133 bytes, not 134', parameter: 'pop.enc', atLimit: (c) => c.system.attestationToken({ nonce: bytes(32), aud: 'a', kid: KID, pop: { enc: bytes(133) } }), pastLimit: (c) => c.system.attestationToken({ nonce: bytes(32), aud: 'a', kid: KID, pop: { enc: bytes(134) } }) },
  { name: 'attestation token pop.enc: 32 bytes, not 0', parameter: 'pop.enc', atLimit: (c) => c.system.attestationToken({ nonce: bytes(32), aud: 'a', kid: KID, pop: { enc: bytes(32) } }), pastLimit: (c) => c.system.attestationToken({ nonce: bytes(32), aud: 'a', kid: KID, pop: { enc: bytes(0) } }) },
  { name: 'redeem scope: 44 characters, not 45', parameter: 'scope', atLimit: (c) => c.auth.redeemApproval({ authreply: 'r', scope: `keymgmt:use:${KID}` }), pastLimit: (c) => c.auth.redeemApproval({ authreply: 'r', scope: `keymgmt:use:${KID}0` }) },
];

describe('documented limits', () => {
  // verifies: REQ-API-005, REQ-API-019, REQ-API-020, REQ-SYS-012
  it.each(LIMITS)('$name: the first value past the limit is refused with zero fetch calls, the boundary value is sent', async ({ parameter, atLimit, pastLimit }) => {
    const fake = device();
    const client = conformanceClient(fake);
    const error = await pastLimit(client).then(() => undefined, (e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe(parameter);
    expect(fake.requests).toHaveLength(0);

    await atLimit(client);
    // A fresh-device operation probes the status first (REQ-SYS-017); that probe is not the operation.
    // Provisioning fetches its challenge first; the POST is the operation.
    // Provisioning and the passphrase change read something first; the POST is the operation.
    expect(operationRequests(fake).filter((r) => r.path !== '/api/system/status' && !(r.method === 'GET' && (r.path === '/api/auth/init' || r.path === '/api/system/config')))).toHaveLength(1);
  });

  it('covers every validated parameter at least once', () => {
    const parameters = new Set(LIMITS.map((limit) => limit.parameter));
    expect([...parameters].sort()).toEqual(['aad', 'access', 'alg', 'archive', 'aud', 'authreply', 'body', 'challenge', 'code', 'config.ctx', 'config.email', 'config.hostname', 'config.origin', 'config.user', 'count', 'counter', 'crt', 'ct', 'ctx', 'derivations', 'derivations[0].info', 'derivations[0].length', 'derivations[0].salt', 'descr', 'dosProtectionMode', 'email', 'enc', 'epk', 'extKid', 'file', 'filename', 'genuine', 'hkdfCtx', 'hkdfSalt', 'image', 'includeMetadata', 'info', 'iv', 'kem', 'key', 'kid', 'label', 'length', 'limit', 'mac', 'masterPassphrase', 'mode', 'msg', 'newPassphrase', 'nonce', 'note', 'offset', 'origin', 'peer', 'peer.extKid', 'peer.pubkey', 'period', 'pid', 'pop', 'pop.ciphertext', 'pop.enc', 'pop.verifierEphPub', 'pubkey', 'reply', 'salt', 'scope', 'settings', 'sign', 'slot', 'tag', 'time', 'user', 'userPassphrase', 'window', 'wipeout']);
  });
});
