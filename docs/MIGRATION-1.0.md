# Migrating from 0.2.1 to 1.0.0

Release 1.0.0 of `@kajtomato/encedo-hem-sdk` targets the HEM REST API of
**firmware 1.3.1** and supports firmware 1.3.x only. 0.2.1 stays the last
release for firmware 1.2.2. Firmware 1.3.1 removed fields, changed encodings
and changed status codes that 0.2.1 exposes, so 1.0.0 is the one release that
may remove or change parts of the 0.2.1 public API (user decision
2026-11-29). After 1.0.0 the public surface is frozen again: within 1.x
entries are only added.

This document lists every removal, incompatible change and changed outcome
between 0.2.1 and 1.0.0, each with what a 0.2.1 caller has to change. The
contract is the vendored OpenAPI description `ref/api/hem-api-1.3.1.yaml`,
cited as `OAS <line>`.

<!-- implements: REQ-API-016 -->

How this list is kept: `tests/surface/public-api-0.2.1.txt` is the public
surface of 0.2.1. A unit test compares it with the surface of the current
build and fails for every removed or changed entry that this document does
not name in backticks (for example `DeviceConfig.devid`). Changed outcomes
under an unchanged signature are not visible in the surface and are listed
by hand. The calls of milestone M3 (provisioning, configuration write,
pairing, attestation, upgrades, power control, storage) were built after
0.2.1 and never released; where an item says how they behaved "in the
unreleased M3 code", it matters only to a caller who used the `development`
branch.

## Firmware and device

### Firmware 1.3.x only; `HEM_API_VERSION` is `'1.3.1'`

`HEM_API_VERSION` changes from `'1.2.2'` to `'1.3.1'`
(`info.version`, OAS 11). The library is written against firmware 1.3.1 and
is not tested against 1.2.2 any more.

*What to change:* keep 0.2.1 for devices that stay on firmware 1.2.2. A
compatibility check that compares `HEM_API_VERSION` with `system.version()`
works unchanged; the new `system.checkFirmwareSupport()` does it for you:
it raises `HemUnsupportedError` for a firmware older than 1.3.0. Call it once before a session's real work: on firmware 1.2.2 the
1.0.0 `system.status()` and `system.config()` fail with `HemProtocolError`
(items below).

### A device upgraded from 1.2.2 must be wiped and initialised again

A device behaviour; nothing in the library changes. Firmware 1.3.1 cannot
read a key storage written by an earlier firmware: after the upgrade the
stored keys, the TLS key and certificate included, are unreadable, so HTTPS
does not start (OAS 452-463). There is no migration. The upgrade path:

1. Before the upgrade, on firmware 1.2.2 with 0.2.1: decrypt or unwrap
   whatever you still need in the clear. Nothing made with a device key
   comes back.
2. Upgrade the firmware to 1.3.x.
3. Wipe the device over plain HTTP: `auth/token` and
   `POST /api/system/config` work without TLS (OAS 452-463), so
   `system.wipe()` on a client with an `http:` URL does it; since 1.3.1 the
   wipe also works in a self-test failure state (OAS 452-463). If the 1.2.2
   device had HSTS on (factory default off, OAS 330), a browser that saw the header
   for that host name turns `http://` requests to it into `https://` until
   the header's `max-age` runs out, so run the wipe from Node.js (which
   keeps no HSTS state) or address the device by its IP address.
4. Initialise it again: `system.checkin()` (provisioning needs a set clock,
   OAS 863), then `auth.provision` with the user and master passphrases and
   the device policy, which is set once (OAS 437).
5. Restore TLS: on a PPA `system.recoverTls()` fetches a bundle from the
   Encedo provisioning cloud and installs it, or `system.importTls()`
   writes your own; a reboot brings HTTPS back. An EPA that is not
   initialised gets its TLS key through `system.bootstrapEpa()`.
6. Create, import or derive the keys again; new keys get new key ids.

What does not come back, even with the same inputs:

- keys derived by `keys.derive` under 1.2.x: 1.3.x derives with
  HKDF-SHA512 and another input length, so the same parent and peer give
  another key (OAS 5155-5162; item "Key derive" below);
- ciphertexts and wrapped keys made in the ECDH-agreed key mode of encrypt
  and wrap under 1.2.2 or 1.3.0: the derivation changed (OAS 497-501;
  item "Agreed-key derivation input" below);
- ECB ciphertexts: ECB is gone (OAS 11708-11709).

*What to change:* plan the upgrade as a re-initialisation; keys derived or
data encrypted under 1.2.2 are not recoverable through the device.

## Removed or changed exports

### `DeviceConfig.devid` removed

Firmware 1.3.x no longer sends `devid` in `GET /api/system/config`
(OAS 437, 2062-2063; the required list is OAS 10325). 0.2.1 requires the
field and therefore fails with `HemProtocolError` on every 1.3.x device. In
1.0.0 `system.config()` no longer reads it and `DeviceConfig` has no
`devid` member.

In its place 1.0.0 reads the device policy, required since firmware 1.3.0
(OAS 10325, 10373-10377), as `DeviceConfig.policy`: a reply without `policy` — every firmware 1.2.2 reply —
raises `HemProtocolError`.

*What to change:* identify the device by `DeviceConfig.instanceid` (present
on an initialised device), or by the identity keys `eid` / `eidSign`.

### `CheckinResult.status` is typed `CheckinStatus`

`CheckinResult.status` changes from `string` to
`CheckinStatus | (string & {})`: the seven values of the reference
(`CHECKIN_STATUSES`: `OK`, `L`, `W`, `R`, `B`, `U`, `???`, OAS 10295-10303)
plus any other string, so the value is what the device sent, as before.

*What to change:* nothing; a `switch` over `status` now gets the seven
values offered by the editor.

### ECB cipher algorithms removed

Firmware 1.3.1 is built without ECB
(`AES*-ECB` → 400, OAS 11708-11709) and adds ChaCha20-Poly1305 (OAS 439-441,
11694-11709). `CIPHER_ALGORITHMS` (and so `CipherAlgorithm`) is now the seven
algorithms of the contract, in its order: `AES128-CBC`, `AES192-CBC`,
`AES256-CBC`, `AES128-GCM`, `AES192-GCM`, `AES256-GCM`, `CHACHA20-POLY1305`.
The `AES128-ECB`, `AES192-ECB` and `AES256-ECB` entries are gone and are
refused with `HemValidationError` (parameter `alg`) before any request.
`CipherMode` is `'CBC' | 'GCM' | 'CHACHA20-POLY1305'`: `'ECB'` leaves it,
the ChaCha20-Poly1305 mode joins it. ChaCha20-Poly1305 needs a stored
`AES256` key (or the agreed-key mode) and works like GCM: a 12-byte nonce in
`EncryptResult.iv`, a 16-byte tag, optional AAD. Code that indexes
`CIPHER_ALGORITHMS` by position sees other entries; a `switch` over
`CipherAlgorithm` or `CipherMode` checked for exhaustiveness needs the new
case and loses the ECB ones.

*What to change:* use `AES*-CBC`, `AES*-GCM` or `CHACHA20-POLY1305`. Data
encrypted with ECB under 0.2.1 cannot be decrypted by the device any more;
decrypt it on firmware 1.2.2 before the upgrade.

### Encrypt and decrypt: 12-byte GCM IV, AAD up to 256 bytes, ciphertexts up to 2064 bytes

Firmware 1.3.1 returns a 12-byte GCM IV
(SP 800-38D) instead of 16 bytes, and decrypt takes 12, or 16 for a
ciphertext made by firmware before 1.3.x (OAS 5993-5999, 12073-12078,
12108-12115). 0.2.1 refused the 12-byte IV and so could not decrypt what
1.3.1 encrypts. The 1.0.0 rules:

- `EncryptResult.iv` is required (`Uint8Array`, was optional for ECB): 16
  bytes for CBC, 12 for GCM, 12 for ChaCha20-Poly1305. A reply whose IV is
  not that length, or whose tag is missing or not 16 bytes for GCM and
  ChaCha20-Poly1305, raises `HemProtocolError`; a tag in a CBC reply is not
  returned.
- `DecryptParams.iv` is required (`Uint8Array`, was optional for ECB) and
  checked per mode: CBC 16, GCM 12 or 16, ChaCha20-Poly1305 12 bytes; the
  tag is required for GCM and ChaCha20-Poly1305 and refused with CBC.
- `aad` is 1 to `MAX_AAD_BYTES` (256, new) bytes, for GCM and
  ChaCha20-Poly1305 (was GCM only, no upper bound of the library); with CBC
  it is still refused (OAS 12045-12052).
- The decrypt ciphertext is at most 2064 bytes (2048 plus one block), for
  CBC a multiple of 16; 0.2.1 had no bound and no CBC check (OAS
  12098-12105). The decrypted plaintext and the unwrapped key are secret
  replies: an error of either never carries the reply body.
- With a stored key, the key size must be the key size of `alg`
  (ChaCha20-Poly1305: `AES256`); otherwise 400, `HemBadRequestError`
  (OAS 497-499, 6000-6004). Under 0.2.1 on firmware 1.2.2 a larger key
  served a smaller `alg` and a smaller one gave 406. An unknown key is 404,
  `HemNotFoundError`.

*What to change:* pass `encrypted.iv` (and `encrypted.tag`) to decrypt as
before; keep IVs of stored GCM ciphertexts whatever their length. Encrypt
with the key size of the stored key, and catch `HemBadRequestError` where
you caught `HemOperationFailedError` for a key of the wrong size.

