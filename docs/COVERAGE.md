# Coverage of the HEM REST API 1.3.1

Every operation of the API contract (`ref/api/hem-api-1.3.1.yaml`, 94
operations, OAS 626-8948) and the public call of `@kajtomato/encedo-hem-sdk`
that covers it: 73 operations are bound to public calls and the 21 of
diagnostic builds are out of scope. Several operations are hidden behind one
call: the path variants of the key and log listings, the three unlock paths,
the two random paths, attestation with and without a nonce, the two check-in
steps, and the login challenge and proof; they are listed under their call at
the end ("One call, several operations"). The logger key with a caller nonce
is a call of its own (`logger.keyChallenge`). A unit test reads the operation
ids from the contract, checks its SHA-256 against `ref/api/README.md`, and
fails when an operation is missing here, when a row names no public call or
another milestone than the call's documentation, or when a call that covers
several operations is not listed with all of them.

<!-- implements: REQ-API-017 -->

Columns: the contract's `operationId`; method and path; the public call on
`HemClient` (`client.` omitted); the milestone that introduced the call — for
a row with several calls, the milestone of the first, followed by each call
introduced in another one (`M1; `keys.createWithRecord` M4`); a call that
gained an option for this operation in a later milestone keeps its own
milestone, and the note says when the option came. The 21 operations of
diagnostic builds are out of scope (see the end).

## auth (9)

| Operation id | Method and path | Public call | Milestone | Note |
|---|---|---|---|---|
| `getAuthToken` | `GET /api/auth/token` | `auth.login` (and every call that needs a token) | M1 | Internal to the passphrase login; no public method of its own. |
| `postAuthToken` | `POST /api/auth/token` | `auth.login` (and every call that needs a token) | M1 | Internal to the passphrase login. |
| `getAuthInit` | `GET /api/auth/init` | `auth.initChallenge` | M3 | Also the first step of `auth.provision`. |
| `postAuthInit` | `POST /api/auth/init` | `auth.provision` | M3 | One-shot provisioning. |
| `postAuthExtInit` | `POST /api/auth/ext/init` | `auth.pairingRequest` | M3 | Also run by `auth.beginPairing` / `auth.pair`. |
| `postAuthExtValidate` | `POST /api/auth/ext/validate` | `auth.pairingReply` | M3 | Also run by `auth.waitForPairing` / `auth.pair`. |
| `postAuthExtMac` | `POST /api/auth/ext/mac` | `auth.identityProof` | M3 |  |
| `postAuthExtRequest` | `POST /api/auth/ext/request` | `auth.requestApproval` | M1 | Also run by `auth.beginApproval` / `auth.approve` and mobile login mode. |
| `postAuthExtToken` | `POST /api/auth/ext/token` | `auth.redeemApproval` | M1 | Also run by `auth.pollApproval` / `auth.waitForApproval`. |

## system (26)

