/**
 * System bindings: status, version, health and check-in (M1); config read
 * (M2); config write, CSR, TLS import, self-test, attestation, firmware and
 * dashboard upload, verification and install, USB mode, reboot and shutdown
 * (M3).
 *
 * @packageDocumentation
 */
import { bytesToBase64, strictBase64ToBytes } from '../codec/base64.js';
import { validateText } from '../codec/validate.js';
import { HemAbortError, HemError, HemOperationFailedError, HemProtocolError, HemTimeoutError, HemUnreachableError, HemUnsupportedError, HemValidationError } from '../errors.js';
import type { CheckinRelay } from '../relay/checkin.js';
import { type TlsRecoveryRelay, isTlsBundleObject } from '../relay/tls-recovery.js';
import { guardRelay, isString } from '../relay/http.js';
import { type BodySource, type CallOptions, MAX_TIMER_MS, bodyBytes } from '../transport/transport.js';
import {
  type BindingContext,
  type Invocation,
  type OperationSpec,
  type ResponseObject,
  type RestartResult,
  invoke,
  invokeRaw,
  invokeRestart,
  optional,
  unsupportedOn404,
  unsupportedUpload,
  readBase64,
  readBoolean,
  readHex,
  readInteger,
  readNumber,
  readString,
  readStringArray,
} from './core.js';

export const SYSTEM_STATUS: OperationSpec = {
  name: 'system.status',
  group: 'system',
  method: 'GET',
  path: '/api/system/status',
  scope: null,
  tlsOnly: false,
  required: ['ctx', 'uptime', 'temp', 'fls_state'],
};

export const SYSTEM_VERSION: OperationSpec = {
  name: 'system.version',
  group: 'system',
  method: 'GET',
  path: '/api/system/version',
  scope: null,
  tlsOnly: false,
  required: ['hwv', 'fwv', 'fwk', 'fws'],
};

export const SYSTEM_CHECKIN_GET: OperationSpec = {
  name: 'system.getCheckin',
  group: 'system',
  method: 'GET',
  path: '/api/system/checkin',
  scope: null,
  tlsOnly: false,
  required: ['check'],
};

export const SYSTEM_CHECKIN_POST: OperationSpec = {
  name: 'system.postCheckin',
  group: 'system',
  method: 'POST',
  path: '/api/system/checkin',
  scope: null,
  tlsOnly: false,
  required: ['status'],
};

/** Operations of this module. */
export const SYSTEM_CONFIG: OperationSpec = {
  name: 'system.config',
  group: 'system',
  method: 'GET',
  path: '/api/system/config',
  scope: 'system:config',
  tlsOnly: false,
  required: [
    'iat',
    'uts',
    'eid',
    'eid_sign',
    'user',
    'email',
    'hostname',
    'dnsd',
    'trusted_ts',
    'trusted_backend',
    'allow_keysearch',
    'origin',
    'ctx',
    'ip',
    'http_option_hsts',
    'http_option_dosprot_mode',
    'spk',
    'nonce',
  ],
};

/**
 * The three M3 uses of `POST /api/system/config` that are not dangerous:
 * general settings, CSR generation and TLS import. Wipe and user-key
 * rotation use the same endpoint through their own calls (REQ-API-012).
 * On a device that is not initialised the endpoint is the unauthenticated
 * TLS bootstrap (OAS 2170-2189); otherwise it needs `system:config`
 * (OAS 2230-2235).
 */
export const SYSTEM_CONFIG_WRITE: OperationSpec = {
  name: 'system.updateConfig',
  group: 'system',
  method: 'POST',
  path: '/api/system/config',
  scope: 'system:config',
  tlsOnly: false,
  required: ['updated'],
  freshDevice: true,
};

export const SYSTEM_CSR: OperationSpec = {
  ...SYSTEM_CONFIG_WRITE,
  name: 'system.generateCsr',
  required: ['csr'],
};

export const SYSTEM_TLS_IMPORT: OperationSpec = {
  ...SYSTEM_CONFIG_WRITE,
  name: 'system.importTls',
  // A fresh device answers with an empty body; an initialised one with the update result.
  required: [],
  emptyResponse: true,
};

/** The install leg of TLS recovery: the cloud's bundle, verbatim, on the configuration write. */
export const SYSTEM_TLS_RECOVER: OperationSpec = {
  ...SYSTEM_TLS_IMPORT,
  name: 'system.recoverTls',
};

export const SYSTEM_SELFTEST: OperationSpec = {
  name: 'system.selftest',
  group: 'system',
  method: 'GET',
  path: '/api/system/selftest',
  // Any token is accepted by the device; the library uses the configuration scope.
  scope: 'system:config',
  tlsOnly: false,
  required: ['fls_state', 'selftest_ts', 'repo_stats'],
  freshDevice: true,
};

export const SYSTEM_ATTESTATION: OperationSpec = {
  name: 'system.attestation',
  group: 'system',
  method: 'GET',
  path: '/api/system/config/attestation',
  scope: 'system:config',
  tlsOnly: false,
  required: ['genuine'],
  mscOnly: true,
  freshDevice: true,
};

export const SYSTEM_ATTESTATION_WRITE: OperationSpec = {
  name: 'system.writeAttestationCertificate',
  group: 'system',
  method: 'POST',
  path: '/api/system/config/provisioning',
  scope: null,
  tlsOnly: false,
  required: [],
  emptyResponse: true,
  mscOnly: true,
};

/** Uploads: the raw file with `Content-Disposition`, staged on mass-storage hardware (OAS 3471-3533). */
export const SYSTEM_UPLOAD_FIRMWARE: OperationSpec = {
  name: 'system.uploadFirmware',
  group: 'system',
  method: 'POST',
  path: '/api/system/upgrade/upload_fw',
  scope: 'system:upgrade',
  tlsOnly: false,
  required: [],
  emptyResponse: true,
  mscOnly: true,
  freshDevice: true,
};

export const SYSTEM_UPLOAD_DASHBOARD: OperationSpec = {
  ...SYSTEM_UPLOAD_FIRMWARE,
  name: 'system.uploadDashboard',
  path: '/api/system/upgrade/upload_ui',
};

/** The wipe: `{wipeout: true}` on the configuration write; the device answers, closes and reboots wiped (OAS 2318-2322, 2411-2414). */
export const SYSTEM_WIPE: OperationSpec = {
  name: 'system.wipe',
  group: 'system',
  method: 'POST',
  path: '/api/system/config',
  scope: 'system:config',
  tlsOnly: false,
  required: [],
  emptyResponse: true,
  restarts: true,
};

/** Asynchronous verification of a staged upload: 201 started, 202 running, 200 verified, 406 failed, 404 nothing uploaded (OAS 3180-3184). */
export const SYSTEM_CHECK_FIRMWARE: OperationSpec = {
  name: 'system.checkFirmware',
  group: 'system',
  method: 'GET',
  path: '/api/system/upgrade/check_fw',
  scope: 'system:upgrade',
  tlsOnly: false,
  required: [],
  emptyResponse: true,
  mscOnly: true,
  freshDevice: true,
};

export const SYSTEM_CHECK_DASHBOARD: OperationSpec = {
  ...SYSTEM_CHECK_FIRMWARE,
  name: 'system.checkDashboard',
  path: '/api/system/upgrade/check_ui',
};

/** Install the verified firmware: the device reboots into its bootloader, no further HTTP traffic (OAS 3221-3226, 3250). */
export const SYSTEM_INSTALL_FIRMWARE: OperationSpec = {
  name: 'system.installFirmware',
  group: 'system',
  method: 'GET',
  path: '/api/system/upgrade/install_fw',
  scope: 'system:upgrade',
  tlsOnly: false,
  required: [],
  emptyResponse: true,
  mscOnly: true,
  freshDevice: true,
  restarts: true,
};

/** Activate the verified dashboard: answers normally, no restart (OAS 3353-3361). */
export const SYSTEM_INSTALL_DASHBOARD: OperationSpec = {
  name: 'system.activateDashboard',
  group: 'system',
  method: 'GET',
  path: '/api/system/upgrade/install_ui',
  scope: 'system:upgrade',
  tlsOnly: false,
  required: [],
  emptyResponse: true,
  mscOnly: true,
  freshDevice: true,
};

