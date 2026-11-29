/**
 * System bindings: status, version, health and check-in (M1); config read
 * (M2); config write, CSR, TLS import, self-test, attestation, firmware and
 * dashboard upload, verification and install, USB mode, reboot and shutdown
 * (M3); the firmware compatibility check, the factory wipe, the EPA
 * bootstrap, attestation with a caller nonce and the signed attestation
 * token (M4). Replies follow firmware 1.3.1 (`ref/api/hem-api-1.3.1.yaml`,
 * cited as OAS <line>).
 *
 * @packageDocumentation
 */
import { bytesToBase64, strictBase64ToBytes } from '../codec/base64.js';
import { validateText } from '../codec/validate.js';
import { HemAbortError, HemDeviceStateError, HemError, HemOperationFailedError, HemProtocolError, HemRemoteLockError, HemTimeoutError, HemUnreachableError, HemUnsupportedError, HemValidationError } from '../errors.js';
import type { CheckinRelay } from '../relay/checkin.js';
import { type TlsRecoveryRelay, isTlsBundleObject } from '../relay/tls-recovery.js';
import { guardRelay, isString } from '../relay/http.js';
import { DEFRAG_OPERATIONS, type DefragReport, type DefragStartResult, defragCheck, defragStart } from './defrag.js';
import { ATTESTATION_OPERATIONS, type AttestationToken, type AttestationTokenParams, SYSTEM_ATTESTATION_NONCE, attestationNonceSegment, attestationTokenRequest, readAttestationToken, readNonceGenuine } from './attestation.js';
import { type BodySource, type CallOptions, MAX_TIMER_MS, bodyBytes, validateRequestId } from '../transport/transport.js';
import {
  ANY_TOKEN,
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
  // implements: REQ-SYS-001 — the 1.3.1 required list (OAS 10011).
  required: ['ctx', 'uptime', 'temp', 'fls_state', 'cc_mode'],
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
    'policy',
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

/** `gen_csr` alone: `{csr, genuine?, updated: false}`; without a stored TLS key or when the CSR fails there is no `csr` and no error (OAS 2308-2316). */
export const SYSTEM_CSR: OperationSpec = {
  ...SYSTEM_CONFIG_WRITE,
  name: 'system.generateCsr',
  // `csr` is checked by the call itself, so that its absence names the cause.
  required: [],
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

/**
 * The EPA bootstrap of a device that is not initialised: `tls` (plain key and
 * certificate) and/or `att` (module seed) on the configuration write, no
 * token (OAS 2170-2227, 10461-10536). Each is accepted once per power-up.
 * The request carries the seed and the private key: errors never carry a
 * body or a cause.
 */
export const SYSTEM_BOOTSTRAP_EPA: OperationSpec = {
  name: 'system.bootstrapEpa',
  group: 'system',
  method: 'POST',
  path: '/api/system/config',
  scope: null,
  tlsOnly: false,
  required: [],
  emptyResponse: true,
  sensitive: true,
};

export const SYSTEM_SELFTEST: OperationSpec = {
  name: 'system.selftest',
  group: 'system',
  method: 'GET',
  path: '/api/system/selftest',
  // Exactly `system:config` on an initialised device (OAS 1720-1722); no token on a fresh one.
  scope: 'system:config',
  tlsOnly: false,
  // implements: REQ-SYS-027 — the 1.3.1 required list (OAS 10194).
  required: ['last_selftest_ts', 'last_fls_state', 'last_entropytest_ts', 'last_kat_ts', 'fls_state', 'selftest_ts', 'cc_mode', 'fls_raw', 'repo_stats'],
  freshDevice: true,
};

/**
 * Attestation material on every build (OAS 2571): any valid token on an
 * initialised device, none on one that is not (OAS 2599-2600).
 */
export const SYSTEM_ATTESTATION: OperationSpec = {
  name: 'system.attestation',
  group: 'system',
  method: 'GET',
  path: '/api/system/config/attestation',
  // implements: REQ-AUTH-030, REQ-API-011 — any valid token; not PPA-only on 1.3.1.
  scope: ANY_TOKEN,
  tlsOnly: false,
  required: ['genuine'],
  freshDevice: true,
};

/**
 * The attestation read of TLS recovery: the same route under the scope of
 * the configuration write that follows, so that the recovery needs one token
 * (any scope is accepted, OAS 2599-2600). Not a public operation of its own.
 */
const SYSTEM_TLS_RECOVER_ATTESTATION: OperationSpec = {
  ...SYSTEM_ATTESTATION,
  name: 'system.recoverTls',
  scope: 'system:config',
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

/**
 * Uploads: the raw file with `Content-Disposition`, staged on mass-storage
 * hardware (OAS 3471-3533, 3587-3615). The device takes `system:upgrade` or,
 * since 1.3.1, `system:config` (OAS 258-261, 3487-3491); the library asks for
 * `system:upgrade`. An EPA answers 400 (OAS 107, 3485).
 */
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

/**
 * The wipe: `{wipeout: true}` or `{wipeout: "factory"}` on the configuration
 * write; the device answers 200 with an empty body, closes, wipes 2 s later
 * and reboots; every other field is ignored (OAS 2318-2328, 10547-10558).
 */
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

/**
 * Asynchronous verification of a staged upload: 201 started, 202 running,
 * 200 verified, 406 failed (sticky until the next upload for firmware;
 * reported once for the dashboard), 404 nothing uploaded (firmware) or an EPA,
 * 409 only while the disks are formatted, 500 the task could not be created
 * (OAS 3093-3111, 3175-3214, 3312-3346). Access as every `GET
 * upgrade/*`: `system:upgrade` or `system:config`.
 */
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

/**
 * Install the verified firmware: 200 with `Connection: close`, then the
 * bootloader installs it; every refusal is 409 (no checked image, an install
 * in progress, the disk format), 406 is gone (OAS 3232-3243, 3258-3259).
 */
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

/**
 * Activate the verified dashboard: answers normally, no restart; 409 (disk
 * format, install, check still running), 406 (no verified dashboard), 500
 * (rename failed, old UI kept) (OAS 3355-3377).
 */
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

/**
 * Reboot into the bootloader's USB mode, on every build: 200 with
 * `Connection: close`, restart about 2 s later; the only refusal is 409
 * (install or disk format), no 406 on 1.3.1 (OAS 3082-3136).
 */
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

/**
 * Reboot: 409 (install or disk format) checked before the token; any of
 * `system:config`, `system:upgrade`, `system:shutdown` (OAS 3869-3877).
 */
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

/**
 * Shutdown: a token always, `system:shutdown` or `system:config`; 409 first
 * (install or disk format); the device then needs a power cycle
 * (OAS 3912-3925).
 */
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
  SYSTEM_BOOTSTRAP_EPA,
  SYSTEM_WIPE,
  SYSTEM_SELFTEST,
  SYSTEM_ATTESTATION,
  ...ATTESTATION_OPERATIONS,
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
  ...DEFRAG_OPERATIONS,
];

/**
 * The storage modes a PPA accepts (`storage_mode`, OAS 9626-9633,
 * 10643-10650): the low nibble is Disk0 (0x0 hidden, 0x1 read-only, 0x3
 * writable), the high nibble the Disk1 encryption (0x5 CTR, 0xA XTS).
 *
 * @since M4
 */
// implements: REQ-AUTH-022, REQ-SYS-012
export const STORAGE_MODES = Object.freeze([80, 81, 83, 160, 161, 163] as const);

/** One of the {@link STORAGE_MODES}. */
export type StorageMode = (typeof STORAGE_MODES)[number];

/**
 * Largest context number a write can set (`ctx`). The device stores a uint32,
 * but its JSON parser clamps any value beyond the int32 range to 2 147 483 647
 * and still answers success (OAS 10589-10594), so a larger value would be
 * stored wrong without notice; the read side stays uint32.
 */
const MAX_CTX = 2_147_483_647;

/**
 * General device settings that {@link SystemApi.updateConfig} can change.
 * Names follow {@link DeviceConfig}; every field is optional and only the
 * given ones are sent. `hostname` and `ip` cannot be changed after
 * provisioning (OAS 10666-10669), nor can the device policy (set once at
 * provisioning; the device refuses the whole request, OAS 2237-2241); the
 * dangerous uses of the endpoint (wipe, user-key rotation, TLS import, CSR)
 * have their own calls and are refused here.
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
  /**
   * Context number, a whole number from 0 to 2 147 483 647 (`ctx`). The device
   * stores a uint32, but its JSON parser clamps a written value beyond the
   * int32 range to 2 147 483 647 (OAS 10589-10594), so a larger value is
   * refused here; {@link DeviceConfig.ctx} can still read back up to 4 294 967 295.
   */
  ctx?: number | undefined;
  /** HTTP Strict Transport Security option (`http_option_hsts`). */
  hsts?: boolean | undefined;
  /** Denial-of-service protection mode, 0 to 4 (`http_option_dosprot_mode`). */
  dosProtectionMode?: number | undefined;
  /** Mass-storage hardware: DNS daemon option (`dnsd`). */
  dnsd?: boolean | undefined;
  /**
   * Mass-storage hardware: storage mode (`storage_mode`), one of
   * {@link STORAGE_MODES}. **Changing the Disk1 nibble re-formats both disks**
   * (OAS 10643-10650).
   */
  storageMode?: StorageMode | undefined;
  /**
   * Mass-storage hardware: disk 0 size in sectors (`storage_disk0size`), at
   * least 1 (the device allows up to `storageCapacity` + 1). **Changing it
   * re-formats both disks** (OAS 10651-10657).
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

/**
 * Which runtime self-tests run (`selftests`, OAS 10222-10231): `true` = the
 * test runs at runtime and sets the fault state, `false` = disabled by
 * `cc_mode`. A member the device leaves out is absent.
 *
 * @since M4
 */
export interface SelftestFlags {
  /** Known-answer tests. */
  readonly kat?: boolean;
  /** Entropy (TRNG) test. */
  readonly trng?: boolean;
  /** Temperature check. */
  readonly temp?: boolean;
  /** Key-repository integrity test. */
  readonly integrity?: boolean;
}

/**
 * Result of {@link SystemApi.selftest} (`SystemSelftestReply`, OAS
 * 10191-10246; every field the reference marks as required is required).
 */
export interface SelftestResult {
  /** Fault state after this call's synchronous tests (`fls_state`, sticky); 0 means every check passed. Bits as in {@link SystemStatus.flsState}. */
  readonly flsState: number;
  /** When this run happened, Unix seconds (`selftest_ts`). */
  readonly selftestTs: number;
  /**
   * Key-repository statistics (`repo_stats`): `fragmented` is the space of the
   * deleted records in percent, `freeslots` the free 32-byte chunks; the
   * ranges of a broken key chain are not counted (OAS 10232-10243).
   */
  readonly repoStats: RepositoryStats;
  /** When the previous on-demand run happened, Unix seconds; 0 = none since power-up (`last_selftest_ts`). */
  readonly lastSelftestTs: number;
  /** Fault state before this run (`last_fls_state`). */
  readonly lastFlsState: number;
  /** When the entropy test last ran, Unix seconds (`last_entropytest_ts`). */
  readonly lastEntropytestTs: number;
  /** When the known-answer tests last ran, Unix seconds (`last_kat_ts`). */
  readonly lastKatTs: number;
  /** Runtime self-tests disabled (`cc_mode`): as {@link SystemStatus.ccMode}. @since M4 */
  readonly ccMode: number;
  /** Every failure since power-up, also of the tests `cc_mode` disables, which do not set the fault state (`fls_raw`). @since M4 */
  readonly flsRaw: number;
  /** Which tests run at runtime (`selftests`), when reported. @since M4 */
  readonly selftests?: SelftestFlags;
  /** `true` when a known-answer run was already in progress and this call did not start another (`kat_busy`); absent otherwise. */
  readonly katBusy?: boolean;
  /** Mass-storage hardware: secure-element status, when reported (`se_state`). */
  readonly seState?: number;
}

/**
 * Result of {@link SystemApi.attestation} (`SystemAttestationGetReply`,
 * OAS 10707-10743). Which members are present depends on the build
 * (OAS 2573-2580): a provisioned PPA sends `crt`, a PPA whose chip is not
 * provisioned `csr` and `key`, an EPA `crt` or `csr` of its attestation key
 * and never `key`; DIAG builds add `csr` (PPA also `key`).
 */
export interface AttestationMaterial {
  /**
   * The freshly signed device token `<SKID>.<TS>.<SIG>` (OAS 2614-2619):
   * standard base64 of SHA-1 of the signing public key `04||X||Y` (PPA:
   * secure element slot 0; EPA: the attestation key), of the decimal string
   * device time + 60, and of the **raw `r || s`** P-256 signature (64 bytes,
   * DER on firmware 1.2.2) over SHA-256 of that decimal string. Verify it
   * with the public key of `crt` (or `csr`). Passed on as the device sent it,
   * after a check of its three segments.
   *
   * With {@link AttestationOptions.nonce} it is `<nonce>.<SKID>.<TS>.<SIG>`
   * instead: the nonce exactly as sent in the path (base64url without
   * padding), and SIG over SHA-256 of the text `<nonce>.<SKID>.<TS>`
   * (OAS 2895-2903, 10736-10743); checked to start with the sent nonce and
   * to have its four segments.
   */
  readonly genuine: string;
  /** DER PKCS#10 v1 certificate signing request (base64 DER on the wire, not PEM, OAS 10719-10728); see the build table above. */
  readonly csr?: Uint8Array;
  /** DER SubjectPublicKeyInfo of the PPA secure element's slot 1 attestation key; a PPA with `csr` only, never an EPA. */
  readonly key?: Uint8Array;
  /** DER X.509 certificate: on PPA the device certificate in the secure element, on EPA the HEM attestation certificate. */
  readonly crt?: Uint8Array;
}

/**
 * Options of {@link SystemApi.attestation}.
 *
 * @since M4
 */
export interface AttestationOptions extends CallOptions {
  /**
   * The caller's challenge, {@link MIN_ATTESTATION_NONCE_BYTES} to
   * {@link MAX_ATTESTATION_NONCE_BYTES} bytes, bound into `genuine`; sent in
   * the path as base64url without padding. Omit for the nonce-less token.
   */
  nonce?: Uint8Array | undefined;
}

/**
 * Longest `genuine` the provisioning write accepts, in characters: the
 * nonce-less token of {@link SystemApi.attestation}. A nonce-bound token is
 * at least 166 characters and refused (OAS 2992-3001, 11137-11148).
 *
 * @since M4
 */
export const MAX_PROVISIONING_GENUINE_LENGTH = 150;

/**
 * Largest attestation certificate the secure element slots hold, in bytes
 * of DER: 632 bytes of slots minus the 4-byte length word (OAS 3008-3014,
 * 11149-11156).
 *
 * @since M4
 */
export const MAX_ATTESTATION_CERTIFICATE_BYTES = 628;

/** Input of {@link SystemApi.writeAttestationCertificate}. */
export interface AttestationCertificate {
  /**
   * The nonce-less `genuine` proof token from {@link SystemApi.attestation},
   * at most {@link MAX_PROVISIONING_GENUINE_LENGTH} characters.
   */
  genuine: string;
  /**
   * DER certificate, 1 to {@link MAX_ATTESTATION_CERTIFICATE_BYTES} bytes;
   * its SubjectPublicKeyInfo must be the secure element's slot 0 public key.
   */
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
/** Largest dashboard archive the device accepts, in bytes (16 MiB inclusive, OAS 107, 3636). */
// implements: REQ-SYS-023
export const MAX_DASHBOARD_BYTES = 16 * 1024 * 1024;

/**
 * The device's deadline for the body of an upload of `bytes` bytes, in
 * milliseconds: 15 s plus 1 s per 32 KB, after which it refuses the upload
 * with 406 (OAS 53, 3513-3514, 3602) — about 114 s for the largest firmware
 * image and 9 minutes for the largest dashboard archive. 32 KB is read as
 * 32 000 bytes and the seconds are rounded up, so the value is never shorter
 * than the device's. The upload calls add it to the client's time limit
 * unless the call sets its own `timeoutMs`.
 *
 * @throws HemValidationError for a negative or non-integer size.
 */
// implements: REQ-SYS-020, REQ-SYS-023, REQ-NET-004
export function uploadDeadlineMs(bytes: number): number {
  if (!Number.isSafeInteger(bytes) || bytes < 0) invalid('bytes', 'must be a non-negative integer');
  return 15_000 + Math.ceil(bytes / 32_000) * 1_000;
}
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
  /**
   * The DER PKCS#10 v1 certificate signing request for the stored TLS key
   * `DNS:<hostname>` (base64 DER on the wire, not PEM; subject C=UK,
   * O=Encedo Limited, OU=EncedoKey, CN=`<hostname>`,
   * emailAddress=`<email>`, SAN DNS:`<hostname>`, OAS 444, 2308-2316,
   * 10693-10696).
   */
  readonly csr: Uint8Array;
  /**
   * The device attestation token `<SKID>.<TS>.<SIG>` with a raw `r || s`
   * signature, as in {@link AttestationMaterial.genuine}, when the device can
   * produce one (absent on an EPA without its attestation key, OAS
   * 10697-10705); passed on as sent.
   */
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
  /** DER P-256 ephemeral public key (SubjectPublicKeyInfo) the private key was encrypted with (`emp`), 1 to 128 bytes. */
  emp: Uint8Array;
  /**
   * The encrypted private key, `"<base64 IV>.<base64 AES-256-CBC ciphertext>"`, exactly 113 characters (`key`):
   * the 16-byte IV and the 64-byte ciphertext, each in canonical padded standard base64; any other form is refused.
   */
  key: string;
  /** DER certificate (chain). */
  crt: Uint8Array;
}

/**
 * The forms of {@link SystemApi.wipe} (`wipeout`, OAS 2318-2328,
 * 10547-10558): `classic` erases the configuration and the keys; `factory`
 * does the same and, on a PPA, also formats the internal disk (the web UI and
 * the TLS boot files go; on an EPA it is the same as `classic`).
 *
 * @since M4
 */
export const WIPE_MODES = Object.freeze(['classic', 'factory'] as const);

/** One of the {@link WIPE_MODES}. */
export type WipeMode = (typeof WIPE_MODES)[number];

/** Options of {@link SystemApi.wipe}. */
export interface WipeOptions extends CallOptions {
  /** The form of the wipe; default `classic`. `factory` must be named explicitly. @since M4 */
  mode?: WipeMode | undefined;
}

/** Longest private key of the EPA bootstrap `tls.pkey`, in bytes of DER (OAS 10470-10473). */
const MAX_EPA_BOOTSTRAP_PKEY_BYTES = 128;
/** Length of the EPA module seed `att.seed`, in bytes (OAS 10484-10487). */
const EPA_BOOTSTRAP_SEED_BYTES = 32;
/** Largest `att.crt` of the EPA bootstrap, in bytes of DER (OAS 10493-10500). */
const MAX_EPA_BOOTSTRAP_CERTIFICATE_BYTES = 2048;

/** The `tls` member of an EPA bootstrap (`SystemConfigBootstrapTlsEpa`, OAS 10461-10477). */
export interface EpaBootstrapTls {
  /** Host name to set before the certificate check, 1 to 55 printable ASCII characters; optional. */
  hostname?: string | undefined;
  /** The plain TLS private key, DER, 1 to 128 bytes. Secret: never logged or put on an error. */
  pkey: Uint8Array;
  /** DER certificate (chain), issued for the host name and matching `pkey`. */
  crt: Uint8Array;
}

/** The `att` member of an EPA bootstrap (`SystemConfigBootstrapAtt`, OAS 10479-10500). */
export interface EpaBootstrapAtt {
  /** The EPA module seed, exactly 32 bytes. Secret: never logged or put on an error. */
  seed: Uint8Array;
  /** Whole number 0 to 65535: selects another key for the same seed (re-keying after a compromise). */
  epoch: number;
  /** The HEM attestation certificate of the derived key, DER, 1 to 2048 bytes; optional. */
  crt?: Uint8Array | undefined;
}

/** Input of {@link SystemApi.bootstrapEpa}: `tls`, `att`, or both. @since M4 */
export interface EpaBootstrap {
  tls?: EpaBootstrapTls | undefined;
  att?: EpaBootstrapAtt | undefined;
}

/** The accepted `att` of an EPA bootstrap (`SystemConfigBootstrapReply.att`, OAS 10518-10536). */
export interface EpaBootstrapAttResult {
  /** DER PKCS#10 v1 CSR of the derived attestation key (subject O=Encedo Limited, OU=EncedoEPA attestation, CN=EPA@<slot>). */
  readonly csr: Uint8Array;
  /** Present when an `att.crt` was sent: `true` when its public key is the derived key (kept), `false` otherwise (dropped). */
  readonly match?: boolean;
}

/** Result of {@link SystemApi.bootstrapEpa}: `att` when an `att` was accepted, otherwise empty. @since M4 */
export interface EpaBootstrapResult {
  readonly att?: EpaBootstrapAttResult;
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
  // implements: REQ-SYS-012 — the device's validators (OAS 10589-10604, 10643-10657); a failed field would be dropped silently.
  ctx: { wire: 'ctx', check: (v, p) => requireInteger(v, p, 0, MAX_CTX) },
  hsts: { wire: 'http_option_hsts', check: requireBoolean },
  dosProtectionMode: { wire: 'http_option_dosprot_mode', check: (v, p) => requireInteger(v, p, 0, 4) },
  dnsd: { wire: 'dnsd', check: requireBoolean },
  storageMode: { wire: 'storage_mode', check: requireStorageMode },
  storageDisk0Size: { wire: 'storage_disk0size', check: (v, p) => requireInteger(v, p, 1) },
};

function requireStorageMode(value: unknown, parameter: string): void {
  if (!(STORAGE_MODES as readonly unknown[]).includes(value)) invalid(parameter, `must be one of ${STORAGE_MODES.join(', ')}`);
}

/** The optional `selftests` object of a self-test reply (OAS 10222-10231). */
function selftestFlags(spec: OperationSpec, reply: ResponseObject): SelftestFlags | undefined {
  const flags = reply['selftests'];
  if (flags === undefined || flags === null) return undefined;
  if (typeof flags !== 'object' || Array.isArray(flags)) {
    throw new HemProtocolError(`${spec.name}: response field "selftests" is not an object`, { operation: spec.name });
  }
  const f = flags as ResponseObject;
  return defined<SelftestFlags>({
    kat: optional(readBoolean, spec, f, 'kat'),
    trng: optional(readBoolean, spec, f, 'trng'),
    temp: optional(readBoolean, spec, f, 'temp'),
    integrity: optional(readBoolean, spec, f, 'integrity'),
  } as SelftestFlags);
}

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
  const emp = requireBytes(m['emp'], 'emp');
  // A larger emp is refused by the device with 400 (OAS 10432-10438).
  if (emp.length > 128) invalid('emp', 'must be at most 128 bytes (a P-256 SubjectPublicKeyInfo)');
  tls['emp'] = bytesToBase64(emp);
  tls['key'] = tlsBundleKey(m['key']);
  return tls;
}

/** Bytes of `min` to `max` length, or a validation error naming the parameter (the value is never quoted). */
function requireBytesOf(value: unknown, parameter: string, min: number, max: number): Uint8Array {
  if (!(value instanceof Uint8Array)) invalid(parameter, 'must be a Uint8Array');
  if (value.length < min || value.length > max) invalid(parameter, min === max ? `must be exactly ${min} bytes` : `must be ${min} to ${max} bytes`);
  return value;
}

/** An object of the given members only; anything else is refused naming it. */
function requireMembers(value: unknown, parameter: string, members: readonly string[], shape: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value) || value instanceof Uint8Array) invalid(parameter, `must be ${shape}`);
  const m = value as Record<string, unknown>;
  const extra = Object.keys(m).find((k) => !members.includes(k) && m[k] !== undefined);
  if (extra !== undefined) invalid(`${parameter}.${extra}`, `is not part of ${shape}`);
  return m;
}

