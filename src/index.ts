/**
 * Public entry point of the Encedo HEM client.
 *
 * @packageDocumentation
 */

// implements: REQ-API-015 — everything exported here is recorded in
// tests/surface/public-api.txt, the working snapshot of the 1.0.0 surface;
// a removed or changed entry of 0.2.1 is listed in docs/MIGRATION-1.0.md
// (REQ-API-016). After the 1.0.0 freeze entries may be added, never changed
// or removed.
//
// Source comments cite the contract, ref/api/hem-api-1.3.1.yaml, as
// `OAS <line>` (the line numbers of the vendored copy).

/**
 * Version of the HEM REST API this library is written against: firmware
 * 1.3.1 (`info.version`, OAS 11). The 1.x line supports firmware 1.3.x
 * only; 0.2.1 is the last release for firmware 1.2.2.
 *
 * The API has no version negotiation: compare this constant with the
 * firmware version reported by the device (`system.version()`) to decide
 * whether the two are compatible.
 *
 * This is the version of the device API contract
 * (`ref/api/hem-api-1.3.1.yaml`, `info.version`), not of this package. The
 * package's own version is read from its `package.json`:
 * `import pkg from '@kajtomato/encedo-hem-sdk/package.json' with { type: 'json' }`,
 * then `pkg.version`.
 *
 * @since M1
 */
// implements: REQ-API-010, REQ-API-021
export const HEM_API_VERSION = '1.3.1';

export {
  HemAbortError,
  HemApprovalRejectedError,
  HemApprovalTimeoutError,
  HemBadRequestError,
  HemDefragRefusedError,
  HemDeviceError,
  HemDeviceStateError,
  HemError,
  HemForbiddenError,
  HemNotFoundError,
  HemOperationFailedError,
  HemOriginRejectedError,
  HemPayloadTooLargeError,
  HemProtocolError,
  HemRelayError,
  HemRemoteLockError,
  HemTimeoutError,
  HemTlsRequiredError,
  HemUnauthenticatedError,
  HemUnreachableError,
  HemUnsupportedError,
  HemValidationError,
} from './errors.js';
export type { HemErrorCode, HemErrorOptions } from './errors.js';
export type { DefragReport, DefragReservedState, DefragStartResult } from './api/defrag.js';