/** Reboot into USB mode: the device leaves the network (OAS 3085-3089). */
export const SYSTEM_USB_MODE: OperationSpec = {
  name: 'system.rebootIntoUsbMode',
  group: 'system',
  method: 'GET',
  path: '/api/system/upgrade/usbmode',
  scope: 'system:upgrade',
  tlsOnly: false,
  required: [],
  emptyResponse: true,
  freshDevice: true,
  restarts: true,
};

export const SYSTEM_REBOOT: OperationSpec = {
  name: 'system.reboot',
  group: 'system',
  method: 'GET',
  path: '/api/system/reboot',
  scope: 'system:config',
  tlsOnly: false,
  required: [],
  emptyResponse: true,
  restarts: true,
  freshDevice: true,
};

export const SYSTEM_SHUTDOWN: OperationSpec = {
  name: 'system.shutdown',
  group: 'system',
  method: 'GET',
  path: '/api/system/shutdown',
  scope: 'system:shutdown',
  tlsOnly: false,
  required: [],
  emptyResponse: true,
  restarts: true,
};

export const SYSTEM_OPERATIONS: readonly OperationSpec[] = [
  SYSTEM_STATUS,
  SYSTEM_VERSION,
  SYSTEM_CHECKIN_GET,
  SYSTEM_CHECKIN_POST,
  SYSTEM_CONFIG,
  SYSTEM_CONFIG_WRITE,
  SYSTEM_CSR,
  SYSTEM_TLS_IMPORT,
  SYSTEM_TLS_RECOVER,
  SYSTEM_WIPE,
  SYSTEM_SELFTEST,
  SYSTEM_ATTESTATION,
  SYSTEM_ATTESTATION_WRITE,
  SYSTEM_UPLOAD_FIRMWARE,
  SYSTEM_UPLOAD_DASHBOARD,
  SYSTEM_CHECK_FIRMWARE,
  SYSTEM_CHECK_DASHBOARD,
  SYSTEM_INSTALL_FIRMWARE,
  SYSTEM_INSTALL_DASHBOARD,
  SYSTEM_USB_MODE,
  SYSTEM_REBOOT,
  SYSTEM_SHUTDOWN,
];

/**
 * General device settings that {@link SystemApi.updateConfig} can change.
 * Names follow {@link DeviceConfig}; every field is optional and only the
 * given ones are sent. `hostname` and `ip` cannot be changed after
 * provisioning (OAS 10666-10669); the dangerous uses of the endpoint (wipe, user-key
 * rotation, TLS import, CSR) have their own calls and are refused here.
 */
export interface ConfigUpdate {
  /** Owner's user label, 1 to 63 printable ASCII characters (`user`). */
  user?: string | undefined;
  /** Owner's e-mail address, 1 to 63 printable ASCII characters (no format check). */
  email?: string | undefined;
  /** Browser origin allow-list (`origin`), 1 to 127 printable ASCII characters, for example `*` or `https://app.example.com`. */
  origin?: string | undefined;
  /** Trusted-time option (`trusted_ts`). */
  trustedTime?: boolean | undefined;
  /** Trusted-backend option (`trusted_backend`): check-in replies may carry management actions. */
  trustedBackend?: boolean | undefined;
  /** Whether key search is allowed (`allow_keysearch`). */
  allowKeysearch?: boolean | undefined;
  /** Context number, 0 or more (`ctx`). */
  ctx?: number | undefined;
  /** HTTP Strict Transport Security option (`http_option_hsts`). */
  hsts?: boolean | undefined;
  /** Denial-of-service protection mode, 0 to 4 (`http_option_dosprot_mode`). */
  dosProtectionMode?: number | undefined;
  /** Mass-storage hardware: DNS daemon option (`dnsd`). */
  dnsd?: boolean | undefined;
  /** Mass-storage hardware: storage mode (`storage_mode`); changing the disk 1 crypto mode reformats it. */
  storageMode?: number | undefined;
  /**
   * Mass-storage hardware: disk 0 size in sectors (`storage_disk0size`).
   * **Changing it reformats the storage** (OAS 10651-10657).
   */
  storageDisk0Size?: number | undefined;
}

/** Key-repository statistics reported by the self-test. */
export interface RepositoryStats {
  readonly total: number;
  readonly deleted: number;
  readonly invalid: number;
  readonly fragmented: number;
  readonly freeslots: number;
}

/** Result of {@link SystemApi.selftest}. */
export interface SelftestResult {
  /** Result of this run (`fls_state`); 0 means every check passed. */
  readonly flsState: number;
  /** When this run happened, Unix seconds (`selftest_ts`). */
  readonly selftestTs: number;
  /** Key-repository statistics (`repo_stats`). */
  readonly repoStats: RepositoryStats;
  /** When the previous self-test ran, when reported (`last_selftest_ts`). */
  readonly lastSelftestTs?: number;
  /** Result of the previous run, when reported (`last_fls_state`). */
  readonly lastFlsState?: number;
  /** When the entropy test last ran, when reported (`last_entropytest_ts`). */
  readonly lastEntropytestTs?: number;
  /** When the known-answer tests last ran, when reported (`last_kat_ts`). */
  readonly lastKatTs?: number;
  /** `true` while a known-answer test is running (`kat_busy`); absent otherwise. */
  readonly katBusy?: boolean;
  /** Mass-storage hardware: secure-element status, when reported (`se_state`). */
  readonly seState?: number;
}

/** Result of {@link SystemApi.attestation}. */
export interface AttestationMaterial {
  /** Timestamped attestation proof token, signed by the secure element. */
  readonly genuine: string;
  /** PEM certificate signing request; a fresh secure element only. */
  readonly csr?: string;
  /** DER attestation public key; a fresh secure element only. */
  readonly key?: Uint8Array;
  /** DER attestation certificate; a provisioned secure element only. */
  readonly crt?: Uint8Array;
}

/** Input of {@link SystemApi.writeAttestationCertificate}. */
export interface AttestationCertificate {
  /** The `genuine` proof token from {@link SystemApi.attestation}. */
  genuine: string;
  /** DER certificate; it must embed the secure element's slot-0 public key. */
  crt: Uint8Array;
}

/**
 * Largest firmware image the device accepts, in bytes: 3 145 727, one byte
 * under 3 MiB. The device refuses an image of 3 MiB or more with 413
 * (OAS 108, 3541-3552); the M3 development builds allowed exactly 3 MiB
 * (see docs/MIGRATION-1.0.md).
 */
// implements: REQ-SYS-020
export const MAX_FIRMWARE_BYTES = 3 * 1024 * 1024 - 1;
/** Largest dashboard archive the device accepts, in bytes (16 MiB, OAS 107). */
export const MAX_DASHBOARD_BYTES = 16 * 1024 * 1024;
/** File names the device accepts for a firmware image; the later check looks for one of them. */
export const FIRMWARE_FILENAMES = Object.freeze(['firmware.bin', 'firmware.hex'] as const);
/** A firmware image file name. */
export type FirmwareFilename = (typeof FIRMWARE_FILENAMES)[number];

/** Options of {@link SystemApi.uploadFirmware}. */
export interface FirmwareUploadOptions extends CallOptions {
  /** The file name sent in `Content-Disposition`; default `firmware.bin`. */
  filename?: FirmwareFilename | undefined;
}

/** Default interval between polls of an upgrade verification, in milliseconds. */
export const DEFAULT_UPGRADE_POLL_INTERVAL_MS = 5_000;
/** Default overall time limit of an upgrade verification, in milliseconds. */
export const DEFAULT_UPGRADE_CHECK_TIMEOUT_MS = 300_000;

/** Options of {@link SystemApi.checkFirmware} and {@link SystemApi.checkDashboard}. */
export interface UpgradeCheckOptions extends CallOptions {
  /** Interval between polls, in milliseconds; default 5 000. */
  intervalMs?: number | undefined;
  /** Overall time limit of the whole verification, in milliseconds; default 300 000. `timeoutMs` limits each poll. */
  totalTimeoutMs?: number | undefined;
}

/** Result of an upgrade verification. */
export interface UpgradeCheckResult {
  /** `true` when the device verified the staged file (200), `false` when verification failed (406). */
  readonly verified: boolean;
}