| Operation id | Method and path | Public call | Milestone | Note |
|---|---|---|---|---|
| `getSystemStatus` | `GET /api/system/status` | `system.status` | M1 | Also behind `system.health`, and the probe of the factory-fresh token policy. |
| `getSystemVersion` | `GET /api/system/version` | `system.version` | M1 | Also read by `system.checkFirmwareSupport` (M4). |
| `getSystemSelftest` | `GET /api/system/selftest` | `system.selftest` | M3 |  |
| `getSystemCheckin` | `GET /api/system/checkin` | `system.getCheckin`, `system.checkin` | M1 | Step 1 of `system.checkin` and of clock recovery. |
| `postSystemCheckin` | `POST /api/system/checkin` | `system.postCheckin`, `system.checkin` | M1 | Step 2 of `system.checkin` and of clock recovery. |
| `getSystemConfig` | `GET /api/system/config` | `system.config` | M2 | Also read by `auth.beginPairing` (scope `auth:ext:pair`) and by the user passphrase change. |
| `postSystemConfig` | `POST /api/system/config` | `system.updateConfig`, `system.generateCsr`, `system.importTls`, `system.recoverTls`, `auth.changePassphrase`, `system.wipe`, `system.bootstrapEpa` | M3; `system.bootstrapEpa` M4 | One endpoint, seven calls (the factory wipe and the EPA bootstrap since M4): the dangerous uses (wipe in both forms, user-key rotation) are dedicated calls (REQ-API-012); TLS recovery writes the cloud's bundle; the EPA bootstrap is the not-initialised mode of an EPA (STEP-M4A-220). |
| `getSystemConfigAttestation` | `GET /api/system/config/attestation` | `system.attestation` | M3 | Every build on 1.3.1, any valid token (mass-storage hardware only on 1.2.2); `csr`, `key` and `crt` as DER bytes (STEP-M4A-220). |
| `postSystemConfigAttestation` | `POST /api/system/config/attestation` | `system.attestationToken` | M4 | Signed attestation token (compact JWS returned verbatim, header and payload decoded, nothing verified); with `kid` HTTPS only and `keymgmt:use:<kid>`, optionally with a proof of possession; without `kid` any valid token (STEP-M4A-230). |
| `getSystemConfigAttestationNonce` | `GET /api/system/config/attestation/{nonce}` | `system.attestation` | M3 | The `nonce` option of the attestation call (since M4): the challenge as unpadded base64url in the path, a `genuine` checked to be bound to it (STEP-M4A-230). |
| `postSystemConfigProvisioning` | `POST /api/system/config/provisioning` | `system.writeAttestationCertificate` | M3 | Mass-storage hardware (PPA) only; factory step; `genuine` and `crt` lengths checked before sending (STEP-M4A-220). |
| `getSystemUpgradeUsbmode` | `GET /api/system/upgrade/usbmode` | `system.rebootIntoUsbMode` | M3 | Restarts the device into the bootloader's USB mode; every build, only refusal 409 (STEP-M4A-250). |
| `getSystemUpgradeCheckFw` | `GET /api/system/upgrade/check_fw` | `system.checkFirmware` | M3 | Polled until the verification ends; PPA only; 404 nothing staged, 406 sticky until the next upload, 409 disk format, 500 retry (STEP-M4A-250). |
| `getSystemUpgradeInstallFw` | `GET /api/system/upgrade/install_fw` | `system.installFirmware` | M3 | Restarts the device; PPA only; every refusal 409 (STEP-M4A-250). |
| `getSystemUpgradeCheckUi` | `GET /api/system/upgrade/check_ui` | `system.checkDashboard` | M3 | Polled until the verification ends; PPA only; three pinned publishers (STEP-M4A-250). |
| `getSystemUpgradeInstallUi` | `GET /api/system/upgrade/install_ui` | `system.activateDashboard` | M3 | No restart; PPA only; 406, 409, 500 (STEP-M4A-250). |
| `getSystemUpgradeInstallBl` | `GET /api/system/upgrade/install_bl` | out of scope | — | DIAG builds only; release images answer 404 (OAS 34, D11). |
| `postSystemUpgradeUploadFw` | `POST /api/system/upgrade/upload_fw` | `system.uploadFirmware` | M3 | Raw body, `Content-Disposition`; PPA only (EPA 400); under 3 MiB; time limit derived from the size (STEP-M4A-250). |
| `postSystemUpgradeUploadUi` | `POST /api/system/upgrade/upload_ui` | `system.uploadDashboard` | M3 | Raw body, `Content-Disposition`; PPA only (EPA 400); 1 byte to 16 MiB; time limit derived from the size (STEP-M4A-250). |
| `postSystemUpgradeUploadBootldr` | `POST /api/system/upgrade/upload_bootldr` | out of scope | — | DIAG builds only; release images answer 404 (OAS 34, D11). |
| `getSystemUpgradeEraseCutUs` | `GET /api/system/upgrade/erase_cut/{us}` | out of scope | — | DIAG builds only; release images answer 404 (OAS 34, D11). |
| `getSystemUpgradeResStat` | `GET /api/system/upgrade/res_stat` | out of scope | — | DIAG builds only; release images answer 404 (OAS 34, D11). |
| `getSystemReboot` | `GET /api/system/reboot` | `system.reboot` | M3 | Restarts the device; every token dies (STEP-M4A-250). |
| `getSystemShutdown` | `GET /api/system/shutdown` | `system.shutdown` | M3 | Stops the device until a power cycle; a token always (STEP-M4A-250). |
| `getSystemDefragCheck` | `GET /api/system/defrag/check` | `system.defragCheck` | M4 | Key-storage reclaim report, read-only; 503 means no RAM now, retry later (STEP-M4A-240). |
| `getSystemDefragStart` | `GET /api/system/defrag/start` | `system.defragStart` | M4 | Key-storage reclaim request: 202 restarts the device (a dangerous call of its own), 200 nothing to reclaim, 409 with the report raises `HemDefragRefusedError` (STEP-M4A-240). |

## keymgmt (11)