/**
 * The wire body of an EPA bootstrap, each rule of the device checked first
 * (OAS 2223-2227, 10461-10500). The seed and the private key are never
 * quoted in an error.
 */
// implements: REQ-SYS-042, REQ-API-009
function epaBootstrapBody(input: unknown): Record<string, unknown> {
  const m = requireMembers(input, 'bootstrap', ['tls', 'att'], '{tls?, att?}');
  if (m['tls'] === undefined && m['att'] === undefined) invalid('bootstrap', 'must contain tls, att or both');
  const body: Record<string, unknown> = {};
  if (m['tls'] !== undefined) {
    const t = requireMembers(m['tls'], 'tls', ['hostname', 'pkey', 'crt'], '{hostname?, pkey, crt}');
    const tls: Record<string, string> = {};
    if (t['hostname'] !== undefined) tls['hostname'] = validateText(t['hostname'], 'tls.hostname', { min: 1, max: 55, printable: true });
    tls['pkey'] = bytesToBase64(requireBytesOf(t['pkey'], 'tls.pkey', 1, MAX_EPA_BOOTSTRAP_PKEY_BYTES));
    tls['crt'] = bytesToBase64(requireBytes(t['crt'], 'tls.crt'));
    body['tls'] = tls;
  }
  if (m['att'] !== undefined) {
    const a = requireMembers(m['att'], 'att', ['seed', 'epoch', 'crt'], '{seed, epoch, crt?}');
    const att: Record<string, unknown> = { seed: bytesToBase64(requireBytesOf(a['seed'], 'att.seed', EPA_BOOTSTRAP_SEED_BYTES, EPA_BOOTSTRAP_SEED_BYTES)) };
    requireInteger(a['epoch'], 'att.epoch', 0, 65_535);
    att['epoch'] = a['epoch'];
    if (a['crt'] !== undefined) att['crt'] = bytesToBase64(requireBytesOf(a['crt'], 'att.crt', 1, MAX_EPA_BOOTSTRAP_CERTIFICATE_BYTES));
    body['att'] = att;
  }
  return body;
}

/** The three base64 segments of a nonce-less `genuine` token (OAS 2614-2619, 10697-10698). */
const GENUINE_TOKEN = /^[A-Za-z0-9+/=]+\.[A-Za-z0-9+/=]+\.[A-Za-z0-9+/=]+$/;

/** The required `genuine` of an attestation reply, refused unless it has its three segments. */
// implements: REQ-SYS-018
function readGenuine(spec: OperationSpec, reply: ResponseObject): string {
  const genuine = readString(spec, reply, 'genuine');
  if (!GENUINE_TOKEN.test(genuine)) {
    throw new HemProtocolError(`${spec.name}: response field "genuine" is not a token of three base64 segments <SKID>.<TS>.<SIG>`, { operation: spec.name });
  }
  return genuine;
}

