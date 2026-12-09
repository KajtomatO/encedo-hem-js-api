# Changelog

All notable changes to `@kajtomato/encedo-hem-sdk`. Releases are cut at the
B gate of each milestone (ARCHITECTURE.md §10), except the first release
candidate of 1.0.0, cut at the M4A gate; versions follow semantic
versioning and the public surface only grows between releases, except
for the one break at 1.0.0 (`docs/MIGRATION-1.0.md`).

## 1.0.0 — 2026-12-09

Release 1.0.0 follows two release candidates, staged under the npm
dist-tag `rc`: `1.0.0-rc.1`, cut at the M4A gate (2026-11-30), when every
unit suite passed in Node 24 and Chromium and the live suites passed on a
fresh local virtual HEM (hem-playground `f475f49`, `Encedo nGINE FW
v1.3.1-sim`) with both policy legs; and `1.0.0-rc.2` (set 2026-12-08,
published 2026-12-09), with the fixes from the attended run of
`1.0.0-rc.1` on a physical 1.3.1 unit (M4B, 2026-12-05 to 2026-12-08),
listed below under "Fixes from the physical run". That physical run
together with the virtual-HEM runs of `1.0.0-rc.2` is the physical
validation of 1.0.0 (user decision 2026-12-09). Candidates have no entry of their own; the public surface is
frozen from `1.0.0-rc.1` on and 1.0.0 has the same surface. The live runs
are pinned to hem-playground commit
`f475f49f0d85c915977a7e0544720f994b75ea17`, reviewed at the release gate.

Release 1.0.0 targets **firmware 1.3.1** (the vendored contract
`ref/api/hem-api-1.3.1.yaml`) and supports firmware 1.3.x only; 0.2.1 stays
the last release for firmware 1.2.2 (user decision 2026-11-29). It is the
one release that may remove or change the 0.2.1 API where the firmware
requires it: every such change, with what a 0.2.1 caller has to do, is in
[`docs/MIGRATION-1.0.md`](docs/MIGRATION-1.0.md). After 1.0.0 the public
surface is frozen again and only grows within 1.x.

### Firmware 1.3.1 (milestone M4)

- **Contract baseline:** `HEM_API_VERSION` is `'1.3.1'`; source comments
  cite the 1.3.1 contract (`OAS <line>`). `docs/COVERAGE.md` maps the 94
  operations of the contract: 73 to public calls, the 21 DIAG-only ones out
  of scope.
- **Breaking:** `DeviceConfig.devid` removed — firmware 1.3.x no longer
  sends it, and 0.2.1 fails with `HemProtocolError` on every 1.3.x device
  because it requires the field. Use `instanceid`.
- **Changed:** `MAX_FIRMWARE_BYTES` is 3 145 727: the device refuses an
  image of 3 MiB or more (413), so `system.uploadFirmware` refuses it
  before sending.
- **Breaking — status mapping for firmware 1.3.1** (OAS 334-358, 434-435):
  a device 404 (missing key, KID or path) raises the new
  `HemNotFoundError` (code `NOT_FOUND`, extends `HemDeviceError`); a 503
  (device remotely locked after a check-in soft brick) raises the new
  `HemRemoteLockError` (code `REMOTE_LOCK`, extends `HemDeviceStateError`);
  `HemErrorCode` gains both codes. 406 now means "operation failed" only;
  an existing key and the open audit-log file are 409, `HemDeviceStateError`.
  405, 411, 414, 501 and other unlisted statuses stay `HemDeviceError` with
  the raw status. The error classes document the 1.3.1 meanings.
- **Changed:** `system.uploadFirmware` and `system.uploadDashboard` raise
  `HemUnsupportedError` (status 400, naming an EPA build or a malformed
  request, the `HemBadRequestError` as `cause`) for the 400 an EPA build
  answers every upload with (OAS 107, 3485). A 404 of a mass-storage-only
  operation keeps the device's `HemNotFoundError` as the `cause` of its
  `HemUnsupportedError`.
- **Breaking — verify calls fail closed** (OAS 339, 502): `crypto.hmacVerify`,
  `crypto.verify` and `crypto.mldsaVerify` return the boolean `verified`
  of the device's 200 reply and raise for every other reply — a 200
  without a boolean `verified` (missing, `null`, another type, given
  twice, empty or non-JSON body) is `HemProtocolError`, and every error
  status raises its class: a 406 is no longer `false`, a missing key is
  `HemNotFoundError`, a busy ML-DSA lock (409) `HemDeviceStateError`. The
  0.2.1 ML-DSA rule (any completed status but 401 and 403 is `false`) is
  withdrawn. 0.2.1 reads the 1.3.1 `{"verified": false}` as a match.
- **Changed — input limits for firmware 1.3.1** (OAS 104-106, 362-366,
  11397-11415): labels are 1 to 64 printable ASCII characters and
  descriptions up to 128 bytes (were 32 and 64); a JSON body is also
  refused before sending when it has more than 128 structural tokens or is
  nested deeper than 8 levels; `system.updateConfig` checks `user` and
  `email` (1 to 63) and `origin` (1 to 127 printable ASCII characters).
- **Breaking — empty optional binaries refused** (OAS 5343-5346): an empty
  `Uint8Array` for an optional binary parameter (`descr` of create, import
  and derive; `ctx` of sign, verify and ML-DSA; `aad`; the agreed-key
  `ctx`) raises `HemValidationError` instead of being sent; omit the
  parameter for "none". `keys.update` keeps the empty `descr` as removal.
- **Breaking — strict base64 forwarded** (OAS 362-366): the `epk` of
  `auth.requestApproval`, also when it comes from the approval relay, must
  be canonical padded standard base64 of 32 bytes; `ctx` and `note` are
  limited in UTF-8 bytes. The codec gained a strict decoder for caller
  input and a strict base64url decoder for JWT segments; the tolerant
  decoder stays for device output.
- **Changed:** `system.importTls` (development branch) checks both
  segments of the bundle `key` with the strict decoder (16-byte IV,
  64-byte ciphertext, OAS 10440-10447) and refuses any other form with
  `HemValidationError` before sending.
- **Changed — provisioning on firmware 1.3.1** (development branch; OAS
  852-1056, 9565-9704): `ProvisionConfig.policy` sets the device policy
  once (`DEVICE_POLICY_NAMES`: `raw_ecdh_enabled`, `pubkey_in_search`,
  `pubkey_in_list`; each sent once, in that order); `cc_mode` is never
  sent. `user` / `email` up to 63, `hostname` 55, `origin` 127 bytes of
  UTF-8; `storageMode` one of `STORAGE_MODES`; `ip` checked as
  `a.b.c.d[/0..32]`. A 409 (already initialised, busy, self-test failure
  state) is `HemDeviceStateError` (was 406); a 406 says the configuration
  was not written and the device is still uninitialised; a 500 says the
  device may already be initialised. `InitChallenge.genuine` is optional;
  a reply without a token succeeds (`ProvisionResult.tokenIssued`);
  `ProvisionResult.csr` is DER bytes. The TSDoc states the post-init disk
  format (409 until done) and that the call does not wait.