| Operation id | Method and path | Public call | Milestone | Note |
|---|---|---|---|---|
| `getKeymgmtList` | `GET /api/keymgmt/list` | `keys.list` | M1 | `keys.list()` without parameters. |
| `getKeymgmtListOffset` | `GET /api/keymgmt/list/{offset}` | `keys.list` | M1 | `keys.list({ offset })`. |
| `getKeymgmtListOffsetLimit` | `GET /api/keymgmt/list/{offset}/{limit}` | `keys.list`, `keys.listAll` | M1 | `keys.list({ offset, count })`, and every page of `keys.listAll()`; the path segment is `{limit}` on 1.3.1 (`{count}` on 1.2.2). |
| `getKeymgmtListOffsetLimitPubkey` | `GET /api/keymgmt/list/{offset}/{limit}/pubkey` | `keys.list`, `keys.listAll` | M1 | `keys.list({ withPubkey: true })` and `keys.listAll({ withPubkey: true })` (the option since M4); public keys only with the device policy `pubkey_in_list`. |
| `postKeymgmtSearch` | `POST /api/keymgmt/search` | `keys.search` | M1 | Also run by `keys.findByDescription`; the `type` / `mode` filters and `returnPubkey` (policy `pubkey_in_search`) since M4. |
| `getKeymgmtGetKid` | `GET /api/keymgmt/get/{kid}` | `keys.get` | M1 |  |
| `deleteKeymgmtDeleteKid` | `DELETE /api/keymgmt/delete/{kid}` | `keys.delete` | M1 | Implemented in M1B; also removes a mobile-app pairing. |
| `postKeymgmtCreate` | `POST /api/keymgmt/create` | `keys.create`, `keys.createWithRecord` | M1; `keys.createWithRecord` M4 | `keys.createWithRecord` (M4) returns the stored record, with the public key on request. |
| `postKeymgmtUpdate` | `POST /api/keymgmt/update` | `keys.update` | M2 |  |
| `postKeymgmtImport` | `POST /api/keymgmt/import` | `keys.import` | M2 |  |
| `postKeymgmtDerive` | `POST /api/keymgmt/derive` | `keys.derive`, `keys.deriveWithRecord` | M2; `keys.deriveWithRecord` M4 | Redesigned for firmware 1.3.x (since 1.0.0, M4): HKDF-SHA512 over the ECDH secret with a `peer`, or over the secret of an HMAC `SHA2-*` parent without one, salt `hkdfSalt`, info `encedo-derive:v1:<target type>`; reproducible, but keys derived under firmware 1.2.x are not reproduced (OAS 5142-5162). `keys.deriveWithRecord` returns the stored record, with the public key on request. |

## crypto (21)