/** Whether a version reply's hardware (`hwv`, OAS 10140-10144: `PPA rev …`, `EPA rev … @<slot>` or `devboard`) is an EPA. */
const isEpaHardware = (hwv: string): boolean => /^EPA\b/.test(hwv);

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
 * Device configuration and identity, as read by {@link SystemApi.config}
 * (`SystemConfigReply`, OAS 10322-10420; every field of the 1.3.1 required
 * list, OAS 10325, is required). Field names follow the device's
 * (`eid_sign` → `eidSign`); key material is bytes. Fields the device sends
 * only on some builds or in some states are optional. Firmware 1.3.x no
 * longer sends `devid` (OAS 437, 2062-2063), so there is no such member; the
 * removal is listed in docs/MIGRATION-1.0.md.
 */
export interface DeviceConfig {
  /** When the configuration was created, Unix seconds (`iat`). */
  readonly createdAt: number;
  /** When the configuration was last updated, Unix seconds (`uts`). */
  readonly updatedAt: number;
  /** Device instance UUID (`instanceid`); present only on an initialised device (OAS 10333-10339). It identifies the device. */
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
  /**
   * The device policy (`policy`), set once at provisioning and read-only
   * afterwards (OAS 10373-10377): the names of {@link DEVICE_POLICY_NAMES}
   * that are on; `[]` = none. A name this library does not know is passed
   * through as the device sent it.
   *
   * @since M4
   */
  readonly policy: readonly (DevicePolicyName | (string & {}))[];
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
  /**
   * Fresh nonce to echo in a user-key rotation (`nonce`): every read mints a
   * new one, accepted once, within 15 minutes (OAS 2056-2058, 10417-10420).
   */
  readonly nonce: Uint8Array;
}

/**
 * An audit-logger problem that status reports (`logger`, OAS 10094-10103):
 * `open` the session log file cannot be created (retried every 30 s),
 * `write` a write or sync error (reopened after 30 s), `rename` the session
 * log stays in `log.tmp`, `mqtt` (EPA) the MQTT broker is unavailable,
 * `queue` events were dropped because the queue stayed full for 5 s.
 *
 * @since M4
 */
export type LoggerProblem = 'open' | 'write' | 'rename' | 'mqtt' | 'queue';

/**
 * Device status (`SystemStatusReply`, OAS 10008-10135). The device leaves
 * fields out instead of sending defaults (OAS 1564-1568); this result states
 * them explicitly: `inited` appears only when false, `ts` / `time` only when
 * the clock is set, `https` only on a plain-HTTP request, `hostname` only
 * when the request's `Host` does not start with the configured name, `tts`
 * only when trusted time is off, `fw_upgrade` only after a firmware upgrade
 * until the next reboot, and `logger`, `defrag` and `keystore` only in their
 * fault states.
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
  /**
   * Latched fault state (`fls_state`), sticky until power-up; 0 means
   * healthy. Bits (OAS 10073-10093): 0x01 known-answer test, 0x02 entropy
   * test or session-key generation, 0x04 temperature, 0x08 key-repository
   * integrity, configuration CRC or policy word, 0x10 memory allocation,
   * 0x20 task stack overflow, 0x40 remote lock (check-in `L`). 0x80, the
   * remote soft brick, is never seen here: the device then answers 503
   * (`HemRemoteLockError`).
   */
  readonly flsState: number;
  /**
   * Runtime self-tests disabled (`cc_mode`): a set bit disables that test
   * at runtime (0x01 known-answer, 0x02 entropy, 0x04 temperature, 0x08
   * integrity); 0 = CC mode, every test runs (OAS 10104-10108).
   *
   * @since M4
   */
  readonly ccMode: number;
  /** `false` only when the trusted-time option is off (`tts: false`). */
  readonly trustedTime: boolean;
  /** `true` right after a firmware upgrade completed. */
  readonly fwUpgrade: boolean;
  /** HTTPS server status; reported only when the request was made over plain HTTP. */
  readonly https?: boolean;
  /** Configured hostname; reported only when the request's host does not match it. */
  readonly hostname?: string;
  /**
   * Mass-storage hardware only: per disk (Disk0 plain, Disk1 encrypted)
   * `"<sectors-1>:rw"`, `":ro"` or `":-"` (not ready or locked); `"0:-"`
   * before the SD card is mapped, early after power-up (OAS 10049-10062).
   */
  readonly storage?: readonly string[];
  /** Mass-storage hardware only: disk-format task progress (`"status<N>"` or `"done"`). */
  readonly format?: string;
  /** The audit-logger problem (`logger`), present only while the audit log is not being written; another value is passed through. @since M4 */
  readonly logger?: LoggerProblem | (string & {});
  /** `"service"` (`defrag`) when a key-storage reclaim could not be finished at boot: key storage is locked (OAS 10113-10121); see {@link SystemStatus.keyStorageLocked}. @since M4 */
  readonly defrag?: string;
  /** `"broken"` (`keystore`) when the boot found broken ranges in the key chain (OAS 10122-10135); see {@link SystemStatus.keyChainBroken}. @since M4 */
  readonly keystore?: string;
  /**
   * `true` when `defrag` is `"service"`: the key storage is locked, key
   * operations fail, and only Encedo can recover the device with a service
   * firmware (OAS 10113-10121). `false` when `defrag` is absent.
   *
   * @since M4
   */
  readonly keyStorageLocked: boolean;
  /**
   * `true` when `keystore` is `"broken"`: the keys in the broken ranges are
   * lost, the other keys work and new keys can be added; details come from
   * the defragmentation check (OAS 10122-10135). `false` when `keystore` is
   * absent.
   *
   * @since M4
   */
  readonly keyChainBroken: boolean;
}

/**
 * Hardware and firmware identity (`SystemVersionReply`, OAS 10137-10190).
 * The bootloader group (`blv`, `blk`, `bls`, `blc`) is present only when the
 * bootloader's publisher equals the firmware's, and the release CIDs only on
 * release builds (OAS 1644-1647).
 */
export interface SystemVersion {
  /** Hardware version: `"PPA rev 2.2"`, `"EPA rev 1.0 @<slot>"` or `"devboard"` (OAS 10140-10144). */
  readonly hwv: string;
  /**
   * Firmware name from the signed image footer, for example `Encedo nGINE FW
   * v1.3.1`; DIAG and DEBUG builds and the virtual HEM append a suffix such
   * as `-DIAG` or `-sim`. {@link SystemApi.checkFirmwareSupport} reads the
   * version from it.
   */
  readonly fwv: string;
  /**
   * The firmware footer's X25519 application public key, 32 bytes — the
   * check-in `aud`; not the Ed25519 publisher key that `blk` shows
   * (OAS 10149-10151).
   */
  readonly fwk: Uint8Array;
  /** Firmware signature. */
  readonly fws: Uint8Array;
  /** Firmware release CID (CIDv1, base32), present only on a release build whose footer holds one (OAS 10156-10162). @since M4 */
  readonly fwc?: string;
  /** Bootloader name, when the device reports it. */
  readonly blv?: string;
  /** Bootloader publisher public key, when the device reports it. */
  readonly blk?: Uint8Array;
  /** Bootloader signature, when the device reports it. */
  readonly bls?: Uint8Array;
  /** Bootloader release CID, with the bootloader group and only when its footer holds one (OAS 10174-10177). @since M4 */
  readonly blc?: string;
  /**
   * Mass-storage hardware: SD card CSD register. The device sends it on an
   * initialised PPA only with a valid token, which this public call never
   * sends (OAS 1635-1637), so it appears only on an uninitialised PPA.
   */
  readonly sdCsd?: Uint8Array;
  /** Mass-storage hardware: SD card CID register; the same condition as `sdCsd`. */
  readonly sdCid?: Uint8Array;
  /** Mass-storage hardware: dashboard version hash, when the device reports it. */
  readonly uis?: Uint8Array;
}

/**
 * Result of {@link SystemApi.health}. `healthy` is true only when the device
 * is reachable, initialised, free of a latched fault, has its clock set and
 * its key storage usable. A broken key chain and an audit-logger problem are
 * reported as facts of their own and leave `healthy` unchanged. When no
 * status could be read, every fact is `false`.
 */
export interface HealthReport {
  /** The device answered the status request (also with 503, see `remoteLocked`). */
  readonly reachable: boolean;
  /** The device is initialised. */
  readonly initialised: boolean;
  /** No latched self-test fault (`fls_state` is 0). */
  readonly selfTestOk: boolean;
  /** The device clock is set (login needs it). */
  readonly clockSet: boolean;
  /** The key storage is not locked (`defrag` absent from the status; OAS 10113-10121). @since M4 */
  readonly keyStorageUsable: boolean;
  /** The key chain has broken ranges (`keystore: "broken"`): some keys are lost, the storage stays usable (OAS 10122-10135). @since M4 */
  readonly keyChainBroken: boolean;
  /** The audit log is being written (`logger` absent from the status; OAS 10094-10103). @since M4 */
  readonly loggerOk: boolean;
  /**
   * The device answered the status request with 503: it is remotely
   * soft-bricked (check-in action `B`) and serves only check-in until a
   * power cycle (OAS 357, 1554-1557). `error` is the `HemRemoteLockError`.
   *
   * @since M4
   */
  readonly remoteLocked: boolean;
  /** Reachable, initialised, no latched fault, clock set and key storage usable. */
  readonly healthy: boolean;
  /** The status result, when the device answered with one. */
  readonly status?: SystemStatus;
  /** Why the status could not be read, when it could not. */
  readonly error?: HemError;
}

/**
 * The actions a check-in reply can carry, as the device reports them in
 * {@link CheckinResult.status} (OAS 10295-10303): `OK` none, `L` lock, `W`
 * wipe, `R` report, `B` soft brick, `U` force upgrade, `???` the reply's
 * action matches none.
 *
 * @since M4
 */
export const CHECKIN_STATUSES = Object.freeze(['OK', 'L', 'W', 'R', 'B', 'U', '???'] as const);

/** One of the {@link CHECKIN_STATUSES}. */
export type CheckinStatus = (typeof CHECKIN_STATUSES)[number];

/** Result of check-in step 2 (`SystemCheckinReply`, OAS 10290-10320). */
export interface CheckinResult {
  /**
   * The decoded action of the backend's reply, one of
   * {@link CHECKIN_STATUSES}; reported also when the trusted-backend option
   * is off and nothing ran. Another string is passed through.
   */
  readonly status: CheckinStatus | (string & {});
  /**
   * Result of a certificate the reply delivered (`newcrt`), when it carried
   * one: `OK` the stored certificate was replaced (served after a reboot) or
   * already had that serial number, `ERROR` it was refused (OAS 10304-10314).
   */
  readonly newcrt?: string;
  /** Newly available firmware signature, when reported. */
  readonly newfws?: string;
  /** Mass-storage hardware: newly available dashboard signature, when reported. */
  readonly newuis?: string;
}

/**
 * The oldest firmware this library supports, `1.3.0`: from 1.0.0 it targets
 * firmware 1.3.x (`HEM_API_VERSION`), and 0.2.1 is the last release for
 * firmware 1.2.2. Newer firmware is accepted. See
 * {@link SystemApi.checkFirmwareSupport}.
 *
 * @since M4
 */
// implements: REQ-SYS-033
export const MIN_FIRMWARE_VERSION = '1.3.0';

/** A firmware version read from `fwv`. @since M4 */
export interface FirmwareVersion {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
}

/** Result of {@link SystemApi.checkFirmwareSupport}: the version result plus the parsed firmware version. @since M4 */
export interface FirmwareSupport extends SystemVersion {
  /** The version read from the `v<major>.<minor>.<patch>` part of `fwv`. */
  readonly firmware: FirmwareVersion;
}

/**
 * The firmware version in `fwv`: the last `v<major>.<minor>.<patch>` token,
 * its `v` at the start or after a character that is neither a letter nor a
 * digit, each number 1 to 9 digits, followed by the end, a blank or a
 * `-<suffix>` (`Encedo nGINE FW v1.3.1-sim`, OAS 14, 10145-10147). The same
 * reading as https://github.com/KajtomatO/encedo-hem-c-api.
 */
// implements: REQ-SYS-033
function parseFirmwareVersion(fwv: string): FirmwareVersion | undefined {
  let found: FirmwareVersion | undefined;
  for (const match of fwv.matchAll(/(?<![A-Za-z0-9])v(\d{1,9})\.(\d{1,9})\.(\d{1,9})(?=$|[\s-])/g)) {
    found = { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]) };
  }
  return found;
}

/** Whether `version` is at least {@link MIN_FIRMWARE_VERSION}. */
function supportedFirmware(version: FirmwareVersion): boolean {
  return version.major > 1 || (version.major === 1 && version.minor >= 3);
}

/** Copy the defined entries of `values` into a new object. */
function defined<T extends object>(values: T): T {
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined)) as T;
}

/** `client.system`: device-wide calls. */
export interface SystemApi {
  /**
   * One-call health check for a circuit breaker: reachable, initialised, no
   * latched self-test fault, clock set, key storage usable. Makes exactly
   * one request, the status request. A key storage locked after a failed
   * reclaim (`defrag: "service"`, OAS 10113-10121) makes the device
   * unhealthy; a broken key chain (`keyChainBroken`, the storage stays
   * usable, OAS 10122-10135) and an audit-logger problem (`loggerOk: false`)
   * are reported but leave `healthy` unchanged. An unreachable device or an
   * elapsed time limit is reported as `reachable: false` rather than thrown;
   * a remotely soft-bricked device (503, OAS 357) as `reachable: true`,
   * `remoteLocked: true`; any other failure of the status request with
   * `error` set. A caller abort still throws `HemAbortError`.
   *
   * @remarks Token scope: none. Introduced in M1.
   */
  health(options?: CallOptions): Promise<HealthReport>;