function positiveMs(value: number | undefined, fallback: number, parameter: string): number {
  if (value === undefined) return fallback;
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > MAX_TIMER_MS) {
    throw new HemValidationError(`Invalid ${parameter}: must be a positive number of milliseconds up to ${MAX_TIMER_MS}`, { parameter });
  }
  return value;
}

function pollAbort(operation: string, signal: AbortSignal): HemAbortError {
  return new HemAbortError(`${operation}: cancelled by the caller`, { operation, cause: signal.reason });
}

function pollSleep(ms: number, operation: string, signal: AbortSignal | undefined): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(pollAbort(operation, signal));
      return;
    }
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(pollAbort(operation, signal as AbortSignal));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/** Result of {@link SystemApi.updateConfig}. */
export interface ConfigUpdateResult {
  /** Whether any persisted setting actually changed. */
  readonly updated: boolean;
  /** Present (`true`) when the change takes effect only after a reboot. */
  readonly rebootRequired?: boolean;
}

/** Result of {@link SystemApi.generateCsr}. */
export interface CsrResult {
  /** The certificate signing request in PEM. */
  readonly csr: string;
  /** Hardware attestation token, when the device sends one alongside the CSR. */
  readonly genuine?: string;
}

/** A certificate chain alone: replaces the stored certificate, the device keeps its private key. */
export interface TlsCertificate {
  /** DER certificate (chain). */
  crt: Uint8Array;
}

/**
 * A full TLS bundle for a device without TLS material: the private key
 * encrypted for the device's secure element, as the contract describes
 * (OAS 10422-10460).
 */
export interface TlsBundle {
  /** DER P-256 ephemeral public key the private key was encrypted with (`emp`). */
  emp: Uint8Array;
  /**
   * The encrypted private key, `"<base64 IV>.<base64 AES-256-CBC ciphertext>"`, exactly 113 characters (`key`):
   * the 16-byte IV and the 64-byte ciphertext, each in canonical padded standard base64; any other form is refused.
   */
  key: string;
  /** DER certificate (chain). */
  crt: Uint8Array;
}

/** Result of {@link SystemApi.importTls}. */
export interface TlsImportResult {
  /** `true` when the device needs a reboot for the material to be served; a factory-fresh device starts HTTPS at once. */
  readonly rebootRequired: boolean;
}

/** Length of the encrypted private key string of a TLS bundle. */
export const TLS_BUNDLE_KEY_LENGTH = 113;

const SETTING_FIELDS: Readonly<Record<keyof ConfigUpdate, { wire: string; check: (value: unknown, parameter: string) => void }>> = {
  // implements: REQ-SYS-012, REQ-API-020 — 1..63 / 1..63 / 1..127 printable ASCII (OAS 10561-10577): a byte is a character.
  user: { wire: 'user', check: (v, p) => validateText(v, p, { min: 1, max: 63, printable: true }) },
  email: { wire: 'email', check: (v, p) => validateText(v, p, { min: 1, max: 63, printable: true }) },
  origin: { wire: 'origin', check: (v, p) => validateText(v, p, { min: 1, max: 127, printable: true }) },
  trustedTime: { wire: 'trusted_ts', check: requireBoolean },
  trustedBackend: { wire: 'trusted_backend', check: requireBoolean },
  allowKeysearch: { wire: 'allow_keysearch', check: requireBoolean },
  ctx: { wire: 'ctx', check: (v, p) => requireInteger(v, p, 0) },
  hsts: { wire: 'http_option_hsts', check: requireBoolean },
  dosProtectionMode: { wire: 'http_option_dosprot_mode', check: (v, p) => requireInteger(v, p, 0, 4) },
  dnsd: { wire: 'dnsd', check: requireBoolean },
  storageMode: { wire: 'storage_mode', check: (v, p) => requireInteger(v, p, 0) },
  storageDisk0Size: { wire: 'storage_disk0size', check: (v, p) => requireInteger(v, p, 0) },
};

function invalid(parameter: string, problem: string): never {
  throw new HemValidationError(`Invalid ${parameter}: ${problem}`, { parameter });
}

function requireBoolean(value: unknown, parameter: string): void {
  if (typeof value !== 'boolean') invalid(parameter, 'must be a boolean');
}

function requireInteger(value: unknown, parameter: string, min: number, max = Number.MAX_SAFE_INTEGER): void {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    invalid(parameter, max === Number.MAX_SAFE_INTEGER ? `must be a whole number of ${min} or more` : `must be a whole number from ${min} to ${max}`);
  }
}

function requireBytes(value: unknown, parameter: string): Uint8Array {
  if (!(value instanceof Uint8Array) || value.length === 0) invalid(parameter, 'must be a non-empty Uint8Array');
  return value;
}

/**
 * The wire body of a settings update: only the given settings, each checked;
 * any key outside the settings — `wipeout` above all — is refused.
 */
// implements: REQ-API-012, REQ-SYS-012
function settingsBody(settings: unknown): Record<string, unknown> {
  if (typeof settings !== 'object' || settings === null || Array.isArray(settings)) invalid('settings', 'must be an object of settings');
  const body: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(settings as Record<string, unknown>)) {
    if (value === undefined) continue;
    const field = Object.hasOwn(SETTING_FIELDS, name) ? SETTING_FIELDS[name as keyof ConfigUpdate] : undefined;
    if (!field) invalid(name, 'is not a general setting; wipe, user-key rotation, TLS import and CSR generation have their own calls');
    field.check(value, name);
    body[field.wire] = value;
  }
  if (Object.keys(body).length === 0) invalid('settings', 'must contain at least one setting');
  return body;
}

/**
 * The encrypted private key of a TLS bundle, forwarded as given: exactly
 * 113 characters, the strict canonical base64 of the 16-byte IV, `.`, and
 * the strict canonical base64 of the 64-byte ciphertext (OAS 362-366,
 * 10440-10447).
 */
// implements: REQ-API-018, REQ-SYS-014
function tlsBundleKey(key: unknown): string {
  const parts = typeof key === 'string' && key.length === TLS_BUNDLE_KEY_LENGTH ? key.split('.') : [];
  const iv = parts.length === 2 ? strictBase64ToBytes(parts[0] as string) : undefined;
  const ciphertext = parts.length === 2 ? strictBase64ToBytes(parts[1] as string) : undefined;
  if (iv?.length !== 16 || ciphertext?.length !== 64) {
    invalid('key', `must be "<base64 16-byte IV>.<base64 64-byte ciphertext>" in canonical padded standard base64, exactly ${TLS_BUNDLE_KEY_LENGTH} characters`);
  }
  return key as string;
}

/** The wire `tls` object of a TLS import. */
// implements: REQ-SYS-014
function tlsBody(material: unknown): Record<string, string> {
  if (typeof material !== 'object' || material === null) invalid('material', 'must be {crt} or {emp, key, crt}');
  const m = material as Record<string, unknown>;
  const extra = Object.keys(m).filter((k) => !['emp', 'key', 'crt'].includes(k) && m[k] !== undefined);
  if (extra.length > 0) invalid(extra[0] as string, 'is not part of a TLS import');
  const tls: Record<string, string> = { crt: bytesToBase64(requireBytes(m['crt'], 'crt')) };
  if (m['emp'] === undefined && m['key'] === undefined) return tls;
  if (m['emp'] === undefined || m['key'] === undefined) invalid('material', 'a bundle needs emp, key and crt together; a certificate alone needs only crt');
  tls['emp'] = bytesToBase64(requireBytes(m['emp'], 'emp'));
  tls['key'] = tlsBundleKey(m['key']);
  return tls;
}

/**
 * The names of the device policy, in the order the library sends them
 * (OAS 380-384, 9658-9664). The policy is set once, at provisioning
 * (`ProvisionConfig.policy`), and is read-only afterwards; a name that is
 * absent is off.
 *
 * - `raw_ecdh_enabled`: ECDH without `alg` may return the raw shared secret
 *   (a key created with mode `ECDH_RAW` may do so without it, OAS 474-477).
 * - `pubkey_in_search`: key search may return public keys.
 * - `pubkey_in_list`: key list may return public keys.
 *
 * @since M4
 */
// implements: REQ-AUTH-031
export const DEVICE_POLICY_NAMES = Object.freeze(['raw_ecdh_enabled', 'pubkey_in_search', 'pubkey_in_list'] as const);

