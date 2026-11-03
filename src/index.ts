/**
 * Public entry point of the Encedo HEM client.
 *
 * @packageDocumentation
 */

// implements: REQ-API-008 — everything exported here is recorded in
// tests/surface/public-api.txt; entries may be added, never changed or removed.

/**
 * Version of the HEM REST API this library is written against.
 *
 * Compare it with the firmware version reported by the device to decide
 * whether the two are compatible.
 *
 * @since M1
 */
// implements: REQ-API-010
export const HEM_API_VERSION = '1.2.2';

export {
  HemAbortError,
  HemApprovalRejectedError,
  HemApprovalTimeoutError,
  HemBadRequestError,
  HemDeviceError,
  HemDeviceStateError,
  HemError,
  HemForbiddenError,
  HemOperationFailedError,
  HemOriginRejectedError,
  HemPayloadTooLargeError,
  HemProtocolError,
  HemRelayError,
  HemTimeoutError,
  HemTlsRequiredError,
  HemUnauthenticatedError,
  HemUnreachableError,
  HemUnsupportedError,
  HemValidationError,
} from './errors.js';
export type { HemErrorCode, HemErrorOptions } from './errors.js';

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
  AttestationCertificate,
  AttestationMaterial,
  CheckinResult,
  ConfigUpdate,
  ConfigUpdateResult,
  CsrResult,
  DeviceConfig,
  FirmwareFilename,
  FirmwareUploadOptions,
  HealthReport,
  RepositoryStats,
  SelftestResult,
  SystemApi,
  SystemStatus,
  SystemVersion,
  TlsBundle,
  TlsCertificate,
  TlsImportResult,
  UpgradeCheckOptions,
  UpgradeCheckResult,
} from './api/system.js';
export {
  DEFAULT_UPGRADE_CHECK_TIMEOUT_MS,
  DEFAULT_UPGRADE_POLL_INTERVAL_MS,
  FIRMWARE_FILENAMES,
  MAX_DASHBOARD_BYTES,
  MAX_FIRMWARE_BYTES,
  TLS_BUNDLE_KEY_LENGTH,
} from './api/system.js';
export type { RestartResult } from './api/core.js';
export { EncedoCheckinRelay, ENCEDO_CHECKIN_URL } from './relay/checkin.js';
export type { CheckinRelay, EncedoCheckinRelayOptions } from './relay/checkin.js';
export type { RelayCallOptions } from './relay/http.js';
export type { BodySource, CallOptions, FetchFunction } from './transport/transport.js';
export { createNodeFetch } from './transport/node-https.js';
export type { NodeFetchOptions } from './transport/node-https.js';
export type {
  CreateKeyParams,
  DeriveKeyParams,
  DescriptionMatch,
  ImportKeyParams,
  KeyDetails,
  KeyEntry,
  KeyPage,
  KeysApi,
  ListKeysParams,
  SearchKeysParams,
  UpdateKeyParams,
} from './api/keymgmt.js';
export type { KeyPeer } from './api/peer.js';
export type { ListLogsParams, LogFile, LogFileList, LoggerApi, LoggerKey } from './api/logger.js';
export { MAX_LOG_IDS_PER_PAGE } from './api/logger.js';
export type { StorageAccess, StorageApi, StorageSlot } from './api/storage.js';
export { DERIVABLE_KEY_TYPES, IMPORTABLE_KEY_TYPES, KEY_ALGORITHMS, KEY_FLAGS, KEY_MODES, KEY_TYPES } from './api/key-type.js';
export type { DerivableKeyType, ImportableKeyType, KeyFlag, KeyMode, KeyType, KeyTypeInfo } from './api/key-type.js';
export type {
  AgreedKeyParams,
  CipherAlgorithm,
  CipherMode,
  CryptoApi,
  DecryptParams,
  EcdhParams,
  EncryptParams,
  EncryptResult,
  HashAlgorithm,
  HmacParams,
  HmacVerifyParams,
  MldsaSignature,
  MldsaSignParams,
  MldsaVerifyParams,
  MlkemDecapsParams,
  MlkemEncapsParams,
  MlkemEncapsulation,
  SignatureAlgorithm,
  SignParams,
  VerifyParams,
  WrapAlgorithm,
  WrapParams,
} from './api/crypto.js';
export {
  AES_BLOCK_BYTES,
  CIPHER_ALGORITHMS,
  HASH_ALGORITHMS,
  MAX_CONTEXT_BYTES,
  MAX_HKDF_CONTEXT_BYTES,
  MAX_MAC_BYTES,
  MLDSA_SIGNATURE_BYTES,
  MLKEM_CIPHERTEXT_BYTES,
  MLKEM_SHARED_SECRET_BYTES,
  SIGNATURE_ALGORITHMS,
} from './api/crypto.js';