  /**
   * Check-in step 1: the device-signed check-in token (`check`), to be
   * relayed to the check-in backend unmodified. Works in every device state,
   * also on a remotely soft-bricked device (OAS 1837-1840).
   *
   * Device call: `GET /api/system/checkin`.
   *
   * @throws HemDeviceStateError (409) while a software install or the disk format after provisioning runs (OAS 1810-1812, 1860-1861).
   * @remarks Token scope: none. Introduced in M1.
   */
  getCheckin(options?: CallOptions): Promise<string>;

  /**
   * Check-in step 2: hand the backend's reply (`checked`) to the device.
   *
   * The device validates the reply (signature, nonce, trusted issuer),
   * replaces its TLS certificate when the reply carries one (`newcrt`,
   * served after a reboot; OAS 540-543, 1935-1949), and sets its clock from
   * the reply's `iat` after replying — only when 1 631 050 000 < `iat` <
   * 4 102 444 800, so a successful check-in can leave the clock unset
   * (OAS 1951-1960). Only when the device's trusted-backend option is on
   * does it also run the management action the reply carries
   * (OAS 1904-1905, 1914-1933):
   * - `OK`: none;
   * - `L`: lock — the user account is refused at login until the next
   *   power-up, every issued token and nonce becomes invalid, only a master
   *   login works; the configuration is not touched;
   * - `W`: wipe — configuration and keys are wiped and the device reboots
   *   **before** replying, so the call ends without a reply
   *   (`HemUnreachableError`, the request sent);
   * - `B`: soft brick — the device closes its listeners and answers every
   *   other request on an open connection with 503 until power-up; the
   *   reply is still sent;
   * - `R` (report) and `U` (force upgrade): no action in this firmware.
   *
   * `status` reports the decoded action also when the option is off and
   * nothing ran (OAS 10295-10303). Whenever it is `L`, every cached token
   * of this client is dropped before the call returns: the lock makes the
   * device generate a new session key, so every token it issued is dead
   * (OAS 216-221), and the library cannot tell without a configuration read
   * whether the action ran — a dropped cache costs only a new login. Only
   * relay replies you trust. A rejected reply (invalid, unknown nonce,
   * untrusted issuer) raises `HemUnauthenticatedError`; no login is
   * attempted.
   *
   * Device call: `POST /api/system/checkin`.
   *
   * @throws HemDeviceStateError (409) while a software install or the disk format after provisioning runs (OAS 1881-1884).
   * @remarks Token scope: none. Introduced in M1.
   */
  postCheckin(checked: string, options?: CallOptions): Promise<CheckinResult>;

  /**
   * Complete check-in in one call: {@link SystemApi.getCheckin}, the client's check-in
   * relay, then {@link SystemApi.postCheckin}, each value passed on unchanged. A
   * failure's `operation` names its leg (`system.getCheckin`,
   * `relay.checkin`, `system.postCheckin`). See {@link SystemApi.postCheckin} for the
   * management actions a backend reply can trigger; as there, a result with
   * `status` `L` drops every cached token of this client before the call
   * returns. A result of `OK` does not by itself prove that the clock is
   * set (the `iat` window, OAS 1951-1960); read {@link SystemApi.status} when
   * it matters.
   *
   * @throws HemUnsupportedError when the client has no check-in relay.
   * @remarks Token scope: none. Introduced in M1.
   */
  checkin(options?: CallOptions): Promise<CheckinResult>;

  /**
   * Device status: liveness, initialisation, clock and self-test fault
   * state, the runtime self-test mode, and the key-storage and audit-logger
   * problems the device reports (see {@link SystemStatus} for the fields the
   * device sends only in some states). Works on any device in any state,
   * also uninitialised, busy or in a fault state (OAS 1554-1557), except a
   * remotely soft-bricked one.
   *
   * Device call: `GET /api/system/status`.
   *
   * @throws HemRemoteLockError (503) when the device is remotely soft-bricked (OAS 357, 1554-1557).
   * @throws HemProtocolError when a required field (`ctx`, `uptime`, `temp`, `fls_state`, `cc_mode`; OAS 10011) is missing.
   * @remarks Token scope: none. Introduced in M1.
   */
  status(options?: CallOptions): Promise<SystemStatus>;

  /**
   * The device configuration and identity keys: owner, hostname and
   * address, origin allow-list, option flags, the device policy, the
   * identity and signing public keys, and the session key and nonce that a
   * user-key rotation needs. Each read mints a new `nonce`, accepted once
   * within 15 minutes (OAS 2056-2058); `instanceid` exists only on an
   * initialised device (OAS 10333-10339). Firmware 1.3.x removed `devid`
   * (OAS 437, 2062-2063): `DeviceConfig` has no such member, a change listed
   * in docs/MIGRATION-1.0.md. A token is needed in every device state, also
   * uninitialised (OAS 2048-2049). Change settings with
   * {@link SystemApi.updateConfig}.
   *
   * Device call: `GET /api/system/config`.
   *
   * @throws HemProtocolError when a field of the 1.3.1 required list (OAS 10325) is missing.
   * @throws HemDeviceStateError (409) while a software install or the disk format after provisioning runs (OAS 2054).
   * @remarks Token scope: `system:config`. Introduced in M2.
   */
  config(options?: CallOptions): Promise<DeviceConfig>;

  /**
   * Hardware, firmware and bootloader identity. {@link SystemApi.checkFirmwareSupport}
   * reads the firmware version from `fwv` and checks it. The call sends no
   * token, so an initialised PPA leaves out `sd_csd` / `sd_cid`
   * (OAS 1635-1637); the release CIDs `fwc` / `blc` exist only on release
   * builds (OAS 1644-1647).
   *
   * Device call: `GET /api/system/version`.
   *
   * @remarks Token scope: none. Introduced in M1.
   */
  version(options?: CallOptions): Promise<SystemVersion>;

  /**
   * Check that the device runs firmware this library supports: read
   * {@link SystemApi.version}, take the version from the
   * `v<major>.<minor>.<patch>` part of `fwv` (a build suffix such as `-DIAG`
   * or `-sim` is allowed, OAS 14, 10145-10147) and accept
   * {@link MIN_FIRMWARE_VERSION} (1.3.0) and newer. A device on firmware
   * 1.2.x needs release 0.2.1 of this package — or an upgrade, after which
   * it cannot read its old key storage and must be wiped and initialised
   * again (OAS 452-463; README, "Supported firmware"). No other call of the
   * library runs this check; call it once, before a session's real work.
   * Works in any device state (OAS 1632-1634).
   *
   * Device call: `GET /api/system/version`.
   *
   * @throws HemUnsupportedError when the firmware is older than 1.3.0; the message names the found and the required version.
   * @throws HemProtocolError when `fwv` holds no `v<major>.<minor>.<patch>` version.
   * @remarks Token scope: none. Introduced in M4.
   */
  checkFirmwareSupport(options?: CallOptions): Promise<FirmwareSupport>;

  /**
   * Change general device settings: only the given ones are sent, as a
   * partial update. Each setting is checked against the device's own rule
   * before anything is sent (`user`, `email` 1 to 63 and `origin` 1 to 127
   * printable ASCII characters, `ctx` 0 to 2 147 483 647 (the device's
   * JSON parser clamps a larger value, OAS 10589-10594), `dosProtectionMode`
   * 0 to 4, `storageMode` one of {@link STORAGE_MODES}, `storageDisk0Size`
   * at least 1; OAS 10538-10669) and a value outside it raises
   * `HemValidationError`. Changing `storageMode`'s Disk1 nibble or
   * `storageDisk0Size` **re-formats both disks** (OAS 10643-10657).
   * Dangerous uses of the same endpoint — wipe, user-key rotation, TLS
   * import, CSR generation — are separate calls and any such field here is
   * refused with `HemValidationError` before anything is sent; so is the
   * device policy, which is set once at provisioning (OAS 2237-2241).
   *
   * The device validates each field on its own and applies the others when
   * one fails, without reporting which (OAS 2243-2245, 2257-2263):
   * `updated: true` means that something changed, **not that every field
   * was applied** — read the configuration back ({@link SystemApi.config})
   * when it matters; `updated: false` means nothing changed. Errors carry
   * the device's `{"updated":false}` body on `body`: 400
   * (`HemBadRequestError`) a field failed and nothing changed; 409
   * (`HemDeviceStateError`) another configuration write saved first —
   * repeat the request — or a software install or disk format runs; 406
   * (`HemOperationFailedError`) the flash write failed, the old values are
   * in effect but the next restart may bring the new ones back — read the
   * configuration back after the next restart (OAS 2264-2268, 2495-2536).
   * The call works in any fault state (OAS 2163-2168). On a factory-fresh
   * device the call is sent without a token (the device then expects TLS
   * material; see {@link SystemApi.importTls}).
   *
   * Device call: `POST /api/system/config`.
   *
   * @remarks Token scope: `system:config`. Introduced in M3.
   */
  updateConfig(settings: ConfigUpdate, options?: CallOptions): Promise<ConfigUpdateResult>;

  /**
   * Make the device generate a certificate signing request from its stored
   * TLS private key `DNS:<hostname>`, with its current hostname and e-mail,
   * and return it as DER bytes (on firmware 1.3.1 the device sends base64
   * DER PKCS#10 v1, not PEM: encode it as PEM yourself if you need text),
   * together with the device's `genuine` attestation token when it can
   * produce one (OAS 444, 2308-2316, 10693-10705). The configuration is not
   * changed. The device ignores the request when TLS material is imported in
   * the same call, so this call never carries any (OAS 10660-10665).
   *
   * Device call: `POST /api/system/config` with `gen_csr`.
   *
   * @throws HemProtocolError when the device answers 200 without a CSR: it
   *   has no stored TLS key, or the CSR failed (the device reports no error
   *   for either, OAS 2312-2315).
   * @remarks Token scope: `system:config`. Introduced in M3.
   */
  generateCsr(options?: CallOptions): Promise<CsrResult>;

  /**
   * Import TLS material (OAS 2280-2306, 10422-10459), in one of two forms:
   *
   * - **Certificate only** (`{crt}`): replaces the stored certificate. The
   *   device checks it against the TLS private key it already holds as
   *   `DNS:<hostname>` — issued for the host name, matching the key — and
   *   answers 400 without such a key. Both builds.
   * - **Bundle** (`{emp, key, crt}`): a new private key encrypted to the
   *   secure element (`key` is checked for its exact 113-character shape
   *   before sending), stored with its certificate. **PPA only**: the
   *   decryption runs on the PPA secure element; the reference says not to
   *   use this form on an EPA.
   *
   * Any TLS member that is not fully imported rejects the whole request
   * (400 or 500, `HemBadRequestError` or `HemDeviceError`): nothing else is
   * saved. Identical material counts as imported. On an initialised device
   * the reply has `rebootRequired: true`: the new certificate is served
   * after a reboot ({@link SystemApi.reboot}). On a PPA the import also
   * rewrites the boot copies on the internal disk, so the imported material
   * survives a classic wipe (OAS 540-543, 2296-2306).
   *
   * On a PPA that is **not initialised** the same request is the HTTPS
   * bootstrap, sent without a token: the device stores the raw request as
   * its startup TLS file and starts HTTPS if it is not running; it needs the
   * bundle form, and is accepted **once per power-up** — a second one is 409
   * (`HemDeviceStateError`) until the device is power-cycled
   * (OAS 2170-2189). The call works on an `http:` client, since a device
   * without TLS material serves only plain HTTP. The call reads the public
   * status first: on a device that is not initialised it refuses the
   * certificate-only form, since the bootstrap has no certificate-only mode
   * and would delete the startup TLS material, and it refuses an EPA build
   * (no mass storage), whose bootstrap would use up its once-per-power-up
   * `tls` without a plain key; both before sending. On firmware 1.3.1 a
   * certificate delivered by check-in (`newcrt`) renews the stored one too,
   * an alternative to this call (OAS 540-543, 1935-1949). An EPA that is
   * not initialised takes its plain key and certificate through
   * {@link SystemApi.bootstrapEpa}.
   *
   * Device calls: `GET /api/system/status`, then `POST /api/system/config` with `tls`.
   *
   * @throws HemValidationError before sending for an empty `crt` or `emp`, an `emp` over 128 bytes, or a `key` of another shape.
   * @throws HemDeviceStateError before sending for a certificate alone on a device that is not initialised.
   * @throws HemUnsupportedError before sending when an EPA build that is not initialised is given the bundle; use {@link SystemApi.bootstrapEpa}.
   * @throws HemBadRequestError (400) when the device refused the material (whole request rejected).
   * @throws HemDeviceStateError (409) for a second bootstrap since power-up, or while a software install or disk format runs.
   * @remarks Token scope: `system:config`. Introduced in M3.
   */
  importTls(material: TlsCertificate | TlsBundle, options?: CallOptions): Promise<TlsImportResult>;