/** One name of the device policy; see {@link DEVICE_POLICY_NAMES}. */
export type DevicePolicyName = (typeof DEVICE_POLICY_NAMES)[number];

/**
 * Device configuration and identity, as read by {@link SystemApi.config}.
 * Field names follow the device's (`eid_sign` → `eidSign`); key material is
 * bytes. Fields the device sends only on some builds are optional.
 */
export interface DeviceConfig {
  /** When the configuration was created, Unix seconds (`iat`). */
  readonly createdAt: number;
  /** When the configuration was last updated, Unix seconds (`uts`). */
  readonly updatedAt: number;
  /** Device instance UUID, when the device reports one (`instanceid`). */
  readonly instanceid?: string;
  /** X25519 identity public key (`eid`). */
  readonly eid: Uint8Array;
  /** Ed25519 signing public key (`eid_sign`). */
  readonly eidSign: Uint8Array;
  /** Owner's user label. */
  readonly user: string;
  /** Owner's e-mail address. */
  readonly email: string;
  /** Configured hostname. */
  readonly hostname: string;
  /** DNS daemon option (`dnsd`). */
  readonly dnsd: boolean;
  /** Trusted-time option (`trusted_ts`); the same setting `system.status` reports as `trustedTime`. */
  readonly trustedTime: boolean;
  /** Trusted-backend option (`trusted_backend`): check-in replies may carry management actions. */
  readonly trustedBackend: boolean;
  /** Whether key search is allowed (`allow_keysearch`). */
  readonly allowKeysearch: boolean;
  /** Browser origin allow-list (`origin`), for example `*` or `https://app.example.com`. */
  readonly origin: string;
  /** Configured context number. */
  readonly ctx: number;
  /** Device address in CIDR form (`ip`), for example `192.168.7.1/24`. */
  readonly ip: string;
  /** HTTP Strict Transport Security option (`http_option_hsts`). */
  readonly hsts: boolean;
  /** Denial-of-service protection mode, 0 to 4 (`http_option_dosprot_mode`). */
  readonly dosProtectionMode: number;
  /** Mass-storage hardware: secure-element serial, when reported (`genuine_id`). */
  readonly genuineId?: string;
  /** Mass-storage hardware: storage mode, when reported (`storage_mode`). */
  readonly storageMode?: number;
  /** Mass-storage hardware: disk 0 size in sectors, when reported (`storage_disk0size`). */
  readonly storageDisk0Size?: number;
  /** Mass-storage hardware: total usable sectors, when reported (`storage_capacity`). */
  readonly storageCapacity?: number;
  /** Session X25519 public key for the user-key rotation of config write (`spk`). */
  readonly spk: Uint8Array;
  /** Fresh nonce to echo in a user-key rotation (`nonce`). */
  readonly nonce: Uint8Array;
}

/**
 * Device status. The device leaves fields out instead of sending defaults;
 * this result states them explicitly.
 */
export interface SystemStatus {
  /** `false` only when the device is not initialised (`inited: false`). */
  readonly initialised: boolean;
  /** Whether the device clock is set (`ts` or `time` present). */
  readonly clockSet: boolean;
  /** Device time, Unix seconds; present only when the clock is set. */
  readonly time?: number;
  /** Device time as RFC 3339 UTC text; present only when the clock is set. */
  readonly ts?: string;
  /** Configured context number. */
  readonly ctx: number;
  /** Seconds since boot. */
  readonly uptime: number;
  /** Device temperature. */
  readonly temp: number;
  /** Latched self-test fault state; 0 means healthy. */
  readonly flsState: number;
  /** `false` only when the trusted-time option is off (`tts: false`). */
  readonly trustedTime: boolean;
  /** `true` right after a firmware upgrade completed. */
  readonly fwUpgrade: boolean;
  /** HTTPS server status; reported only when the request was made over plain HTTP. */
  readonly https?: boolean;
  /** Configured hostname; reported only when the request's host does not match it. */
  readonly hostname?: string;
  /** Mass-storage hardware only: per-slot `"<sectors>:rw|ro|-"` strings. */
  readonly storage?: readonly string[];
  /** Mass-storage hardware only: disk-format task progress (`"status<N>"` or `"done"`). */
  readonly format?: string;
}

/** Hardware and firmware identity. */
export interface SystemVersion {
  /** Hardware version, for example `"PPA rev 2.2"`. */
  readonly hwv: string;
  /** Firmware name from the signed image footer; compare with `HEM_API_VERSION`. */
  readonly fwv: string;
  /** Firmware public key. */
  readonly fwk: Uint8Array;
  /** Firmware signature. */
  readonly fws: Uint8Array;
  /** Bootloader name, when the device reports it. */
  readonly blv?: string;
  /** Bootloader public key, when the device reports it. */
  readonly blk?: Uint8Array;
  /** Bootloader signature, when the device reports it. */
  readonly bls?: Uint8Array;
  /** Mass-storage hardware: SD card CSD register, when the device reports it. */
  readonly sdCsd?: Uint8Array;
  /** Mass-storage hardware: SD card CID register, when the device reports it. */
  readonly sdCid?: Uint8Array;
  /** Mass-storage hardware: dashboard version hash, when the device reports it. */
  readonly uis?: Uint8Array;
}

/**
 * Result of {@link SystemApi.health}. `healthy` is true only when all four
 * facts are true.
 */
export interface HealthReport {
  /** The device answered the status request. */
  readonly reachable: boolean;
  /** The device is initialised. */
  readonly initialised: boolean;
  /** No latched self-test fault (`fls_state` is 0). */
  readonly selfTestOk: boolean;
  /** The device clock is set (login needs it). */
  readonly clockSet: boolean;
  /** All four of the above. */
  readonly healthy: boolean;
  /** The status result, when the device answered with one. */
  readonly status?: SystemStatus;
  /** Why the status could not be read, when it could not. */
  readonly error?: HemError;
}

/** Result of check-in step 2. */
export interface CheckinResult {
  /** Executed action: `OK`, `L`, `W`, `R`, `B`, `U`, or `???`. */
  readonly status: string;
  /** Result of a pushed TLS certificate install (`OK` or `ERROR`), when one was pushed. */
  readonly newcrt?: string;
  /** Newly available firmware signature, when reported. */
  readonly newfws?: string;
  /** Mass-storage hardware: newly available dashboard signature, when reported. */
  readonly newuis?: string;
}

/** Copy the defined entries of `values` into a new object. */
function defined<T extends object>(values: T): T {
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined)) as T;
}

/** `client.system`: device-wide calls. */
export interface SystemApi {
  /**
   * One-call health check for a circuit breaker: reachable, initialised, no
   * latched self-test fault, clock set. Makes exactly one request, the status
   * request. An unreachable device or an elapsed time limit is reported as
   * `reachable: false` rather than thrown; so is any other failure of the
   * status request, with `error` set. A caller abort still throws
   * `HemAbortError`.
   *
   * @remarks Token scope: none. Introduced in M1.
   */
  health(options?: CallOptions): Promise<HealthReport>;

  /**
   * Check-in step 1: the device-signed check-in token (`check`), to be
   * relayed to the check-in backend unmodified.
   *
   * Device call: `GET /api/system/checkin`.
   *
   * @remarks Token scope: none. Introduced in M1.
   */
  getCheckin(options?: CallOptions): Promise<string>;

  /**
   * Check-in step 2: hand the backend's reply (`checked`) to the device.
   *
   * The device validates the reply (signature, nonce, trusted issuer) and
   * sets its clock from it. When the device's trusted-backend option is on,
   * it also executes the management action the reply carries:
   * - `OK`: none;
   * - `L`: lock — erases the user key;
   * - `W`: wipes the device and reboots;
   * - `R`: report;
   * - `B`: soft-brick — stops the web servers;
   * - `U`: forces a firmware upgrade.
   *
   * With the option off, actions are suppressed. Only relay replies you
   * trust. A rejected reply (invalid, unknown nonce, untrusted issuer)
   * raises `HemUnauthenticatedError`; no login is attempted.
   *
   * Device call: `POST /api/system/checkin`.
   *
   * @remarks Token scope: none. Introduced in M1.
   */
  postCheckin(checked: string, options?: CallOptions): Promise<CheckinResult>;

