# encedo-hem-js-api

TypeScript client for the REST API of the **Encedo HEM** hardware security
module. One package runs in Node.js and in browsers. It needs no runtime
dependencies and uses only `fetch` and Web Crypto.

> **Status:** the `development` branch is **1.0.0**, the release for
> **firmware 1.3.1** (milestone M4), with its public surface frozen: it
> supports firmware 1.3.x only and breaks the 0.2.1 API where the firmware
> requires it — see [`docs/MIGRATION-1.0.md`](docs/MIGRATION-1.0.md). Every
> operation release firmware serves is bound (milestones M1 to M4) and
> unit-tested; the live suites run against a local virtual HEM, except what
> [`docs/FW-1.3.1-DIFFERENCES.md`](docs/FW-1.3.1-DIFFERENCES.md) marks as
> skipped or as a physical-device check. Its first release candidate was
> run on a physical 1.3.1 unit (M4B, 2026-12-05 to 2026-12-08), and 1.0.0
> carries the fixes from that run; the rows that log leaves open are
> carried by user decisions. 0.2.1 (npm `@kajtomato/encedo-hem-sdk`)
> remains the last release for firmware 1.2.2, verified on a development
> device in October 2026.
> `docs/COVERAGE.md` maps the 94
> operations of the 1.3.1 contract: 73 to the public call that covers each,
> the 21 DIAG-only ones out of scope. Device behaviour that the library
> relies on comes from the vendored API contract
> (`ref/api/hem-api-1.3.1.yaml`), from the device-verified C client,
> https://github.com/KajtomatO/encedo-hem-c-api, and from this library's own
> device runs. See `CHANGELOG.md`.

<!-- implements: REQ-API-017 — the coverage document, linked above -->

## Requirements

<!-- implements: REQ-BUILD-004 -->

- **Node.js 24 or later.** The package declares `"engines": { "node": ">=24" }`.
- **Browsers** whose Web Crypto supports **X25519** (`crypto.subtle` with the
  `X25519` algorithm). The login key is derived and used through Web Crypto;
  without X25519 a login fails with `HemUnsupportedError`.

## Quick start

```sh
npm install @kajtomato/encedo-hem-sdk
```

```ts
import { HemClient } from '@kajtomato/encedo-hem-sdk';

const hem = new HemClient({ url: 'https://my.ence.do', passphrase: process.env.HEM_PASSPHRASE });

const health = await hem.system.health(); // never throws for an unreachable device
if (!health.healthy) throw new Error('HEM not usable right now');

// Create a root key once, and find it again by its description.
const tag = new TextEncoder().encode('om:root:tenant-42');
const [existing] = await hem.keys.findByDescription(tag);
const kid = existing?.kid ?? (await hem.keys.create({ label: 'tenant-42', type: 'AES256', descr: tag }));

// Envelope encryption: wrap a data key with the root key, unwrap it later.
const dataKey = crypto.getRandomValues(new Uint8Array(32));
const wrapped = await hem.crypto.wrap({ kid, msg: dataKey });
const unwrapped = await hem.crypto.unwrap({ kid, msg: wrapped });
```

Every call accepts `{ signal, timeoutMs, requestId }` as its last argument.
`requestId` (1 to 64 characters of `A-Z a-z 0-9 . _ -`, anything else raises
`HemValidationError` before sending) goes out as the `X-Request-ID` header of
that call's device requests, so you can find the call in your own or a
proxy's logs; it is not sent on logins or to the cloud relays, travels in
clear on an `http:` URL, and must carry no secret. Binary values
are `Uint8Array`; key ids are 32 lower-case hex characters. The device
address (`url`) is a string or a `URL`.

The library never reads environment variables or files. The example reads
the passphrase itself and passes it in.

### Tokens are handled for you

You never pass a token or a scope. Each operation declares the scope it needs.
The client logs in for that exact scope, caches the token in memory (8 hours
by default, `tokenLifetimeSeconds`, at most 12 hours — the longest token
firmware 1.3.1 issues), renews it 60 seconds before it expires, and repeats a
call once after a `401` (tokens die when the device reboots). Crypto
operations and `keys.get` need the per-key scope `keymgmt:use:<kid>`, so each
key you use costs one login; `keys.delete` discards the tokens of the key it
removes. Operations that accept any valid token reuse whichever token is
cached. The documentation of every operation states its scope and the
milestone that introduced it.

`client.auth.login(scope)` logs in now (or reuses a cached token) and
reports `{ scope, scopes, role, expiresAt }`, never the token: a server can
confirm its credentials before it serves traffic. Given a set of up to 8
scopes — `client.auth.login(['keymgmt:list', 'keymgmt:gen',
'keymgmt:use:<kid>'])` — it obtains one token for all of them with one login
(or one phone approval), and every later call needing any of them uses it:
this is how you prefetch. Scopes are checked against the firmware's scope
grammar before anything is sent (`Scope` in the API documentation). `client.auth.role` reports whether
the device granted the user, master or app role. `client.auth.logout()`
discards the credential and every token.

### Errors

Every failure is a `HemError` with a stable `code`, and where it applies the
HTTP `status` and the `operation`. Subclasses tell the causes apart:
`HemBadRequestError` (400), `HemUnauthenticatedError` (401),
`HemForbiddenError` (403), `HemNotFoundError` (404),
`HemOperationFailedError` (406), `HemDeviceStateError` (409),
`HemOriginRejectedError` (412), `HemPayloadTooLargeError` (413),
`HemTlsRequiredError` (418, or a key or crypto call on an `http:` URL),
`HemRemoteLockError` (503), `HemDeviceError` (500 and anything
unexpected), `HemTimeoutError`, `HemUnreachableError`, `HemAbortError`,
`HemValidationError` (input refused before sending), `HemProtocolError`,
`HemUnsupportedError`, `HemApprovalRejectedError`, `HemApprovalTimeoutError`
and `HemRelayError` (a cloud relay failed). Errors never contain the
passphrase, a login proof or a token.