| Operation id | Method and path | Public call | Milestone | Note |
|---|---|---|---|---|
| `postCryptoHmacHash` | `POST /api/crypto/hmac/hash` | `crypto.hmac` | M1 |  |
| `postCryptoHmacVerify` | `POST /api/crypto/hmac/verify` | `crypto.hmacVerify` | M2 |  |
| `postCryptoHmacOtp` | `POST /api/crypto/hmac/otp` | `crypto.otpGenerate`, `crypto.otpVerify` | M4 | HOTP / TOTP on a `SHA1` key: `crypto.otpGenerate` without `code`, `crypto.otpVerify` with it. |
| `postCryptoExdsaSign` | `POST /api/crypto/exdsa/sign` | `crypto.sign` | M2 |  |
| `postCryptoExdsaVerify` | `POST /api/crypto/exdsa/verify` | `crypto.verify` | M2 |  |
| `postCryptoCipherEncrypt` | `POST /api/crypto/cipher/encrypt` | `crypto.encrypt` | M2 |  |
| `postCryptoCipherDecrypt` | `POST /api/crypto/cipher/decrypt` | `crypto.decrypt` | M2 |  |
| `postCryptoCipherWrap` | `POST /api/crypto/cipher/wrap` | `crypto.wrap` | M1 |  |
| `postCryptoCipherUnwrap` | `POST /api/crypto/cipher/unwrap` | `crypto.unwrap` | M1 |  |
| `postCryptoEcdh` | `POST /api/crypto/ecdh` | `crypto.ecdh`, `crypto.ecdhHkdf` | M2; `crypto.ecdhHkdf` M4 | `crypto.ecdh` the raw secret or its digest; `crypto.ecdhHkdf` (M4) the HKDF outputs through `hkdf_args`. |
| `postCryptoKdf` | `POST /api/crypto/kdf` | `crypto.kdf` | M4 | HKDF or SP 800-108 output from a stored HMAC SHA2 key. |
| `getCryptoRandom` | `GET /api/crypto/random` | `crypto.random` | M4 | 32 random bytes: `crypto.random()` without a length; one call with `getCryptoRandomN`. |
| `getCryptoRandomN` | `GET /api/crypto/random/{n}` | `crypto.random` | M4 | 1 to 8192 random bytes: `crypto.random(n)`; one call with `getCryptoRandom`. |
| `postCryptoPqcMlkemEncaps` | `POST /api/crypto/pqc/mlkem/encaps` | `crypto.mlkemEncaps` | M2 |  |
| `postCryptoPqcMlkemDecaps` | `POST /api/crypto/pqc/mlkem/decaps` | `crypto.mlkemDecaps` | M2 | Returns `{ alg, sharedSecret }` since 1.0.0 (M4). |
| `postCryptoPqcXwingEncaps` | `POST /api/crypto/pqc/xwing/encaps` | `crypto.xwingEncaps` | M4 | X-Wing (ML-KEM-768 + X25519) to two stored keys; one token holding both key scopes. |
| `postCryptoPqcXwingDecaps` | `POST /api/crypto/pqc/xwing/decaps` | `crypto.xwingDecaps` | M4 | X-Wing decapsulation of a 1120-byte ciphertext; one token holding both key scopes. |
| `postCryptoHpkeSeal` | `POST /api/crypto/hpke/seal` | `crypto.hpkeSeal` | M4 | HPKE (RFC 9180) Base-mode seal to a stored key (`keymgmt:use:<kid>`), an X-Wing pair (both key scopes in one token) or a `pubkey` with its `kem` (any valid token). |
| `postCryptoHpkeOpen` | `POST /api/crypto/hpke/open` | `crypto.hpkeOpen` | M4 | HPKE open with a stored `HPKE`-mode key (or an X-Wing pair); the plaintext is secret material. |
| `postCryptoPqcMldsaSign` | `POST /api/crypto/pqc/mldsa/sign` | `crypto.mldsaSign` | M2 | The `mode` parameter (HashML-DSA, external mu) since 1.0.0 (M4). |
| `postCryptoPqcMldsaVerify` | `POST /api/crypto/pqc/mldsa/verify` | `crypto.mldsaVerify` | M2 |  |

## storage (4)

| Operation id | Method and path | Public call | Milestone | Note |
|---|---|---|---|---|
| `getStorageLock` | `GET /api/storage/lock` | `storage.lock` | M3 | Mass-storage hardware only. |
| `getStorageUnlock` | `GET /api/storage/unlock` | `storage.unlock` | M3 | `storage.unlock(slot, access, { plainPath: true })` (the option since M4): the device takes the mode from the token scope (`storage:disk<N>` read-only, `storage:disk<N>:rw` writable). Mass-storage hardware only. |
| `getStorageUnlockRw` | `GET /api/storage/unlock/rw` | `storage.unlock` | M3 | `storage.unlock(slot, 'rw')`. |
| `getStorageUnlockRo` | `GET /api/storage/unlock/ro` | `storage.unlock` | M3 | `storage.unlock(slot, 'ro')`. |

## logger (6)

| Operation id | Method and path | Public call | Milestone | Note |
|---|---|---|---|---|
| `getLoggerKey` | `GET /api/logger/key` | `logger.key` | M2 |  |
| `getLoggerKeyNonce` | `GET /api/logger/key/{nonce}` | `logger.keyChallenge` | M4 | `logger.keyChallenge(challenge)`: the proof over a 32- to 64-byte caller challenge; checked locally with `verifyLoggerKeyProof`. |
| `getLoggerList` | `GET /api/logger/list` | `logger.list` | M2 | `logger.list()` without parameters. |
| `getLoggerListOffset` | `GET /api/logger/list/{offset}` | `logger.list` | M2 | `logger.list({ offset })`. |
| `getLoggerListOffsetLimit` | `GET /api/logger/list/{offset}/{limit}` | `logger.list` | M2 | `logger.list({ offset, limit })` (the `limit` option since M4); offset 0 when only a limit is given. |
| `getLoggerFile` | `GET /api/logger/{file}` | `logger.download` | M2 | Mass-storage hardware only. |

## diag (17)