  /**
   * Complete check-in in one call: {@link SystemApi.getCheckin}, the client's check-in
   * relay, then {@link SystemApi.postCheckin}, each value passed on unchanged. A
   * failure's `operation` names its leg (`system.getCheckin`,
   * `relay.checkin`, `system.postCheckin`). See {@link SystemApi.postCheckin} for the
   * management actions a backend reply can trigger.
   *
   * @throws HemUnsupportedError when the client has no check-in relay.
   * @remarks Token scope: none. Introduced in M1.
   */
  checkin(options?: CallOptions): Promise<CheckinResult>;

  /**
   * Device status: liveness, initialisation, clock and self-test fault state.
   * Works on any device in any state.
   *
   * Device call: `GET /api/system/status`.
   *
   * @remarks Token scope: none. Introduced in M1.
   */
  status(options?: CallOptions): Promise<SystemStatus>;

  /**
   * The device configuration and identity keys: owner, hostname and
   * address, origin allow-list, option flags, the identity and signing
   * public keys, and the session key and nonce that a configuration write
   * with user-key rotation needs. Read-only here; configuration write is a
   * later milestone.
   *
   * Device call: `GET /api/system/config`.
   *
   * @remarks Token scope: `system:config`. Introduced in M2.
   */
  config(options?: CallOptions): Promise<DeviceConfig>;

  /**
   * Hardware, firmware and bootloader identity. Compare `fwv` with
   * `HEM_API_VERSION` to check compatibility.
   *
   * Device call: `GET /api/system/version`.
   *
   * @remarks Token scope: none. Introduced in M1.
   */
  version(options?: CallOptions): Promise<SystemVersion>;

  /**
   * Change general device settings: only the given ones are sent, as a
   * partial update. Changing `storageDisk0Size` **reformats the storage**
   * (OAS 10651-10657). Dangerous uses of the same endpoint — wipe, user-key rotation,
   * TLS import, CSR generation — are separate calls and any such field here
   * is refused with `HemValidationError` before anything is sent.
   *
   * A 400 means at least one setting failed validation and nothing was
   * changed; the device's JSON body, in the shape of the result, is on
   * `HemBadRequestError.body`. On a factory-fresh device the call is sent
   * without a token (the device then expects TLS material; see
   * {@link SystemApi.importTls}).
   *
   * Device call: `POST /api/system/config`.
   *
   * @remarks Token scope: `system:config`. Introduced in M3.
   */
  updateConfig(settings: ConfigUpdate, options?: CallOptions): Promise<ConfigUpdateResult>;

  /**
   * Make the device generate a certificate signing request from its stored
   * TLS private key, with its current hostname and e-mail. The device
   * ignores the request when TLS material is imported in the same call, so
   * this call never carries any.
   *
   * Device call: `POST /api/system/config` with `gen_csr`.
   *
   * @throws HemProtocolError when the device answers 200 without a CSR.
   * @remarks Token scope: `system:config`. Introduced in M3.
   */
  generateCsr(options?: CallOptions): Promise<CsrResult>;

  /**
   * Import TLS material: a certificate (chain) alone, which replaces the
   * stored certificate and keeps the device's private key, or a full bundle
   * (`emp`, `key`, `crt`) that restores TLS on a device that has none. This
   * is the working way to renew the device certificate — firmware 1.2.2
   * does not install certificates delivered by check-in. An initialised
   * device serves the new material after a reboot (`rebootRequired`); a
   * factory-fresh device, where the call is sent without a token, starts
   * HTTPS at once. Works on an `http:` client, since a device without TLS
   * material serves only plain HTTP.
   *
   * Device call: `POST /api/system/config` with `tls`.
   *
   * @remarks Token scope: `system:config`. Introduced in M3.
   */
  importTls(material: TlsCertificate | TlsBundle, options?: CallOptions): Promise<TlsImportResult>;

  /**
   * Restore the TLS material of a device that has none — the state after a
   * wipe, when the device serves plain HTTP only and a certificate alone
   * cannot help. The device's attestation token is presented to the
   * client's TLS-recovery relay (by default the Encedo provisioning cloud),
   * and the bundle it issues, whose private key is encrypted to the
   * device's secure element, is written to the device exactly as received.
   * The device serves HTTPS after a reboot, which this call leaves to you
   * ({@link SystemApi.reboot}). Use it on the device's `http:` URL; on a
   * factory-fresh device the write is sent without a token.
   *
   * Device calls: `GET /api/system/config/attestation`, then
   * `POST /api/system/config` with `{tls: <bundle>}`.
   *
   * @throws HemUnsupportedError when the client has no TLS-recovery relay, or the hardware has no secure element.
   * @throws HemRelayError when the cloud answers with an error or no usable bundle.
   * @remarks Token scope: `system:config`. Introduced in M3.
   */
  recoverTls(options?: CallOptions): Promise<TlsImportResult>;

  /**
   * Run the device's full self-test suite synchronously and return its
   * results and the key-repository statistics. It re-runs every check and
   * updates the latched fault state that {@link SystemApi.status} reports;
   * it takes about 5 seconds on the device, within the default time limit.
   * The device accepts any token; on a factory-fresh device the call is
   * sent without one.
   *
   * Device call: `GET /api/system/selftest`.
   *
   * @remarks Token scope: `system:config` (any scope is accepted). Introduced in M3.
   */
  selftest(options?: CallOptions): Promise<SelftestResult>;

  /**
   * The secure element's attestation material: on a fresh secure element a
   * CSR and the attestation public key, once provisioned the stored
   * certificate, always with a signed `genuine` proof token. Exists only on
   * mass-storage hardware (`HemUnsupportedError` elsewhere); any token is
   * accepted, and on a factory-fresh device the call is sent without one.
   *
   * Device call: `GET /api/system/config/attestation`.
   *
   * @throws HemDeviceStateError (409) while a software install runs or the
   *   disks are being formatted, in the self-test failure state, and on an
   *   EPA without an attestation key (OAS 2596-2597, 2660-2667).
   * @throws HemDeviceError (500) on an allocation, encoding or secure-element
   *   failure; for a secure-element step the body is a bare tag that is not
   *   JSON — `atecc_1` certificate read, `atecc_2` CSR generation, `atecc_3`
   *   public key read, `atecc_4` JSON printing, `atecc_5` `genuine` signing
   *   (OAS 2670-2685) — available as `body` and `bodyText`.
   * @remarks Token scope: `system:config` (any scope is accepted). Introduced in M3.
   */
  attestation(options?: CallOptions): Promise<AttestationMaterial>;

  /**
   * Write the signed attestation certificate into the secure element: a
   * one-shot factory step that works only on an uninitialised device that
   * holds no certificate yet, and cannot be repeated or undone. Nothing
   * else on the client can trigger it, and it is never retried. Exists only
   * on mass-storage hardware.
   *
   * Device call: `POST /api/system/config/provisioning`.
   *
   * @throws HemForbiddenError (403) when the device is already initialised.
   * @throws HemOperationFailedError (406) when a certificate is already
   *   provisioned, the public key does not match, or the write failed.
   * @remarks Token scope: none. Introduced in M3.
   */
  writeAttestationCertificate(certificate: AttestationCertificate, options?: CallOptions): Promise<void>;

  /**
   * Upload a firmware image to the device's staging area, as bytes, a
   * `Blob` or a stream of bytes. The body is the raw image with
   * `Content-Type: application/octet-stream` and `Content-Disposition:
   * attachment; filename="firmware.bin"` (or `firmware.hex`). An empty
   * image, an image of 3 MiB or more (`MAX_FIRMWARE_BYTES` is the largest
   * accepted size) or another file name is refused before sending; the
   * device would answer 400 or 413 (OAS 107-108, 3493-3501). A
   * `Blob` or a stream is read to the end before the request goes out: the
   * device needs a `Content-Length` and a browser's `fetch` cannot stream a
   * request body to it, so no runtime sends it unbuffered. Exists only on
   * mass-storage hardware (a PPA build): an EPA answers every upload with
   * 400 after its generic name and size checks (OAS 107, 3485), which this
   * call raises as `HemUnsupportedError`. On a factory-fresh device the call
   * is sent without a token. Once the device's busy check has passed it
   * forgets a previously checked image, even when this upload then fails
   * (OAS 3493-3508). The device allows the body 15 s plus 1 s per 32 KB of
   * image (about 110 s for 3 MiB), otherwise 406 (OAS 3513-3514). Nothing
   * is verified or installed by this call: continue with
   * {@link SystemApi.checkFirmware}.
   *
   * Device call: `POST /api/system/upgrade/upload_fw`.
   *
   * @throws HemUnsupportedError (400) on an EPA build, which has no mass
   *   storage, or when the device refused the request as malformed; the
   *   message names both, the `HemBadRequestError` is the `cause`.
   * @throws HemDeviceStateError (409) while a firmware check runs, a software
   *   install is in progress or the disks are being formatted.
   * @throws HemOperationFailedError (406) when the body ended early or did not
   *   arrive within the device's deadline.
   * @throws HemPayloadTooLargeError (413) when the device refused the size.
   * @remarks Token scope: `system:upgrade`. Introduced in M3.
   */
  uploadFirmware(image: BodySource, options?: FirmwareUploadOptions): Promise<void>;