  /**
   * Restore the TLS material of a PPA that has none, when it serves plain
   * HTTP only and a certificate alone cannot help. On firmware 1.3.1 that is
   * the state after the upgrade from 1.2.2, whose key storage 1.3.1 cannot
   * read, and after a factory wipe, which formats the internal disk with
   * the TLS boot files (OAS 46, 452-463, 2318-2325); a classic wipe keeps
   * them, so HTTPS starts again after it.
   *
   * The call reads the version first and refuses an EPA build (`hwv`
   * `EPA rev …`, OAS 10140-10144) before any other request: the bundle's
   * encrypted key works only with the PPA secure element (OAS 2280-2285).
   * It then reads the device's attestation token — on 1.3.1 its signature
   * is raw `r || s`, no longer DER (OAS 436, 2614-2619) — presents it to
   * the client's TLS-recovery relay (by default the Encedo provisioning
   * cloud), and writes the bundle the relay issues, whose private key is
   * encrypted to the secure element, to the device exactly as received.
   * Whether the provisioning cloud accepts the 1.3.1 token is checked on a
   * physical device. On a PPA that is not initialised the write is the HTTPS
   * bootstrap, sent without a token and accepted **once per power-up**
   * (409 afterwards, OAS 2170-2189). The device serves HTTPS after a
   * reboot, which this call leaves to you ({@link SystemApi.reboot}). Use it
   * on the device's `http:` URL.
   *
   * Device calls: `GET /api/system/version`, `GET /api/system/config/attestation`, then
   * `POST /api/system/config` with `{tls: <bundle>}`.
   *
   * @throws HemUnsupportedError when the client has no TLS-recovery relay, or the device reports an EPA build.
   * @throws HemRelayError when the cloud answers with an error or no usable bundle.
   * @throws HemDeviceStateError (409) for a second bootstrap since power-up.
   * @remarks Token scope: `system:config`. Introduced in M3.
   */
  recoverTls(options?: CallOptions): Promise<TlsImportResult>;

  /**
   * Run the device's self-test suite and return its results and the
   * key-repository statistics. It re-runs every check — also those that
   * `cc_mode` disables at runtime, whose failures go only to `flsRaw` — and
   * updates the latched fault state that {@link SystemApi.status} reports;
   * the known-answer tests run in the background, and `katBusy` says that
   * a run was already going (OAS 1704-1718). Firmware 1.2.2 took about 5
   * seconds per run, within the default time limit. On an initialised
   * device it needs exactly `system:config` (OAS 1720-1722); on a
   * factory-fresh device the call is sent without a token.
   *
   * Device call: `GET /api/system/selftest`.
   *
   * @throws HemDeviceStateError (409) when a run is already in progress — retry after a pause; a second call is not queued — or while a software install or disk format runs (OAS 1728-1734, 1787-1791).
   * @throws HemProtocolError when a field of the 1.3.1 required list (OAS 10194) is missing.
   * @remarks Token scope: `system:config`. Introduced in M3.
   */
  selftest(options?: CallOptions): Promise<SelftestResult>;

  /**
   * The device's attestation material with a freshly signed `genuine` token,
   * on every build (OAS 398-400, 2571). What else the reply holds depends
   * on the build (OAS 2573-2580):
   *
   * | Build | `crt` | `csr` | `key` | `genuine` signer |
   * |---|---|---|---|---|
   * | PPA, chip provisioned | yes | – | – | secure element slot 0 |
   * | PPA, chip not provisioned | – | yes | yes | secure element slot 0 |
   * | EPA, attestation certificate known | yes | – | never | EPA attestation key |
   * | EPA, no certificate | – | yes | never | EPA attestation key |
   *
   * DIAG builds always add `csr` (a PPA also `key`). `csr`, `key` and `crt`
   * are returned as DER bytes. `genuine` is `<SKID>.<TS>.<SIG>` whose SIG is
   * the **raw `r || s`** P-256 signature (64 bytes, DER on firmware 1.2.2)
   * over SHA-256 of the decimal TS string (OAS 436, 2614-2619); a reply
   * whose `genuine` does not have its three segments raises
   * `HemProtocolError`. This nonce-less token is the one
   * {@link SystemApi.writeAttestationCertificate} accepts.
   *
   * With `nonce` (32 to 64 bytes, else `HemValidationError` before
   * sending) the token is bound to the caller's challenge so that it cannot
   * be replayed (OAS 2895-2903): the nonce goes in the path as base64url
   * without padding (43 to 86 characters, OAS 8993-9006), and `genuine` is
   * `<nonce>.<SKID>.<TS>.<SIG>` with the nonce exactly as sent and SIG the
   * raw `r || s` P-256 signature over SHA-256 of the text
   * `<nonce>.<SKID>.<TS>`. A reply whose `genuine` starts with another nonce
   * or does not have its four segments raises `HemProtocolError`. The other
   * members are those of the nonce-less form. A nonce-bound token is at
   * least 166 characters and {@link SystemApi.writeAttestationCertificate}
   * refuses it: the provisioning write needs the nonce-less form
   * (OAS 2905-2907). Nothing is verified.
   *
   * On an initialised device any valid token is accepted — a cached one is
   * reused, otherwise the session logs in for `keymgmt:list`; on a device
   * that is not initialised the call is sent without one (OAS 2599-2600,
   * 2896-2897).
   *
   * Device call: `GET /api/system/config/attestation`, or
   * `GET /api/system/config/attestation/<nonce>` with `nonce`.
   *
   * @throws HemValidationError before sending for a nonce outside 32..64 bytes.
   * @throws HemDeviceStateError (409) while a software install runs or (PPA)
   *   the disks are being formatted, in the self-test failure state, and on
   *   an EPA without its attestation key (OAS 2603-2608, 2643-2649, 2944-2948).
   * @throws HemDeviceError (500) on an allocation, encoding or secure-element
   *   failure; for a secure-element step the body is a bare tag that is not
   *   JSON — `atecc_1` certificate read, `atecc_2` CSR generation, `atecc_3`
   *   public key read, `atecc_4` JSON printing, `atecc_5` `genuine` signing
   *   (OAS 2670-2685, 2952-2963) — available as `body` and `bodyText`.
   * @remarks Token scope: any valid token. Introduced in M3. The nonce form since M4.
   */
  attestation(options?: AttestationOptions): Promise<AttestationMaterial>;

  /**
   * The device-signed attestation token for a verifier's `nonce` and `aud`:
   * a compact JWS (`typ` `encedo-attest+jwt`, ES256 with a raw `r || s`
   * signature) describing the device (`hwv`, `fwv`, `blv`, `assurance`
   * `hard` on a PPA — signed in the secure element — or `soft` on an EPA,
   * `cc_mode`, `policy`) and the login context of the token the request
   * carried, and with `kid` one stored key, optionally with a proof of
   * possession of its private part bound to `aud` and `nonce`
   * (OAS 2690-2705, 10821-11131). New in firmware 1.3 (OAS 398-400).
   *
   * Every parameter rule is checked before sending (`HemValidationError`):
   * `nonce` 32 to 64 bytes (sent as padded standard base64), `aud` 1 to 64
   * printable ASCII characters, `kid` 32 hexadecimal characters, and
   * `includeMetadata` and `pop` only with `kid`; `pop` takes at most one of
   * `verifierEphPub` (at most 70 bytes), `ciphertext` (768, 1088 or 1568
   * bytes) and `enc` (32, 56, 65, 97, 133, 768, 1088 or 1568 bytes); `{}`
   * asks for a signature proof. The proof method per key type
   * (OAS 2734-2748): an ExDSA NIST-curve key, an Edwards key or an ML-DSA
   * key takes `{}` and returns `pop.signature`; an ECDH NIST-curve key and an
   * X25519 or X448 key take `verifierEphPub` and return `pop.mac`; an ML-KEM
   * key takes `ciphertext` and returns `pop.mac`; a key with the `HPKE` mode
   * takes `enc` only and returns `pop.export`. The canonical inputs are those
   * of OAS 2762-2774.
   *
   * Access (OAS 252-257, 292-294, 2707-2716): without `kid` as the
   * attestation — any valid token on an initialised device (a cached one is
   * reused, otherwise the session logs in for `keymgmt:list`), none on a
   * device that is not initialised, and plain HTTP works. With `kid` the
   * call needs HTTPS — on an `http:` client it raises `HemTlsRequiredError`
   * before any request, the login included — and a token for exactly
   * `keymgmt:use:<kid>` with the hex case as given (the device compares the
   * `kid` as sent); a master (`M`) token gets 403.
   *
   * The result is the JWS exactly as sent (`token`), its header and payload
   * decoded — every claim the reference marks as required is checked, and
   * the binary claims (`nonce`, the key's public key and description, the
   * proof) are bytes — and the signature bytes. A value that is not three
   * base64url segments, or whose header or payload is not a JSON object,
   * raises `HemProtocolError`. **Nothing is verified**: not the signature
   * (verify it with `header.jwk`), not the proof, and not that `aud` and
   * `nonce` match the request; that is the verifier's work.
   *
   * Device call: `POST /api/system/config/attestation`. HTTPS only with `kid`.
   *
   * @throws HemValidationError before sending for a parameter outside the rules above.
   * @throws HemTlsRequiredError with `kid` on an `http:` client, before any
   *   request (and a device 418, OAS 2870-2871).
   * @throws HemBadRequestError (400) when the device refused the body, or a
   *   proof that does not fit the key: wrong method or length, an invalid
   *   point or `enc`, or a key that has no proof — unknown, symmetric, a
   *   public-key-only import or a system record (OAS 2727-2732, 2820-2844).
   *   Without `pop` an unknown `kid` gives a token without a key block.
   * @throws HemForbiddenError (403) with `kid`: the token lacks exactly
   *   `keymgmt:use:<kid>` (hex case included) or is a master token; this 403
   *   is not audit-logged (OAS 2851-2856).
   * @throws HemDeviceStateError (409) while a software install runs or (PPA)
   *   the disks are being formatted, in the self-test failure state, and on
   *   an EPA without its attestation key (OAS 2859-2864). With `kid` on a
   *   device that is not initialised the login for `keymgmt:use:<kid>`
   *   already fails with this 409 (OAS 643-645, 716), before any attestation
   *   request; the device's own 403 for that case (OAS 2709-2710) needs a
   *   token that cannot exist.
   * @throws HemDeviceError (500) when the signer key could not be read, an
   *   allocation failed or the proof failed after its arguments were
   *   accepted (empty body); when the signing failed the body is the bare
   *   tag `atecc_6`, not JSON, available as `bodyText` (OAS 2872-2885).
   * @remarks Token scope: any valid token, `keymgmt:use:<kid>` for `kid`. Introduced in M4.
   */
  attestationToken(params: AttestationTokenParams, options?: CallOptions): Promise<AttestationToken>;

  /**
   * Write the signed attestation certificate into the secure element: a
   * one-shot factory step that works only on a device that is not
   * initialised and holds no certificate yet, with no token and no TLS
   * (OAS 2968-2981). Nothing else on the client can trigger it, and it is
   * never retried. Exists only on mass-storage hardware (a PPA build); an
   * EPA gets its certificate through {@link SystemApi.bootstrapEpa}.
   * `genuine` must be the nonce-less token of {@link SystemApi.attestation},
   * at most {@link MAX_PROVISIONING_GENUINE_LENGTH} characters (a
   * nonce-bound token is longer and refused, OAS 2992-3001); `crt` must fit
   * the secure element slots, at most
   * {@link MAX_ATTESTATION_CERTIFICATE_BYTES} bytes of DER (OAS 3008-3014).
   * Both are checked before sending.
   *
   * Device call: `POST /api/system/config/provisioning`.
   *
   * @throws HemValidationError before sending for a longer `genuine` or a larger or empty `crt`.
   * @throws HemDeviceStateError (409) when the device is already initialised,
   *   a software install or disk format runs, or it is in a self-test
   *   failure state (OAS 2983-2990; 403 on firmware 1.2.2).
   * @throws HemOperationFailedError (406) when a certificate is already
   *   stored, the certificate's public key is not the slot 0 key, or it is
   *   too large for the slots.
   * @throws HemBadRequestError (400) when the device refused `genuine` (its
   *   signature does not verify) or could not decode `crt`.
   * @throws HemDeviceError (500) when the secure element failed; the chip
   *   stays unprovisioned and the call can be made again.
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
   * (OAS 3493-3508).
   *
   * **Time limit.** The device allows the body 15 s plus 1 s per 32 KB of
   * image (about 110 s for 3 MiB), otherwise 406 (OAS 3513-3514). Without
   * its own `timeoutMs` this call's time limit is the client's `timeoutMs`
   * plus {@link uploadDeadlineMs} of the image size, so it never gives up
   * before the device would; a `timeoutMs` in the options replaces it and
   * should be at least that sum for a large image.
   *
   * Nothing is verified or installed by this call: continue with
   * {@link SystemApi.checkFirmware}.
   *
   * Device call: `POST /api/system/upgrade/upload_fw`.
   *
   * @throws HemUnsupportedError (400) on an EPA build, which has no mass
   *   storage, or when the device refused the request as malformed; the
   *   message names both, the `HemBadRequestError` is the `cause`.
   * @throws HemDeviceStateError (409) while a firmware check runs, a software
   *   install is in progress or the disks are being formatted; the previous
   *   state is kept.
   * @throws HemOperationFailedError (406) when the body ended early or did not
   *   arrive within the device's deadline.
   * @throws HemPayloadTooLargeError (413) when the device refused the size.
   * @throws HemDeviceError (500) when the device could not store the file
   *   (disk full, card error).
   * @remarks Token scope: `system:upgrade` (the device also accepts
   * `system:config`, OAS 3487-3491). Introduced in M3.
   */
  uploadFirmware(image: BodySource, options?: FirmwareUploadOptions): Promise<void>;

