# Coverage of the HEM REST API 1.2.2

Every operation of the API reference (`ref/api/hem-api-1.2.2.yaml`, 58
operations) and the public call of `@kajtomato/encedo-hem-sdk` that covers
it. Several operations are hidden behind one call: the path variants of the
key and log listings, the three unlock paths, the two check-in steps, and the
login challenge and proof. A unit test reads the operation ids from the
reference and fails when one is missing here.

<!-- implements: REQ-API-014 -->

Columns: the reference's `operationId`; method and path; the public call on
`HemClient` (`client.` omitted); the milestone that introduced the call.

## auth (9)

| Operation id | Method and path | Public call | Milestone | Note |
|---|---|---|---|---|
| `getAuthChallenge` | `GET /api/auth/token` | `auth.login` (and every call that needs a token) | M1 | Internal to the passphrase login; no public method of its own. |
| `postAuthToken` | `POST /api/auth/token` | `auth.login` (and every call that needs a token) | M1 | Internal to the passphrase login. |
| `getInitChallenge` | `GET /api/auth/init` | `auth.initChallenge` | M3 | Also the first step of `auth.provision`. |
| `postAuthInit` | `POST /api/auth/init` | `auth.provision` | M3 | One-shot provisioning. |
| `postAuthExtInit` | `POST /api/auth/ext/init` | `auth.pairingRequest` | M3 | Also run by `auth.beginPairing` / `auth.pair`. |
| `postAuthExtValidate` | `POST /api/auth/ext/validate` | `auth.pairingReply` | M3 | Also run by `auth.waitForPairing` / `auth.pair`. |
| `postAuthExtMac` | `POST /api/auth/ext/mac` | `auth.identityProof` | M3 | |
| `postAuthExtRequest` | `POST /api/auth/ext/request` | `auth.requestApproval` | M1 | Also run by `auth.beginApproval` / `auth.approve` and mobile login mode. |
| `postAuthExtToken` | `POST /api/auth/ext/token` | `auth.redeemApproval` | M1 | Also run by `auth.pollApproval` / `auth.waitForApproval`. |

## system (18)

| Operation id | Method and path | Public call | Milestone | Note |
|---|---|---|---|---|
| `getSystemStatus` | `GET /api/system/status` | `system.status` | M1 | Also behind `system.health`, and the probe of the factory-fresh token policy. |
| `getSystemVersion` | `GET /api/system/version` | `system.version` | M1 | |
| `getSystemCheckin` | `GET /api/system/checkin` | `system.getCheckin` | M1 | Also step 1 of `system.checkin` and of clock recovery. |
| `postSystemCheckin` | `POST /api/system/checkin` | `system.postCheckin` | M1 | Also step 2 of `system.checkin` and of clock recovery. |
| `getSystemConfig` | `GET /api/system/config` | `system.config` | M2 | Also read by `auth.beginPairing` (scope `auth:ext:pair`) and by the user passphrase change. |
| `postSystemConfig` | `POST /api/system/config` | `system.updateConfig`, `system.generateCsr`, `system.importTls` | M3 | One endpoint, five calls once complete: the dangerous uses are dedicated calls (REQ-API-012); the wipe and the user passphrase change land with STEP-M3A-030 (REQ-SYS-016, REQ-SYS-013). |
| `getConfigAttestation` | `GET /api/system/config/attestation` | `system.attestation` | M3 | Mass-storage hardware only. |
| `postConfigProvisioning` | `POST /api/system/config/provisioning` | `system.writeAttestationCertificate` | M3 | Mass-storage hardware only; factory step. |
| `upgradeCheckFw` | `GET /api/system/upgrade/check_fw` | `system.checkFirmware` | M3 | Polled until the verification ends. |
| `upgradeInstallFw` | `GET /api/system/upgrade/install_fw` | `system.installFirmware` | M3 | Restarts the device. |
| `upgradeUsbMode` | `GET /api/system/upgrade/usbmode` | `system.rebootIntoUsbMode` | M3 | Restarts the device. |
| `upgradeCheckUi` | `GET /api/system/upgrade/check_ui` | `system.checkDashboard` | M3 | Polled until the verification ends. |
| `upgradeInstallUi` | `GET /api/system/upgrade/install_ui` | `system.activateDashboard` | M3 | |
| `uploadFirmware` | `POST /api/system/upgrade/upload_fw` | `system.uploadFirmware` | M3 | Raw body, `Content-Disposition`. |
| `uploadDashboard` | `POST /api/system/upgrade/upload_ui` | `system.uploadDashboard` | M3 | Raw body, `Content-Disposition`. |
| `getSystemSelftest` | `GET /api/system/selftest` | `system.selftest` | M3 | |
| `getSystemShutdown` | `GET /api/system/shutdown` | `system.shutdown` | M3 | Restarts (stops) the device. |
| `getSystemReboot` | `GET /api/system/reboot` | `system.reboot` | M3 | Restarts the device. |