export { HemClient } from './client.js';
export type {
  ApprovalRequest,
  ApprovalRequestParams,
  AuthApi,
  IdentityProof,
  InitChallenge,
  PairingReplyParams,
  PairingRequest,
  PairingResult,
  ProvisionConfig,
  ProvisionParams,
  ProvisionResult,
  ProvisionStorageConfig,
  RedeemApprovalParams,
} from './api/auth-api.js';
export { EncedoApprovalRelay, ENCEDO_NOTIFY_URL } from './relay/approval.js';
export type { ApprovalCheck, ApprovalRelay, ApprovalSubmission, EncedoApprovalRelayOptions } from './relay/approval.js';
export type { Role, SessionInfo } from './auth/session.js';
export type { Scope } from './auth/scope.js';
export type { Clock } from './auth/login.js';
export type { ApprovalDetails, ApprovalPoll, PendingApproval, WaitOptions } from './auth/approval.js';
export type { PairOptions, PairingOutcome, PairingWaitOptions, PendingPairing } from './auth/pairing.js';
export { DEFAULT_PAIRING_POLL_INTERVAL_MS, DEFAULT_PAIRING_TIMEOUT_MS } from './auth/pairing.js';
export { EncedoPairingRelay } from './relay/pairing.js';
export { ENCEDO_TLS_REGISTER_URL, EncedoTlsRecoveryRelay } from './relay/tls-recovery.js';
export type { EncedoTlsRecoveryRelayOptions, TlsBundleObject, TlsRecoveryRelay } from './relay/tls-recovery.js';
export type { EncedoPairingRelayOptions, PairingCheck, PairingConfirmation, PairingHandle, PairingRegistration, PairingRelay } from './relay/pairing.js';
export type { HemClientOptions, MobileApprovalOptions } from './client.js';
export type {
  AttestationAuth,
  AttestationDevice,
  AttestationJwk,
  AttestationKey,
  AttestationKeyPublicKey,
  AttestationPop,
  AttestationPopArgs,
  AttestationToken,
  AttestationTokenHeader,
  AttestationTokenParams,
  AttestationTokenPayload,
} from './api/attestation.js';
export {
  ATTESTATION_HPKE_ENC_BYTES,
  ATTESTATION_KEM_CIPHERTEXT_BYTES,
  MAX_ATTESTATION_AUD_LENGTH,
  MAX_ATTESTATION_EPH_PUB_BYTES,
  MAX_ATTESTATION_NONCE_BYTES,
  MIN_ATTESTATION_NONCE_BYTES,
} from './api/attestation.js';
export type {
  AttestationCertificate,
  AttestationMaterial,
  AttestationOptions,
  CheckinResult,
  CheckinStatus,
  ConfigUpdate,
  ConfigUpdateResult,
  CsrResult,
  DeviceConfig,
  DevicePolicyName,
  EpaBootstrap,
  EpaBootstrapAtt,
  EpaBootstrapAttResult,
  EpaBootstrapResult,
  EpaBootstrapTls,
  FirmwareFilename,
  FirmwareSupport,
  FirmwareUploadOptions,
  FirmwareVersion,
  HealthReport,
  LoggerProblem,
  RepositoryStats,
  SelftestFlags,
  SelftestResult,
  StorageMode,
  SystemApi,
  SystemStatus,
  SystemVersion,
  TlsBundle,
  TlsCertificate,
  TlsImportResult,
  UpgradeCheckOptions,
  UpgradeCheckResult,
  WipeMode,
  WipeOptions,
} from './api/system.js';
export {
  CHECKIN_STATUSES,
  DEFAULT_UPGRADE_CHECK_TIMEOUT_MS,
  DEVICE_POLICY_NAMES,
  DEFAULT_UPGRADE_POLL_INTERVAL_MS,
  FIRMWARE_FILENAMES,
  MAX_ATTESTATION_CERTIFICATE_BYTES,
  MAX_DASHBOARD_BYTES,
  MAX_FIRMWARE_BYTES,
  MAX_PROVISIONING_GENUINE_LENGTH,
  MIN_FIRMWARE_VERSION,
  STORAGE_MODES,
  TLS_BUNDLE_KEY_LENGTH,
  WIPE_MODES,
  uploadDeadlineMs,
} from './api/system.js';
export type { RestartResult } from './api/core.js';
export { EncedoCheckinRelay, ENCEDO_CHECKIN_URL } from './relay/checkin.js';
export type { CheckinRelay, EncedoCheckinRelayOptions } from './relay/checkin.js';
export type { RelayCallOptions } from './relay/http.js';
export type { BodySource, CallOptions, FetchFunction } from './transport/transport.js';
export { createNodeFetch } from './transport/node-https.js';
export type { NodeFetchOptions } from './transport/node-https.js';
export type {
  CreatedKey,
  CreateKeyParams,
  CreateKeyWithRecordParams,
  DeriveKeyParams,
  DeriveKeyWithRecordParams,
  DescriptionMatch,
  ImportKeyParams,
  KeyDetails,
  KeyEntry,
  KeyPage,
  KeysApi,
  ListAllKeysOptions,
  ListKeysParams,
  SearchKeysParams,
  UpdateKeyParams,
} from './api/keymgmt.js';
export type { KeyPeer } from './api/peer.js';
export type { ListLogsParams, LogFile, LogFileList, LoggerApi, LoggerKey } from './api/logger.js';
export { LOGGER_KEY_PROOF_LABEL, MAX_LOG_IDS_PER_PAGE, verifyLoggerKeyProof } from './api/logger.js';
export type { StorageAccess, StorageApi, StorageSlot, UnlockOptions } from './api/storage.js';
export { DERIVABLE_KEY_TYPES, HPKE_KEY_TYPES, IMPORTABLE_KEY_TYPES, IMPORT_KEY_MODES, IMPORT_PUBKEY_BYTES, KEY_ALGORITHMS, KEY_FLAGS, KEY_MODES, KEY_TYPES } from './api/key-type.js';
export type { DerivableKeyType, ImportKeyMode, ImportableKeyType, KeyFlag, KeyMode, KeyType, KeyTypeInfo } from './api/key-type.js';
export type {
  AgreedKeyParams,
  CipherAlgorithm,
  CipherMode,
  CryptoApi,
  DecryptParams,
  EcdhHkdfAlgorithm,
  EcdhHkdfParams,
  EcdhParams,
  EncryptParams,
  EncryptResult,
  HashAlgorithm,
  HkdfDerivation,
  HmacParams,
  HmacVerifyParams,
  HotpParams,
  KdfAlgorithm,
  KdfParams,
  MldsaMode,
  MldsaSignature,
  MldsaSignParams,
  MldsaVerifyParams,
  MlkemDecapsParams,
  MlkemDecapsulation,
  MlkemEncapsParams,
  MlkemEncapsulation,
  OtpCode,
  OtpMode,
  OtpParams,
  OtpVerification,
  OtpVerifyParams,
  SignatureAlgorithm,
  SignParams,
  TotpParams,
  VerifyParams,
  WrapAlgorithm,
  WrapParams,
  XwingDecapsParams,
  XwingEncapsParams,
} from './api/crypto.js';
export {
  AES_BLOCK_BYTES,
  CIPHER_ALGORITHMS,
  DEFAULT_RANDOM_BYTES,
  ECDH_HKDF_ALGORITHMS,
  HASH_ALGORITHMS,
  KDF_ALGORITHMS,
  MAX_AAD_BYTES,
  MAX_CONTEXT_BYTES,
  MAX_ECDH_HKDF_DERIVATIONS,
  MAX_EXDSA_SIGNATURE_BYTES,
  MAX_HKDF_CONTEXT_BYTES,
  MAX_HKDF_OUTPUT_BYTES,
  MAX_HKDF_SALT_BYTES,
  MAX_KDF_OUTPUT_BYTES,
  MAX_MAC_BYTES,
  MAX_OTP_PERIOD_SECONDS,
  MAX_OTP_WINDOW,
  MAX_RANDOM_BYTES,
  MLDSA_MODES,
  MLDSA_SIGNATURE_BYTES,
  MLKEM_CIPHERTEXT_BYTES,
  MIN_HKDF_OUTPUT_BYTES,
  MIN_KDF_OUTPUT_BYTES,
  MIN_OTP_PERIOD_SECONDS,
  MLKEM_SHARED_SECRET_BYTES,
  OTP_MODES,
  SIGNATURE_ALGORITHMS,
  XWING_CIPHERTEXT_BYTES,
  XWING_PUBLIC_KEY_BYTES,
} from './api/crypto.js';
export type {
  HpkeAead,
  HpkeContextParams,
  HpkeKdf,
  HpkeKem,
  HpkeKemParameters,
  HpkeOpened,
  HpkeOpenParams,
  HpkeSealed,
  HpkeSealParams,
  HpkeSealToKeyParams,
  HpkeSealToPublicKeyParams,
  HpkeSuite,
} from './api/hpke.js';
export {
  HPKE_AEAD_IDS,
  HPKE_AEADS,
  HPKE_KDF_IDS,
  HPKE_KDFS,
  HPKE_KEM_PARAMETERS,
  HPKE_KEMS,
  HPKE_TAG_BYTES,
  MAX_HPKE_AAD_BYTES,
  MAX_HPKE_CIPHERTEXT_BYTES,
  MAX_HPKE_ENC_BYTES,
  MAX_HPKE_INFO_BYTES,
  MAX_HPKE_MESSAGE_BYTES,
} from './api/hpke.js';