  /**
   * Upload a signed dashboard archive (`webroot.tar`) to the device's
   * staging area, as bytes, a `Blob` or a stream of bytes; the same
   * mechanics as {@link SystemApi.uploadFirmware}, with the file name
   * `webroot.tar` and a size of 1 byte to 16 MiB inclusive
   * (`MAX_DASHBOARD_BYTES`); an empty or larger archive is refused before
   * sending (OAS 107, 3636). Validation happens later, in
   * {@link SystemApi.checkDashboard}. Exists only on mass-storage hardware
   * (a PPA build): an EPA answers every upload with 400 (OAS 107, 3485),
   * raised as `HemUnsupportedError`. On a factory-fresh device the call is
   * sent without a token. The upload does not change the state of the
   * dashboard check, but while a running check holds the archive open the
   * device answers 500: let {@link SystemApi.checkDashboard} finish before
   * uploading again (OAS 3609-3612). The time limit is derived from the
   * archive size as for the firmware upload: the device's body deadline is
   * about 9 minutes for 16 MiB (OAS 3601-3602).
   *
   * Device call: `POST /api/system/upgrade/upload_ui`.
   *
   * @throws HemUnsupportedError (400) on an EPA build, which has no mass
   *   storage, or when the device refused the request as malformed; the
   *   message names both, the `HemBadRequestError` is the `cause`.
   * @throws HemDeviceStateError (409) while a software install is in progress
   *   or the disks are being formatted.
   * @throws HemOperationFailedError (406) when the body ended early or did not
   *   arrive within the device's deadline.
   * @throws HemPayloadTooLargeError (413) when the device refused the size.
   * @throws HemDeviceError (500) while a running dashboard check holds the
   *   archive open, or when the device could not store the file.
   * @remarks Token scope: `system:upgrade` (the device also accepts
   * `system:config`, OAS 3598-3600). Introduced in M3.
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
   * What firmware 1.3.1 checks (OAS 3155-3173): the image's Ed25519
   * signature against the publisher key of the running firmware, a footer
   * with the same application address, length and footer version, and an
   * application version not lower than the running one — **no downgrade**
   * (the same version passes); a `firmware.hex` must also be strict Intel
   * HEX (at most 57 data bytes per record, no blank or comment line, an
   * end-of-file record). A failed check is repeated on every call until the
   * next upload (`verified: false` each time, OAS 3184).
   *
   * Device call: `GET /api/system/upgrade/check_fw`, repeated.
   *
   * @throws HemUnsupportedError (404) when no image is staged (nothing uploaded, or the last upload failed, OAS 3175-3188) — or the hardware has no mass storage; the two cannot be told apart.
   * @throws HemDeviceStateError (409) while the disks are being formatted; an install in progress does not block the check (OAS 3154-3156, 3208-3209).
   * @throws HemDeviceError (500) when the device could not create the check task; the image stays and calling again retries (OAS 3213-3214).
   * @remarks Token scope: `system:upgrade` (the device also accepts
   * `system:config`, OAS 3100-3102). Introduced in M3.
   */
  checkFirmware(options?: UpgradeCheckOptions): Promise<UpgradeCheckResult>;

  /**
   * Verify and unpack the staged dashboard archive, as
   * {@link SystemApi.checkFirmware} does for firmware: 201 started, 202
   * running, 200 ready to activate, 406 failed. The finished result is
   * reported once, then the device's task is idle again; this call stops
   * at it (OAS 3312-3320). Exists only on mass-storage hardware; on a
   * factory-fresh device the call is sent without a token. Continue with
   * {@link SystemApi.activateDashboard}.
   *
   * What firmware 1.3.1 checks (OAS 3285-3310): the archive must be signed
   * by one of the **three pinned Encedo web-UI publisher keys** (only an
   * Encedo-signed dashboard passes), every tar header must be terminated,
   * the archive must unpack at least one file, and the manifest must list
   * every unpacked file with its SHA-256. A check without an uploaded
   * archive starts as well and ends as failed (`verified: false`), unless
   * an earlier passed check left its unpacked dashboard in place: then it
   * ends as verified and {@link SystemApi.activateDashboard} installs that
   * one (OAS 3318-3320).
   *
   * Leftover result: a check that ended with HemTimeoutError or an abort may
   * still finish on the device and wait to report its result, and an
   * upload does not change that state (OAS 3609-3610). This call therefore
   * discards a 200 or 406 that comes on its first request, before any 201
   * or 202, and asks again, so the device starts a check of the archive
   * staged now. A task still running (202) cannot be told apart from one
   * this call started, so let a timed-out or aborted check finish (call
   * this again until it returns) before uploading again; while its task
   * holds the archive the upload fails with 500 (OAS 3610-3612).
   *
   * Device call: `GET /api/system/upgrade/check_ui`, repeated.
   *
   * @throws HemUnsupportedError (404) on hardware without mass storage.
   * @throws HemDeviceStateError (409) while the disks are being formatted (OAS 3341-3342).
   * @throws HemDeviceError (500) when the device could not create the check task; calling again starts a new check (OAS 3345-3346).
   * @remarks Token scope: `system:upgrade` (the device also accepts
   * `system:config`, OAS 3100-3102). Introduced in M3.
   */
  checkDashboard(options?: UpgradeCheckOptions): Promise<UpgradeCheckResult>;

  /**
   * Install the verified firmware image: the device answers 200, closes the
   * connection and about 2 seconds later restarts into its bootloader,
   * which installs the image; no further HTTP traffic follows and the step
   * cannot be undone (OAS 3239-3243). Afterwards `system.status()` reports
   * `fwUpgrade: true` until the next reboot (OAS 10109-10112). A
   * connection that drops after the request was sent is reported as
   * success with `acknowledged: false`. Every cached token is dropped; the
   * credential is kept, and the next call logs in again (with the clock
   * recovery when the restart left the clock unset). This is a call of its
   * own: neither {@link SystemApi.uploadFirmware} nor
   * {@link SystemApi.checkFirmware} installs anything. Exists only on
   * mass-storage hardware; on a factory-fresh device the call is sent
   * without a token.
   *
   * Device call: `GET /api/system/upgrade/install_fw`.
   *
   * @throws HemDeviceStateError (409) for every refusal of firmware 1.3.1
   *   (OAS 3232-3237, 3258-3259): no successfully checked image (nothing
   *   uploaded, not checked, the check still running or failed), a software
   *   install already in progress, or the disks being formatted.
   * @remarks Token scope: `system:upgrade` (the device also accepts
   * `system:config`, OAS 3100-3102). Introduced in M3.
   */
  installFirmware(options?: CallOptions): Promise<RestartResult>;

  /**
   * Activate the verified dashboard archive. Unlike a firmware install the
   * device answers normally and does not restart; the cached tokens stay
   * (OAS 3355-3361). The device checks only that a passed
   * {@link SystemApi.checkDashboard} left the unpacked dashboard in place.
   * Exists only on mass-storage hardware; on a factory-fresh device the
   * call is sent without a token.
   *
   * Device call: `GET /api/system/upgrade/install_ui`.
   *
   * @throws HemOperationFailedError (406) when no verified dashboard is
   *   staged (no passed check).
   * @throws HemDeviceStateError (409) while the disks are being formatted, a
   *   software install is in progress, or the dashboard check is still
   *   running (OAS 3370-3372).
   * @throws HemDeviceError (500) when renaming the new dashboard into place
   *   failed; the previous one is kept (OAS 3371-3372, 3399).
   * @remarks Token scope: `system:upgrade` (the device also accepts
   * `system:config`, OAS 3100-3102). Introduced in M3.
   */
  activateDashboard(options?: CallOptions): Promise<void>;

  /**
   * Restart the device into its bootloader's low-level USB mode, on every
   * build (OAS 3088-3091); the API documentation repository describes it as a serial mode for
   * uploading firmware. The device answers 200, closes the connection and
   * restarts about 2 seconds later, after which it no longer answers on the
   * network (OAS 3113-3117). What it then presents over USB is a physical
   * check (M4B). A connection that drops after the request was sent is
   * reported as success with `acknowledged: false`. Every cached token is
   * dropped; the credential is kept. On a factory-fresh device the call is
   * sent without a token.
   *
   * Device call: `GET /api/system/upgrade/usbmode`.
   *
   * @throws HemDeviceStateError (409) while a software install is in
   *   progress or the disks are being formatted — the only refusal on
   *   firmware 1.3.1 (OAS 3132-3133).
   * @remarks Token scope: `system:upgrade` (the device also accepts
   * `system:config`, OAS 3100-3102). Introduced in M3.
   */
  rebootIntoUsbMode(options?: CallOptions): Promise<RestartResult>;

  /**
   * Wipe the device: every key and the whole configuration are erased and
   * the device reboots not initialised; this cannot be undone. On the wire
   * it is one field of the configuration write, but it is reachable only
   * through this call: {@link SystemApi.updateConfig} refuses `wipeout`.
   *
   * On firmware 1.3.1 (OAS 2318-2328, 10547-10558) the device answers 200
   * with an empty body and closes the connection, wipes about 2 seconds
   * later and reboots; the connection may also drop first — both resolve,
   * with `acknowledged` telling which. The wipe works in any fault state
   * and over plain HTTP (OAS 2163-2168), which makes it the way out of a
   * lasting fault state and of a device upgraded from 1.2.2 whose key
   * storage cannot be read (OAS 452-463): use it on an `http:` client.
   *
   * Two forms, chosen only by `mode`:
   *
   * - `classic` (the default, `{wipeout: true}`): on a PPA the TLS boot
   *   files and the web UI stay on the internal disk, so HTTPS starts again
   *   after the wipe (OAS 46, 540-543).
   * - `factory` (`{wipeout: "factory"}`): the same and, **on a PPA, the
   *   internal disk is formatted**: the web UI must be uploaded again and
   *   no TLS boot file remains, so the device serves only plain HTTP until
   *   it gets TLS material again ({@link SystemApi.importTls} as the
   *   bootstrap, or {@link SystemApi.recoverTls}). On an EPA it is the same
   *   as `classic`. The form for a change of owner with another domain.
   *
   * The session is logged out afterwards: the credential and every token
   * are gone, since neither exists on the device any more.
   *
   * Device call: `POST /api/system/config` with `{wipeout: true}` or `{wipeout: "factory"}` and nothing else.
   *
   * @throws HemValidationError before sending for a `mode` other than `classic` or `factory`.
   * @throws HemBadRequestError (400) when the device refused the wipe.
   * @remarks Token scope: `system:config`. Introduced in M3. The factory form since M4.
   */
  wipe(options?: WipeOptions): Promise<RestartResult>;

  /**
   * Bring up an **EPA** that is not initialised: send its HTTPS material
   * (`tls`: optional host name, a plain DER private key and its
   * certificate) and/or its attestation-key seed (`att`: the 32-byte module
   * seed, an epoch, optionally the HEM attestation certificate) through the
   * configuration write, without a token (OAS 2170-2227, 10461-10536).
   * From `att` the device derives its deterministic P-256 attestation key,
   * which signs {@link SystemApi.attestation} on EPA; the result is that
   * key's CSR as DER bytes and, when an `att.crt` was sent, whether the
   * certificate matches the key (`match`). With `tls` alone the result is
   * empty.
   *
   * Each of `tls` and `att` is accepted **once per power-up**: a second one
   * is 409 until a reset. A `tls` failure is **not reported** — the reply has
   * already been sent; HTTPS simply does not start (`https: false` in
   * {@link SystemApi.status}). Every parameter rule of the device is checked
   * before sending (`seed` exactly 32 bytes, `epoch` 0 to 65535, `att.crt`
   * 1 to 2048 bytes, `pkey` 1 to 128 bytes, `hostname` 1 to 55 printable
   * characters). The seed and the private key are never put on an error.
   *
   * For an EPA only: a PPA ignores `att`, and its bootstrap is the TLS
   * bundle of {@link SystemApi.importTls} — this request would replace its
   * startup TLS file — so the call reads the public status first and
   * refuses a device that reports mass storage (`storage`, a PPA) before
   * sending. An initialised device answers 401 (`HemUnauthenticatedError`).
   *
   * Device calls: `GET /api/system/status`, then `POST /api/system/config` with `tls` and/or `att`.
   *
   * @throws HemValidationError before sending for a parameter outside the device's rules, or neither `tls` nor `att`.
   * @throws HemUnsupportedError before sending when the device reports mass storage (a PPA build).
   * @throws HemDeviceStateError (409) for a `tls` or `att` already accepted since power-up, or while a software install runs.
   * @throws HemOperationFailedError (406) when the device found neither `tls` nor `att`.
   * @throws HemBadRequestError (400) for a member the device refused, or an `att.crt` that is not a certificate.
   * @remarks Token scope: none. Introduced in M4.
   */
  bootstrapEpa(bootstrap: EpaBootstrap, options?: CallOptions): Promise<EpaBootstrapResult>;

  /**
   * Reboot the device. It answers 200, closes the connection and restarts
   * about two seconds later; a connection that drops after the request was
   * sent is reported as success with `acknowledged: false`, not as an
   * error. Every token the device issued becomes invalid with the restart
   * (a new per-boot session key, OAS 216-221, 3875-3876): every cached
   * token is dropped, the credential is kept and the next call logs in
   * again. When the restart leaves the device clock unset, that login needs
   * a check-in, which the clock recovery runs. On firmware 1.3.1 an API
   * reboot clears the bootloader's reset counter, so quick reboots in a row
   * no longer leave the device in USB mode (OAS 3878-3885).
   *
   * On a factory-fresh device the call is sent without a token.
   *
   * Device call: `GET /api/system/reboot`.
   *
   * @throws HemDeviceStateError (409) while a software install is in
   *   progress or the disks are being formatted; checked before the token
   *   (OAS 3868-3870).
   * @remarks Token scope: `system:config` (the device also accepts
   * `system:upgrade` and `system:shutdown`, OAS 3870-3873). Introduced in M3.
   */
  reboot(options?: CallOptions): Promise<RestartResult>;