### Wrap and unwrap: the KEK size of `alg`, unwrap input 24 to 2064 bytes

With a stored key, the key must have the KEK size
of `alg`, which defaults to `AES256`: an `AES128` or `AES192` key needs `alg`
sent, otherwise 400, `HemBadRequestError` (OAS 497-499, 6306-6309,
11718-11722); 1.2.2 used the first bytes of a larger key. `crypto.unwrap`
refuses wrapped data shorter than 24 bytes (the device answers 406) or
longer than 2064 bytes before sending (OAS 12212-12219); 0.2.1 checked only
the multiple of 8. An unknown key is 404, `HemNotFoundError`.

*What to change:* pass `alg: 'AES128'` or `alg: 'AES192'` with a smaller
stored KEK, for wrap and unwrap alike.

### Agreed-key derivation input: `hkdfCtx` and `hkdfSalt` instead of `ctx`

In the ECDH-agreed key mode of encrypt, decrypt,
wrap and unwrap, firmware 1.3.1 derives the working key with HKDF-SHA512:
the ECDH secret as input key material, `hkdf_salt` as salt (none when
absent), and as info `encedo-encrypt:v1:<alg in lower case>:` or
`encedo-wrap:v1:aes<bits>:` followed by `hkdf_ctx`, of the key size of
`alg` (OAS 6008-6009, 6313-6314, 11662-11679). Firmware 1.2.2 used
HKDF-SHA256 with the info `encedo-aes` or `encedo-kek` plus `ctx`. The
device ignores unknown JSON fields (OAS 85-86), so 0.2.1's `ctx` would be
dropped without an error on 1.3.1 and the key derived without the caller's
context. In 1.0.0:

- `AgreedKeyParams.ctx`, `EncryptParams.ctx`, `DecryptParams.ctx` and
  `WrapParams.ctx` are removed; `hkdfCtx` (sent as `hkdf_ctx`) and the new
  `hkdfSalt` (sent as `hkdf_salt`) take their place on `AgreedKeyParams`,
  `EncryptParams`, `DecryptParams` and `WrapParams`. Code that passes
  `ctx` stops compiling instead of deriving another key, and a `ctx`
  property that reaches the library at run time (plain JavaScript, a
  widened type) is refused with `HemValidationError` (parameter `ctx`).
- `MAX_HKDF_CONTEXT_BYTES` is 128 (was 64); `MAX_HKDF_SALT_BYTES` (128) is
  new. Both inputs are 1 to 128 bytes (OAS 11662-11679); an empty one is
  refused.
- An `hkdfCtx` that starts with the ASCII bytes `encedo-` is refused before
  sending: the device reserves the prefix and answers 400 (OAS 385-387).
- As in 0.2.1, the HKDF inputs are refused without a `peer` (the device
  validates and ignores them with a stored key) and on HMAC, which keys
  with the raw ECDH secret: the `HmacParams.ctx` and `HmacVerifyParams.ctx`
  placeholders become `hkdfCtx` and `hkdfSalt`, typed `undefined`.
- Material encrypted or wrapped in this mode by firmware 1.2.2 or 1.3.0
  does not decrypt or unwrap on 1.3.1 (OAS 497-501): the derivation changed.

*What to change:* rename `ctx` to `hkdfCtx` (and pass a salt as `hkdfSalt`
where wanted); give the inverse operation the same pair, context and
salt. A context beginning with `encedo-` needs another prefix. Re-encrypt
or re-wrap agreed-key material on firmware 1.2.2 under a stored key before
the upgrade, if it must survive.

### Scopes follow the 1.3.1 grammar and may be sets

Firmware 1.3.1 validates every requested scope
and refuses anything outside a fixed grammar with 400 — after consuming the
login nonce and counting a failed login device-wide (OAS 263-288, 734-739,
812-817, 9199-9226) — and matches the required scope exactly (no prefix
match, OAS 244-251). It also lets one token carry a set of up to 8 values
(OAS 228, 265-268). In 1.0.0:

- `AuthApi.login`, `AuthApi.beginApproval`, `AuthApi.approve`,
  `ApprovalRequestParams.scope` and `RedeemApprovalParams.scope` take a
  `Scope`: one value as a string, or an array of 1 to 8 distinct values
  with at most one `storage:*` value. A set is obtained with one login (or
  one approval) and its token serves every operation that needs any of its
  values; `auth.login([...])` is the way to prefetch.
- Every scope — given by the caller or chosen by the library — is checked
  before any request: the fourteen fixed names, `keymgmt:use:<32 hex>` and
  `storage:disk0` / `storage:disk1` with optional `:ro` / `:rw`, at most 44
  characters, exact case. Anything else raises `HemValidationError`; 0.2.1
  accepted any text of 1 to 1023 characters (`storage:disk2` and the x509
  scopes included).
- `SessionInfo.scope` and `PendingApproval.scope` are the scope as it was
  asked for: a string for one value (as in 0.2.1), an array for a set. The
  new `SessionInfo.scopes` lists every value of the token that serves the
  request — more than were asked for when a cached token of a larger set
  covers them.
- A device 400 on the login proof or on `ext/request` raises
  `HemBadRequestError` whose message names the requested scope.

*What to change:* a caller that passed a single scope string changes
nothing, unless the string is outside the grammar (for example a
space-separated list — pass an array instead). Code that reads
`SessionInfo.scope` or `PendingApproval.scope` as a `string` narrows it
(`typeof scope === 'string'`) or reads `SessionInfo.scopes`.

### Key vocabulary: `KEY_TYPES`, `KEY_MODES` and `KEY_FLAGS` grow; `ImportKeyParams.mode` is `ImportKeyMode`

The readonly tuples follow firmware 1.3.1:

- `KEY_TYPES` (and so `KeyType`) gains `SHA1`, the 20-byte HOTP / TOTP
  seed that only the OTP operation uses (OAS 4757-4759, 11417-11420): 24
  names.
- `KEY_MODES` (and so `KeyMode`) gains `ECDH_RAW`, `ECDH_RAW,ExDSA` and
  `HPKE` (OAS 11485-11497): six literals, used by `CreateKeyParams.mode`
  and `DeriveKeyParams.mode`. `HPKE` is accepted only for the types of the
  new `HPKE_KEY_TYPES` and refused before sending for any other type (the
  device's 400, OAS 4759, 4846-4847).
- `KEY_FLAGS` (and so `KeyFlag`) gains `ECDH_RAW` and `HPKE`, in the
  device's order `ATT`, `PKEY`, `ECDH`, `ECDH_RAW`, `ExDSA`, `CERT`, `PQC`,
  `HPKE` (OAS 11264-11280); 0.2.1 put the two into `KeyTypeInfo.unknown`.
- `ImportKeyParams.mode` is typed with the new `ImportKeyMode`
  (`IMPORT_KEY_MODES`: `ECDH`, `ExDSA`, `ECDH,ExDSA`), since the import
  refuses the three new literals with 400 (OAS 11560-11567). It accepts
  the same three values as in 0.2.1; it no longer follows the grown
  `KeyMode`.

*What to change:* a `switch` over `KeyType`, `KeyMode` or `KeyFlag` that the
compiler checks for exhaustiveness needs the new cases; code that expected
`KEY_TYPES.length` 23 or `KEY_FLAGS.length` 6 sees 24 and 8. A value typed
`KeyMode` passed to `keys.import` needs narrowing to `ImportKeyMode`.

### Key derive: the peer is optional, `hkdfSalt`, `SHA1` and `SECP*` targets, a reproducible KDF

Firmware 1.3.1 redesigned `POST /api/keymgmt/derive`
(OAS 5132-5290, 11576-11640):

- `DeriveKeyParams.peer` is optional (`peer?: KeyPeer | undefined`). With a
  peer the input keying material is the ECDH secret of the parent and the
  peer, as before; left out, the parent must be an HMAC `SHA2-256`,
  `SHA2-384` or `SHA2-512` key and its secret is the input (a key
  hierarchy from one stored secret, OAS 5142-5153). Both peer forms are
  still refused before sending, and so are `peer: null` and `peer: {}`
  (leave `peer` out instead). A raw peer `pubkey` is at most 67 bytes (a
  compressed P-521 point), checked before sending.
- `DeriveKeyParams.hkdfSalt` (new, optional): 1 to 128 bytes, sent as
  `hkdf_salt`; an empty salt is refused before sending (OAS 11629-11636).
- `DERIVABLE_KEY_TYPES` (and so `DerivableKeyType`) gains `SHA1`: 18
  targets (OAS 11590-11596).
- The derivation is documented and reproducible: HKDF-SHA512 with salt =
  `hkdfSalt` and info = `encedo-derive:v1:<target type in lower case>`, the
  output as is (`SECP*` targets: reduced to a scalar), the key id the
  first 16 bytes of SHA-1 of the key (OAS 5155-5162, 4738-4740). Keys
  derived under 1.2.2 (HKDF-SHA256, another input length) are **not**
  reproduced: deriving again from the same parent and peer on 1.3.1 gives
  another key — and the 1.2.2 keys themselves do not survive the upgrade
  (see the wipe item above).
- Changed outcomes: `SECP*` targets derive (firmware 1.2.2 refused them
  with 406); deriving the same key twice is 409 `HemDeviceStateError`,
  whose message names a key already derived among the causes (0.2.1 saw
  406 `HemOperationFailedError`); a 406 now means an unknown or unsuitable
  parent or peer — for example an `HPKE`-only parent, another curve, or a
  peerless derive from a key that is not an HMAC `SHA2-*` key — or an HKDF
  or storage failure, and its message says so; an ML-KEM, ML-DSA or
  unknown target is refused before sending as before (the device's 400,
  OAS 5170, no longer the 1.2.2 echo of the source key id). A derived key
  never carries `ATT` (OAS 5138). A `SECP*` target still gets `mode: ECDH`
  unless `mode` is given.

*What to change:* nothing for a 0.2.1 call with a peer; catch
`HemDeviceStateError` instead of `HemOperationFailedError` for a duplicate
derive. Code that relied on `peer` being required in the type (for
example reading `params.peer.extKid`) narrows it. A `switch` over
`DerivableKeyType` needs a `SHA1` case. Keys derived under 1.2.2 cannot be
derived again; re-derive and re-distribute them after the upgrade.

### `KeysApi.listAll` takes `ListAllKeysOptions`

Firmware 1.3.1 lists keys with their public keys
(`GET /api/keymgmt/list/{offset}/{limit}/pubkey`, policy `pubkey_in_list`,
OAS 4331-4351). `keys.listAll(options?)` now takes `ListAllKeysOptions`,
which is `CallOptions` plus `withPubkey`; `keys.list` takes the same
`ListKeysParams.withPubkey`. The signature is wider only: every 0.2.1 call
(`listAll()`, `listAll({ signal, timeoutMs })`) compiles and behaves as
before. The other key-management additions of this step are new entries
only: `KeyEntry.pubkey` (present only when asked for and allowed by the
device policy), the search filters `SearchKeysParams.type`, `mode` and
`returnPubkey` (OAS 4427-4460), and the separate calls
`keys.createWithRecord` / `keys.deriveWithRecord` with `CreatedKey`
(OAS 4823-4838, 5225-5239) — `keys.create` and `keys.derive` still return
the key id string.

*What to change:* nothing. A wrapper that declares its own type for the
`listAll` argument as `CallOptions` keeps working; widen it to
`ListAllKeysOptions` to pass `withPubkey`.

### `CryptoApi.mlkemDecaps` returns `MlkemDecapsulation`

Firmware 1.2.2 put an unrelated string (the token
scope) into the `alg` field of the decapsulation reply, so 0.2.1 returned
only the secret, as a bare `Uint8Array`. Firmware 1.3.1 requires `alg` and
sets it to the key's parameter set (OAS 12486-12491). In 1.0.0
`crypto.mlkemDecaps` returns `{ alg, sharedSecret }` (the new
`MlkemDecapsulation`, the shape of `MlkemEncapsulation` without the
ciphertext), and the reply is checked: `alg` must be the parameter set of
the ciphertext's size (`MLKEM512` for 768 bytes, `MLKEM768` for 1088,
`MLKEM1024` for 1568) and the secret 32 bytes, otherwise `HemProtocolError`,
which never carries the secret. The new `crypto.xwingDecaps` returns the
same type.