## keymgmt (10)

| Operation id | Method and path | Public call | Milestone | Note |
|---|---|---|---|---|
| `listKeys` | `GET /api/keymgmt/list` | `keys.list` | M1 | `keys.list()` without parameters. |
| `listKeysOffset` | `GET /api/keymgmt/list/{offset}` | `keys.list` | M1 | `keys.list({ offset })`. |
| `listKeysPage` | `GET /api/keymgmt/list/{offset}/{count}` | `keys.list` | M1 | `keys.list({ offset, count })`. |
| `searchKeys` | `POST /api/keymgmt/search` | `keys.search` | M1 | |
| `getKey` | `GET /api/keymgmt/get/{kid}` | `keys.get` | M1 | |
| `deleteKey` | `DELETE /api/keymgmt/delete/{kid}` | `keys.delete` | M1 | Implemented in M1B; also removes a mobile-app pairing. |
| `createKey` | `POST /api/keymgmt/create` | `keys.create` | M1 | |
| `updateKey` | `POST /api/keymgmt/update` | `keys.update` | M2 | |
| `importKey` | `POST /api/keymgmt/import` | `keys.import` | M2 | |
| `deriveKey` | `POST /api/keymgmt/derive` | `keys.derive` | M2 | |

## crypto (13)

| Operation id | Method and path | Public call | Milestone | Note |
|---|---|---|---|---|
| `cryptoHmacHash` | `POST /api/crypto/hmac/hash` | `crypto.hmac` | M1 | |
| `cryptoHmacVerify` | `POST /api/crypto/hmac/verify` | `crypto.hmacVerify` | M2 | |
| `cryptoExdsaSign` | `POST /api/crypto/exdsa/sign` | `crypto.sign` | M2 | |
| `cryptoExdsaVerify` | `POST /api/crypto/exdsa/verify` | `crypto.verify` | M2 | |
| `cryptoEncrypt` | `POST /api/crypto/cipher/encrypt` | `crypto.encrypt` | M2 | |
| `cryptoDecrypt` | `POST /api/crypto/cipher/decrypt` | `crypto.decrypt` | M2 | |
| `cryptoWrap` | `POST /api/crypto/cipher/wrap` | `crypto.wrap` | M1 | |
| `cryptoUnwrap` | `POST /api/crypto/cipher/unwrap` | `crypto.unwrap` | M1 | |
| `cryptoEcdh` | `POST /api/crypto/ecdh` | `crypto.ecdh` | M2 | |
| `cryptoMlkemEncaps` | `POST /api/crypto/pqc/mlkem/encaps` | `crypto.mlkemEncaps` | M2 | |
| `cryptoMlkemDecaps` | `POST /api/crypto/pqc/mlkem/decaps` | `crypto.mlkemDecaps` | M2 | |
| `cryptoMldsaSign` | `POST /api/crypto/pqc/mldsa/sign` | `crypto.mldsaSign` | M2 | |
| `cryptoMldsaVerify` | `POST /api/crypto/pqc/mldsa/verify` | `crypto.mldsaVerify` | M2 | |

## storage (4)

| Operation id | Method and path | Public call | Milestone | Note |
|---|---|---|---|---|
| `storageLock` | `GET /api/storage/lock` | `storage.lock` | M3 | Mass-storage hardware only. |
| `storageUnlock` | `GET /api/storage/unlock` | `storage.unlock` | M3 | Not called: the mode follows from the scope alone there; the library uses the two suffixed paths below. |
| `storageUnlockRw` | `GET /api/storage/unlock/rw` | `storage.unlock` | M3 | `storage.unlock(slot, 'rw')`. |
| `storageUnlockRo` | `GET /api/storage/unlock/ro` | `storage.unlock` | M3 | `storage.unlock(slot, 'ro')`. |

## logger (4)

| Operation id | Method and path | Public call | Milestone | Note |
|---|---|---|---|---|
| `getLoggerKey` | `GET /api/logger/key` | `logger.key` | M2 | |
| `listLogFiles` | `GET /api/logger/list` | `logger.list` | M2 | `logger.list()` without parameters. |
| `listLogFilesOffset` | `GET /api/logger/list/{offset}` | `logger.list` | M2 | `logger.list({ offset })`. |
| `getLogFile` | `GET /api/logger/{file}` | `logger.download` | M2 | Mass-storage hardware only. |

## Excluded

- **Everything under `/api/diag/`.** Present only on diagnostic firmware
  (versions ending in `-DIAG`), unauthenticated and destructive; not in the
  1.2.2 reference and out of scope by decision D11 of `ARCHITECTURE.md`.
- **Endpoints outside the 1.2.2 reference.** For example the bootloader
  upload and install the C client lists for diagnostic builds
  (https://github.com/KajtomatO/encedo-hem-c-api). The library targets the
  reference as published; an endpoint it does not list is not bound.
- **PKCS#11 and native code**, and the device's static web dashboard, are
  not API operations and out of scope (D11).