| Operation id | Method and path | Public call | Milestone | Note |
|---|---|---|---|---|
| `getDiagTest` | `GET /api/diag/test` | out of scope | — | DIAG builds only; release images answer 404 (OAS 34, D11). |
| `getDiagTestTrng` | `GET /api/diag/test_trng` | out of scope | — | DIAG builds only; release images answer 404 (OAS 34, D11). |
| `getDiagWipeConfig` | `GET /api/diag/wipe_config` | out of scope | — | DIAG builds only; release images answer 404 (OAS 34, D11). |
| `getDiagTestB64` | `GET /api/diag/test_b64` | out of scope | — | DIAG builds only; release images answer 404 (OAS 34, D11). |
| `getDiagPolicyCorruptSlot` | `GET /api/diag/policy_corrupt/{slot}` | out of scope | — | DIAG builds only; release images answer 404 (OAS 34, D11). |
| `getDiagHang` | `GET /api/diag/hang` | out of scope | — | DIAG builds only; release images answer 404 (OAS 34, D11). |
| `getDiagFault` | `GET /api/diag/fault` | out of scope | — | DIAG builds only; release images answer 404 (OAS 34, D11). |
| `getDiagBreakKat` | `GET /api/diag/break_kat` | out of scope | — | DIAG builds only; release images answer 404 (OAS 34, D11). |
| `getDiagBreakTemp` | `GET /api/diag/break_temp` | out of scope | — | DIAG builds only; release images answer 404 (OAS 34, D11). |
| `getDiagBreakTrng` | `GET /api/diag/break_trng` | out of scope | — | DIAG builds only; release images answer 404 (OAS 34, D11). |
| `getDiagBreakTls` | `GET /api/diag/break_tls` | out of scope | — | DIAG builds only; release images answer 404 (OAS 34, D11). |
| `getDiagDisableSelftest` | `GET /api/diag/disable_selftest` | out of scope | — | DIAG builds only; release images answer 404 (OAS 34, D11). |
| `getDiagCorruptRepoAddress` | `GET /api/diag/corrupt_repo/{address}` | out of scope | — | DIAG builds only; release images answer 404 (OAS 34, D11). |
| `getDiagTearDeleteAddressWords` | `GET /api/diag/tear_delete/{address}/{words}` | out of scope | — | DIAG builds only; release images answer 404 (OAS 34, D11). |
| `getDiagChainBreakAddress` | `GET /api/diag/chain_break/{address}` | out of scope | — | DIAG builds only; release images answer 404 (OAS 34, D11). |
| `getDiagCfgTearMode` | `GET /api/diag/cfg_tear/{mode}` | out of scope | — | DIAG builds only; release images answer 404 (OAS 34, D11). |
| `getDiagMemdumpAddressLength` | `GET /api/diag/memdump/{address}/{length}` | out of scope | — | DIAG builds only; release images answer 404 (OAS 34, D11). |

## One call, several operations

The path variants and steps that one public call covers, each listed under
its call (the rows above name the call for each of them):

- `auth.login`: `getAuthToken`, `postAuthToken`.
- `system.checkin`: `getSystemCheckin`, `postSystemCheckin`.
- `system.attestation`: `getSystemConfigAttestation`, `getSystemConfigAttestationNonce`.
- `keys.list`: `getKeymgmtList`, `getKeymgmtListOffset`, `getKeymgmtListOffsetLimit`, `getKeymgmtListOffsetLimitPubkey`.
- `keys.listAll`: `getKeymgmtListOffsetLimit`, `getKeymgmtListOffsetLimitPubkey`.
- `crypto.random`: `getCryptoRandom`, `getCryptoRandomN`.
- `storage.unlock`: `getStorageUnlock`, `getStorageUnlockRw`, `getStorageUnlockRo`.
- `logger.list`: `getLoggerList`, `getLoggerListOffset`, `getLoggerListOffsetLimit`.

## Out of scope

- **The DIAG routes (21 operations).** Everything under `/api/diag/` (17)
  and the four DIAG-only upgrade sub-routes `install_bl`, `upload_bootldr`,
  `erase_cut/{us}` and `res_stat`. They exist only in R&D builds with
  `DIAG_MODE_ON`; the release images answer 404 for them (OAS 34). Out of
  scope by decision D11 of `ARCHITECTURE.md`.
- **Endpoints outside the 1.3.1 contract.** The library targets the
  contract as published; an endpoint it does not list is not bound.
- **Private-key export.** Firmware 1.3.x has no route that returns a
  private key (OAS 437), so there is nothing to bind: `keys.get`, the
  listings and the record-returning calls give public parts only.
- **PKCS#11 and native code**, and the device's static web dashboard, are
  not API operations and out of scope (D11).