  /**
   * Upload a signed dashboard archive (`webroot.tar`) to the device's
   * staging area, as bytes, a `Blob` or a stream of bytes; the same
   * mechanics as {@link SystemApi.uploadFirmware}, with the file name
   * `webroot.tar` and a limit of 16 MiB. Validation happens later, in
   * {@link SystemApi.checkDashboard}. Exists only on mass-storage hardware
   * (a PPA build): an EPA answers every upload with 400 (OAS 107, 3485),
   * raised as `HemUnsupportedError`. On a factory-fresh device the call is
   * sent without a token.
   *
   * Device call: `POST /api/system/upgrade/upload_ui`.
   *
   * @throws HemUnsupportedError (400) on an EPA build, which has no mass
   *   storage, or when the device refused the request as malformed; the
   *   message names both, the `HemBadRequestError` is the `cause`.
   * @throws HemDeviceStateError (409) while a software install is in progress
   *   or the disks are being formatted.
   * @throws HemOperationFailedError (406) when the body ended early.
   * @throws HemPayloadTooLargeError (413) when the device refused the size.
   * @remarks Token scope: `system:upgrade`. Introduced in M3.
   */
  uploadDashboard(archive: BodySource, options?: CallOptions): Promise<void>;

  /**
   * Verify the staged firmware image: start the device's asynchronous
   * verification, poll it at the interval until it ends, and return
   * whether the image is good. The device answers 201 when the task starts,
   * 202 while it runs, 200 for a good image and 406 for a bad one; this
   * call hides that loop. Exceeding the overall limit raises
   * `HemTimeoutError`; the caller's signal stops the polling with
   * `HemAbortError`. Exists only on mass-storage hardware; on a
   * factory-fresh device the call is sent without a token. Nothing is
   * installed by this call: continue with {@link SystemApi.installFirmware}.
   *
   * Device call: `GET /api/system/upgrade/check_fw`, repeated.
   *
   * @throws HemUnsupportedError (404) when no image is staged (nothing uploaded, or the last upload failed, OAS 3175-3188) — or the hardware has no mass storage; the two cannot be told apart.
   * @remarks Token scope: `system:upgrade`. Introduced in M3.
   */
  checkFirmware(options?: UpgradeCheckOptions): Promise<UpgradeCheckResult>;

  /**
   * Verify and unpack the staged dashboard archive, as
   * {@link SystemApi.checkFirmware} does for firmware: 201 started, 202
   * running, 200 ready to activate, 406 failed. Exists only on
   * mass-storage hardware; on a factory-fresh device the call is sent
   * without a token. Continue with {@link SystemApi.activateDashboard}.
   *
   * Device call: `GET /api/system/upgrade/check_ui`, repeated.
   *
   * @throws HemDeviceStateError (409) when the device's task is in an unexpected state.
   * @remarks Token scope: `system:upgrade`. Introduced in M3.
   */
  checkDashboard(options?: UpgradeCheckOptions): Promise<UpgradeCheckResult>;

  /**
   * Install the verified firmware image: the device answers 200, closes the
   * connection and reboots into its bootloader to flash the image; no
   * further HTTP traffic follows and the step cannot be undone. A
   * connection that drops after the request was sent is reported as
   * success with `acknowledged: false`. Every cached token is dropped; the
   * credential is kept. This is a call of its own: neither
   * {@link SystemApi.uploadFirmware} nor {@link SystemApi.checkFirmware}
   * installs anything. Exists only on mass-storage hardware; on a
   * factory-fresh device the call is sent without a token.
   *
   * Device call: `GET /api/system/upgrade/install_fw`.
   *
   * @throws HemOperationFailedError (406) when no verified image is staged.
   * @throws HemDeviceStateError (409) when another install is in progress.
   * @remarks Token scope: `system:upgrade`. Introduced in M3.
   */
  installFirmware(options?: CallOptions): Promise<RestartResult>;

  /**
   * Activate the verified dashboard archive. Unlike a firmware install the
   * device answers normally and does not restart. Exists only on
   * mass-storage hardware; on a factory-fresh device the call is sent
   * without a token.
   *
   * Device call: `GET /api/system/upgrade/install_ui`.
   *
   * @throws HemOperationFailedError (406) when no verified dashboard is staged.
   * @throws HemDeviceStateError (409) when an install is in progress.
   * @remarks Token scope: `system:upgrade`. Introduced in M3.
   */
  activateDashboard(options?: CallOptions): Promise<void>;

  /**
   * Reboot the device into its USB mode, after which it no longer answers
   * on the network: the reference calls the target USB mass-storage mode;
   * the API documentation repository describes it as a serial mode for
   * uploading firmware. What the device then presents over USB is recorded
   * at M3B. A connection that drops after the request was sent is reported
   * as success with `acknowledged: false`. Every cached token is dropped;
   * the credential is kept. On a factory-fresh device the call is sent
   * without a token.
   *
   * Device call: `GET /api/system/upgrade/usbmode`.
   *
   * @throws HemOperationFailedError (406) when the device did not take the reboot branch.
   * @throws HemDeviceStateError (409) when an install is in progress.
   * @remarks Token scope: `system:upgrade`. Introduced in M3.
   */
  rebootIntoUsbMode(options?: CallOptions): Promise<RestartResult>;

  /**
   * Wipe the device: every key and the whole configuration are erased and
   * the device reboots factory-fresh; this cannot be undone. On the wire it
   * is one field of the configuration write, but it is reachable only
   * through this call: {@link SystemApi.updateConfig} refuses `wipeout`.
   * The device answers 200 and closes the connection, or the connection
   * drops first — both resolve, with `acknowledged` telling which. The
   * session is logged out afterwards: the credential and every token are
   * gone, since neither exists on the device any more.
   *
   * Device call: `POST /api/system/config` with `{wipeout: true}` and nothing else.
   *
   * @throws HemOperationFailedError (406) when the device refused the wipe.
   * @remarks Token scope: `system:config`. Introduced in M3.
   */
  wipe(options?: CallOptions): Promise<RestartResult>;

  /**
   * Reboot the device. It answers 200, closes the connection and restarts
   * about two seconds later; a connection that drops after the request was
   * sent is reported as success with `acknowledged: false`, not as an
   * error. The device clock is unset after the restart, so the next login
   * needs a check-in (clock recovery does it). Every cached token is
   * dropped; the credential is kept and the next call logs in again.
   *
   * On a factory-fresh device the call is sent without a token.
   *
   * Device call: `GET /api/system/reboot`.
   *
   * @throws HemDeviceStateError (409) while a software install is in progress.
   * @remarks Token scope: `system:config`. Introduced in M3.
   */
  reboot(options?: CallOptions): Promise<RestartResult>;

  /**
   * Shut the device down. It stops its USB stack and web server and does
   * not respond again until it is physically power-cycled. A connection
   * that drops after the request was sent is reported as success with
   * `acknowledged: false`. Every cached token is dropped; the credential is
   * kept. Always needs a token, also on a factory-fresh device.
   *
   * Device call: `GET /api/system/shutdown`.
   *
   * @throws HemDeviceStateError (409) while a software install is in progress.
   * @remarks Token scope: `system:shutdown`. Introduced in M3.
   */
  shutdown(options?: CallOptions): Promise<RestartResult>;
}

/** @internal Implementation of {@link SystemApi}. */
export class SystemApiImpl implements SystemApi {
  readonly #context: BindingContext;
  readonly #relay: CheckinRelay | null;
  readonly #tlsRecovery: TlsRecoveryRelay | null;