Firmware 1.3.1 gives each status one meaning (OAS 334-358, 434-435):

- **404** is a path *or an object* that does not exist — an unknown key id,
  KID or log file: `HemNotFoundError`, a subclass of `HemDeviceError`.
- **406** means only that the operation failed: a flash write, a crypto
  failure, an upload that ended early, a refused remote approval, bad CBC
  padding. A missing key is a 406 only in two cases: `crypto.hmac` with a
  stored key still answers every failure with 406, and a key read
  (`GET /api/keymgmt/get`) answers 406 instead of 404 for a KID that does
  not exist when the key storage is full to its last chunk or the walk
  stops at a corrupted record length (OAS 4631-4637).
- **409** is every state conflict: not or already initialised, busy (a
  software install, or the disk format after provisioning, makes every call
  but `system.status()` and `system.version()` answer 409, OAS 157-166), the
  self-test failure state, a key that already exists, a read-only record, a
  key storage that is not ready or full: `HemDeviceStateError`, whose
  message names the causes that apply to the call. A refused key-storage
  reclaim is its subclass `HemDefragRefusedError`, with the device's
  report.
- **503** is a device soft-bricked by a check-in (action `B`):
  `HemRemoteLockError`, a subclass of `HemDeviceStateError`. The brick
  closes the device's listening sockets until power-up, so the 503 comes
  only on a connection that was still open, such as a kept-alive browser
  connection, for every request but `/api/system/checkin`; a new
  connection — every request of the library's Node.js transport — fails
  as `HemUnreachableError` (OAS 357, 1927-1932). The key-storage reclaim
  calls also answer 503 when the device has no RAM for the check right
  now.