*What to change:* read `.sharedSecret` of the result where you used the
result itself (`const { sharedSecret } = await hem.crypto.mlkemDecaps(…)`).

### `StorageApi.unlock` takes `UnlockOptions`

Firmware 1.3.1 serves the plain
`GET /api/storage/unlock` next to `/unlock/ro` and `/unlock/rw`; on it the
device takes the mode from the token scope (OAS 7866-7873).
`storage.unlock(slot, access, options?)` now takes `UnlockOptions`, which is
`CallOptions` plus `plainPath`: with `plainPath: true` the call sends the
plain path with the same scope as before (`storage:disk<N>` for `ro`,
`storage:disk<N>:rw` for `rw`). The signature is wider only, and without the
option the suffixed paths of 0.2.1 are sent.

*What to change:* nothing. A wrapper that declares the third argument as
`CallOptions` keeps working; widen it to `UnlockOptions` to pass
`plainPath`.

## Changed outcomes

### Key search: a 404 is an error, no match is the device's empty page

Firmware 1.3.1 answers a search that matches
nothing with 200 and an empty page; a 404 means only a route mismatch
(OAS 4529-4530). 0.2.1 turned a 404 of `keys.search` into an empty page
(for older firmware); 1.0.0 raises `HemNotFoundError` for it, also from
`keys.findByDescription`. The pattern is 1 to 128 bytes, the offset 0 to
65 535 (OAS 11426-11444); a pattern starting with `EXTAID` is sent (it finds
the pairing records). `KeyPage.total` of a search is the number of valid
records in the storage, not the number of matches (OAS 4450-4451).

*What to change:* treat an empty `keys` array as "no match"; do not catch a
404 for it. An offset above 65 535 raises `HemValidationError`.

### Key listing: the `invalid` counter, offsets capped, the walk advances by `listed`

The 1.3.1 envelope carries `invalid`, the records
that fail their flash CRC (OAS 11347-11354), read as `KeyPage.invalid` (0
when absent). In a listing such a record takes a page slot: `listed` is the
number of slots used (entries plus `invalid`), so `KeyPage.listed` can be
larger than `keys.length`, and the next page starts at `offset + listed`
(OAS 4149-4152, 11358-11361); `deleted` counts the holes of the whole
storage (OAS 11344-11346). `keys.listAll` and `keys.findByDescription` now
advance by `listed` and stop when a page uses no slot or the offset
reaches `total`; 0.2.1 advanced by the number of entries, which re-reads a
record after an unreadable one and stops early at a page of only
unreadable records. `keys.list` refuses an offset above 999 999 999
(OAS 9008-9021) with `HemValidationError`. The listing includes the
device's TLS key and certificate (`GENERIC_DER`) and the `EXTAID` records
of paired apps (OAS 4127-4132).

*What to change:* code that pages through `keys.list` itself advances by
`page.listed`, not by `page.keys.length`.

### `keys.get` returns the stored record

Firmware 1.3.1 returns the label, description and
creation time from `GET /api/keymgmt/get/{kid}` (OAS 4546-4566), and the
type in the flag form of the listing (`ATT,PKEY,ECDH,SECP256R1`, not the
bare name). `KeyDetails` gains `label` and `created`; `KeyDetails.der` is
only the certificate of a `CERT,GENERIC_DER` record, and the TLS private
key record (`PKEY,GENERIC_DER`) returns the compressed point of its EC key
as `pubkey` instead (OAS 4555-4559). An unknown key id is
`HemNotFoundError` (see above); a 406 is a storage read error.

*What to change:* read label and description from `keys.get` where you
listed or searched for them; code that compared `KeyDetails.type.raw` with
a bare name compares `type.algorithm` instead.

### Key import: exact key length, a duplicate is 409, a refused key is 400

Firmware 1.3.1 takes a public key only of the exact
length of its type (OAS 5021-5031), checks the point and answers a wrong
length, an uncompressed or invalid point and a weak X25519 key with 400
(OAS 5088-5099); importing a key that is already stored is 409
(OAS 5114-5118). 1.0.0 checks the length before sending
(`IMPORT_PUBKEY_BYTES`) and raises `HemValidationError`; the device's 400 is
`HemBadRequestError` and the 409 `HemDeviceStateError`, whose message names
a key already stored among the causes. 0.2.1 applied no length check and
re-messaged a 406 as "unknown type, wrong key length, a duplicate … or a
repository failure"; that re-message is gone (a 406 is now a flash write or
repository read failure). The modes `HPKE`, `ECDH_RAW` and
`ECDH_RAW,ExDSA` are refused before sending (see the vocabulary item).

*What to change:* catch `HemDeviceStateError` for a duplicate import and
`HemBadRequestError` for a key the device rejects; pass `SECP*` keys as
compressed points of the exact size.

### Reserved description prefix `EXTAID`

Firmware 1.3.1 reserves descriptions starting with
the six bytes `EXTAID` for paired authenticator apps and refuses them with
400 in create, import, derive and update (OAS 478-483, 4767-4768, 4915,
5038-5040, 5170-5172). 1.0.0 refuses such a `descr` of `keys.create`,
`keys.import`, `keys.derive` and `keys.update` before sending with
`HemValidationError` naming `descr`. `EXTAI`, or `EXTAID` later than the
first byte, is an ordinary description; a search pattern is not a
description and may start with `EXTAID`.

*What to change:* pick another description prefix for your own keys.

### `system.status()` requires `cc_mode`; `system.health()` checks the key storage

Firmware 1.3.x always sends `cc_mode` in
`GET /api/system/status` (required, OAS 10011, 10104-10108); 1.0.0 reads it
as `SystemStatus.ccMode` and raises `HemProtocolError` naming it when it is
missing, as for the other required fields — so `system.status()` fails on a
firmware 1.2.2 device, which does not send it. The new fault strings
`logger`, `defrag` and `keystore` are passed through, with the flags
`keyStorageLocked` (`defrag: "service"`) and `keyChainBroken`
(`keystore: "broken"`) (OAS 10094-10135).

`system.health()` derives its facts from that status. `healthy` is now also
`false` when the key storage is locked (`keyStorageUsable: false`,
OAS 10113-10121); a broken key chain (`keyChainBroken`) and an audit-logger
problem (`loggerOk: false`) are reported but leave `healthy` unchanged. A
503 (a remotely soft-bricked device, OAS 357) is reported as
`reachable: true`, `remoteLocked: true`, `healthy: false`, with the
`HemRemoteLockError` as `error`; 0.2.1 also reported it as reachable and
unhealthy, with a `HemDeviceError`. On firmware 1.2.2 the 1.0.0
`health()` reports `reachable: true`, `healthy: false` and the
`HemProtocolError` of the missing `cc_mode`.