  /**
   * Shut the device down. About two seconds after its 200 it stops its USB
   * link and services; it is not powered off and does not respond again
   * until it is power-cycled (OAS 3914-3917). A connection that drops after
   * the request was sent is reported as success with `acknowledged: false`.
   * Every cached token is dropped; the credential is kept. Always needs a
   * token, also on a factory-fresh device (OAS 3921-3923).
   *
   * Device call: `GET /api/system/shutdown`.
   *
   * @throws HemDeviceStateError (409) while a software install is in
   *   progress or the disks are being formatted; checked before the token
   *   (OAS 3920-3922).
   * @remarks Token scope: `system:shutdown` (the device also accepts
   * `system:config`, OAS 3923-3925). Introduced in M3.
   */
  shutdown(options?: CallOptions): Promise<RestartResult>;

  /**
   * The key-storage reclaim report, a dry run that changes nothing
   * (`SystemOpsDefragReport`, OAS 3946-4015, 11169-11216). The key storage
   * is an append-only log: a deleted or updated key leaves a hole that only
   * a reclaim ({@link SystemApi.defragStart}) removes (OAS 524-529). The
   * report counts live keys (`keys`), holes (`deleted`, `deletedSize`),
   * records failing their check (`invalid`), duplicate key ids
   * (`duplicates`), broken ranges of the key chain (`broken`,
   * `brokenSize`) and the RESERVED sector's state (`reserved`), and says
   * whether a reclaim start would run (`reclaimable`) and what it would free
   * (`reclaimableSize`). Status `keystore: "broken"`
   * ({@link SystemStatus.keyChainBroken}) points here: only a reclaim
   * removes broken ranges, and the keys in them are lost.
   *
   * While it walks the log the device holds the key-storage lock (key
   * operations wait), and it needs about 144 KB of free RAM: when that is
   * not free now the device answers 503, raised as `HemRemoteLockError`
   * with a message naming both readings of a 503 (no RAM now, or a remote
   * soft brick, OAS 357); retry later. Every build, plain HTTP allowed.
   *
   * Device call: `GET /api/system/defrag/check`.
   *
   * @throws HemDeviceStateError (409) while a software install or disk format runs, on a device that is not initialised, or when the key storage is not ready.
   * @throws HemRemoteLockError (503) when the device has not enough free RAM now (retry later), or is remotely locked.
   * @throws HemDeviceError (500) when the device's check failed.
   * @throws HemProtocolError when one of the eleven report fields is missing or of the wrong type.
   * @remarks Token scope: `system:config` (exactly, any role). Introduced in M4.
   */
  defragCheck(options?: CallOptions): Promise<DefragReport>;