- **Breaking — scopes and the session on firmware 1.3.1** (OAS 224-289,
  632-850, 9199-9226, 9474-9502): every requested scope — the caller's and
  the library's own — is checked against the 1.3.1 grammar before any
  request (`HemValidationError`; the new `Scope` type documents it: the
  fourteen fixed names, `keymgmt:use:<32 hex>`, `storage:disk0|1[:ro|:rw]`;
  0.2.1 accepted any text of 1 to 1023 characters). `auth.login`,
  `auth.beginApproval`, `auth.approve`, `auth.requestApproval` and
  `auth.redeemApproval` take a scope set of up to 8 values: one login (or
  one approval) then serves every value, the way to prefetch.
  `SessionInfo.scope` and `PendingApproval.scope` are `Scope`; the new
  `SessionInfo.scopes` lists the values of the serving token. The token
  cache is keyed by scope set; a 401 re-acquires the rejected token's whole
  set; operations that accept any valid token reuse the most recent cached
  token or log in for `keymgmt:list`. A device 400 on the proof or on
  `ext/request` names the requested scope.
- **Breaking — token lifetime at most 12 hours** (OAS 231, 484-489):
  `tokenLifetimeSeconds` above 43 200 raises `HemValidationError`; its TSDoc
  states the cap and the `trusted_ts`-off clock caveat. A token without a
  readable `exp` and no requested expiry (mobile approval) is kept for 300
  seconds instead of until the device refuses it.
- **Changed — clock recovery:** a 401 after a login challenge whose `exp`
  is below 1 631 050 000 (the uptime clock of a device with `trusted_ts`
  off and no RTC, OAS 9387-9389) is a wrong passphrase: no check-in runs.
- **Changed — system replies of firmware 1.3.1** (OAS 1544-2556,
  10008-10420): `system.status()` requires `cc_mode` (`SystemStatus.ccMode`)
  and passes the fault strings `logger`, `defrag` and `keystore` through,
  with the flags `keyStorageLocked` and `keyChainBroken`. `system.health()`
  adds the facts `keyStorageUsable` (a locked key storage makes the device
  unhealthy), `keyChainBroken` and `loggerOk` (reported, `healthy`
  unchanged) and `remoteLocked`: a 503 is reported as reachable and
  unhealthy instead of an unexpected device error. `SystemVersion` gains the
  release CIDs `fwc` / `blc`; its TSDoc gives the 1.3.1 meaning of `fwk`.
  `DeviceConfig.policy` (required) is the device policy, typed with
  `DevicePolicyName`. `CheckinResult.status` is typed `CheckinStatus`
  (`CHECKIN_STATUSES`, still any string); the check-in TSDoc lists the 1.3.1
  actions. `SelftestResult` (development branch) requires the 1.3.1 fields
  and adds `ccMode`, `flsRaw` and `selftests`; `system.updateConfig` checks
  `ctx` (0 to 2 147 483 647: the device clamps a larger written value,
  OAS 10589-10594), `storageMode` (`StorageMode`) and `storageDisk0Size`
  (at least 1) and documents the 1.3.1 save rule.
- **Changed — a lock check-in empties the token cache** (OAS 216-221,
  1914-1922): when `system.postCheckin` or `system.checkin` reports `L`,
  every cached token is dropped before the call returns.
- **Added — `system.checkFirmwareSupport()`** (OAS 14, 10145-10147): reads
  `system.version()`, parses the `v<major>.<minor>.<patch>` part of `fwv`
  (`FirmwareSupport.firmware`) and raises `HemUnsupportedError` below
  `MIN_FIRMWARE_VERSION` (`'1.3.0'`), `HemProtocolError` when `fwv` has no
  version. No other call runs it.
- **Changed — passphrase change on firmware 1.3.1** (development branch;
  OAS 490-496, 2247-2255, 10605-10639): `auth.changePassphrase` with a user
  token proves the current passphrase too (`userkey_hmac` keyed with
  X25519(new, `spk`) followed by X25519(current, `spk`), 64 bytes), which
  makes the user-role change work on 1.3.1; a client constructed with the
  master passphrase sends the 32-byte recovery form and keeps its master
  credential. A refused proof is `HemBadRequestError` (400) with the key
  unchanged, a 403 `HemForbiddenError`; a write is never re-sent with its
  single-use nonce, and after a 401 the whole attempt runs once more with a
  new login and a new nonce (a second 401 is raised). Both shared secrets and every copy of the
  proof key are zeroed after use.