Both new classes change outcomes of 0.2.1 (`docs/MIGRATION-1.0.md`, "A
missing key or KID is `HemNotFoundError`" and "A remotely locked device is
`HemRemoteLockError`"). `HemNotFoundError` extends `HemDeviceError`, so an
`instanceof HemDeviceError` check written for 0.2.1 still catches a 404;
but 0.2.1 raised `HemOperationFailedError` for a missing key, and that
check no longer matches it. `HemRemoteLockError` extends
`HemDeviceStateError`, not `HemDeviceError`, which 0.2.1 raised for a 503,
so an `instanceof HemDeviceError` check no longer catches a 503. The
`code` of both is new (`NOT_FOUND`, `REMOTE_LOCK`).

### Hardware builds: PPA and EPA

Firmware 1.3.1 has two release builds (OAS 26-35): the **PPA**, the USB key
with mass storage (factory address `192.168.7.1`, host name `my.ence.do`),
and the **EPA**, a module with one HEM chip per slot and no mass storage
(factory address `192.168.<100 + slot>.1`, OAS 592-606). The operations
marked "mass-storage hardware" in their documentation — the
attestation-certificate write, firmware and dashboard upload, check and
install, the storage calls, and audit-log listing and download — exist
only on a PPA. On an EPA they raise `HemUnsupportedError`: the EPA answers
them with 404 (the device's `HemNotFoundError` is the error's `cause`), and
an upload with 400 after the library's own name and size checks, so that
error names both causes, an EPA build or input the device refused
(OAS 78, 107). Attestation and the switch to USB mode exist on both builds.
`system.version()` reports the build in `hwv` (`PPA rev …`, `EPA rev …`).

## Daily usage: signatures, encryption, key exchange, audit logs

Milestone M2 adds the remaining key-management and crypto operations, the
configuration read and the audit log; milestone M4 adds what firmware 1.3.1
brought (X-Wing, HPKE, random bytes, KDF, OTP, the ECDH HKDF outputs, the
record-returning create and derive, the logger key challenge). Every call
below needs the per-key scope `keymgmt:use:<kid>` unless stated otherwise,
and is refused over plain HTTP. The M2 calls were verified on hardware in
October 2026 (firmware 1.2.2-DIAG; findings in `CHANGELOG.md`); on firmware
1.3.1 everything runs live against the local virtual HEM, and the first
release candidate of 1.0.0 ran on a physical 1.3.1 unit (M4B, December
2026).

```ts
// Keys: rename, import a peer's public key, derive a shared key on the device.
await hem.keys.update({ kid, label: 'tenant-42' });                 // field by field: an absent descr is kept, an empty one removes it
const peerKid = await hem.keys.import({ label: 'peer', pubkey: peerPublicKey, type: 'CURVE25519' });
const shared = await hem.keys.derive({ kid: myX25519Kid, label: 'shared', type: 'AES256', peer: { extKid: peerKid } });
const tenantKey = await hem.keys.derive({ kid: hmacParentKid, label: 'tenant-42', type: 'SHA2-256', hkdfSalt: tenantId }); // no peer: an HMAC SHA2 parent

// Signatures (ECDSA / EdDSA) and MACs: verification happens on the device.
const signature = await hem.crypto.sign({ kid: edKid, msg, alg: 'Ed25519' });
const ok = await hem.crypto.verify({ kid: edKid, msg, sign: signature, alg: 'Ed25519' }); // true | false
const macOk = await hem.crypto.hmacVerify({ kid, msg, mac });

// AES: the device generates the IV; the result carries what decryption needs.
const { ciphertext, iv, tag: gcmTag } = await hem.crypto.encrypt({ kid, msg, alg: 'AES256-GCM', aad });
const plaintext = await hem.crypto.decrypt({ kid, msg: ciphertext, alg: 'AES256-GCM', iv, tag: gcmTag, aad });

// Key exchange: ECDH, and post-quantum ML-KEM / ML-DSA.
const digest = await hem.crypto.ecdh({ kid: myX25519Kid, peer: { pubkey: peerPublicKey }, alg: 'SHA2-256' });
const secret = await hem.crypto.ecdh({ kid: rawModeKid, peer: { pubkey: peerPublicKey } }); // raw: mode ECDH_RAW or the raw_ecdh_enabled policy
const [encKey, macKey] = await hem.crypto.ecdhHkdf({ kid: myX25519Kid, peer: { pubkey: peerPublicKey }, alg: 'HKDF-SHA2-256', derivations: [{ info: encInfo }, { info: macInfo, length: 64 }] });
const { sharedSecret, ciphertext: kemCt } = await hem.crypto.mlkemEncaps({ kid: kemKid });
const { alg: kemSet, sharedSecret: sameSecret } = await hem.crypto.mlkemDecaps({ kid: kemKid, ct: kemCt }); // 1.0.0: an object, was the bare secret
const { signature: pq } = await hem.crypto.mldsaSign({ kid: dsaKid, msg });
const pqOk = await hem.crypto.mldsaVerify({ kid: dsaKid, msg, sign: pq });
const { signature: hashed } = await hem.crypto.mldsaSign({ kid: dsaKid, msg: sha256Digest, mode: 'HashML-DSA-SHA256' }); // MLDSA_MODES; ML-DSA-mu for long messages
// X-Wing (ML-KEM-768 + X25519): one token holding both key scopes; a 1120-byte ciphertext.
const xwing = await hem.crypto.xwingEncaps({ kid: mlkem768Kid, extKid: x25519Kid });
const { sharedSecret: xwingSecret } = await hem.crypto.xwingDecaps({ kid: mlkem768Kid, extKid: x25519Kid, ct: xwing.ciphertext });

// HPKE (RFC 9180, Base mode): seal to a stored key of mode HPKE, to an X-Wing pair or to anyone's public key; open with the HPKE-mode key.
const sealed = await hem.crypto.hpkeSeal({ kid: hpkeKid, msg, info, aad });           // { suite, enc, ciphertext }
const { plaintext: opened } = await hem.crypto.hpkeOpen({ kid: hpkeKid, enc: sealed.enc, ct: sealed.ciphertext, info, aad });
const toOutside = await hem.crypto.hpkeSeal({ pubkey: recipientX25519, kem: 'DHKEM-X25519', msg }); // any valid token; opens in any RFC 9180 library

// Random bytes (any valid token), KDF output from an HMAC SHA2 key, HOTP / TOTP on a SHA1 key.
const nonce = await hem.crypto.random(16);                           // 1..8192 bytes; 32 without a length
const okm = await hem.crypto.kdf({ kid: hmacKid, alg: 'HKDF', length: 32, salt, info });
const { code, step } = await hem.crypto.otpGenerate({ kid: otpKid, mode: 'TOTP', time: Math.floor(Date.now() / 1000) });
const check = await hem.crypto.otpVerify({ kid: otpKid, mode: 'HOTP', counter: nextCounter, code: userCode }); // { verified, step? }
```

- **OTP replays are yours to refuse.** The device keeps no replay state: a
  code verifies again until its step leaves the window. Store the `step`
  `crypto.otpVerify` returns per key and refuse a step that is not larger
  than the last accepted one; for HOTP continue from that step + 1.

- **ML-DSA runs one operation at a time.** The device waits up to 30 s
  for its ML-DSA lock, the same as the default request timeout: under
  concurrent ML-DSA use pass `{ timeoutMs: 65_000 }` or more, and expect
  `HemDeviceStateError` (409) when the lock is not obtained.
- **ML-KEM and X-Wing decapsulation never fail on a wrong ciphertext.** A
  correctly sized but tampered ciphertext gives another secret (implicit
  rejection); authenticate what you derive from the secret.
- **HPKE needs keys of mode `HPKE`.** A key pair that seals or opens must
  be created or derived with `mode: 'HPKE'` (a 403 otherwise; the error
  names that cause beside a missing scope); an imported public key seals
  without it. `hpkeOpen` takes the `kdf`, `aead`, `info` and `aad` of the
  seal, and any difference is `HemOperationFailedError` (406).
- **Verify operations return `true` or `false` and fail closed.** The
  result is the `verified` field of the device's 200 reply: `true` only for
  `"verified": true`. Every other reply raises — an error status (a missing
  key is `HemNotFoundError`, a busy ML-DSA engine `HemDeviceStateError`)
  and a 200 without a boolean `verified` (`HemProtocolError`); no error is
  ever read as `false`. `false` itself also covers a few device-side
  failures besides a bad signature or MAC, listed in each call's TSDoc.
- **`SECP*` keys need a usage mode.** The device gives a `SECP*` key created
  without `mode` no usage flag at all (it can neither sign nor run ECDH), so
  `keys.create`, `keys.import` and `keys.derive` send `mode: 'ECDH'` for
  those types unless you pass one; a signing key needs `mode: 'ExDSA'` or
  `'ECDH,ExDSA'`. A mode you pass is sent for any type: on firmware 1.3.1
  it also matters for `ED25519` (adds `ECDH`), `CURVE25519` / `CURVE448`
  (`ECDH_RAW`, `HPKE`) and `MLKEM*` (`HPKE`). Create and derive take six
  modes (`KEY_MODES`: also `ECDH_RAW`, `ECDH_RAW,ExDSA` — the raw ECDH
  secret without the `raw_ecdh_enabled` policy — and `HPKE`, an HPKE-only
  key, only for `HPKE_KEY_TYPES`); import takes the first three
  (`IMPORT_KEY_MODES`) and a public key of the exact length of its type
  (`IMPORT_PUBKEY_BYTES`). `SHA1` keys are OTP seeds.
- **Key records.** `keys.get` returns the stored record (label,
  description, creation time, type flags, public part); the listing also
  holds the device's TLS key and certificate and the `EXTAID` records of
  paired apps, and `keys.delete` deletes those too. A missing key is
  `HemNotFoundError` (404), a duplicate import `HemDeviceStateError` (409);
  a search with no match is an empty page. A description may not start
  with `EXTAID`, which firmware 1.3.1 reserves for pairing records.
- **Key derivation is reproducible.** `keys.derive` stores a key derived
  by HKDF-SHA512 (salt `hkdfSalt`, info `encedo-derive:v1:<target type in
  lower case>`) from the ECDH secret of the parent and a `peer`, or —
  without a peer — from the secret of an HMAC `SHA2-*` parent; anyone with
  the same inputs computes the same key (OAS 5142-5162). `SHA1` and
  `SECP*` targets derive; deriving the same key twice is
  `HemDeviceStateError` (409), an unsuitable parent or peer
  `HemOperationFailedError` (406). Keys derived under firmware 1.2.2 are
  not reproduced.
- **Agreed-key mode.** HMAC, HMAC verify, encrypt, decrypt, wrap and unwrap
  accept `peer: { extKid } | { pubkey }`: the device runs ECDH between your
  stored key and the peer and derives the working key itself — HMAC keys
  with the raw secret and then needs `alg`; the cipher and wrap operations
  derive through HKDF-SHA512 with the optional `hkdfSalt` and `hkdfCtx` (1
  to 128 bytes each; a context may not start with `encedo-`), so anyone
  with the secret computes the same key. The token scope stays that of
  your key.
- **Ciphers.** `AES*-CBC`, `AES*-GCM` and `CHACHA20-POLY1305` (no ECB on
  firmware 1.3.1). The device makes the IV — 16 bytes for CBC, 12 for GCM
  and ChaCha20-Poly1305 — and a stored key must have the key size of `alg`
  (`AES256` for ChaCha20-Poly1305), likewise the KEK of a wrap (`alg`
  defaults to `AES256`). CBC is not authenticated.
- **Configuration read:** `hem.system.config()` (scope `system:config`)
  returns the owner, hostname and address, origin allow-list, option flags
  and identity keys. Configuration write is below, under administration.
- **Audit log** (scope `logger:get`): `hem.logger.key()` gives the device
  log key and a signed device nonce, `hem.logger.keyChallenge(challenge)` a
  signature over your own 32- to 64-byte challenge, and
  `verifyLoggerKeyProof(reply, challenge?)` checks either proof locally
  (Ed25519 over `encedo-logger-key:v1:` and the nonce, through Web Crypto);
  `hem.logger.list({ offset, limit })` pages the file ids with the listing
  statistics (`total` downloadable files, the `current` session's id);
  `hem.logger.download(id)` returns one file **byte for byte** with a
  `text()` view — the library never parses log lines, because every line is
  signed over its exact bytes — and refuses a body cut short of its
  `Content-Length`. Listing and download exist only on hardware with mass
  storage; elsewhere they raise `HemUnsupportedError`.

## The full specification: administration, provisioning, upgrades, storage, pairing

Milestones M3 and M4 bind the remaining operations (M4: the factory wipe
form, the EPA bootstrap, the attestation nonce and signed attestation
token, the key-storage reclaim, the firmware support check). None of them
is needed for daily use; most change the device, several cannot be undone, and the ones
marked so exist only on hardware with mass storage (elsewhere they raise
`HemUnsupportedError`). The dangerous actions — the wipe, provisioning, the
attestation-certificate write, firmware install, shutdown, the key-storage
reclaim start — are separate,
explicitly named calls; no option on another call can trigger them, and
`updateConfig` refuses any field outside the general settings.

**Administration** (scope `system:config`):

```ts
await hem.system.updateConfig({ origin: 'https://app.example.com', trustedBackend: false }); // only the given settings are sent
const { csr } = await hem.system.generateCsr();                         // DER bytes, from the device's stored TLS key
const { rebootRequired } = await hem.system.importTls({ crt: derChain }); // or { emp, key, crt } (PPA only) for a device without TLS material
await hem.system.selftest();                                            // about 5 s; updates the latched fault state
const { genuine, crt } = await hem.system.attestation();                // every build, any valid token; DER bytes
```

`importTls` renews the device certificate explicitly; on firmware 1.3.1 a
certificate delivered by check-in (`newcrt`) replaces it too. The bundle
form `{ emp, key, crt }` works only on a PPA. It works over plain HTTP,
which a device without TLS material needs, and the new material is served
after a reboot; on a PPA that is not initialised it is the HTTPS bootstrap,
accepted once per power-up, and a certificate alone is refused there
before sending. Changing `storageDisk0Size` reformats the
storage. An EPA that is not initialised gets its TLS key and its
attestation-key seed through `hem.system.bootstrapEpa({ tls, att })`.

A PPA whose TLS material is gone — after the upgrade from firmware 1.2.2,
or after a factory wipe — serves plain HTTP only; `hem.system.recoverTls()`
restores it the way hem-tool's recovery does: the device's attestation
token goes to the Encedo provisioning cloud (`tlsRecoveryRelay` replaces
it), the bundle it issues, with the private key encrypted to the secure
element, is written to the device unchanged, and a reboot brings HTTPS
back. An EPA is refused before any request to the cloud.

`hem.auth.changePassphrase(newPassphrase)` rotates the device's user key to
the one derived from the new passphrase. On firmware 1.3.1 a user session
proves the current passphrase too (the client uses the key it logged in
with); afterwards the client logs in with the new one. A client constructed
with the master passphrase sets a new user passphrase without the old one
(recovery) and keeps its master credential. A refused proof raises
`HemBadRequestError` and leaves the key unchanged; it is not retried
automatically, since it spends the attempt's single-use nonce. After a 401
the call runs once more with a new login and a new nonce. `hem.system.wipe()` erases every key and the
configuration and reboots the device not initialised; it cannot be undone,
it works over plain HTTP and in a fault state, and the client is logged out
afterwards. On a PPA the classic wipe keeps the TLS boot files and the web
UI; `hem.system.wipe({ mode: 'factory' })` also formats the internal disk,
so the web UI must be uploaded again and TLS material restored.

**Power control** — `hem.system.reboot()`, `hem.system.shutdown()`
(scope `system:shutdown`), `hem.system.rebootIntoUsbMode()` and
`hem.system.installFirmware()` make the device close the connection and
restart. They resolve with `{ acknowledged }`: `true` when the device
answered 200 first, `false` when the connection simply dropped after the
request went out (`HemUnreachableError.requestSent` tells the two apart on
the Node.js transport). Every cached token is dropped afterwards; the
credential is kept and the next call logs in again. After a shutdown the
device needs a physical power cycle.

**Key-storage reclaim** (scope `system:config`; milestone M4). Firmware
1.3.x keeps keys in an append-only store: creating or updating a key
appends a record, and a deleted or replaced record leaves space behind that
only a reclaim gives back (OAS 524-529, 4016-4026). A store that has run full answers key
creation with 409 (`HemDeviceStateError`). The reclaim is two calls: a
read-only check, and the start, which restarts the device.

```ts
const report = await hem.system.defragCheck();                // read-only: keys, deleted, invalid, broken, reclaimable, …
if (report.reclaimable) {
  const { started } = await hem.system.defragStart();         // 202: requested; the device restarts and reclaims at boot
}
```

`defragStart` resolves with `{ started, acknowledged, report? }`:

- `started: false` when there was nothing to reclaim (200): no restart, the
  tokens stay;
- `started: true` when the device restarts (202, or a connection that
  dropped after the request went out): every cached token is dropped, the
  credential is kept;
- `HemDefragRefusedError` (409) when records fail their check (the
  report's `invalid` is not 0), with the report (without one when the
  device could not allocate it).

Both calls raise `HemRemoteLockError` (503) when the device has no free RAM
for the check right now: retry later (OAS 357). A broken key chain
(`system.status()` reports `keystore: "broken"`) is tolerated by the device;
the keys inside its broken ranges are already unreadable and the reclaim
removes them for good, while every other key keeps its key id, label and
material.

**Upgrades** (scope `system:upgrade`, mass-storage hardware): upload, verify,
install, each a call of its own — uploading or verifying never installs.

```ts
await hem.system.uploadFirmware(image);                       // Uint8Array, Blob or stream; at most 3 MiB, named firmware.bin
const { verified } = await hem.system.checkFirmware();        // starts the device's check and polls it to the end
if (verified) await hem.system.installFirmware();             // reboots into the bootloader; nothing answers afterwards

await hem.system.uploadDashboard(webrootTar);                 // at most 16 MiB
if ((await hem.system.checkDashboard()).verified) await hem.system.activateDashboard();
```

A `Blob` or a stream is read to the end before the request goes out: the
device needs a `Content-Length` and a browser's `fetch` cannot stream a
request body to it. `checkFirmware` and `checkDashboard` take
`{ intervalMs, totalTimeoutMs }`; the overall limit raises
`HemTimeoutError`, the signal `HemAbortError`.

**Factory-fresh device.** Before provisioning there is no key to log in
with, so configuration write, attestation, self-test, reboot, USB mode and
the upgrade calls are sent without a token when the device reports itself
uninitialised; shutdown always needs one. Provisioning is one shot:

```ts
const fresh = new HemClient({ url: 'http://192.168.7.1' }); // no passphrase yet; plain HTTP is fine here
await fresh.system.checkin();                               // the device clock must be set first
const { instanceid } = await fresh.auth.provision({
  userPassphrase, masterPassphrase,
  config: {
    user: 'owner', email: 'owner@example.com', hostname: 'my.ence.do', origin: '*',
    trustedTime: true, trustedBackend: true, allowKeysearch: true,
    policy: ['pubkey_in_list'],                             // optional, set once: raw_ecdh_enabled, pubkey_in_search, pubkey_in_list
    // storage: { ip: '192.168.7.1/24', storageMode: 81, storageDisk0Size: 8388608, dnsd: false }, // mass-storage hardware (PPA)
  },
});
```

The two passphrases become the user and master keys (derived as for login,
salted with the device's identity key); the master key signs the
provisioning. The device policy is set here once and cannot be changed
afterwards; the self-test mode is not sent, so the device keeps CC mode.
`user` and `email` take up to 63, `hostname` 55 and `origin` 127 bytes of
UTF-8. The `system:config` token the device issues is cached
(`tokenIssued` says whether there was one); construct a client with the
user passphrase to go on. On mass-storage hardware the device formats its
disks after the reply and answers every call except `system.status()` and
`system.version()` with 409 (`HemDeviceStateError`) until that is done;
`provision` does not wait. A device that is already initialised refuses
with 409 too. The
attestation-certificate write (`hem.system.writeAttestationCertificate`)
is a factory step for an uninitialised device that holds no certificate.

**Storage** (mass-storage hardware): `hem.storage.lock(slot)` hides a slot
from the USB host; `hem.storage.unlock(slot, 'ro' | 'rw')` exposes it, and
`{ plainPath: true }` sends the plain `/api/storage/unlock`, where the device
takes the mode from the scope. The slot and the mode are carried by the
token's scope (`storage:disk<slot>`, `storage:disk<slot>:rw`), so each call
logs in for exactly that. An unlock is not lasting: a USB bus reset locks
disk 1 again.

**Pairing a phone** (scope `auth:ext:pair`, a passphrase client — the
device demands the user role):

```ts
const pending = await hem.auth.beginPairing();   // registers the pairing with the Encedo broker
drawQrCode(pending.payload);                     // the text the Encedo app scans: link, hash, user, email, hostname
const { kid, code } = await hem.auth.waitForPairing(pending); // compare `code` with the app's display
```

`hem.auth.pair({ onReady })` does both. The device stores the app's key as
a key record whose description is `EXTAID` plus the pairing id; it pairs any
number of apps but seals approval requests for the first 8 only, and an
app that is already paired is refused with `HemDeviceStateError` (409).
Removing a pairing is `hem.keys.delete(kid)`. The lower-level device calls are
`auth.pairingRequest`, `auth.pairingReply` and `auth.identityProof`;
`pairingRelay` replaces the broker (`null` disables the operation).

## Checking compatibility with the device firmware

<!-- implements: REQ-API-010, REQ-API-015, REQ-SYS-033 -->

The package exports the API version it was written for, `HEM_API_VERSION`
(`'1.3.1'`, the `info.version` of the contract). The API has no version
negotiation; the device reports its firmware through `system.version()`,
and `system.checkFirmwareSupport()` checks it:

```ts
import { HemUnsupportedError } from '@kajtomato/encedo-hem-sdk';

try {
  const { firmware } = await hem.system.checkFirmwareSupport(); // GET /api/system/version, no token
  console.log(`firmware ${firmware.major}.${firmware.minor}.${firmware.patch}`);
} catch (error) {
  if (!(error instanceof HemUnsupportedError)) throw error;
  console.error(error.message); // firmware older than 1.3.0: use release 0.2.1, or upgrade (see below)
}
```

The check reads the `v<major>.<minor>.<patch>` part of `fwv`, the firmware
name from the signed image footer (`Encedo nGINE FW v1.3.1`, `APP_NAME`,
OAS 14; DIAG builds and the virtual HEM append `-DIAG` or `-sim`). It
accepts `MIN_FIRMWARE_VERSION` (`'1.3.0'`) and newer, raises
`HemUnsupportedError` naming the found version for anything older, and
`HemProtocolError` when `fwv` holds no version. No other call runs it —
the library never probes the version on its own; call it once, before a
session's real work. It works in any device state, also uninitialised.

<!-- implements: REQ-API-021 — the package version, as opposed to the contract version -->

`HEM_API_VERSION` is the version of the device API contract
(`ref/api/hem-api-1.3.1.yaml`, `info.version`), not of this package. The
package's own version is read from its `package.json`, which the package
exports as a subpath:

```ts
import { HEM_API_VERSION } from '@kajtomato/encedo-hem-sdk';
import pkg from '@kajtomato/encedo-hem-sdk/package.json' with { type: 'json' };

console.log(`SDK ${pkg.version}, device API ${HEM_API_VERSION}`);
```

In TypeScript, with `module: "nodenext"` the `with { type: 'json' }`
clause is required, and the import fails if `resolveJsonModule` is set to
`false`.

**Supported firmware.** Version 1.x of this package supports firmware 1.3.x
only. Devices that stay on firmware 1.2.2 use 0.2.1, the last release for
that firmware. A device upgraded from 1.2.2 to 1.3.1 cannot read its old
key storage: its keys, TLS key and certificate included, are gone and HTTPS
does not start until it is **wiped and initialised again** (`system.wipe()`
over plain HTTP, then `auth.provision`; OAS 452-463).

<!-- implements: REQ-API-016 — the README links the migration notes -->

**Versioning.** Release 1.0.0 is the one release that removes or changes
parts of the 0.2.1 API where firmware 1.3.1 requires it; every such change
is listed with what to do in
[`docs/MIGRATION-1.0.md`](docs/MIGRATION-1.0.md). Within 1.x the public
surface only grows: a 1.x release adds calls and fields but never removes
or changes one of 1.0.0.

## The device clock and check-in

Login fails with `403` while the device clock is not set. The clock is not
set after a cold boot or a wipe, and it runs fast. Only a **check-in** with
the Encedo backend sets it. By default the client runs one check-in through
`https://api.encedo.com/checkin` when a login fails for that reason, then
logs in again. Your process therefore needs outbound access to
`api.encedo.com`. `client.system.checkin()` runs a check-in on demand.
`checkinRelay` replaces the backend path; `checkinRelay: null` or
`clockRecovery: false` disables it.

A check-in reply can carry management actions (lock, wipe, soft-brick, forced
upgrade). The device runs them when its trusted-backend option is on. See the
documentation of `system.postCheckin`.

## Mobile approval

A paired Encedo mobile app can approve access instead of a passphrase:
`new HemClient({ url, mobileApproval: true })`. Each token is then requested
from the phone through the Encedo notification broker
(`https://api.encedo.com/notify`). The broker learns your IP address. The
lower-level steps are `client.auth.beginApproval`, `pollApproval`,
`waitForApproval`, `requestApproval` and `redeemApproval`; an approved
request yields `{ scope, scopes, role, expiresAt }`, never the token. One
approval can cover a scope set of up to 8 values.
`approvalRelay` replaces the broker. An optional `ctx` (1 to 64 bytes of
UTF-8) is bound into the request on firmware 1.3.x: the app's reply must
carry the same `ctx`, or redeeming it fails with `HemUnauthenticatedError`
(401). Set one only when the approving app is known to return it.

## Using the library in a browser

<!-- implements: REQ-NET-011 -->

A browser adds an `Origin` header to every request. The device checks that
origin against its **origin allow-list** and answers **`412`** (and closes
the connection) when it is not on the list. Any endpoint can do this, the
CORS preflight included. It cannot change the list for you: **putting your
page's origin on the device's allow-list is your responsibility.**

- **Where the list is set:** the `origin` field of the device configuration,
  at most 127 characters, factory default `*`. It is given once at
  provisioning (`auth.provision`, `config.origin`). It can be changed later
  through a configuration write (`POST /api/system/config`, scope
  `system:config`): `hem.system.updateConfig({ origin: '*' })`, and read
  back with `hem.system.config()` (`origin`).
- **Match rules** (firmware 1.3.1, OAS 173-182): the list is space-separated;
  each entry is compared, case-insensitively, with the part of the `Origin`
  after `scheme://` — host and port, the scheme is ignored. `*` matches any
  origin. `*.example.com` matches exactly one extra label in front
  (`app.example.com`, not `example.com` and not `a.b.example.com`), and an
  origin with a port only when the entry carries that port
  (`*.example.com:8443`). Anything else is an exact host[:port], such as
  `app.example.com` or `localhost:8080`. An origin without `://` — the
  `null` origin of a `file://` page or a sandboxed frame — never matches,
  and an empty list refuses every origin. An `Origin` over 256 characters
  is answered with 400 instead (OAS 184-187).
- **What you see on a refusal:** outside a browser (Node.js sending an
  `Origin` header itself) the 412 raises **`HemOriginRejectedError`**.
  In a browser it does not: since firmware 1.3.1 the 412 carries no
  `Access-Control-Allow-Origin` (OAS 180-183), so the browser blocks the
  response, its `fetch` rejects, and the library reports a transport
  failure, **`HemUnreachableError`** — the same as a device that cannot be
  reached. If a page that worked stops reaching the device, check the
  allow-list first. (This browser outcome follows from the reference; it was
  confirmed on the physical device at milestone M4B, December 2026.)
- **Headers:** the device's preflight allows only `Content-Type`,
  `Authorization` and `X-Request-ID`, plus `Content-Disposition` on a PPA
  (OAS 195-199). The library sends nothing else: `Content-Type` with a body,
  `Authorization` on authenticated calls, `Content-Disposition` on uploads
  (PPA only) and `X-Request-ID` only when you give a call a `requestId`.
  The device echoes that ID, but sends no `Access-Control-Expose-Headers`
  (OAS 194), so a page cannot read the echo.
- **No credentials.** The device sends no `Access-Control-Allow-Credentials`
  (OAS 193-194), and the library asks the browser for no cookies or other
  credentials; the token travels in `Authorization`.
- **Private Network Access:** a PPA answers a preflight that carries
  `Access-Control-Request-Private-Network: true` with
  `Access-Control-Allow-Private-Network: true` (OAS 199-202); an EPA does
  not.
- **HSTS** is off by factory default (OAS 330). Turned on
  (`hem.system.updateConfig({ hsts: true })`), it makes a browser that has
  seen the header send every later `http://` request to that host name as
  `https://` — which matters for the plain-HTTP wipe after the upgrade from
  firmware 1.2.2 (see the TLS section below).
- **The browser asks the user first.** The device sits on a local address
  (`192.168.7.1`, also behind `my.ence.do`). Chromium-based browsers let a
  page from any other origin reach a local address only after the user
  allows "local network access" for that site; until then every device call
  fails with `HemUnreachableError` before anything is sent. A page served
  by the device itself is not affected.
- **Idle connections are closed.** The device's DoS protection, on by
  factory default, closes a connection whose request headers have not
  arrived within 2 s of the connection start or of the previous reply, with
  no HTTP status (OAS 52, 424). A browser's pre-opened or kept-alive idle
  connection is closed that way and the browser opens a new one; nothing to
  do on your side. The library itself, on Node.js, opens one connection per
  request.

History, firmware 1.2.2: verified on a device from headless Chromium 153: with
local network access allowed, pages at `https://app.example` and
`http://localhost:8080` logged in, listed keys and ran a check-in; the
device's preflight allowed the request, and both cloud relays
(`api.encedo.com/checkin` and `/notify`) accept browser origins.

## Trusting the device's TLS certificate

<!-- implements: REQ-NET-012 -->

The library has **no TLS option**. TLS trust is the job of the `fetch` you
pass in (`new HemClient({ url, fetch })`). Default trust works when the
device presents a valid public-CA certificate and you address it by the name
in that certificate (for example `https://my.ence.do`). For a private or
self-signed certificate, or for connecting by IP address, supply your own
`fetch`. The library does **not** recover automatically from an expired
device certificate; renew it on the device.

On Node.js the library does not use Node's built-in `fetch` for the device:
by default the client sends through its own `node:https` transport, with
system trust and one connection per request. That transport was needed for
firmware 1.2.2, which matched header names case-sensitively; firmware 1.3.1
does not (OAS 51), and the transport is kept because it reports whether a
request was sent before a connection dropped (the restart operations rely on
it) and because the device has only 3 HTTPS workers, which an idle
kept-alive connection would hold for 2 s (OAS 45-46, 52). The device speaks
TLS 1.3 only, with `TLS_CHACHA20_POLY1305_SHA256` and
`TLS_AES_256_GCM_SHA384` (OAS 46); Node's defaults offer both. A handshake
that fails — an untrusted, expired or mismatched certificate — gets no HTTP
reply (OAS 48) and raises `HemUnreachableError` with the TLS error as its
`cause` (for an expired certificate, code `CERT_HAS_EXPIRED`). For other
trust, `createNodeFetch` builds a `fetch` on that same transport (both
methods below were tried against a local HTTPS server with a self-signed
certificate, through this library; every live run against the virtual HEM
uses the first one):

**A certificate the runtime rejects** (private or self-signed CA): trust that
CA for device requests only.

```ts
import { readFileSync } from 'node:fs';
import { HemClient, createNodeFetch } from '@kajtomato/encedo-hem-sdk';

const hem = new HemClient({
  url: 'https://my.ence.do',
  fetch: createNodeFetch({ ca: readFileSync('device-ca.pem') }),
});
```

Alternatively, `NODE_EXTRA_CA_CERTS=device-ca.pem node app.js` adds the CA to
Node's trust for the whole process, which the default transport uses too.

**Connecting by IP address** (for example `https://192.168.7.1`, where the
certificate names `my.ence.do`): check the certificate against the name it
carries.

```ts
const hem = new HemClient({
  url: 'https://192.168.7.1',
  fetch: createNodeFetch({ servername: 'my.ence.do' }), // add `ca` too if the CA is private
});
```

`createNodeFetch({ rejectUnauthorized: false })` accepts any certificate —
for a laboratory only.

**Browsers offer no such override.** A page can reach the device only when
the browser itself trusts the certificate for the address used. Browsers
use their own `fetch`; the
`node:https` and `node:http` imports exist only for Node and are dynamic —
if your bundler complains about them, mark them external.

The cloud relays use their own `fetch` (the global one by default), so a
relaxed device `fetch` is never used for `api.encedo.com`.

**After the upgrade from firmware 1.2.2** the device cannot read its old TLS
key and certificate, so it serves **no HTTPS until it is wiped and
initialised again** (OAS 452-463); the wipe therefore goes over plain HTTP
(`new HemClient({ url: 'http://192.168.7.1' })`, then `system.wipe()`), and
`docs/MIGRATION-1.0.md` has the whole path. HSTS is off by factory default
(OAS 330). If it was on, a browser that has seen the header turns every
`http://` request to that host name into `https://` until the header's
`max-age` runs out (six months on 1.3.1, a year on 1.2.2; OAS 422), and the
plain-HTTP wipe from a browser page then fails: run it from Node.js, which
keeps no HSTS state, or address the device by its IP address.

## Development

```sh
npm install
npx playwright install chromium   # once, for the headless-browser test run
npm run check                     # build, type-check, unit tests in Node 24 and Chromium
```

Unit tests use a substituted `fetch` and need neither a device nor a network.

### Device tests

Tests under `tests/integration/` talk to a HEM. They are never part of
`npm test`, `npm run check` or CI; they have their own command and are
skipped — reported as skipped, not failed — unless `EHEM_TEST_URL` is set.

From 1.0.0 the unattended target is a **local virtual HEM**: a fresh
[hem-playground](https://github.com/encedo/hem-playground) module that the run
starts on this machine's loopback (Docker), initialises through the library's
own provisioning, tests on both device-policy legs and throws away again:

```sh
npm run live:local                   # both legs; or: npm run live:local -- --policy none|all
```

The module is published on `127.0.0.1` and `[::1]` only, at
`https://test.localhost:18443` (`EHEM_PLAYGROUND_PORT` changes the port), from
the hem-playground commit in `scripts/hem-playground.pin`; each leg runs the
init helper, the integration suite (`tests/integration/`) and the disposable
suite (`tests/disposable/`), then checks the logs for the generated
passphrases. The run contacts `api.encedo.com` for the check-ins.

The same suites run against another target by hand, with only these variables
(`tests/README.md` has every rule, the guards and the scripts):

```sh
export EHEM_TEST_URL=https://test.localhost:18443
export EHEM_TEST_PASSPHRASE='…'
export EHEM_TEST_CACERT=tmp/playground/caddy-root.crt   # or EHEM_TEST_INSECURE=1; default: system trust
npm run test:integration
```

The live suites refuse a hosted playground module (`*.playground.ence.do`) and
any firmware that is not 1.3.x before they send anything else. Only the test
harness reads these variables; the library never reads the environment. Where
the virtual HEM answers differently from the reference, the difference is
logged in [docs/FW-1.3.1-DIFFERENCES.md](docs/FW-1.3.1-DIFFERENCES.md) and
settled on the physical device.

Tests under `tests/disposable/` wipe, re-initialise, reboot and shut the module
down. They run (`npm run test:disposable`, part of `npm run live:local`) only
against a loopback module the run created itself, behind the opt-in
`EHEM_TEST_DISPOSABLE=1`.

Tests under `tests/attended/` need a person at the device or the phone: they
push notifications, or wait for a power cycle. Each needs
`EHEM_ALLOW_DISRUPTIVE=1` in addition, is started by file, and prints what it
is about to do before doing it:

```sh
EHEM_ALLOW_DISRUPTIVE=1 npm run test:attended -- tests/attended/<name>.test.ts
```

Device tests create keys only with labels starting with `EHEMTEST` and delete
them afterwards; no other key on the device is modified.

How work is planned and traced is described in
[REQUIREMENTS-MANAGEMENT.md](REQUIREMENTS-MANAGEMENT.md); the design is in
[ARCHITECTURE.md](ARCHITECTURE.md).

## License

MIT, see [LICENSE](LICENSE).