  /** @internal */
  constructor(context: BindingContext, checkinRelay: CheckinRelay | null, tlsRecoveryRelay: TlsRecoveryRelay | null = null) {
    this.#context = context;
    this.#relay = checkinRelay;
    this.#tlsRecovery = tlsRecoveryRelay;
  }

  // implements: REQ-SYS-003
  async health(options?: CallOptions): Promise<HealthReport> {
    let status: SystemStatus;
    try {
      status = await this.status(options);
    } catch (error) {
      if (error instanceof HemAbortError || !(error instanceof HemError)) throw error;
      const reachable = !(error instanceof HemUnreachableError || error instanceof HemTimeoutError);
      return { reachable, initialised: false, selfTestOk: false, clockSet: false, healthy: false, error };
    }
    const selfTestOk = status.flsState === 0;
    return {
      reachable: true,
      initialised: status.initialised,
      selfTestOk,
      clockSet: status.clockSet,
      healthy: status.initialised && selfTestOk && status.clockSet,
      status,
    };
  }

  // implements: REQ-SYS-004
  async getCheckin(options?: CallOptions): Promise<string> {
    const r = await invoke(this.#context, SYSTEM_CHECKIN_GET, {}, options);
    return readString(SYSTEM_CHECKIN_GET, r, 'check');
  }

  // implements: REQ-SYS-005
  async postCheckin(checked: string, options?: CallOptions): Promise<CheckinResult> {
    const spec = SYSTEM_CHECKIN_POST;
    const r = await invoke(this.#context, spec, { body: { checked } }, options);
    return defined<CheckinResult>({
      status: readString(spec, r, 'status'),
      newcrt: optional(readString, spec, r, 'newcrt'),
      newfws: optional(readString, spec, r, 'newfws'),
      newuis: optional(readString, spec, r, 'newuis'),
    } as CheckinResult);
  }

  // implements: REQ-SYS-007
  async checkin(options?: CallOptions): Promise<CheckinResult> {
    const relay = this.#relay;
    if (!relay) throw new HemUnsupportedError('system.checkin: no check-in relay is configured', { operation: 'system.checkin' });
    const check = await this.getCheckin(options);
    const checked = await guardRelay('relay.checkin', () => relay.exchange(check, { signal: options?.signal }), isString);
    return this.postCheckin(checked, options);
  }

  // implements: REQ-SYS-001
  async status(options?: CallOptions): Promise<SystemStatus> {
    const spec = SYSTEM_STATUS;
    const r = await invoke(this.#context, spec, {}, options);
    const time = optional(readInteger, spec, r, 'time');
    const ts = optional(readString, spec, r, 'ts');
    const inited = optional(readBoolean, spec, r, 'inited');
    const tts = optional(readBoolean, spec, r, 'tts');
    const fwUpgrade = optional(readBoolean, spec, r, 'fw_upgrade');
    return defined<SystemStatus>({
      initialised: inited !== false,
      clockSet: time !== undefined || ts !== undefined,
      time,
      ts,
      ctx: readInteger(spec, r, 'ctx'),
      uptime: readInteger(spec, r, 'uptime'),
      temp: readNumber(spec, r, 'temp'),
      flsState: readInteger(spec, r, 'fls_state'),
      trustedTime: tts !== false,
      fwUpgrade: fwUpgrade === true,
      https: optional(readBoolean, spec, r, 'https'),
      hostname: optional(readString, spec, r, 'hostname'),
      storage: optional(readStringArray, spec, r, 'storage'),
      format: optional(readString, spec, r, 'format'),
    } as SystemStatus);
  }

  // implements: REQ-SYS-008
  async config(options?: CallOptions): Promise<DeviceConfig> {
    const spec = SYSTEM_CONFIG;
    const r = await invoke(this.#context, spec, {}, options);
    return defined<DeviceConfig>({
      createdAt: readInteger(spec, r, 'iat'),
      updatedAt: readInteger(spec, r, 'uts'),
      instanceid: optional(readString, spec, r, 'instanceid'),
      eid: readBase64(spec, r, 'eid'),
      eidSign: readBase64(spec, r, 'eid_sign'),
      user: readString(spec, r, 'user'),
      email: readString(spec, r, 'email'),
      hostname: readString(spec, r, 'hostname'),
      dnsd: readBoolean(spec, r, 'dnsd'),
      trustedTime: readBoolean(spec, r, 'trusted_ts'),
      trustedBackend: readBoolean(spec, r, 'trusted_backend'),
      allowKeysearch: readBoolean(spec, r, 'allow_keysearch'),
      origin: readString(spec, r, 'origin'),
      ctx: readInteger(spec, r, 'ctx'),
      ip: readString(spec, r, 'ip'),
      hsts: readBoolean(spec, r, 'http_option_hsts'),
      dosProtectionMode: readInteger(spec, r, 'http_option_dosprot_mode'),
      genuineId: optional(readString, spec, r, 'genuine_id'),
      storageMode: optional(readInteger, spec, r, 'storage_mode'),
      storageDisk0Size: optional(readInteger, spec, r, 'storage_disk0size'),
      storageCapacity: optional(readInteger, spec, r, 'storage_capacity'),
      spk: readBase64(spec, r, 'spk'),
      nonce: readBase64(spec, r, 'nonce'),
    } as DeviceConfig);
  }

  // implements: REQ-SYS-012
  async updateConfig(settings: ConfigUpdate, options?: CallOptions): Promise<ConfigUpdateResult> {
    const spec = SYSTEM_CONFIG_WRITE;
    const r = await invoke(this.#context, spec, { body: settingsBody(settings) }, options);
    return defined<ConfigUpdateResult>({
      updated: readBoolean(spec, r, 'updated'),
      rebootRequired: optional(readBoolean, spec, r, 'reboot_required'),
    } as ConfigUpdateResult);
  }

  // implements: REQ-SYS-015
  async generateCsr(options?: CallOptions): Promise<CsrResult> {
    const spec = SYSTEM_CSR;
    const r = await invoke(this.#context, spec, { body: { gen_csr: true } }, options);
    return defined<CsrResult>({ csr: readString(spec, r, 'csr'), genuine: optional(readString, spec, r, 'genuine') } as CsrResult);
  }

  // implements: REQ-SYS-014
  async importTls(material: TlsCertificate | TlsBundle, options?: CallOptions): Promise<TlsImportResult> {
    const spec = SYSTEM_TLS_IMPORT;
    const r = await invoke(this.#context, spec, { body: { tls: tlsBody(material) } }, options);
    return { rebootRequired: optional(readBoolean, spec, r, 'reboot_required') === true };
  }

  // implements: REQ-SYS-032
  async recoverTls(options?: CallOptions): Promise<TlsImportResult> {
    const spec = SYSTEM_TLS_RECOVER;
    const relay = this.#tlsRecovery;
    if (!relay) throw new HemUnsupportedError(`${spec.name}: no TLS-recovery relay is configured`, { operation: spec.name });
    const { genuine } = await this.attestation(options);
    const bundle = await guardRelay('relay.tlsRecovery', () => relay.obtainBundle(genuine, { signal: options?.signal }), isTlsBundleObject);
    // Verbatim: the bundle's key is encrypted to the secure element and must reach the device byte for byte.
    const r = await invoke(this.#context, spec, { body: { tls: bundle } }, options);
    return { rebootRequired: optional(readBoolean, spec, r, 'reboot_required') === true };
  }

  // implements: REQ-SYS-027
  async selftest(options?: CallOptions): Promise<SelftestResult> {
    const spec = SYSTEM_SELFTEST;
    const r = await invoke(this.#context, spec, {}, options);
    const stats = r['repo_stats'];
    if (typeof stats !== 'object' || stats === null || Array.isArray(stats)) {
      throw new HemProtocolError(`${spec.name}: response field "repo_stats" is not an object`, { operation: spec.name });
    }
    const s = stats as ResponseObject;
    return defined<SelftestResult>({
      flsState: readInteger(spec, r, 'fls_state'),
      selftestTs: readInteger(spec, r, 'selftest_ts'),
      repoStats: {
        total: readInteger(spec, s, 'total'),
        deleted: readInteger(spec, s, 'deleted'),
        invalid: readInteger(spec, s, 'invalid'),
        fragmented: readInteger(spec, s, 'fragmented'),
        freeslots: readInteger(spec, s, 'freeslots'),
      },
      lastSelftestTs: optional(readInteger, spec, r, 'last_selftest_ts'),
      lastFlsState: optional(readInteger, spec, r, 'last_fls_state'),
      lastEntropytestTs: optional(readInteger, spec, r, 'last_entropytest_ts'),
      lastKatTs: optional(readInteger, spec, r, 'last_kat_ts'),
      katBusy: optional(readBoolean, spec, r, 'kat_busy'),
      seState: optional(readInteger, spec, r, 'se_state'),
    } as SelftestResult);
  }

  // implements: REQ-SYS-018
  async attestation(options?: CallOptions): Promise<AttestationMaterial> {
    const spec = SYSTEM_ATTESTATION;
    const r = await invoke(this.#context, spec, {}, options);
    return defined<AttestationMaterial>({
      genuine: readString(spec, r, 'genuine'),
      csr: optional(readString, spec, r, 'csr'),
      key: optional(readBase64, spec, r, 'key'),
      crt: optional(readBase64, spec, r, 'crt'),
    } as AttestationMaterial);
  }

  // implements: REQ-SYS-019, REQ-API-012 — a dedicated call for the one-shot factory step.
  async writeAttestationCertificate(certificate: AttestationCertificate, options?: CallOptions): Promise<void> {
    if (typeof certificate !== 'object' || certificate === null) invalid('certificate', 'must be {genuine, crt}');
    const genuine = certificate.genuine;
    if (typeof genuine !== 'string' || genuine === '') invalid('genuine', 'must be the non-empty proof token from system.attestation');
    const crt = bytesToBase64(requireBytes(certificate.crt, 'crt'));
    await invoke(this.#context, SYSTEM_ATTESTATION_WRITE, { body: { genuine, crt } }, options);
  }

  // implements: REQ-SYS-020
  async uploadFirmware(image: BodySource, options: FirmwareUploadOptions = {}): Promise<void> {
    const filename = options.filename ?? 'firmware.bin';
    if (!(FIRMWARE_FILENAMES as readonly string[]).includes(filename)) invalid('filename', `must be one of ${FIRMWARE_FILENAMES.join(', ')}`);
    const rawBody = await bodyBytes(image, 'image');
    // Refused before sending: the device answers 413 for an image of 3 MiB or more (OAS 108).
    if (rawBody.byteLength > MAX_FIRMWARE_BYTES) invalid('image', `must be at most ${MAX_FIRMWARE_BYTES} bytes`);
    if (rawBody.byteLength === 0) invalid('image', 'must not be empty');
    await this.#upload(SYSTEM_UPLOAD_FIRMWARE, { rawBody, contentDisposition: `attachment; filename="${filename}"` }, options);
  }

  // implements: REQ-SYS-023
  async uploadDashboard(archive: BodySource, options?: CallOptions): Promise<void> {
    const rawBody = await bodyBytes(archive, 'archive');
    if (rawBody.byteLength > MAX_DASHBOARD_BYTES) invalid('archive', `must be at most ${MAX_DASHBOARD_BYTES} bytes`);
    if (rawBody.byteLength === 0) invalid('archive', 'must not be empty');
    await this.#upload(SYSTEM_UPLOAD_DASHBOARD, { rawBody, contentDisposition: 'attachment; filename="webroot.tar"' }, options);
  }

  /** Send an upload whose name and size were checked; a 400 then most likely means an EPA build (OAS 107, 3485). */
  // implements: REQ-API-011, REQ-SYS-020, REQ-SYS-023
  async #upload(spec: OperationSpec, invocation: Invocation, options: CallOptions | undefined): Promise<void> {
    try {
      await invoke(this.#context, spec, invocation, options);
    } catch (error) {
      throw unsupportedUpload(spec, error);
    }
  }

  // implements: REQ-SYS-021
  checkFirmware(options?: UpgradeCheckOptions): Promise<UpgradeCheckResult> {
    // 404 on a PPA: firmware state 0 — nothing uploaded, or the last upload failed or was refused (OAS 3175-3188, 3206).
    return this.#pollVerification(SYSTEM_CHECK_FIRMWARE, options, 'no firmware image is staged (nothing uploaded, or the last upload failed)');
  }

  // implements: REQ-SYS-024
  checkDashboard(options?: UpgradeCheckOptions): Promise<UpgradeCheckResult> {
    return this.#pollVerification(SYSTEM_CHECK_DASHBOARD, options);
  }

  /** Start-and-poll: 201 and 202 keep polling, 200 is verified, 406 is failed; the overall limit and the signal end it. */
  // implements: REQ-SYS-021, REQ-SYS-024
  async #pollVerification(spec: OperationSpec, options: UpgradeCheckOptions = {}, notStaged?: string): Promise<UpgradeCheckResult> {
    const interval = positiveMs(options.intervalMs, DEFAULT_UPGRADE_POLL_INTERVAL_MS, 'intervalMs');
    const limit = positiveMs(options.totalTimeoutMs, DEFAULT_UPGRADE_CHECK_TIMEOUT_MS, 'totalTimeoutMs');
    const callOptions: CallOptions = { signal: options.signal, timeoutMs: options.timeoutMs };
    const deadline = Date.now() + limit;
    for (;;) {
      let status: number;
      try {
        status = (await invokeRaw(this.#context, spec, {}, callOptions)).status;
      } catch (error) {
        if (error instanceof HemOperationFailedError && error.status === 406) return { verified: false };
        throw notStaged === undefined ? error : unsupportedOn404(spec, error, notStaged);
      }
      if (status === 200) return { verified: true };
      if (status !== 201 && status !== 202) {
        throw new HemProtocolError(`${spec.name}: unexpected status ${status} from the verification task`, { operation: spec.name, status });
      }
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new HemTimeoutError(`${spec.name}: the verification did not finish within ${limit} ms`, { operation: spec.name });
      await pollSleep(Math.min(interval, remaining), spec.name, options.signal);
    }
  }

  // implements: REQ-SYS-022, REQ-API-012 — a dedicated call; upload and check never install.
  installFirmware(options?: CallOptions): Promise<RestartResult> {
    return invokeRestart(this.#context, SYSTEM_INSTALL_FIRMWARE, {}, options);
  }

  // implements: REQ-SYS-025
  async activateDashboard(options?: CallOptions): Promise<void> {
    await invoke(this.#context, SYSTEM_INSTALL_DASHBOARD, {}, options);
  }

  // implements: REQ-SYS-026
  rebootIntoUsbMode(options?: CallOptions): Promise<RestartResult> {
    return invokeRestart(this.#context, SYSTEM_USB_MODE, {}, options);
  }

  // implements: REQ-SYS-016, REQ-API-012 — the only way to send wipeout.
  async wipe(options?: CallOptions): Promise<RestartResult> {
    const result = await invokeRestart(this.#context, SYSTEM_WIPE, { body: { wipeout: true } }, options);
    this.#context.tokens.logout();
    return result;
  }

  // implements: REQ-SYS-029
  reboot(options?: CallOptions): Promise<RestartResult> {
    return invokeRestart(this.#context, SYSTEM_REBOOT, {}, options);
  }

  // implements: REQ-SYS-028
  shutdown(options?: CallOptions): Promise<RestartResult> {
    return invokeRestart(this.#context, SYSTEM_SHUTDOWN, {}, options);
  }

  // implements: REQ-SYS-002
  async version(options?: CallOptions): Promise<SystemVersion> {
    const spec = SYSTEM_VERSION;
    const r = await invoke(this.#context, spec, {}, options);
    return defined<SystemVersion>({
      hwv: readString(spec, r, 'hwv'),
      fwv: readString(spec, r, 'fwv'),
      fwk: readBase64(spec, r, 'fwk'),
      fws: readBase64(spec, r, 'fws'),
      blv: optional(readString, spec, r, 'blv'),
      blk: optional(readBase64, spec, r, 'blk'),
      bls: optional(readBase64, spec, r, 'bls'),
      sdCsd: optional(readHex, spec, r, 'sd_csd'),
      sdCid: optional(readHex, spec, r, 'sd_cid'),
      uis: optional(readBase64, spec, r, 'uis'),
    } as SystemVersion);
  }
}