- **Breaking — key management on firmware 1.3.1** (OAS 4122-4882,
  5009-5131, 11218-11574): `KEY_TYPES` gains `SHA1` (24 names); `KEY_MODES`
  gains `ECDH_RAW`, `ECDH_RAW,ExDSA` and `HPKE` (six; `HPKE` only for the
  new `HPKE_KEY_TYPES`, refused before sending otherwise); `KEY_FLAGS`
  gains `ECDH_RAW` and `HPKE` (eight, in the device's order);
  `ImportKeyParams.mode` is the new `ImportKeyMode` (`IMPORT_KEY_MODES`, the
  three literals the import takes). `keys.get` returns the stored record:
  `KeyDetails.label` and `KeyDetails.created` are added. `KeyPage.invalid`
  (records that fail their CRC) is added, `KeyPage.listed` is the number of
  page slots used, and `keys.listAll` / `keys.findByDescription` advance by
  `listed`; `keys.list` refuses an offset above 999 999 999,
  `keys.search` one above 65 535. `keys.search` no longer turns a 404 into
  an empty page (`HemNotFoundError`). `keys.import` checks the exact key
  length per type (`IMPORT_PUBKEY_BYTES`); a duplicate is
  `HemDeviceStateError` (409) and a refused key `HemBadRequestError` (400),
  the 1.2.2 406 re-message is gone. A description starting with `EXTAID`
  is refused before sending by `keys.create`, `keys.import`, `keys.derive`
  and `keys.update`; a search pattern may start with it. A 406 of
  `keys.get` / `keys.delete` names a storage error. The key TSDoc states the
  1.3.1 flags per type and mode, the record kinds of get, the system and
  pairing records of the listing and the 404 / 406 / 409 meanings.
- **Breaking — key update field by field** (OAS 478-483, 4883-5007):
  `UpdateKeyParams.label` and `UpdateKeyParams.descr` are optional; a
  field left out keeps its stored value, an empty `descr` removes the
  description and is sent as `descr: ""` (0.2.1 left the field out, which
  firmware 1.3.1 takes as "keep"), and a call with neither raises
  `HemValidationError` (parameter `params`) before any request. An unknown
  key id is `HemNotFoundError` (404); a 409 names a read-only system record
  (`GENERIC_DER`) and a paired authenticator record given a `descr` among
  its causes (unpair with `keys.delete`); a 406 names a storage error. The
  TSDoc states that the updated record may move to the end of the listing.
- **Breaking — key derive redesigned** (OAS 5132-5290, 11576-11640):
  `DeriveKeyParams.peer` is optional — without a peer the parent is an
  HMAC `SHA2-256` / `SHA2-384` / `SHA2-512` key whose secret is the input;
  both peer forms, `peer: null` / `{}` and a raw peer over 67 bytes are
  refused before sending. `DeriveKeyParams.hkdfSalt` (1 to 128 bytes) is
  sent as `hkdf_salt`. `DERIVABLE_KEY_TYPES` gains `SHA1` (18 targets);
  `SECP*` targets derive and still get `mode: ECDH` by default. The TSDoc
  states the documented KDF — HKDF-SHA512, info
  `encedo-derive:v1:<target type in lower case>`, reproducible off the
  device; keys derived under 1.2.2 are not reproduced. A duplicate derive
  is `HemDeviceStateError` (409) whose message names a key already
  derived among its causes; a 406 names an unknown or unsuitable parent or
  peer or an HKDF / storage failure. The echo guard (a reply with the
  parent's key id raises `HemProtocolError`) stays as a defence.
- **Added — key-management extras of firmware 1.3.1** (OAS 4331-4545,
  4823-4838, 5225-5239, 11388-11395): `keys.list({ withPubkey })` and
  `keys.listAll({ withPubkey })` read `/list/{offset}/{limit}/pubkey`
  (public keys only with the device policy `pubkey_in_list`; the walk goes
  on across a page cut after 3 ML-KEM / ML-DSA keys), `KeyEntry.pubkey`;
  `keys.search` takes the filters `type` (24 names) and `mode` (six
  literals), both checked before sending, and `returnPubkey` (policy
  `pubkey_in_search`); `keys.createWithRecord` and `keys.deriveWithRecord`
  return `CreatedKey` — the key id and the stored record, with the public
  key on request, no record for a `kid`-only reply. `keys.create` and
  `keys.derive` still return the key id. `keys.listAll` takes
  `ListAllKeysOptions` (`CallOptions` plus `withPubkey`; compatible).
- **Breaking — ExDSA sign and verify on firmware 1.3.1** (OAS 436, 439,
  5735-5987, 11888-12021): ECDSA signatures are raw `r || s` (IEEE P1363,
  64 / 96 / 132 bytes for P-256 and secp256k1 / P-384 / P-521), not DER, in
  `crypto.sign` and `crypto.verify` — Web Crypto verifies them without
  conversion, and the device refuses a DER signature with 400.
  `SIGNATURE_ALGORITHMS` gains the prehashed `ECDSA` (the message is the
  caller's 20..64-byte digest); `SignParams.det` asks for deterministic
  ECDSA (RFC 6979, sent only as `det: true`). Refused before sending:
  `Ed25519ctx` without a context, `det` with an EdDSA algorithm or on
  verify, an `ECDSA` digest of the wrong length (32, 48 or 64 bytes with
  `det`), a signature over `MAX_EXDSA_SIGNATURE_BYTES` (148, new). A key
  that cannot sign or an algorithm off the curve is now 400
  `HemBadRequestError`, an unknown key 404 `HemNotFoundError`; 406 is a
  signing-library failure only.
- **Changed — agreed-key peer cap** (OAS 11650-11660): a raw `peer.pubkey`
  over 70 bytes is refused before sending by `crypto.hmac`,
  `crypto.hmacVerify` and the cipher and wrap calls. `crypto.hmac`
  documents the 1.3.1 statuses: every failure, an unknown key included, is
  still 406 `HemOperationFailedError` on this route (OAS 5348-5351).
- **Breaking — encrypt and decrypt on firmware 1.3.1** (OAS 439-441,
  5988-6292, 11694-11709, 12023-12149): `CIPHER_ALGORITHMS` loses the three
  `AES*-ECB` names (compiled out of the firmware) and gains
  `CHACHA20-POLY1305` (needs an `AES256` key); `CipherMode` follows. The
  GCM IV is 12 bytes, and decrypt takes 12 or 16 (pre-1.3.x ciphertexts) —
  0.2.1 refused what 1.3.1 encrypts. `EncryptResult.iv` and
  `DecryptParams.iv` are required; a reply IV or tag of the wrong length is
  `HemProtocolError`. AAD is 1 to `MAX_AAD_BYTES` (256, new) bytes for GCM
  and ChaCha20-Poly1305; a decrypt ciphertext 1 to 2064 bytes (CBC: a
  multiple of 16). A stored key of another size than `alg` is 400
  `HemBadRequestError`, an unknown key 404 `HemNotFoundError`. Decrypt and
  unwrap errors never carry the reply body.
- **Breaking — agreed-key HKDF inputs** (OAS 85-86, 385-387, 11662-11679):
  the cipher and wrap calls send `hkdfCtx` as `hkdf_ctx` and the new
  `hkdfSalt` as `hkdf_salt`; firmware 1.3.1 ignores the 0.2.1 `ctx` field,
  which therefore is removed from the parameter types and refused at run
  time. Both are 1 to 128 bytes (`MAX_HKDF_CONTEXT_BYTES` is 128, was 64;
  `MAX_HKDF_SALT_BYTES` new); a context starting with `encedo-` is refused
  before sending. The device derives with HKDF-SHA512 and per-algorithm
  labels, so agreed-key material of 1.2.2 does not decrypt or unwrap.
- **Changed — wrap and unwrap** (OAS 497-499, 6293-6574): a stored KEK must
  have the size of `alg` (an `AES128` / `AES192` key needs `alg`; 400
  otherwise); unwrap refuses input under 24 or over 2064 bytes before
  sending; an unknown key is 404 `HemNotFoundError`.
- **Breaking — ECDH on firmware 1.3.1** (OAS 474-477, 6575-6737,
  12276-12362): without `alg`, `crypto.ecdh` returns the raw secret at full
  length (P-384 48, P-521 66, X448 56 bytes; 1.2.2 truncated it to 32), and
  only when the device has the policy `raw_ecdh_enabled` or the key was
  created with mode `ECDH_RAW`; otherwise the device answers 403 after the
  agreement, raised as `HemForbiddenError` whose message names both
  remedies. A digest (`alg`) needs neither. `crypto.ecdh` refuses an
  `HKDF-*` `alg` and a raw `peer.pubkey` over 70 bytes before sending; a
  key that is not an ECDH private key or a peer of another curve is 400
  `HemBadRequestError`, an unknown key or stored peer 404
  `HemNotFoundError`, 406 a failed computation only. ECDH errors never
  carry the reply body.
- **Added — `crypto.ecdhHkdf`** (OAS 385-387, 12250-12362): one ECDH, then
  1 to `MAX_ECDH_HKDF_DERIVATIONS` (8) HKDF outputs computed on the device
  (`ECDH_HKDF_ALGORITHMS`: `HKDF-SHA2-256` / `-384` / `-512`; each
  `HkdfDerivation` with an optional `salt`, `info` used as it is, and
  `length` from `MIN_HKDF_OUTPUT_BYTES` to `MAX_HKDF_OUTPUT_BYTES`, 16 to
  128, default the hash length), sent as `hkdf_args` and returned in
  order; the secret never leaves the device, so no policy is needed. The
  inputs are checked before sending and the reply after (one output per
  derivation, each of its length).
- **Added — `crypto.random`, `crypto.kdf`, `crypto.otpGenerate`,
  `crypto.otpVerify`** (OAS 250-257, 385-387, 5572-5733, 6739-7005,
  11808-11886, 12364-12428): `crypto.random(length?)` returns 1 to
  `MAX_RANDOM_BYTES` (8192) device random bytes, `DEFAULT_RANDOM_BYTES`
  (32) without a length, in one request, with any valid token (the newest
  cached one, else a `keymgmt:list` login) and none on a device that is
  not initialised. `crypto.kdf` derives 16 to 128 bytes from a stored HMAC
  `SHA2-*` key by `HKDF` or `SP800-108` (`KDF_ALGORITHMS`; optional salt,
  HKDF only, and info, 1 to 128 bytes, no `encedo-` prefix).
  `crypto.otpGenerate` returns `{ code, step }` of a HOTP (`counter`) or
  TOTP (`time` or the device clock, `period` 15 to 300) code from a stored
  `SHA1` key, 6 or 8 digits; `crypto.otpVerify` returns
  `{ verified, step? }` for a code inside a `window` (0 to 10), read
  fail-closed. Inputs are checked before sending; replies are checked
  after (exact lengths, the code's digits, the step against the counter,
  floor(time / period) or the window), and their errors never carry the
  output. A 409 to TOTP on the device clock names the unset clock. The
  device keeps no OTP replay state: the caller stores the step.
- **Breaking — post-quantum calls on firmware 1.3.1** (OAS 7006-7795,
  12430-12777): `crypto.mlkemDecaps` returns `{ alg, sharedSecret }`
  (`MlkemDecapsulation`; 0.2.1 returned the bare secret), with `alg`
  checked against the ciphertext's size (the 1.2.2 `alg` defect is fixed).
  `crypto.mlkemEncaps` and `crypto.mldsaSign` check their replies (the
  parameter-set name, a 32-byte secret, the ciphertext or signature size of
  the set) and raise `HemProtocolError` otherwise; the ML-KEM errors never
  carry the secret. `MldsaSignParams.mode` / `MldsaVerifyParams.mode` select
  pure ML-DSA, HashML-DSA over a SHA-256 / -384 / -512 digest or external
  mu (`MLDSA_MODES`, `MldsaMode`), sent only when given; the message length
  of the mode and a context with `ML-DSA-mu` are checked before sending.
  The TSDoc states the 400 / 404 / 406 / 409 meanings, implicit rejection,
  the imported public keys that encapsulation and verification accept, and
  the device's 30 s ML-DSA lock against the 30 s default timeout.
- **Added — X-Wing** (OAS 264-268, 7171-7332, 12493-12539):
  `crypto.xwingEncaps({ kid, extKid })` and
  `crypto.xwingDecaps({ kid, extKid, ct })` on an `MLKEM768` key and a
  `CURVE25519` key with the `ECDH` flag, through one token for the scope
  set {`keymgmt:use:<kid>`, `keymgmt:use:<ext_kid>`} (one login, one
  approval in mobile mode); they return `MlkemEncapsulation` /
  `MlkemDecapsulation` with `alg` `X-Wing`. Equal key ids and a ciphertext
  that is not `XWING_CIPHERTEXT_BYTES` (1120) are refused before sending;
  `XWING_PUBLIC_KEY_BYTES` (1216) is the size of `pk_M || pk_X`.
- **Added — HPKE seal and open** (RFC 9180, Base mode, single shot;
  OAS 252-257, 7333-7589, 12541-12701): `crypto.hpkeSeal` to exactly one
  recipient — a stored key (`kid`, token `keymgmt:use:<kid>`), an X-Wing
  pair (`kid` + `extKid`, one token holding both scopes) or an external
  public key (`pubkey` + `kem`, any valid token) — returning
  `{ suite, enc, ciphertext }`; `crypto.hpkeOpen({ kid, extKid?, enc, ct })`
  with a stored key of mode `HPKE`, returning `{ suite, plaintext }`. Both
  take `kdf`, `aead`, `info` (1..128 B) and `aad` (1..256 B). New exports:
  `HPKE_KEMS`, `HPKE_KDFS`, `HPKE_AEADS` (and their types), the suite table
  `HPKE_KEM_PARAMETERS` (IANA id, `Nenc`, `Npk`, defaults), `HPKE_KDF_IDS`,
  `HPKE_AEAD_IDS` and the size limits. Recipient-form, name, length and
  empty-value errors are refused before sending; the reply is checked
  (`mode` `base`, a `suite` that holds the ids of the reported names and
  matches the request, `enc` of the KEM's size, ciphertext = message + 16,
  plaintext = ciphertext − 16) and an open error never carries the
  plaintext. The 403 message names both causes (scope, missing `HPKE`
  flag), the open 406 the authentication causes.
- **Changed — external authenticator on firmware 1.3.1** (OAS 1058-1538):
  the five calls give each status its 1.3.1 meaning in the error message,
  keeping the status class. `auth.pairingReply` (pairing step 2): "already
  paired" is now 409 (`HemDeviceStateError`, shared with key storage full or
  not ready and the busy / uninitialised / self-test failure states), 406
  means only that storing the app's key failed, and a 400 or 500 says the
  app key may already be stored and names the `EXTAID` key records to check;
  the device pairs any number of apps and seals approval requests for the
  first 8 (the TSDoc no longer states a limit of 8). `auth.pairingRequest`
  and `auth.identityProof` document a low-order `epk` (400 / 500).
  `auth.redeemApproval` and the approval engine: a 401 also means a reply
  whose `ctx` differs from the request's (the reply nonce is then not
  consumed), a 406 also an approved scope that breaks the scope rules, 409
  the device state. `ctx` is bound into the request on firmware 1.3.x — the
  app's reply must carry the same `ctx` — and stated so in the TSDoc of
  `ApprovalDetails`, `ApprovalRequestParams` and `MobileApprovalOptions`;
  `ctx` and `note` of `auth.beginApproval` / `auth.approve` are checked
  before the relay is asked anything, and those of `mobileApproval` when
  the client is constructed.
- **Added — audit-log key proof and challenge** (OAS 512-513,
  7988-8086): `LOGGER_KEY_PROOF_LABEL` (`encedo-logger-key:v1:`) and
  `verifyLoggerKeyProof(reply, expectedNonce?)`, a local Ed25519 check
  (Web Crypto; `HemUnsupportedError` where the runtime lacks Ed25519) of
  the 1.3.1 proof over label and nonce; `logger.keyChallenge(challenge)`
  has the device sign a 32- to 64-byte caller challenge (base64url in the
  path) and checks the echo.
- **Changed — audit-log listing and download on firmware 1.3.1**
  (OAS 8087-8336): `logger.list` takes a `limit` (the
  `/list/{offset}/{limit}` path; 1 to 999 999 999, capped at 128 by the
  device) and returns `offset`, `listed` and, when present, `oldest`,
  `newest` and `current`; `total` is the number of downloadable files; ids
  of either case are returned in lower case (an upper-case id was a
  `HemProtocolError`); offsets above 999 999 999 are refused.
  `logger.download` raises `HemProtocolError` for a transfer cut short of
  its `Content-Length` (the connection dropped while reading the body, or a
  short body; was `HemUnreachableError` or a truncated file) and documents
  format v2 and the open-file 409.
- **Changed — a success status whose body is cut off on the Node.js
  transport** is `HemUnreachableError` with that `status`, as for `fetch`
  ("the connection dropped while reading the response"); it carried no
  status before.
- **Changed — storage on firmware 1.3.1** (OAS 7802-7987): a refused disk
  or mode is 403 (`HemForbiddenError`, was 406) and a device-state conflict
  409, each with its 1.3.1 causes in the message; `storage.unlock` takes
  `UnlockOptions` with `plainPath` to send the plain
  `GET /api/storage/unlock` (mode from the token scope); the TSDoc states
  that an unlock is not lasting and drops the 1.2.2 handler defect.
- **Changed — TLS, CSR, wipe, provisioning certificate and attestation on
  firmware 1.3.1** (OAS 2155-2556, 2561-2689, 2968-3081): `CsrResult.csr` and
  `AttestationMaterial.csr` are DER bytes (base64 DER on the wire, not PEM),
  and a 200 without a CSR names its cause; `system.attestation` runs on every
  build with any valid token (a 404 is no longer `HemUnsupportedError`) and
  refuses a `genuine` without its three segments; `system.wipe` takes
  `WipeOptions` with `mode: 'factory'` (`WIPE_MODES`) and maps the device's
  refusal 400 to `HemBadRequestError`; `system.writeAttestationCertificate`
  documents the 1.3.1 statuses (409 for an initialised device) and refuses a
  `genuine` over `MAX_PROVISIONING_GENUINE_LENGTH` (150) characters or a
  certificate over `MAX_ATTESTATION_CERTIFICATE_BYTES` (628) bytes;
  `system.importTls` refuses an `emp` over 128 bytes and documents the bundle
  form as PPA only, the whole-request rejection and the once-per-power-up
  bootstrap; it reads the public status first and, on a device that is not
  initialised, refuses a certificate alone (`HemDeviceStateError`) and an
  EPA build (`HemUnsupportedError`) before sending; `system.recoverTls` reads the version first and refuses an EPA
  build before any relay request, and needs one token. Migration notes in
  `docs/MIGRATION-1.0.md`.
- **Added — the EPA bootstrap:** `system.bootstrapEpa({ tls, att })` sends
  the HTTPS material and/or the attestation-key seed of an EPA that is not
  initialised, without a token, with every parameter rule checked before
  sending and the seed and private key kept off every error; it returns the
  CSR of the derived attestation key as bytes and `match`
  (`EpaBootstrap`, `EpaBootstrapResult`); a device reporting mass storage (a
  PPA) is refused before sending.
- **Added — attestation with a caller nonce and the signed attestation
  token** (OAS 2690-2967, 8993-9006, 10745-11131):
  `system.attestation({ nonce })` (`AttestationOptions`) binds `genuine` to a
  32- to 64-byte challenge sent in the path as unpadded base64url and refuses
  a reply bound to another nonce or without its four segments;
  `system.attestationToken({ nonce, aud, kid?, includeMetadata?, pop? })`
  returns the device-signed compact JWS verbatim with its header and payload
  decoded (binary claims as bytes) and the signature bytes
  (`AttestationToken`), verifying nothing. Without `kid` it takes any valid
  token (none on a device that is not initialised); with `kid` it needs a
  `keymgmt:use:<kid>` token in the case given and HTTPS — on an `http:`
  client it raises `HemTlsRequiredError` before any request. The proof of
  possession (`AttestationPopArgs`: `{}` for a signature, `verifierEphPub`,
  `ciphertext` or `enc`) and every other parameter rule are checked before
  sending; an empty proof value is refused. New constants
  `MIN_ATTESTATION_NONCE_BYTES`, `MAX_ATTESTATION_NONCE_BYTES`,
  `MAX_ATTESTATION_AUD_LENGTH`, `MAX_ATTESTATION_EPH_PUB_BYTES`,
  `ATTESTATION_KEM_CIPHERTEXT_BYTES`, `ATTESTATION_HPKE_ENC_BYTES`. The
  parameter type of `system.attestation` widens from `CallOptions` to
  `AttestationOptions` (listed in `docs/MIGRATION-1.0.md`; every 0.2.1 call
  still compiles).
- **Added — the key-storage reclaim** (OAS 524-529, 3946-4120,
  11169-11216): `system.defragCheck()` returns the dry-run report
  (`DefragReport`: live keys, holes, invalid records, duplicates, broken
  ranges, `reserved`, and whether and how much a reclaim would free); a
  missing field of the eleven raises `HemProtocolError`.
  `system.defragStart()` is the dedicated call that requests the reclaim
  (`DefragStartResult`): 202 resolves `started: true`, the device restarts
  and reclaims at boot, and every cached token is dropped; 200 resolves
  `started: false` (nothing to reclaim) and keeps the tokens; a dropped
  connection after sending resolves as a restart with `acknowledged:
  false`. A 409 carrying the report (records fail their check) raises the
  new `HemDefragRefusedError` (extends `HemDeviceStateError`, code
  `DEVICE_STATE`) with the parsed `report`; a 503 of either call (not
  enough free RAM now) raises `HemRemoteLockError` with a message naming
  both readings — retry later. Live: the check on both policy legs, and
  on the disposable module a reclaim after keys were created and deleted,
  the restart, a login through the clock recovery and a key from before
  still usable.
- **Changed — restarting calls and a dropped login**: `system.reboot`,
  `system.shutdown`, `system.wipe`, `system.installFirmware`,
  `system.rebootIntoUsbMode`, `system.defragStart` and the other restarting
  calls count a dropped connection as a restart only when their own request
  went out; a drop of the login before it raises `HemUnreachableError` and
  keeps the cached tokens (listed in `docs/MIGRATION-1.0.md`).
- **Changed — upgrade family, reboot and shutdown on 1.3.1** (OAS
  3082-3668, 3858-3945): `system.installFirmware` raises
  `HemDeviceStateError` (409) for every refusal, the 1.2.2 406 is gone; USB
  mode has no 406 and exists on every build; the checks document 409 (disk
  format), 500 (task not created, call again), "no downgrade" and the
  sticky firmware 406; the dashboard check documents the three pinned
  publishers and discards a leftover result on its first request (a 200 or
  406 before any 201 or 202, OAS 3312-3320, 3609-3610); activation
  documents its 500. Uploads without their own
  `timeoutMs` get the client's limit plus the device's body deadline, the
  new `uploadDeadlineMs(bytes)`; an empty dashboard archive is refused, 16
  MiB is sent. Each call names the scopes the device also accepts (listed
  in `docs/MIGRATION-1.0.md`). Live, unattended on the disposable module:
  firmware upload of the largest image, check, install, restart with
  `fwUpgrade` and a login through the clock recovery; dashboard upload,
  failed check and refused activation; USB mode as a new boot.
- **Added — request IDs** (OAS 111, 197, 331): every call takes an
  optional `requestId` in its call options, 1 to 64 characters of
  `[A-Za-z0-9._-]`, sent as `X-Request-ID` on the call's own device
  requests (the approval calls' `ext/request` and `ext/token` included)
  and on the repeat after a re-login — never on a login, which concurrent
  calls share, or to a cloud relay. Any other value raises `HemValidationError` before anything
  is sent (also on `auth.login`, which sends none). The device's echo is
  not returned.
- **Transport on firmware 1.3.1** (OAS 45-52, 168-202, 298-319, 418-428):
  the Node.js default stays the library's `node:https` transport with one
  connection per request (each request says `Connection: close`), kept
  by decision although 1.3.1 matches header names case-insensitively and
  honours keep-alive; its documentation gives the 1.3.1 reasons. A device
  request carries only `Content-Type`, `Authorization`,
  `Content-Disposition` (uploads) and `X-Request-ID`. The README's browser
  section describes the 1.3.1 CORS rules (match rules, the 412 a browser
  cannot read and sees as `HemUnreachableError`, Private Network Access on
  a PPA, no credentials, the 2 s idle close) and the TLS section the
  TLS 1.3 facts; an expired certificate under a trusted issuer is
  unit-tested (`HemUnreachableError`, cause `CERT_HAS_EXPIRED`). No
  surface change beyond `CallOptions.requestId`.
- **Tests — a simulated authenticator** (`tests/support/sim-authenticator.ts`,
  Web Crypto only): its own X25519 keys per run, the pairing reply and the
  check of the device's confirmation code, opening the `authreq` and sealing
  the `authreply` with the request's `ctx`, and a reject path; it plugs in
  as the library's pairing and approval relays. Unit tests cover its
  scheme-A sealing with tamper cases, its JWTs read with the library codec,
  the whole cycle against an in-memory 1.3.1 device, and an `authreq`
  captured from the virtual HEM decrypted offline. Live, unattended:
  pairing, the pairing record (`EXTAID` description, `EHEMTEST` label), the
  same app key again (409), a mobile-mode login with a `ctx`, a two-value
  set, the `ctx` binding, a rejected approval, the record deleted afterwards
  — with no broker traffic.
- **Tests:** the 0.2.1 surface is kept as
  `tests/surface/public-api-0.2.1.txt`; a unit test fails for every removed
  or changed 0.2.1 entry that the migration notes do not name. The surface
  snapshot is the working snapshot of 1.0.0 until the freeze at the M4A
  gate.
- **Tests — live runs on a local virtual HEM** (no library change):
  `npm run live:local` starts a fresh hem-playground module on loopback
  (`scripts/playground.sh`, pinned in `scripts/hem-playground.pin`),
  initialises it through `auth.provision` (`scripts/playground-init.mjs`:
  check-in, provisioning with the leg's policy, format wait, policy read
  back), runs the integration suite and the new disposable suite
  (`npm run test:disposable`: wipe and re-initialisation, master role,
  reboot with clock recovery, shutdown) on both policy legs, checks the
  logs for the passphrases and tears the module down. The live projects
  refuse a hosted playground module and any firmware other than 1.3.x
  before anything else; disruptive tests run only behind
  `EHEM_TEST_DISPOSABLE=1` on a loopback module. Differences between the
  virtual HEM and the reference are logged in
  `docs/FW-1.3.1-DIFFERENCES.md`; `tests/README.md` documents the rules.
- **CI — live job on a virtual HEM** (no library change):
  `.github/workflows/live.yml` runs the integration and disposable suites on
  `workflow_dispatch` and `v*` tag pushes only (`ci.yml` stays unit-only),
  on `ubuntu-24.04` for both policy legs (`none`, `all`), each against a
  fresh hem-playground module at the commit of `scripts/hem-playground.pin`,
  published on the runner's `127.0.0.1` only and initialised by the init
  helper with passphrases generated in the job; no repository secret,
  `contents: read`, a fixed-string leak check of the logs before they are
  uploaded (7 days), the commit, image digests and timings in the job
  summary, the module removed in an `always()` step. `npm run live:replay`
  replays the committed job step by step on a development machine.
  `scripts/playground.sh` gains `EHEM_PLAYGROUND_LOOPBACK=127.0.0.1`, a data
  key in the generated `.env` and a `digests` command; the port check also
  refuses `network_mode: host`.
- **Documentation for 1.0.0** (no library change): `docs/COVERAGE.md` has
  no pending row — each of the 73 bound operations names its public calls
  and each call's milestone as its documentation states it, the calls that
  cover several operations are listed with all of them (`keys.listAll` now
  named for its pages, `system.checkin` for the two check-in steps), and
  the firmware's lack of a private-key export is noted (OAS 437).
  `docs/MIGRATION-1.0.md` describes 1.0.0 as built, without done or
  planned markers, and gives the upgrade path from firmware 1.2.2 (wipe
  over plain HTTP, provision, TLS recovery; 1.2.x-derived keys and
  agreed-key ciphertexts do not come back). The README states the 1.0.0
  status, the 1.3.1 meaning of 404, 406, 409 and 503 with every error
  class, the PPA and EPA builds, the append-only key storage and its
  reclaim, HSTS and the plain-HTTP wipe after the upgrade, and the local
  virtual-HEM run. `KNOWN-ISSUES.md` has the firmware 1.3.1 behaviours
  callers trip over: the ML-DSA lock against the 30 s default timeout,
  ML-KEM and X-Wing implicit rejection, the append-only store, the 2 s idle
  close, the login delays. ARCHITECTURE.md marks the 1.2.2 quirks 1.3.1
  retired as history. Tests check that each operation added for firmware
  1.3.1 states M4 and each 0.2.1 operation keeps its milestone, and that
  ARCHITECTURE.md §6 lists every bound operation's scope.

### Fixes from the physical run (milestone M4B)

- **Tests — `storage:disk2` on a DEBUG build** (no library change): the
  integration case for the raw logins the client refuses now expects a
  token for `storage:disk2` when the device's firmware string carries
  `-DEBUG`, as the contract says for an R&D build (OAS 35, 287), and the
  400 on every other build. The physical unit runs such a build; it was
  the one failure of its integration run (difference-log row D-32).
- **Changed — the key-type reading in the messages of `crypto.kdf`,
  `crypto.hmac` and `crypto.hmacVerify`** (and of `crypto.otpGenerate` /
  `crypto.otpVerify`): a device error of the call's own route now says what
  the contract gives that status for, instead of a bare status — the `kdf`
  400 names a key that is not an HMAC `SHA2-256` / `SHA2-384` / `SHA2-512`
  key (OAS 6822-6829); the `hmac` 406 names the stored-key readings without
  `peer` and the agreed-key readings with it (OAS 5405-5410); the stored-key
  `hmacVerify` 404 names an unknown key, a repository that is not ready and
  a symmetric key that is not an HMAC key (OAS 5542-5546); the OTP 400 names
  a key that is not `SHA1` (OAS 5682-5690). The class, status, operation and
  body are unchanged, the old message stays as the prefix, and a login's
  error keeps its own message. Reported by the first consumer.
- **Added — `package.json` as a subpath export**: the `exports` map gains
  `"./package.json"` beside `"."` (unchanged), so a consumer reads the
  installed package's version with
  `import pkg from '@kajtomato/encedo-hem-sdk/package.json' with { type: 'json' }`;
  before, Node refused the subpath with `ERR_PACKAGE_PATH_NOT_EXPORTED`.
  `HEM_API_VERSION` is unchanged and is the version of the device API
  contract (`'1.3.1'`, `info.version`, OAS 11), not of the package; its
  TSDoc and the README section "Checking compatibility with the device
  firmware" now say so. No public-surface change. Reported by the first
  consumer.
- **Docs — the `ctx` approval option** (`MobileApprovalOptions.ctx`,
  `ApprovalDetails.ctx`; TSDoc only): on the physical unit the Encedo app's
  replies to requests that carry `ctx` were refused with 401 (difference-log
  row D-33), so the TSDoc and docs/MIGRATION-1.0.md now say to leave it
  unset for the Encedo app, instead of "not yet confirmed on a real phone".

### Milestone M3, the full specification

Every operation of the 1.2.2 reference was bound, implemented and
unit-tested in M3A; its hardware verification (M3B) was cancelled on
2026-11-29 in favour of M4.

#### Operations

- **Provisioning:** `auth.initChallenge`, `auth.provision` (one shot: both
  passphrases derived as for login, the master key signs the provisioning
  JWT, the issued `system:config` token is cached).
- **Administration:** `system.updateConfig` (general settings only; any
  other field is refused), `system.generateCsr`, `system.importTls`
  (certificate alone or full bundle; works over plain HTTP and on a
  factory-fresh device), `system.recoverTls` (TLS material from the Encedo
  provisioning cloud through a replaceable `tlsRecoveryRelay`, written to
  the device unchanged; added after the M3A gate, user decision
  2026-11-03), `auth.changePassphrase` (user-key rotation, the
  proof computed as Encedo Manager does; the client then logs in with the
  new key), `system.wipe` (a call of its own; the client is logged out
  afterwards), `system.selftest`, `system.attestation`,
  `system.writeAttestationCertificate`.
- **Power control:** `system.reboot`, `system.shutdown`,
  `system.rebootIntoUsbMode`; `system.installFirmware`. A connection that
  drops after the request went out resolves with `{ acknowledged: false }`;
  every cached token is dropped afterwards. `HemUnreachableError.requestSent`
  reports whether the request was sent (the Node.js transport knows).
- **Upgrades:** `system.uploadFirmware`, `system.uploadDashboard` (bytes, a
  `Blob` or a stream, read to the end before sending; 3 MiB and 16 MiB
  limits and the file names checked first), `system.checkFirmware`,
  `system.checkDashboard` (start-and-poll with `intervalMs` and
  `totalTimeoutMs`), `system.activateDashboard`.
- **Storage:** `client.storage` with `lock(slot)` and `unlock(slot, mode)`;
  slot and mode select the token scope.
- **Pairing:** `auth.pairingRequest`, `auth.pairingReply`,
  `auth.identityProof`; `auth.beginPairing`, `auth.waitForPairing`,
  `auth.pair` through a replaceable `pairingRelay` (default: the Encedo
  broker, `EncedoPairingRelay`), handing over the QR payload the Encedo
  app expects.
- **Factory-fresh devices:** the operations the reference marks as
  unauthenticated on an uninitialised device are sent without a token when
  the device reports itself so.

#### Other

- **Release workflow:** the GitHub Release is published by the workflow
  itself, with the annotated tag's message as its text and an install block
  with the tarball integrity; a lightweight tag fails the run before
  anything is staged (user decision 2026-11-03, as the Encedo HEM C SDK
  releases). The 0.2.1 pages were drafted from this file and published by
  hand.

## 0.2.1 — 2026-11-03

Milestone M2, daily usage and audit logs: implemented and unit-tested in
M2A and verified against a development Encedo HEM (firmware 1.2.2-DIAG) in
M2B. The public surface of 0.1.0 is unchanged; 159 entries are added.

Version 0.2.0 was tagged on 2026-10-28 but never published: npm refused the
first run of the release workflow, and tags are never moved, so the number
is skipped; 0.2.1 has the same content. Release candidates (`0.2.1-rc.1`)
are staged under the npm dist-tag `rc` and have no entry of their own.

### Operations

- **Keys:** `keys.update` (label and description, both stated; an empty
  description clears it), `keys.import` (an external public key; returns
  its key id), `keys.derive` (ECDH + HKDF on the device from a stored key
  and a peer, `peer: { extKid } | { pubkey }`; returns the new key id).
  `keys.create`, `keys.import` and `keys.derive` send `mode: ECDH` for a
  `SECP*` type unless a mode is given (the device gives such a key no
  usage otherwise); the optional field itself is unchanged.
- **Signatures and MACs:** `crypto.sign` and `crypto.verify` (ECDSA with
  SHA-256/384/512, Ed25519, Ed25519ph, Ed25519ctx, Ed448, Ed448ph),
  `crypto.hmacVerify`. Verify operations return `true` or `false`; `false`
  also covers a missing or unsuitable key.
- **AES:** `crypto.encrypt` and `crypto.decrypt` in ECB, CBC and GCM mode
  with AES-128/192/256; the device generates the IV and returns it with the
  GCM tag.
- **Key exchange:** `crypto.ecdh` (raw secret, reported as 32 bytes, or its
  digest), `crypto.mlkemEncaps` and `crypto.mlkemDecaps` (ML-KEM-512/768/
  1024; decapsulation hides the firmware's unreliable `alg` field),
  `crypto.mldsaSign` and `crypto.mldsaVerify` (ML-DSA-44/65/87; a failed
  verification arrives as a raw status code and is reported as `false`).
- **Agreed-key mode:** HMAC, HMAC verify, encrypt, decrypt, wrap and unwrap
  accept a `peer` (and, for the cipher and wrap operations, a `ctx` of up to
  64 bytes); the device derives the working key by ECDH and HKDF-SHA256.
- **System:** `system.config()` — the device configuration and identity keys
  (read-only; scope `system:config`).
- **Audit log:** `logger.key()`, `logger.list({ offset })`,
  `logger.download(id)` (the file byte for byte, with a `text()` view;
  scope `logger:get`). Listing and download need mass-storage hardware and
  raise `HemUnsupportedError` where the device answers 404.
- **Constants and types:** `IMPORTABLE_KEY_TYPES`, `DERIVABLE_KEY_TYPES`,
  `SIGNATURE_ALGORITHMS`, `CIPHER_ALGORITHMS`, `HASH_ALGORITHMS`,
  `MLKEM_CIPHERTEXT_BYTES`, `MLDSA_SIGNATURE_BYTES`, the size limits, and
  the parameter and result types of every new call.
- **Release workflow:** a pushed tag `v*` is staged on npm from GitHub
  Actions through trusted publishing and goes live when a maintainer
  approves it; a draft GitHub Release is cut from this file.

### Findings from the device that callers must know

- **`SECP*` keys need a usage mode.** A `SECP*` key created without `mode`
  has no usage at all: it can neither sign nor run ECDH (406), and an
  imported `SECP*` public key without a mode cannot be an ECDH peer. The
  library therefore sends `mode: ECDH` for `SECP*` types unless you pass
  one; a signing key needs `ExDSA` or `ECDH,ExDSA`. A raw `SECP*` peer
  must be in compressed X9.63 form.
- **Derive cannot produce a `SECP*` key** on firmware 1.2.2: every such
  target is refused with 406, whatever the mode; `CURVE25519`, `ED25519`,
  AES and HMAC targets derive. Deriving the same source and peer material
  into the same type again is a 406 duplicate, however the peer is given.
  A target type the derive does not support but the firmware knows (for
  example `MLKEM768`) is answered with the source key id and no key; the
  library raises `HemProtocolError` for such a reply.
- **ECDH secrets are 32 bytes** for every curve: the raw output is
  truncated for P-384 and Curve448. Ask for a digest (`alg`) if you need
  the full-width agreement.
- **AES:** the device generates the IV (16 bytes for CBC and GCM) and the
  16-byte GCM tag; CBC output is padded to the block. A wrong tag, other
  AAD, or an algorithm that does not match the key size is a 406.
- **ML-DSA verify** of a bad signature is reported by the firmware with a
  raw code in the HTTP status line (795 observed); on Node the library
  turns it into `false`. Browsers are not yet probed for this case.
  ML-KEM decapsulation echoes the token scope in its `alg` field; the
  library does not expose it.
- **Key generation times:** ML-KEM-768 took 2.5 s and ML-DSA-65 0.3 s,
  inside the default 30 s limit.
- **Audit log:** the file of the current boot is locked (406) until the
  next boot; earlier files download as CRLF text with a `#` banner. The
  logger nonce is time-based (identical within a second).
- **Stability:** the device stopped answering once during a full
  integration run (a P-256 signing) and needed a power cycle; the rerun
  passed. Keep one request in flight and use `minIntervalMs`.

## 0.1.0 — 2026-10-20

First release: milestone M1, implemented in M1A and verified against a
development Encedo HEM (firmware 1.2.2-DIAG) in M1B.

### Operations

- **Session:** `auth.login(scope)` (reports `{ scope, role, expiresAt }`,
  never the token), `auth.role`, `auth.logout()`; passphrase login happens
  implicitly at the first operation that needs a token, one cached token per
  scope, renewed before expiry, repeated once after a 401, with automatic
  clock recovery through check-in.
- **Mobile approval:** `auth.requestApproval`, `auth.redeemApproval`,
  `auth.beginApproval`, `auth.pollApproval`, `auth.waitForApproval`,
  `auth.approve`, the `mobileApproval` client option (every token obtained
  from the paired phone) and the `approvalRelay` option with a default relay
  for the Encedo notification broker.
- **System:** `system.status`, `system.version`, `system.health`,
  `system.getCheckin`, `system.postCheckin`, `system.checkin` (with a default
  relay for the Encedo check-in backend and the `checkinRelay` option).
- **Keys:** `keys.create`, `keys.get`, `keys.list`, `keys.listAll`,
  `keys.search`, `keys.findByDescription`, `keys.delete`.
- **Crypto:** `crypto.hmac`, `crypto.wrap`, `crypto.unwrap`.
- **Transport:** `createNodeFetch` for Node.js (the default there), with
  custom TLS trust; typed errors (`HemError` and its subclasses);
  `HEM_API_VERSION`.

### Findings from the device that callers must know

- Node's built-in `fetch` cannot talk to the device: the firmware matches
  header names case-sensitively and rejects the lowercase `content-length`
  undici writes. On Node the library uses its own `node:https` transport.
- The device closes the connection after every response although it
  advertises keep-alive; the Node transport opens one connection per request.
- Passphrase tokens are issued for exactly the requested lifetime (8 hours
  by default; 7 days was accepted). Tokens approved on the phone lived 1 hour.
- The device clock runs about 8 % fast and is cleared by any restart. The
  library recovers by itself with one check-in, which needs outbound HTTPS to
  `api.encedo.com`. The approval broker refuses a request whose device
  timestamp is ahead of its clock; the library then checks in and resubmits,
  which is invisible on the phone.
- The Encedo app shows a push for a scope it does not know (for example
  `keymgmt:search`) with nothing to reject, so such a wait always times out;
  ask for `keymgmt:list` or `keymgmt:use:<kid>`.
- Key search compares the stored bytes, not their base64 text; a search
  without a match reports `total` equal to the repository size.
- Two parallel connections were served; keep concurrency low and use
  `minIntervalMs` if the device stalls under load.
- In a browser, the page's origin must be on the device's allow-list, and
  Chromium needs the Local Network Access permission for a device on the
  local network.