  /**
   * Request the key-storage reclaim (OAS 4016-4120). The device runs the
   * same check as {@link SystemApi.defragCheck} and then:
   *
   * - **202** — something to reclaim: it writes a reclaim request, answers
   *   with the report, closes the connection and restarts about 2 s later
   *   (`started: true`). The reclaim runs at that boot, before USB starts:
   *   live records slide over the holes, duplicate key ids keep their newer
   *   copy, and key ids, labels and key material of the kept keys do not
   *   change; **keys inside broken ranges are lost for good**. The device
   *   is away for some seconds, its clock may be unset afterwards (the next
   *   login runs the clock recovery), and every token dies with the restart
   *   (OAS 216-221), so every cached token is dropped; the credential is
   *   kept. A reclaim that cannot finish safely **locks the key storage**
   *   (status `defrag: "service"`, {@link SystemStatus.keyStorageLocked}),
   *   which only Encedo recovers with a service firmware (OAS 4019-4050).
   * - **200** — nothing to reclaim: nothing is written, no restart
   *   (`started: false`); the report says why, and the tokens stay cached.
   * - **409 with the report** — records fail their check (`invalid` > 0):
   *   the reclaim is refused, raised as `HemDefragRefusedError` with the
   *   parsed report on `report`. A 409 without a body is a self-test failure
   *   state, an install or disk format in progress, a device that is not
   *   initialised, a key storage that is not ready, or records that fail
   *   their check when the device could not allocate the report (OAS
   *   4061-4062).
   * - **503** — not enough free RAM for the check now: retry later (raised
   *   as `HemRemoteLockError`, as for the check).
   *
   * A connection that drops after the start request was sent resolves with
   * `acknowledged: false` and `started: true` (200 cannot be told from 202
   * without the status, so it counts as a restart) and drops every cached
   * token; a drop of the login before it is an error (nothing was
   * requested). A 202 without a body (the device could not allocate the report)
   * resolves without `report`. The device rewrites its whole key storage,
   * so this is a call of its own and never a side effect of the check
   * (REQ-API-012); disruptive tests run it only on a disposable module.
   *
   * Device call: `GET /api/system/defrag/start`.
   *
   * @throws HemDefragRefusedError (409 with the report) when records fail their check; nothing was written.
   * @throws HemDeviceStateError (409) in a self-test failure state, while a software install or disk format runs, on a device that is not initialised, when the key storage is not ready, or (no body) when records fail their check and the device could not allocate the report.
   * @throws HemRemoteLockError (503) when the device has not enough free RAM now (retry later), or is remotely locked.
   * @throws HemDeviceError (500) when the check failed or the request could not be written.
   * @throws HemUnreachableError when the device cannot be reached before the start request went out (the login included); the tokens stay.
   * @throws HemProtocolError when a report is malformed or the status is neither 200 nor 202 (the tokens are dropped first after a 202).
   * @remarks Token scope: `system:config` (exactly, any role). Introduced in M4.
   */
  defragStart(options?: CallOptions): Promise<DefragStartResult>;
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
    // implements: REQ-NET-014 — raised, not folded into the report as a device error.
    validateRequestId(options?.requestId);
    let status: SystemStatus;
    try {
      status = await this.status(options);
    } catch (error) {
      if (error instanceof HemAbortError || !(error instanceof HemError)) throw error;
      const reachable = !(error instanceof HemUnreachableError || error instanceof HemTimeoutError);
      // A 503 is a remotely soft-bricked device: reachable, but unusable until a power cycle (OAS 357).
      const remoteLocked = error instanceof HemRemoteLockError;
      return { reachable, initialised: false, selfTestOk: false, clockSet: false, keyStorageUsable: false, keyChainBroken: false, loggerOk: false, remoteLocked, healthy: false, error };
    }
    const selfTestOk = status.flsState === 0;
    // Only a locked key storage makes the device unusable; a broken chain loses some keys, a logger problem none (OAS 10094-10135).
    const keyStorageUsable = status.defrag === undefined;
    return {
      reachable: true,
      initialised: status.initialised,
      selfTestOk,
      clockSet: status.clockSet,
      keyStorageUsable,
      keyChainBroken: status.keyChainBroken,
      loggerOk: status.logger === undefined,
      remoteLocked: false,
      healthy: status.initialised && selfTestOk && status.clockSet && keyStorageUsable,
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
    const result = defined<CheckinResult>({
      status: readString(spec, r, 'status'),
      newcrt: optional(readString, spec, r, 'newcrt'),
      newfws: optional(readString, spec, r, 'newfws'),
      newuis: optional(readString, spec, r, 'newuis'),
    } as CheckinResult);
    // implements: REQ-SYS-034 — a lock regenerates the session key, every issued token is dead (OAS 216-221, 1914-1922);
    // `L` is reported also when nothing ran (OAS 10295-10303), and dropping the cache then costs only a new login.
    if (result.status === 'L') this.#context.tokens.forgetAll();
    return result;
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
    // The three fault strings, present only in their states (OAS 10094-10103, 10113-10135); unknown values pass through.
    const defrag = optional(readString, spec, r, 'defrag');
    const keystore = optional(readString, spec, r, 'keystore');
    return defined<SystemStatus>({
      initialised: inited !== false,
      clockSet: time !== undefined || ts !== undefined,
      time,
      ts,
      ctx: readInteger(spec, r, 'ctx'),
      uptime: readInteger(spec, r, 'uptime'),
      temp: readNumber(spec, r, 'temp'),
      flsState: readInteger(spec, r, 'fls_state'),
      ccMode: readInteger(spec, r, 'cc_mode'),
      trustedTime: tts !== false,
      fwUpgrade: fwUpgrade === true,
      https: optional(readBoolean, spec, r, 'https'),
      hostname: optional(readString, spec, r, 'hostname'),
      storage: optional(readStringArray, spec, r, 'storage'),
      format: optional(readString, spec, r, 'format'),
      logger: optional(readString, spec, r, 'logger'),
      defrag,
      keystore,
      keyStorageLocked: defrag === 'service',
      keyChainBroken: keystore === 'broken',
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
      // implements: REQ-SYS-008 — required since 1.3.0, read-only (OAS 10325, 10373-10377); unknown names pass through.
      policy: Object.freeze(readStringArray(spec, r, 'policy')),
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

  // implements: REQ-SYS-015, REQ-API-004 — the CSR as DER bytes; genuine passed on as sent.
  async generateCsr(options?: CallOptions): Promise<CsrResult> {
    const spec = SYSTEM_CSR;
    const r = await invoke(this.#context, spec, { body: { gen_csr: true } }, options);
    if (r['csr'] === undefined || r['csr'] === null) {
      // 200 without csr and without an error: no stored TLS key, or the CSR failed (OAS 2312-2315).
      throw new HemProtocolError(`${spec.name}: response field "csr" is missing — the device has no stored TLS key, or the CSR failed`, { operation: spec.name, body: r });
    }
    return defined<CsrResult>({ csr: readBase64(spec, r, 'csr'), genuine: optional(readString, spec, r, 'genuine') } as CsrResult);
  }

  // implements: REQ-SYS-014
  async importTls(material: TlsCertificate | TlsBundle, options?: CallOptions): Promise<TlsImportResult> {
    const spec = SYSTEM_TLS_IMPORT;
    const tls = tlsBody(material);
    // On a device that is not initialised this write is the bootstrap (OAS 2170-2203): a PPA deletes its startup
    // TLS files and stores this body, which has no certificate-only mode; an EPA uses up its once-per-power-up
    // `tls` with no plain key. Both are refused before sending. The public status carries `storage` on a PPA only
    // (OAS 10049-10062).
    const status = await this.status(options);
    if (!status.initialised) {
      if (tls['emp'] === undefined) {
        throw new HemDeviceStateError(
          `${spec.name}: the device is not initialised, where this write is the HTTPS bootstrap and a certificate alone would replace the startup TLS material; send the bundle {emp, key, crt} on a PPA, or use system.bootstrapEpa on an EPA`,
          { operation: spec.name },
        );
      }
      if (status.storage === undefined) {
        throw new HemUnsupportedError(`${spec.name}: the device reports no mass storage, an EPA build that is not initialised; its bootstrap is system.bootstrapEpa`, { operation: spec.name });
      }
    }
    const r = await invoke(this.#context, spec, { body: { tls } }, options);
    return { rebootRequired: optional(readBoolean, spec, r, 'reboot_required') === true };
  }

  // implements: REQ-SYS-032
  async recoverTls(options?: CallOptions): Promise<TlsImportResult> {
    const spec = SYSTEM_TLS_RECOVER;
    const relay = this.#tlsRecovery;
    if (!relay) throw new HemUnsupportedError(`${spec.name}: no TLS-recovery relay is configured`, { operation: spec.name });
    // The bundle's key-encrypted mode needs the PPA secure element (OAS 2280-2285): an EPA is refused before any relay request.
    const { hwv } = await this.version(options);
    if (isEpaHardware(hwv)) {
      throw new HemUnsupportedError(`${spec.name}: the device reports an EPA build (hwv ${JSON.stringify(hwv.slice(0, 40))}); TLS recovery installs a bundle for the PPA secure element`, { operation: spec.name });
    }
    // One token for the whole recovery: the attestation accepts any scope (OAS 2599-2600), so it uses the write's.
    const genuine = readGenuine(SYSTEM_TLS_RECOVER_ATTESTATION, await invoke(this.#context, SYSTEM_TLS_RECOVER_ATTESTATION, {}, options));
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
      lastSelftestTs: readInteger(spec, r, 'last_selftest_ts'),
      lastFlsState: readInteger(spec, r, 'last_fls_state'),
      lastEntropytestTs: readInteger(spec, r, 'last_entropytest_ts'),
      lastKatTs: readInteger(spec, r, 'last_kat_ts'),
      ccMode: readInteger(spec, r, 'cc_mode'),
      flsRaw: readInteger(spec, r, 'fls_raw'),
      selftests: selftestFlags(spec, r),
      katBusy: optional(readBoolean, spec, r, 'kat_busy'),
      seState: optional(readInteger, spec, r, 'se_state'),
    } as SelftestResult);
  }

  // implements: REQ-SYS-018, REQ-SYS-036, REQ-API-004 — every build; csr, key and crt as DER bytes; the nonce in the path as base64url.
  async attestation(options: AttestationOptions = {}): Promise<AttestationMaterial> {
    const { nonce, ...call } = options;
    const segment = nonce === undefined ? undefined : attestationNonceSegment(nonce);
    const spec = segment === undefined ? SYSTEM_ATTESTATION : SYSTEM_ATTESTATION_NONCE;
    const r = await invoke(this.#context, spec, segment === undefined ? {} : { params: { nonce: segment } }, call);
    return defined<AttestationMaterial>({
      genuine: segment === undefined ? readGenuine(spec, r) : readNonceGenuine(spec, r, segment),
      csr: optional(readBase64, spec, r, 'csr'),
      key: optional(readBase64, spec, r, 'key'),
      crt: optional(readBase64, spec, r, 'crt'),
    } as AttestationMaterial);
  }

  // implements: REQ-SYS-037, REQ-NET-003, REQ-AUTH-030 — the kid form is TLS-only and needs keymgmt:use:<kid>; without kid any token.
  async attestationToken(params: AttestationTokenParams, options?: CallOptions): Promise<AttestationToken> {
    const { spec, kid, body } = attestationTokenRequest(params);
    const r = await invoke(this.#context, spec, kid === undefined ? { body } : { params: { kid }, body }, options);
    return readAttestationToken(spec, r);
  }

  // implements: REQ-SYS-019, REQ-API-012 — a dedicated call for the one-shot factory step.
  async writeAttestationCertificate(certificate: AttestationCertificate, options?: CallOptions): Promise<void> {
    if (typeof certificate !== 'object' || certificate === null) invalid('certificate', 'must be {genuine, crt}');
    const genuine = certificate.genuine;
    if (typeof genuine !== 'string' || genuine === '') invalid('genuine', 'must be the non-empty proof token from system.attestation');
    // The device refuses a longer token with 400: a nonce-bound one is at least 166 characters (OAS 2992-3001, 11137-11148).
    if (genuine.length > MAX_PROVISIONING_GENUINE_LENGTH) {
      invalid('genuine', `must be the nonce-less token of system.attestation, at most ${MAX_PROVISIONING_GENUINE_LENGTH} characters (a nonce-bound token is longer)`);
    }
    const der = requireBytes(certificate.crt, 'crt');
    // The secure element slots hold at most 628 bytes of DER (OAS 3008-3014; 629..2048 → 406, larger → 400).
    if (der.length > MAX_ATTESTATION_CERTIFICATE_BYTES) {
      invalid('crt', `must be at most ${MAX_ATTESTATION_CERTIFICATE_BYTES} bytes of DER, the size of the secure element slots`);
    }
    const crt = bytesToBase64(der);
    await invoke(this.#context, SYSTEM_ATTESTATION_WRITE, { body: { genuine, crt } }, options);
  }

  // implements: REQ-SYS-020
  async uploadFirmware(image: BodySource, options: FirmwareUploadOptions = {}): Promise<void> {
    const filename = options.filename ?? 'firmware.bin';
    if (!(FIRMWARE_FILENAMES as readonly string[]).includes(filename)) invalid('filename', `must be one of ${FIRMWARE_FILENAMES.join(', ')}`);
    // implements: REQ-NET-014 — before the image is read.
    validateRequestId(options.requestId);
    const rawBody = await bodyBytes(image, 'image');
    // Refused before sending: the device answers 413 for an image of 3 MiB or more (OAS 108).
    if (rawBody.byteLength > MAX_FIRMWARE_BYTES) invalid('image', `must be at most ${MAX_FIRMWARE_BYTES} bytes`);
    if (rawBody.byteLength === 0) invalid('image', 'must not be empty');
    await this.#upload(SYSTEM_UPLOAD_FIRMWARE, { rawBody, contentDisposition: `attachment; filename="${filename}"` }, options);
  }

  // implements: REQ-SYS-023
  async uploadDashboard(archive: BodySource, options?: CallOptions): Promise<void> {
    // implements: REQ-NET-014 — before the archive is read.
    validateRequestId(options?.requestId);
    const rawBody = await bodyBytes(archive, 'archive');
    // 1 byte to 16 MiB inclusive (OAS 107, 3636): more is 413, an empty body 400.
    if (rawBody.byteLength > MAX_DASHBOARD_BYTES) invalid('archive', `must be at most ${MAX_DASHBOARD_BYTES} bytes`);
    if (rawBody.byteLength === 0) invalid('archive', 'must not be empty');
    await this.#upload(SYSTEM_UPLOAD_DASHBOARD, { rawBody, contentDisposition: 'attachment; filename="webroot.tar"' }, options);
  }

  /**
   * Send an upload whose name and size were checked; a 400 then most likely
   * means an EPA build (OAS 107, 3485). Without the caller's own `timeoutMs`
   * the time limit is the client's plus the device's body deadline for this
   * size (OAS 3513-3514), so a large image is not cut off before the device
   * would refuse it.
   */
  // implements: REQ-API-011, REQ-SYS-020, REQ-SYS-023, REQ-NET-004
  async #upload(spec: OperationSpec, invocation: Invocation & { readonly rawBody: Uint8Array }, options: CallOptions | undefined): Promise<void> {
    const timeoutMs = options?.timeoutMs ?? Math.min(this.#context.transport.defaultTimeoutMs + uploadDeadlineMs(invocation.rawBody.byteLength), MAX_TIMER_MS);
    try {
      await invoke(this.#context, spec, invocation, { signal: options?.signal, timeoutMs, requestId: options?.requestId });
    } catch (error) {
      throw unsupportedUpload(spec, error);
    }
  }

  // implements: REQ-SYS-021, REQ-API-011
  checkFirmware(options?: UpgradeCheckOptions): Promise<UpgradeCheckResult> {
    // 404 on a PPA: firmware state 0 — nothing uploaded, or the last upload failed or was refused (OAS 3175-3188, 3206).
    // 406 is sticky until the next upload (OAS 3184); 409 is the disk format only and 500 a task that could not be
    // created (OAS 3207-3214): both end the call as errors, and calling again retries.
    return this.#pollVerification(SYSTEM_CHECK_FIRMWARE, options, 'no firmware image is staged (nothing uploaded, or the last upload failed)');
  }

  // implements: REQ-SYS-024
  checkDashboard(options?: UpgradeCheckOptions): Promise<UpgradeCheckResult> {
    // The finished result is reported once, then the task is idle again (OAS 3312-3320): the poll stops at it.
    // That result may belong to an earlier check that timed out or was aborted, and an upload does not change the
    // check_ui state (OAS 3609-3610): a 200 or 406 on the first request, before this call saw 201 or 202, is that
    // leftover and is discarded once, so the next request starts a check of the archive staged now (201).
    // A 404 is only the EPA build here (OAS 3278), so it gets no second reading.
    return this.#pollVerification(SYSTEM_CHECK_DASHBOARD, options, undefined, true);
  }

  /**
   * Start-and-poll: 201 and 202 keep polling, 200 is verified, 406 is failed; the overall limit and the signal end it.
   * With `discardLeftover`, a 200 or 406 on the first request (no 201 or 202 seen yet) is discarded once and the
   * next request is sent at once.
   */
  // implements: REQ-SYS-021, REQ-SYS-024
  async #pollVerification(spec: OperationSpec, options: UpgradeCheckOptions = {}, notStaged?: string, discardLeftover = false): Promise<UpgradeCheckResult> {
    const interval = positiveMs(options.intervalMs, DEFAULT_UPGRADE_POLL_INTERVAL_MS, 'intervalMs');
    const limit = positiveMs(options.totalTimeoutMs, DEFAULT_UPGRADE_CHECK_TIMEOUT_MS, 'totalTimeoutMs');
    const callOptions: CallOptions = { signal: options.signal, timeoutMs: options.timeoutMs, requestId: options.requestId };
    const deadline = Date.now() + limit;
    let first = discardLeftover;
    for (;;) {
      let status: number;
      try {
        status = (await invokeRaw(this.#context, spec, {}, callOptions)).status;
      } catch (error) {
        if (error instanceof HemOperationFailedError && error.status === 406) {
          if (first) { first = false; continue; }
          return { verified: false };
        }
        throw notStaged === undefined ? error : unsupportedOn404(spec, error, notStaged);
      }
      if (status === 200) {
        if (first) { first = false; continue; }
        return { verified: true };
      }
      first = false;
      if (status !== 201 && status !== 202) {
        throw new HemProtocolError(`${spec.name}: unexpected status ${status} from the verification task`, { operation: spec.name, status });
      }
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new HemTimeoutError(`${spec.name}: the verification did not finish within ${limit} ms`, { operation: spec.name });
      await pollSleep(Math.min(interval, remaining), spec.name, options.signal);
    }
  }

  // implements: REQ-SYS-022, REQ-API-012, REQ-API-013 — a dedicated call; upload and check never install. Every
  // refusal is 409 on 1.3.1 (OAS 3258-3259), raised as HemDeviceStateError by the status mapping.
  installFirmware(options?: CallOptions): Promise<RestartResult> {
    return invokeRestart(this.#context, SYSTEM_INSTALL_FIRMWARE, {}, options);
  }

  // implements: REQ-SYS-025 — 409, 406 and 500 by the status mapping (OAS 3370-3377); no restart, the tokens stay.
  async activateDashboard(options?: CallOptions): Promise<void> {
    await invoke(this.#context, SYSTEM_INSTALL_DASHBOARD, {}, options);
  }

  // implements: REQ-SYS-026, REQ-API-013 — every build (OAS 3088-3091), so no mass-storage 404 reading.
  rebootIntoUsbMode(options?: CallOptions): Promise<RestartResult> {
    return invokeRestart(this.#context, SYSTEM_USB_MODE, {}, options);
  }

  // implements: REQ-SYS-016, REQ-SYS-035, REQ-API-012 — the only way to send wipeout; the factory form only when named.
  async wipe(options: WipeOptions = {}): Promise<RestartResult> {
    const mode = options.mode === undefined ? 'classic' : options.mode;
    if (!(WIPE_MODES as readonly unknown[]).includes(mode)) invalid('mode', `must be one of ${WIPE_MODES.join(', ')}`);
    const wipeout = mode === 'factory' ? 'factory' : true;
    const result = await invokeRestart(this.#context, SYSTEM_WIPE, { body: { wipeout } }, { signal: options.signal, timeoutMs: options.timeoutMs, requestId: options.requestId });
    this.#context.tokens.logout();
    return result;
  }

  // implements: REQ-SYS-042, REQ-API-012 — a dedicated call for the once-per-power-up EPA bring-up.
  async bootstrapEpa(bootstrap: EpaBootstrap, options?: CallOptions): Promise<EpaBootstrapResult> {
    const spec = SYSTEM_BOOTSTRAP_EPA;
    const body = epaBootstrapBody(bootstrap);
    // On a PPA the same request would replace its startup TLS file with this body (OAS 2178-2189): refused before
    // sending. The public status carries `storage` on a PPA only (OAS 10049-10062).
    const status = await this.status(options);
    if (status.storage !== undefined) {
      throw new HemUnsupportedError(`${spec.name}: the device reports mass storage, a PPA build; its bootstrap is the TLS bundle of system.importTls`, { operation: spec.name });
    }
    const r = await invoke(this.#context, spec, { body }, options);
    const att = r['att'];
    if (att === undefined || att === null) return {};
    if (typeof att !== 'object' || Array.isArray(att)) throw new HemProtocolError(`${spec.name}: response field "att" is not an object`, { operation: spec.name });
    const a = att as ResponseObject;
    return { att: defined<EpaBootstrapAttResult>({ csr: readBase64(spec, a, 'csr'), match: optional(readBoolean, spec, a, 'match') } as EpaBootstrapAttResult) };
  }

  // implements: REQ-SYS-029, REQ-API-013
  reboot(options?: CallOptions): Promise<RestartResult> {
    return invokeRestart(this.#context, SYSTEM_REBOOT, {}, options);
  }

  // implements: REQ-SYS-028, REQ-API-013
  shutdown(options?: CallOptions): Promise<RestartResult> {
    return invokeRestart(this.#context, SYSTEM_SHUTDOWN, {}, options);
  }

  // implements: REQ-SYS-038
  defragCheck(options?: CallOptions): Promise<DefragReport> {
    return defragCheck(this.#context, options);
  }

  // implements: REQ-SYS-039, REQ-API-012 — a dedicated call; the check never starts a reclaim.
  defragStart(options?: CallOptions): Promise<DefragStartResult> {
    return defragStart(this.#context, options);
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
      fwc: optional(readString, spec, r, 'fwc'),
      blv: optional(readString, spec, r, 'blv'),
      blk: optional(readBase64, spec, r, 'blk'),
      bls: optional(readBase64, spec, r, 'bls'),
      blc: optional(readString, spec, r, 'blc'),
      sdCsd: optional(readHex, spec, r, 'sd_csd'),
      sdCid: optional(readHex, spec, r, 'sd_cid'),
      uis: optional(readBase64, spec, r, 'uis'),
    } as SystemVersion);
  }

  // implements: REQ-SYS-033 — explicit only: no other call sends this check.
  async checkFirmwareSupport(options?: CallOptions): Promise<FirmwareSupport> {
    const operation = 'system.checkFirmwareSupport';
    const version = await this.version(options);
    const firmware = parseFirmwareVersion(version.fwv);
    const shown = version.fwv.length > 80 ? `${version.fwv.slice(0, 80)}…` : version.fwv;
    if (firmware === undefined) {
      throw new HemProtocolError(`${operation}: cannot read a firmware version from fwv ${JSON.stringify(shown)}`, { operation });
    }
    if (!supportedFirmware(firmware)) {
      const found = `${firmware.major}.${firmware.minor}.${firmware.patch}`;
      throw new HemUnsupportedError(
        `${operation}: device firmware ${found} is not supported; this release needs firmware ${MIN_FIRMWARE_VERSION} or newer (release 0.2.1 supports firmware 1.2.2). ` +
          'A device upgraded from 1.2.2 must be wiped and initialised again: see the README, "Supported firmware"',
        { operation },
      );
    }
    return { ...version, firmware };
  }
}