*What to change:* nothing on firmware 1.3.x. A circuit breaker that wants
the old rule ignores `keyStorageUsable`; one that should also trip on lost
keys reads `keyChainBroken`.

### A check-in that reports the lock action `L` drops the cached tokens

On firmware 1.3.1 the check-in lock action
generates a new session key, so every token the device issued is dead
(OAS 216-221, 1914-1922). When `system.postCheckin` or `system.checkin`
returns `status: 'L'`, 1.0.0 drops every cached token before returning —
also when the device's trusted-backend option is off and nothing ran,
which the library cannot tell apart (OAS 10295-10303). The credential is
kept; the next keyed call logs in again (which a locked device refuses for
the user account until power-up).

*What to change:* nothing; a caller that held a token of its own from a
`SessionInfo` must not reuse it after an `L`.

### Token lifetime at most 12 hours; a token without `exp` is kept 5 minutes

Firmware 1.3.1 issues a token for at most 12 hours
and would cut a longer request silently (OAS 231, 484-489, 9474-9482);
0.2.1 accepted any `tokenLifetimeSeconds` (firmware 1.2.2 issued up to 7
days). `new HemClient({ tokenLifetimeSeconds })` now raises
`HemValidationError` above 43 200; the default stays 28 800 (8 hours). A
token whose `exp` cannot be read and for which no expiry was requested (a
mobile approval) was kept until the device refused it; it is now kept for
300 seconds, the device's own default for a token without `exp`
(OAS 231, 1455-1458).

*What to change:* configure at most 43 200 seconds.

### Mobile approval: `ctx` is bound into the request; redeem errors with the 1.3.1 causes

Firmware 1.3.x binds an approval request's `ctx`
into its nonce: the app's reply must carry exactly the same `ctx`, and a
reply with another `ctx`, none, or one the request did not have is refused
by `ext/token` with 401 — the reply's nonce is then not consumed, so the
right reply can still be redeemed (OAS 1318-1323, 1432-1438). On firmware
1.2.2 the `ctx` was only copied. A `ctx` set in `ApprovalDetails`,
`ApprovalRequestParams` or `MobileApprovalOptions` therefore works only
with an app that echoes it. On a physical 1.3.1 unit (2026-12-05) the
Encedo app's replies to requests that carry `ctx` were refused with 401,
consistent with the app not returning it (`docs/FW-1.3.1-DIFFERENCES.md`
row D-33), so leave `ctx` unset for the Encedo app. The library sends no
`ctx` unless the caller sets one. The errors of `auth.redeemApproval`, `auth.pollApproval`,
`auth.waitForApproval` and `auth.approve` keep their classes and name the
1.3.1 causes: 401 (`HemUnauthenticatedError`) "invalid, expired or already
used, or its ctx differs from the request's", 406
(`HemOperationFailedError`) "unknown pairing, key mismatch, undecryptable
scope, or an approved scope that breaks the scope rules", 409
(`HemDeviceStateError`) the device state. The `ctx` and `note` of
`auth.beginApproval` and `auth.approve` are now checked before the relay
is asked for its key, and those of `mobileApproval` when the client is
constructed (`new HemClient` raises `HemValidationError`), instead of at
the first approval.

*What to change:* set a `ctx` only for an approving app that returns it;
expect a `ctx` or `note` beyond its byte limit to fail at construction of a
mobile-mode client.

### Tokens are cached per scope set; any-token operations reuse a cached token

The session caches one token per scope set and
serves a call from any unexpired token whose set contains the value it
needs; a 401 drops that token and obtains its whole set again in one login;
a deleted key's value drops every token whose set contains it. Operations
that accept any valid token (OAS 252-257; bound by later 1.0.0 steps) send
the most recently obtained cached token, or log in for `keymgmt:list` when
none is cached. With one-value scopes, as in 0.2.1, the number of logins
is unchanged.

*What to change:* nothing.

### Clock recovery ignores an uptime challenge

With the `trusted_ts` policy off and the device
clock not set, firmware 1.3.1 sends a challenge `exp` of uptime + 60
(OAS 9387-9389). A 401 on the proof after such a challenge is now always a
wrong passphrase: no recovery check-in runs, whatever the local time
(an `exp` below 1 631 050 000 is no drift evidence). 0.2.1 would have read
it as drift and run a check-in.

*What to change:* nothing.

### `HemErrorCode` has two new members

The union `HemErrorCode` gains `'NOT_FOUND'` (the
new `HemNotFoundError`) and `'REMOTE_LOCK'` (the new `HemRemoteLockError`),
the two items below. Both classes are exported from the package root.

*What to change:* a `switch` over `error.code` that the compiler checks for
exhaustiveness needs the two cases; an unchecked `switch` falls into its
`default` for them.

### A missing key or KID is `HemNotFoundError` (404)

Firmware 1.3.1 answers "object not found" with
404 (OAS 346, 434); 1.2.2 answered 406. 1.0.0 maps 404 to the new
`HemNotFoundError` (code `NOT_FOUND`), which extends `HemDeviceError`. Under
0.2.1 a missing key was `HemOperationFailedError` (code `OPERATION_FAILED`)
and a 404 was `HemDeviceError` (code `DEVICE_ERROR`). Operations that exist
only on mass-storage hardware still raise `HemUnsupportedError` for a 404,
naming both readings where there are two — `logger.download` of an unknown
file id, as in 0.2.1 — with the `HemNotFoundError` as its `cause`.

*What to change:* test `instanceof HemNotFoundError` or `code === 'NOT_FOUND'`
where you handled a missing key; a check on `OPERATION_FAILED` for that case
no longer matches. An `instanceof HemDeviceError` check still catches it, but
a check on `code === 'DEVICE_ERROR'` or on `error.constructor ===
HemDeviceError` for a 404 does not.

### A remotely locked device is `HemRemoteLockError` (503)

A soft-bricked device (FLS 0x80, check-in action
`B`) answers every call except check-in with 503 (OAS 357). 1.0.0 maps it to
the new `HemRemoteLockError` (code `REMOTE_LOCK`), which extends
`HemDeviceStateError`; under 0.2.1 a 503 was `HemDeviceError` with code
`DEVICE_ERROR`.

*What to change:* handle `HemRemoteLockError` where a 503 used to fall into
`HemDeviceError`; only a power cycle lifts the lock. Note that an
`instanceof HemDeviceStateError` check now catches it too.

### "Already exists" and the open log file are `HemDeviceStateError` (409)

Firmware 1.3.1 narrows 406 to "operation failed" (OAS 348) and reports every state conflict
with 409 (OAS 349, 434-435): importing or deriving a key that already
exists, and downloading the audit-log file of the current session
(OAS 8329), were 406 on 1.2.2 and are 409 now. 0.2.1 raised
`HemOperationFailedError` for them; 1.0.0 raises `HemDeviceStateError`,
which also covers a busy device (OAS 157-166).

*What to change:* catch `HemDeviceStateError` (code `DEVICE_STATE`) where you
caught `HemOperationFailedError` for a duplicate key or for the current log
file.

### Verify calls: a failed check is the device's `verified: false`

Firmware 1.3.1 answers a failed HMAC, ExDSA or
ML-DSA verification with 200 and `"verified": false` (OAS 339). In 1.0.0
`CryptoApi.hmacVerify`, `CryptoApi.verify` and `CryptoApi.mldsaVerify`
return `true` only for a 200 reply whose `verified` is the JSON boolean
`true`, and `false` only for `"verified": false`. Every other reply raises
(verification fails closed):

- a 200 whose `verified` is missing, `null`, not a boolean or given twice,
  an empty body and a body that is not a JSON object: `HemProtocolError`;
- every error status, with its class: 406 `HemOperationFailedError`, 404
  (unknown key; with HMAC also an AES or `SHA1` key) `HemNotFoundError`,
  409 (a busy ML-DSA lock, OAS 502, or a busy device) `HemDeviceStateError`,
  400 `HemBadRequestError`, and so on.

Under 0.2.1 `hmacVerify` and `verify` returned `false` for a 406, and
`mldsaVerify` returned `false` for every completed status other than 200,
401 and 403 (the 1.2.2 quirk of a raw code in the status line). On firmware
1.3.1, 0.2.1 took every 200 as a match, so it reads `{"verified": false}` as
a valid signature: do not use 0.2.1 verify calls against a 1.3.x device.

*What to change:* nothing for code that only looks at `true` / `false`.
Code that relied on an error never coming out of a verify call must handle
one — for example `HemNotFoundError` for a missing key, which was `false`
before, or the `HemDeviceStateError` of a busy ML-DSA lock. A `false` still
covers a few device-side failures besides a bad signature or MAC (listed in
each call's TSDoc).

### ML-KEM and ML-DSA: the 1.3.1 key rules and checked replies

On firmware 1.3.1:

- ML-KEM encapsulation accepts any ML-KEM key with a public part, imported
  public keys and keys of mode `HPKE` included (OAS 7021-7025); a key of
  another type is 400 (`HemBadRequestError`), an unknown key 404
  (`HemNotFoundError`), and 406 (`HemOperationFailedError`) is left for a
  failure of the operation itself. Under 1.2.2 all three were 406. The same
  holds for decapsulation, which also answers 400 for a ciphertext of a
  valid size that is not the key's and for keys of mode `HPKE`
  (OAS 7103-7111, 7145-7158).
- `crypto.mlkemEncaps` checks the reply: `alg` must be `MLKEM512`,
  `MLKEM768` or `MLKEM1024`, the secret 32 bytes and the ciphertext the size
  of `alg`; otherwise `HemProtocolError`, which never carries the secret
  (0.2.1 returned whatever the device sent).
- `crypto.mldsaSign` checks the reply: `alg` must be `MLDSA44`, `MLDSA65` or
  `MLDSA87` and the signature its size (2420, 3309 or 4627 bytes); otherwise
  `HemProtocolError`. A seed-format key whose regeneration does not get the
  device's ML-DSA lock within 30 s is 404, and the lock not obtained at the
  signing step 409 (OAS 7616-7623); with the default 30 s request timeout a
  waiting call may time out first.
- `MldsaSignParams.mode` and `MldsaVerifyParams.mode` are new and sent only
  when given, so the 0.2.1 bodies are unchanged; an unknown mode, a `msg`
  that does not fit the mode and a context with `ML-DSA-mu` are refused
  before sending. A `crypto.mldsaVerify` body over 7300 bytes is still
  refused before sending; its message now names the `HashML-DSA-*` and
  `ML-DSA-mu` modes, the way to verify a long message.

*What to change:* catch `HemBadRequestError` and `HemNotFoundError` where you
caught `HemOperationFailedError` for a wrong or missing key; pass a
`timeoutMs` of at least 65 s to ML-DSA calls under concurrent use.

### ECDSA signatures are raw `r || s`, not DER

Firmware 1.3.1 produces and expects ECDSA
signatures as raw `r || s` (IEEE P1363, OAS 436, 11943-11953), each half
zero-padded to the curve size. `crypto.sign` with an ECDSA algorithm
returns `r || s` — 64 bytes for P-256 and secp256k1, 96 for P-384, 132 for
P-521 — where 0.2.1 on firmware 1.2.2 returned DER (a `0x30` SEQUENCE of
two INTEGERs, about 70 bytes for P-256). `crypto.verify` expects the same
form: the device refuses a DER signature, or an ECDSA signature of any
length other than twice the curve size, with 400 (`HemBadRequestError`,
OAS 11977-11985). The library passes the bytes through unchanged in both
directions; the EdDSA signatures were raw already and are unchanged.

*What to change:* drop any DER-to-raw conversion before Web Crypto, JWS
(`ES256` / `ES384` / `ES512`) or PKCS#11 `CKM_ECDSA`: they take `r || s`
as the device now returns it. Convert at your boundary only where a peer
wants DER (X.509, CMS, OpenSSL's default). Stored DER signatures from 0.2.1
must be converted to `r || s` before `crypto.verify` checks them.

### ExDSA sign and verify: `SIGNATURE_ALGORITHMS` gains `ECDSA`, `det`, and the 1.3.1 rules

Firmware 1.3.1 adds the prehashed `ECDSA`
algorithm and deterministic ECDSA (OAS 439, 11902-11941):

- `SIGNATURE_ALGORITHMS` (and so `SignatureAlgorithm`) gains `ECDSA`, in
  fourth place: nine entries. With `ECDSA` the message is the caller's
  digest of 20 to 64 bytes (the device does not hash it). A `switch` over
  `SignatureAlgorithm` that the compiler checks for exhaustiveness needs the
  case; code that indexes the tuple by position sees the EdDSA entries one
  place later.
- `SignParams.det` (new, optional): `det: true` asks for an RFC 6979 nonce,
  so a message signed twice with one key gives the same bytes; with
  `ECDSA` the digest must then be 32, 48 or 64 bytes. Only `true` is sent.
  `VerifyParams.det` is typed `undefined`: a verification takes no `det`,
  and one given is refused.
- Refused before sending (`HemValidationError`), where 0.2.1 sent the
  request: `Ed25519ctx` without a context (the device answers 400,
  OAS 5816-5823); `det: true` with an EdDSA algorithm (ignored by the
  device, OAS 11936-11941); an `ECDSA` digest of the wrong length; a
  signature to verify longer than `MAX_EXDSA_SIGNATURE_BYTES` (148, new,
  OAS 11977-11985).
- Statuses of `crypto.sign` (OAS 5816-5842): a key without the `ExDSA`
  flag — among them a `SECP*` key created without the `ExDSA` mode — and an
  algorithm that does not fit the key's curve are 400, `HemBadRequestError`
  (0.2.1: 406, `HemOperationFailedError`); an unknown key is 404,
  `HemNotFoundError`; 406 is left for a failure inside the signing library.

*What to change:* pass a context with `Ed25519ctx`; catch
`HemBadRequestError` where you caught `HemOperationFailedError` for a key
that cannot sign. To sign a digest you made yourself, use `alg: 'ECDSA'`.

### Agreed-key modes: a raw peer key is at most 70 bytes

The `pubkey` of the agreed-key modes is at most
70 bytes on the wire; a longer one is 400 before the operation
(OAS 11650-11660). `crypto.hmac`, `crypto.hmacVerify`, `crypto.encrypt`,
`crypto.decrypt`, `crypto.wrap` and `crypto.unwrap` refuse a `peer.pubkey`
over 70 bytes with `HemValidationError` (parameter `peer.pubkey`) before
any request; 0.2.1 sent it. No valid peer key is that long (the largest,
a compressed P-521 point, is 67 bytes).

*What to change:* nothing for a valid key.

### ECDH: the raw secret needs the policy or an `ECDH_RAW` key, and comes at full length

Firmware 1.3.1 changes `POST /api/crypto/ecdh`
under the unchanged signature of `crypto.ecdh`:

- Without `alg` the device returns the raw secret only when it was
  provisioned with the policy `raw_ecdh_enabled` or the key has the
  `ECDH_RAW` flag (mode `ECDH_RAW` or `ECDH_RAW,ExDSA` at creation);
  otherwise it answers 403 after the agreement, the secret wiped
  (OAS 474-477, 6590-6599). `crypto.ecdh` raises `HemForbiddenError`; for
  a request without `alg` its message names both remedies. Under 0.2.1 on
  firmware 1.2.2 every raw request returned the secret.
- The raw secret is no longer truncated to 32 bytes: P-384 gives 48 bytes,
  P-521 66 and X448 56; P-256, secp256k1 and X25519 stay 32
  (OAS 12352-12356). A digest (`alg`) is the digest of the full secret.
- Statuses (OAS 6685-6715): a `kid` that is not an ECDH private key, a
  stored peer without `ECDH` or of another curve, and a raw peer that is
  not a valid point of the curve are 400 `HemBadRequestError`; an unknown
  `kid` and every failed lookup of a stored peer are 404
  `HemNotFoundError`; 406 `HemOperationFailedError` is left for a failed
  computation (0.2.1 on 1.2.2: 406 for all of them).
- A raw `peer.pubkey` over 70 bytes is refused with `HemValidationError`
  before any request (OAS 11650-11660), as in the agreed-key modes.
- An `alg` of the device's new `HKDF-SHA2-*` family is refused by
  `crypto.ecdh` (`EcdhParams.alg` stays `HashAlgorithm`); the HKDF output
  is the new `crypto.ecdhHkdf`.
- The secret or digest is a secret reply: an error of `crypto.ecdh` (and of
  `crypto.ecdhHkdf`) never carries `body`, `bodyText` or `cause`, also for a
  malformed or non-JSON 200 and for a transport failure (REQ-API-009). 0.2.1
  kept them, for example the `bodyText` of a non-JSON 200.

*What to change:* for the raw secret, create the key with mode `ECDH_RAW`
(or provision the device with `raw_ecdh_enabled`); better, keep the secret
on the device and take a digest (`alg`) or HKDF outputs
(`crypto.ecdhHkdf`), which work on every key of mode `ECDH`. Code that
assumed a 32-byte raw secret for P-384, P-521 or X448 must take the full
length. Catch `HemBadRequestError` and `HemNotFoundError` where you caught
`HemOperationFailedError` for a wrong or missing key.

### HMAC with a stored key: a missing key stays 406

No change in the library. Unlike the other crypto
routes, `POST /api/crypto/hmac/hash` still answers every failure of the
operation with 406 — an unknown key and a key repository that is not
ready included (OAS 5348-5351) — so `crypto.hmac` keeps raising
`HemOperationFailedError` there, never `HemNotFoundError`. A stored `SHA1`
(OTP seed) or AES key is refused the same way; `SHA3-*` keys are HMAC keys.

*What to change:* nothing; do not switch an `HemOperationFailedError`
check on `crypto.hmac` to `HemNotFoundError`.

### Key update works field by field

On firmware 1.3.1 `POST /api/keymgmt/update`
changes only the fields it is given: an absent label or description is
kept, an empty description removes it, and a request with neither field is
refused (OAS 478-483, 4889-4894). Under 0.2.1 on firmware 1.2.2 the device
rewrote the whole record: the label was required and an update without a
description removed it, so 0.2.1 *left `descr` out* to clear it. On
firmware 1.3.1 that omission keeps the description — a 0.2.1
`keys.update({ kid, label, descr: new Uint8Array(0) })` silently leaves the
old description in place.

1.0.0 changes `UpdateKeyParams`:

- `UpdateKeyParams.label` is optional (`label?: string`): left out, the
  stored label is kept.
- `UpdateKeyParams.descr` is optional (`descr?: Uint8Array`): left out, the
  stored description is kept; an empty array removes it and is sent as
  `descr: ""`; a given one replaces the description as a whole.
- A call with neither `label` nor `descr` raises `HemValidationError`
  (parameter `params`) before any request.
- Changed outcomes: an unknown key id is `HemNotFoundError` (404; 0.2.1
  saw 406, `HemOperationFailedError`). A 409 `HemDeviceStateError` now also
  means a read-only system record (`GENERIC_DER`: TLS key or certificate,
  attestation key or certificate) or a paired authenticator record (an
  `EXTAID` description) given a `descr`; such a record takes a new label
  only, and unpairing is `keys.delete` (OAS 4906-4915). A description
  starting with `EXTAID` is refused locally (see the `EXTAID` item above).
- The updated record may move to the end of `keys.list` (OAS 4898-4899):
  do not rely on the list order.

*What to change:* a 0.2.1 call that states both fields keeps working for a
non-empty description. To remove a description keep passing an empty
array — 1.0.0 now sends it as an explicit removal. To change only the
label or only the description, leave the other field out. Code that
expected a label-only call to clear the description must pass
`descr: new Uint8Array(0)`.

### Label and description limits: 64 characters and 128 bytes

Firmware 1.3.1 accepts labels of 1 to 64
printable ASCII characters and descriptions of up to 128 bytes
(OAS 11397-11415); 0.2.1 checked 32 characters and 64 bytes. The limits
apply to `keys.create`, `keys.import`, `keys.derive`, `keys.update` and the
`keys.search` needle (1 to 128 bytes, OAS 11431-11434).

*What to change:* nothing for existing values; longer values are now
accepted. Code that relied on `HemValidationError` for 33..64-character
labels or 65..128-byte descriptions sees them sent instead.

### An empty optional binary parameter is refused

Firmware 1.3.1 answers a present but empty optional binary field with 400, and
leaving the field out is how to say "none" (OAS 5343-5346, 11662-11679,
11928-11935, 12045-12051, 12726-12732). 1.0.0 raises `HemValidationError`
naming the parameter, before any request, for an empty `Uint8Array` given
as:

- `descr` of `keys.create`, `keys.import` and `keys.derive` (0.2.1 sent
  `""`, which `create` and `derive` took as "no description" and `import`
  refused with 400, OAS 11499-11503, 11568-11574);
- `ctx` of `crypto.sign` and `crypto.verify`, and of `crypto.mldsaSign` and
  `crypto.mldsaVerify`;
- `aad` of `crypto.encrypt` and `crypto.decrypt`;
- `hkdfCtx` and `hkdfSalt` of the agreed-key mode of `crypto.encrypt`,
  `crypto.decrypt`, `crypto.wrap` and `crypto.unwrap` (the 0.2.1 `ctx`,
  renamed, see above).

`keys.update` is the exception: an empty `descr` there removes the
description (OAS 478-480).

*What to change:* omit the parameter instead of passing `new Uint8Array()`.

### `auth.requestApproval`: strict `epk`; `ctx` and `note` counted in UTF-8 bytes

The approval relay's key is forwarded to the
device as given, and firmware 1.3.1 accepts only strict base64 (standard
alphabet, padded, canonical, no whitespace; OAS 362-366, 9848-9852). 1.0.0
refuses an `epk` in any other form — URL-safe alphabet, missing padding,
non-zero unused bits, whitespace — with `HemValidationError` before the
request, also when the key comes from the approval relay inside
`auth.beginApproval`, `auth.approve` or a mobile-approval client; 0.2.1
accepted any base64 that decoded to 32 bytes and sent it unchanged. `ctx`
(1 to 64) and `note` (1 to 128) are limited in bytes of UTF-8, not in
characters (OAS 1318-1326, 9855-9872), in `ApprovalRequestParams`,
`ApprovalDetails` and `MobileApprovalOptions`: a text with characters
outside ASCII is refused once its UTF-8 encoding is over the limit.

*What to change:* make a custom approval relay return canonical padded
standard base64 (the Encedo broker does); shorten non-ASCII contexts and
notes to the byte limit.

### Request bodies: at most 128 structural JSON tokens and 8 levels

Besides the 7300-byte limit, firmware 1.3.1 refuses
a JSON body with more than 128 structural tokens (`{` `[` `,` `:` outside
strings) or nested deeper than 8 levels with 400 (OAS 105-106). Every call
checks its body before sending and raises `HemValidationError` (parameter
`body`). No body that a 0.2.1 operation builds comes near either limit.

*What to change:* nothing.

### Audit log: the labelled key proof, the 1.3.1 listing, a cut download

Firmware 1.3.1 changes the audit log in three
places a 0.2.1 caller sees:

- **The key proof.** `nonceSigned` of `logger.key()` is the Ed25519
  signature over the ASCII label `encedo-logger-key:v1:` followed by the
  nonce, not over the raw nonce (OAS 512-513, 7999-8003); a check over the
  raw nonce, as 0.2.1's documentation described, fails on every 1.3.1
  device. 1.0.0 exports the label as `LOGGER_KEY_PROOF_LABEL` and checks a
  reply locally with `verifyLoggerKeyProof(reply, expectedNonce?)`, which
  raises `HemUnsupportedError` where the runtime's Web Crypto has no
  Ed25519. For a proof over your own challenge use the new
  `logger.keyChallenge(challenge)` (`GET /api/logger/key/{nonce}`,
  OAS 8047-8085).
- **The listing.** `logger.list` reads the 1.3.1 reply: `offset` and
  `listed` are required (OAS 12809-12811), so a reply without them raises
  `HemProtocolError`; `LogFileList` gains `offset`, `listed` and the
  optional `oldest`, `newest` and `current`. `total` now counts the
  downloadable files only — not `log.tmp` and not the file of the current
  session (OAS 12817-12820); 0.2.1 documented it as every directory entry.
  Ids of either case are accepted and returned in lower case (OAS
  12838-12843), where 0.2.1 raised `HemProtocolError` for an upper-case id.
  The new `limit` parameter sets the page size; an `offset` above
  999 999 999 is now refused with `HemValidationError` (OAS 9064-9076).
- **The download.** A transfer cut short of the `Content-Length` the device
  announced — an I/O error of the device cuts it (OAS 8299-8303) — raises
  `HemProtocolError` instead of returning a truncated file. The built-in
  Node.js transport and `fetch` lose the connection while reading such a
  body; `logger.download` turns that `HemUnreachableError` (status 200,
  `requestSent: true`, kept as `cause`) into `HemProtocolError`, where 0.2.1
  let the `HemUnreachableError` through. A `fetch` that hands over a short
  body with the full `Content-Length` gets the same `HemProtocolError`. The current
  session's file is `HemDeviceStateError` (see "Already exists and the open
  log file" above).

*What to change:* verify the logger key with `verifyLoggerKeyProof` (or
over label and nonce yourself); page the listing until `offset` reaches
`total` or a page is empty, and take the current session's id from
`current`, not from the newest id listed; treat `HemProtocolError` from
`logger.download` as an incomplete transfer and download again (a code that
caught `HemUnreachableError` from it for that case catches
`HemProtocolError` now). On Node.js, a `HemUnreachableError` for a success
status whose body was cut off now carries that `status`, as with `fetch`.

### Storage: a refused slot or mode is `HemForbiddenError` (403)

Firmware 1.3.1 answers a disk digit that is not a
disk of the build, a read-write unlock without a `:rw` scope, and a master
token with 403 (OAS 7849-7856, 7905-7909, 7941-7945, 7974); firmware 1.2.2
answered 406, which 0.2.1 documented as `HemOperationFailedError`. 1.0.0
raises `HemForbiddenError` with the 1.3.1 causes in its message, and
`HemDeviceStateError` for a 409: not initialised, a software install or
disk format in progress, and for an unlock also a self-test failure state
(a lock is allowed in it; OAS 7814-7816, 7858, 7880-7883, 7911). An unlock
is not lasting: a self-test failure state or a USB bus reset locks disk 1
again and puts disk 0 back to its power-up mode (OAS 7889-7891). The
firmware 1.2.2 handler defect that 0.2.1 mentioned is gone.

*What to change:* catch `HemForbiddenError` (code `FORBIDDEN`) where you
caught `HemOperationFailedError` from `storage.lock` or `storage.unlock`;
unlock again after the host re-attaches the device.

## Calls added after 0.2.1 and changed before 1.0.0

The calls below were never in a 0.x release (they were added on the
`development` branch in M3); they are listed for users of that branch.

### Firmware upload: `MAX_FIRMWARE_BYTES` is 3 145 727

The device refuses a firmware image of 3 MiB (3 145 728 bytes) or
more with 413 (OAS 108). `MAX_FIRMWARE_BYTES` is 3 145 727 (was 3 145 728),
and `system.uploadFirmware` refuses an image of exactly 3 MiB with
`HemValidationError` before sending.

*What to change:* nothing for real firmware images, which are smaller.

### Uploads on an EPA build: `HemUnsupportedError` for the device's 400

An EPA build (no mass storage) answers every upload
with 400 after its generic name and size checks (OAS 107, 3485). Because
`system.uploadFirmware` and `system.uploadDashboard` check the name and size
before sending, a 400 then most likely means an EPA: both calls raise
`HemUnsupportedError` (status 400) whose message names both readings, with
the `HemBadRequestError` as its `cause`. In the unreleased M3 code the
400 was `HemBadRequestError`.

*What to change:* treat `HemUnsupportedError` from an upload as "this device
cannot be upgraded this way"; inspect `cause` if you need the raw 400.

### Upgrade family, reboot and shutdown: 1.3.1 statuses and a size-derived upload time limit

Changed outcomes of the M3 calls under unchanged
signatures (OAS 3082-3668, 3858-3945):

- `system.installFirmware`: a missing or failed check is 409,
  `HemDeviceStateError` (was 406, `HemOperationFailedError`); every refusal
  of firmware 1.3.1 is 409 (no checked image, an install in progress, the
  disk format, OAS 3258-3259).
- `system.rebootIntoUsbMode`: the 1.2.2 406 is gone; the only refusal is
  409. The call exists on every build (it was documented as mass-storage
  only).
- `system.checkFirmware` and `system.checkDashboard`: a 409 means only that
  the disks are being formatted, a 500 that the device could not create the
  check task (calling again retries), both errors as before. A dashboard
  check without an upload ends as `verified: false`, unless an earlier
  passed check left its unpacked dashboard: then `verified: true` for that
  one (OAS 3318-3320).
- `system.checkDashboard`: the device reports a finished result once, on
  the next call, and an upload does not change that state (OAS 3312-3316,
  3609-3610). A 200 or 406 on the call's first request, before any 201 or
  202, is therefore taken as the leftover of an earlier check that timed
  out or was aborted: it is discarded once and the call asks again, so a
  check of the archive staged now starts. Before, that leftover was
  returned as the result.
- `system.activateDashboard`: a 500 (the rename failed, the old dashboard
  kept) is documented; 409 also while the dashboard check still runs.
- `system.uploadFirmware` and `system.uploadDashboard`: without a
  `timeoutMs` in the call's options the time limit is the client's
  `timeoutMs` plus the device's body deadline for the size, the new
  `uploadDeadlineMs(bytes)` (15 s plus 1 s per 32 KB, OAS 3513-3514): a
  large image is no longer cut off after the client's 30 s. An empty
  dashboard archive is refused before sending; 16 MiB is accepted.
- The upgrade calls, `system.reboot` and `system.shutdown` name the scopes
  the device also accepts (`system:config` for the upgrade calls); the
  scope the library asks for is unchanged.

*What to change:* catch `HemDeviceStateError` instead of
`HemOperationFailedError` around `installFirmware` and
`rebootIntoUsbMode`. A caller that set a long `timeoutMs` for uploads can
drop it. Let a timed-out or aborted `checkDashboard` finish (call it again
until it returns) before uploading a new archive.

### `system.updateConfig`: limits of `user`, `email` and `origin`

Firmware 1.3.1 accepts `user` and `email` of 1 to
63 and `origin` of 1 to 127 printable ASCII characters, and does not apply a
field that breaks its rule (OAS 10561-10577). `system.updateConfig` checks
these limits before sending and raises `HemValidationError` naming the
setting; in the unreleased M3 code `user` was limited to 32 characters and
`email` and `origin` were only checked to be strings.

`ConfigUpdate.storageMode` is typed `StorageMode` (one of `STORAGE_MODES`,
80, 81, 83, 160, 161, 163) and refused otherwise; `ctx` is checked as a
whole number from 0 to 2 147 483 647 and `storageDisk0Size` as at least 1
(OAS 10589-10594, 10643-10657); the device does
not apply a field that breaks its rule and does not say so (OAS 2243-2245).
The `ctx` limit is lower than the uint32 the device stores and reads back:
its JSON parser clamps a written value beyond the int32 range to
2 147 483 647 and answers success (OAS 10589-10594), so a larger `ctx` is now
refused with `HemValidationError` instead of being stored wrong. A `ctx`
above 2 147 483 647 read from `config()` cannot be written back as it is.

*What to change:* nothing for valid values; a `user` of 33 to 63 characters
is now sent. Pass a storage mode from `STORAGE_MODES`.

### `auth.changePassphrase`: the current-key proof, the master recovery form, 400 for a refused proof

Firmware 1.3.1 changes the user-key change of
`POST /api/system/config` (OAS 490-496, 2247-2255, 10605-10639):

- With a user token (`sub` `U`) the proof `userkey_hmac` is keyed with
  X25519(new, `spk`) followed by X25519(current, `spk`), 64 bytes: the
  current passphrase is proven too. The development-branch call sent the
  32-byte form (new key alone), which 1.3.1 refuses for the user role, so
  every user-role change failed. 1.0.0 proves the current user key with the
  key the client derived for its login.
- With a master token (`sub` `M`, a client constructed with the master
  passphrase) the 32-byte form stays: it sets a new user passphrase without
  the old one (recovery). Such a client keeps its master credential and its
  tokens; in the unreleased M3 code the call replaced the client's
  credential with the new user key whatever the role.
- A proof that does not check out (wrong current passphrase, expired or used
  nonce) is 400 `{"updated":false}`, `HemBadRequestError`, with the key
  unchanged; firmware 1.2.2 answered 200 with the key unchanged. A 403
  (`HemForbiddenError`) means the token's scope or role may not change the
  key; the development-branch documentation named a 406 for the wrong role,
  and 406 now means the device could not write its configuration.
- The nonce of each attempt is single use (OAS 2057-2058, 10630-10639), so
  the call never re-sends a write with its nonce. A 401 on the write comes
  before the device looks at the proof (OAS 2237-2240): the call then runs
  the whole attempt once more (a new login, a new read and nonce, a new
  proof), and a second 401 is raised (`HemUnauthenticatedError`). After any
  other error, call again to retry; each call reads a new nonce.
- A token of an external authenticator raises `HemUnsupportedError` before
  any request (the device answers 403, OAS 2232-2233).

*What to change:* nothing for a user-role change, which now works on 1.3.1.
Catch `HemBadRequestError` instead of `HemOperationFailedError` for a refused
change, and retry by calling again. For recovery, construct a client with
the master passphrase and call `auth.changePassphrase` on it.

### `system.selftest()`: the 1.3.1 reply fields are required

Firmware 1.3.1 always sends `last_selftest_ts`,
`last_fls_state`, `last_entropytest_ts`, `last_kat_ts`, `cc_mode` and
`fls_raw` (OAS 10194). `SelftestResult.lastSelftestTs`, `lastFlsState`,
`lastEntropytestTs` and `lastKatTs` are no longer optional, the new
`ccMode` and `flsRaw` are required, and `selftests` is optional; a reply
without one of the required fields raises `HemProtocolError`. On an
initialised device the call needs exactly `system:config` (OAS 1720-1722),
the scope the library already used.

*What to change:* drop `?? …` fallbacks for the four `last*` fields.

### `system.importTls`: the bundle `key` is checked segment by segment

The `key` of a `TlsBundle` is forwarded to the
device as given, and firmware 1.3.1 accepts it only as the strict canonical
base64 of the 16-byte IV, `.`, and the strict canonical base64 of the
64-byte ciphertext, 113 characters in all (OAS 362-366, 10440-10447).
`system.importTls` now decodes both segments with the strict decoder and
raises `HemValidationError` (parameter `key`) for any other form — `=`
inside a segment, non-zero unused bits, the URL-safe alphabet, a wrong
segment length — before sending; in the unreleased M3 code any
113-character string of base64 characters around one `.` was sent.

*What to change:* nothing for a bundle produced by the Encedo tooling; build
a custom `key` from the IV and ciphertext bytes with standard padded base64.

### Provisioning: "already initialised" is 409, `genuine` and the token optional, new limits

`auth.initChallenge` and `auth.provision` follow
the 1.3.1 contract (OAS 852-1056, 9408-9433, 9565-9704):

- A device that is already initialised, busy (software install, post-init
  disk format) or in a self-test failure state answers 409, and both calls
  raise `HemDeviceStateError` saying so; in the unreleased M3 code
  "already initialised" was a 406, `HemOperationFailedError`. A 406 of
  `auth.provision` now means that writing the configuration failed and the
  device is still uninitialised: the call can be made again (it fetches a
  new challenge). A 500 of the submission may come after the configuration
  was stored, and its message says so. The 403 (clock not set: run a
  check-in first) is unchanged.
- `InitChallenge.genuine` is optional: an EPA without a bootstrap
  attestation key sends none, and a PPA whose secure element fails sends
  an empty string, which is passed on unchanged.
- The reply's token is optional (the device leaves it out when it cannot
  build one, which is still a success). The new
  `ProvisionResult.tokenIssued` says whether a token was issued and
  cached; without one the next call logs in.
- `ProvisionResult.csr` is the DER bytes of the CSR (`Uint8Array`), not
  text (REQ-API-004).
- `ProvisionStorageConfig.storageMode` is typed `StorageMode`, one of
  `STORAGE_MODES` (80, 81, 83, 160, 161, 163); any other value, and an
  `ip` that is not `a.b.c.d[/0..32]`, is refused with `HemValidationError`
  before any request (the device answers 400).
- `user` and `email` are limited to 63, `hostname` to 55 and `origin` to
  127 bytes of UTF-8 (the device cut longer values silently); `user` was
  limited to 32 characters.
- New: `ProvisionConfig.policy`, the device policy, set once
  (`DEVICE_POLICY_NAMES`, `DevicePolicyName`). The self-test mode
  (`cc_mode`) is never sent, so the device keeps CC mode.

*What to change:* catch `HemDeviceStateError` instead of
`HemOperationFailedError` for an initialised device; handle a missing
`genuine`; read `csr` as DER bytes; pass a storage mode from
`STORAGE_MODES`; check `tokenIssued` before relying on the cached token.

### Pairing: "already paired" is 409, no limit of 8, a 400 or 500 may leave the app paired

`auth.pairingReply` (and so `auth.waitForPairing`
and `auth.pair`) follow the 1.3.1 meanings of `ext/validate`
(OAS 1147-1165, 1190-1229): an app that is already paired is 409
(`HemDeviceStateError`, shared with key storage full or not ready and the
busy / uninitialised / self-test failure states), where the development
branch (firmware 1.2.2) raised 406 for a full table or an already-paired
app; 406 (`HemOperationFailedError`) now means only that storing the app's
key failed. The device pairs any number of apps and seals approval
requests for the first 8 it finds. A low-order `epk` claim is detected
only after the app key is stored, so a 400 (`HemBadRequestError`) and a 500
(`HemDeviceError`) say that the key may already be stored and name the
`EXTAID` key records to check; the library deletes nothing on its own.
`auth.pairingRequest` answers 400 and `auth.identityProof` 500 for a
low-order `epk` (OAS 1075, 1292-1294).

*What to change:* catch `HemDeviceStateError` for an already-paired app;
after a 400 or 500 of the pairing reply, look for the `EXTAID` record of the
pairing id and delete it to undo the pairing.

### CSR fields as bytes

The CSRs that firmware 1.3.1 returns (provisioning with `gen_csr`, the CSR
generation of the configuration write, attestation) are base64 DER PKCS#10
v1, not PEM (OAS 444, 9697, 10696, 10723); 1.0.0 returns them as bytes
(REQ-API-004) instead of the base64 or PEM text of the unreleased M3 code:
`ProvisionResult.csr`, `CsrResult.csr` and `AttestationMaterial.csr` are
`Uint8Array`. A `csr` that is not base64 raises `HemProtocolError`.
`system.generateCsr` raises `HemProtocolError` whose message names the cause
("no stored TLS key, or the CSR failed") when the device answers 200 without
a CSR (OAS 2312-2315).

*What to change:* read the CSR as DER bytes; encode it as PEM yourself if
you need text (base64 of the bytes between `-----BEGIN CERTIFICATE
REQUEST-----` lines).

### `system.attestation`: every build, any valid token, a checked `genuine`

Firmware 1.3.1 serves attestation on every build,
EPA included (OAS 398-400, 2571-2597), so `system.attestation` is no longer
a mass-storage-only call: a 404 now means a malformed path and raises
`HemNotFoundError`, not `HemUnsupportedError`. On an initialised device it
accepts any valid token (OAS 2599-2600): a cached token is reused, and with
none the session logs in for `keymgmt:list` instead of `system:config`
(REQ-AUTH-030). `genuine` is `<SKID>.<TS>.<SIG>` with a raw `r || s` P-256
signature (DER on firmware 1.2.2, OAS 436, 2614-2619); a reply whose
`genuine` is not three base64 segments raises `HemProtocolError`.
`AttestationMaterial.csr` is DER bytes (item above); an EPA never sends
`key`, and an EPA without its attestation key answers 409
(`HemDeviceStateError`).

*What to change:* drop a `HemUnsupportedError` branch for attestation;
verify `genuine` with the raw `r || s` form (WebCrypto ECDSA P-256 SHA-256
takes it as is); read `csr` as bytes.

### `SystemApi.attestation` takes `AttestationOptions` (a caller nonce)

Firmware 1.3.1 can bind the attestation token to
the caller's challenge, `GET /api/system/config/attestation/<nonce>`
(OAS 2891-2967, 8993-9006). `system.attestation` takes `AttestationOptions`
— `CallOptions` plus an optional `nonce` of 32 to 64 bytes — instead of
`CallOptions`; the type is wider, so every 0.2.1 call compiles and behaves
as before. With `nonce` the challenge goes in the path as base64url without
padding, `genuine` is `<nonce>.<SKID>.<TS>.<SIG>` with SIG over SHA-256 of
`<nonce>.<SKID>.<TS>`, and a reply bound to another nonce, or without its
four segments, raises `HemProtocolError`. A nonce outside 32..64 bytes is
refused with `HemValidationError` before sending. The nonce-bound token is
too long for `system.writeAttestationCertificate` (OAS 2905-2907).

*What to change:* nothing; pass `{ nonce }` to get a token that cannot be
replayed, and keep the nonce-less call for the provisioning write.

### `system.writeAttestationCertificate`: 409 for an initialised device, limits checked

Firmware 1.3.1 answers the provisioning write of an
initialised device, a busy one and one in a self-test failure state with
409 (`HemDeviceStateError`; firmware 1.2.2 answered 403,
`HemForbiddenError`); 406 means a certificate is already stored, its key is
not the slot 0 key, or it does not fit the slots; 400 a refused `genuine`
or an undecodable `crt` (OAS 2983-2990). The call refuses a `genuine` over
`MAX_PROVISIONING_GENUINE_LENGTH` (150) characters — a nonce-bound token —
and a `crt` over `MAX_ATTESTATION_CERTIFICATE_BYTES` (628) bytes with
`HemValidationError` before sending (OAS 2992-3014, 11133-11156).

*What to change:* catch `HemDeviceStateError` where you caught
`HemForbiddenError`; pass the nonce-less token of `system.attestation`.

### `system.wipe`: a refusal is 400, the factory form is `{ mode: 'factory' }`

Firmware 1.3.1 refuses a wipe with 400
(`HemBadRequestError`), not 406 (`HemOperationFailedError`), and adds a
second form, `wipeout: "factory"`, which on a PPA also formats the internal
disk (OAS 2318-2328, 10547-10558). `system.wipe` takes `WipeOptions`
(`CallOptions` plus `mode`, one of `WIPE_MODES`): without `mode` or with
`'classic'` it sends `{wipeout: true}` as before; `{ mode: 'factory' }`
sends `{wipeout: "factory"}`; any other `mode` is refused with
`HemValidationError` before sending. On 1.3.1 a classic wipe keeps the PPA's
TLS boot files and web UI, so HTTPS starts again after it; the wipe works
in a fault state and over plain HTTP.

*What to change:* catch `HemBadRequestError` for a refused wipe; pass
`{ mode: 'factory' }` only for a change of owner with another domain, and
restore the web UI and TLS material afterwards.

### `system.recoverTls`: a version read first, an EPA refused, one token

The bundle that TLS recovery installs has a key
encrypted to the PPA secure element, which an EPA does not have
(OAS 2280-2285). `system.recoverTls` now reads `system.version()` first and
raises `HemUnsupportedError` for an EPA build (`hwv` `EPA rev …`) before the
attestation and any relay request; in the unreleased M3 code the EPA case
depended on a 404 of the attestation, which 1.3.1 no longer sends (item
above). The attestation leg runs under the `system:config` token of the
write that follows, so the recovery needs one login. The token presented to
the relay carries the 1.3.1 raw `r || s` signature; whether the provisioning
cloud accepts it has not been shown on a physical device yet: the check
is carried past 1.0.0 by a user decision (`docs/FW-1.3.1-DIFFERENCES.md`
row D-27).

*What to change:* nothing on a PPA; expect `HemUnsupportedError` on an EPA,
which gets its TLS material through `system.bootstrapEpa` before it is
initialised.

### `system.importTls`: `emp` at most 128 bytes

The device refuses an `emp` over 128 bytes with
400 (OAS 10432-10438); `system.importTls` refuses it with
`HemValidationError` (parameter `emp`) before sending. The bundle form is
PPA only (OAS 2283-2285), and on a PPA that is not initialised the call is
the HTTPS bootstrap, accepted once per power-up (409 afterwards,
OAS 2170-2189).

*What to change:* nothing for a P-256 SubjectPublicKeyInfo (91 bytes).

### `system.importTls`: a device that is not initialised gets the bundle or nothing

On a device that is not initialised the
configuration write is the bootstrap. A PPA first deletes its startup TLS
files and then stores the request as the new one, and that file has no
certificate-only mode (OAS 2178-2189). An EPA counts any `tls` as accepted
for the power-up, and without its plain `pkey` HTTPS does not start
(OAS 2191-2203). `system.importTls` now reads the public status first
(`GET /api/system/status`, one more request) and, when the device reports
`inited: false`, refuses before sending:

- a certificate alone (`{ crt }`), on any build, with `HemDeviceStateError`;
- the bundle on a device without `storage` in its status (an EPA build,
  OAS 10049-10062) with `HemUnsupportedError`.

Before, both were sent and the empty 200 resolved as
`{ rebootRequired: false }`.

*What to change:* on a PPA that is not initialised, send the bundle
`{ emp, key, crt }` (or use `system.recoverTls`); on an EPA that is not
initialised, use `system.bootstrapEpa({ tls })`. On an initialised device
nothing changes.

### Restarting calls: a dropped login is an error, not a restart

`system.reboot`, `system.shutdown`, `system.wipe`,
`system.installFirmware`, `system.rebootIntoUsbMode` and the other calls
after which the device restarts resolve `{ acknowledged: false }` when the
connection drops after their own request went out. A drop of the login
before it (the challenge or the proof, when no token was cached) was taken
for that case too, in a browser always; such a call now raises
`HemUnreachableError` and keeps the cached tokens, since nothing was
requested. The new `system.defragStart` follows the same rule.

*What to change:* treat `HemUnreachableError` from these calls as "nothing
was sent" and retry when the device is reachable.
