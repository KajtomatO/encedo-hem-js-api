# Known issues

Device, firmware and library defects found while building this library, and
firmware 1.3.1 behaviours that callers trip over although the reference
documents them. Issues already recorded by the C SDK
(https://github.com/KajtomatO/encedo-hem-c-api) are cited from that repo,
not copied; add an entry here only when it affects this library differently
or is newly found. Firmware 1.2.2 findings are in `CHANGELOG.md` (0.1.0 and
0.2.1) and in ARCHITECTURE.md §6 (the quirks table); the contract is
`ref/api/hem-api-1.3.1.yaml`, cited as `OAS <line>`.

From M4 the live suites run on a virtual HEM (hem-playground). Where it
answers differently from the firmware 1.3.1 reference, or cannot show a
reference behaviour, the difference is recorded in
[docs/FW-1.3.1-DIFFERENCES.md](docs/FW-1.3.1-DIFFERENCES.md), not here; an
entry moves here when the physical device confirms a defect.

<!-- Entry format (newest OPEN entries first, RESOLVED at the bottom):

## OPEN — <short title> (fw <version>)

**Status:** <open / mitigated / resolved> · **Affected:** <REQ IDs, endpoints, environments>

### Symptom
<what is observed, with reproduction and date>

### What it is NOT
<hypotheses ruled out, with evidence>

### Root cause
<if known; cite §8 sources (REQUIREMENTS-MANAGEMENT.md)>

### Mitigation (client-side)
<what the library does about it; REQ IDs>

### Upstream (firmware) fixes to file
<concrete asks for the vendor>

### Update (YYYY-MM-DD)
<appended findings; never rewrite earlier text>

-->

## OPEN — ML-DSA runs one operation at a time, and its lock wait equals the default timeout (fw 1.3.1)

**Status:** open (documented firmware behaviour) · **Affected:** REQ-OPS-013,
REQ-OPS-014, REQ-NET-007; `POST /api/crypto/pqc/mldsa/sign`, `…/mldsa/verify`; every environment

### Symptom
Under concurrent ML-DSA use a call waits for the device's ML-DSA lock for up
to 30 s and then answers 409 (OAS 502). The library's default request
timeout is also 30 s (`DEFAULT_TIMEOUT_MS`), so a waiting call can end as
`HemTimeoutError` on the client before the device's 409 arrives, and the
caller cannot tell whether the operation ran.

### Root cause
One ML-DSA context in the firmware, guarded by a lock with a 30 s wait
(OAS 502); a busy lock is 409 since 1.3.1 (was `verified: false` on verify).

### Mitigation (client-side)
The README and the TSDoc of `crypto.mldsaSign` / `crypto.mldsaVerify` say
it: pass `{ timeoutMs: 65_000 }` or more where ML-DSA calls can overlap, and
handle `HemDeviceStateError` (409) as "busy, try again". The client already
sends one request at a time per client; two clients (or processes) on one
device still contend.

## OPEN — ML-KEM and X-Wing decapsulation succeed on a tampered ciphertext (fw 1.3.1)

**Status:** open (by design, FIPS 203 implicit rejection) · **Affected:**
REQ-OPS-012, REQ-OPS-022; `POST /api/crypto/pqc/mlkem/decaps`, `…/xwing/decaps`

### Symptom
A correctly sized but altered or wrong ciphertext decapsulates with 200 to
a different, pseudo-random shared secret (OAS 7109-7111); nothing reports
the tampering.

### What it is NOT
Not a library or device fault: FIPS 203 requires implicit rejection. A
ciphertext of the wrong size is refused (400, and the library checks the
size before sending).

### Mitigation (client-side)
Documented in the README and the TSDoc of the decapsulation calls:
authenticate what you derive from the secret (an AEAD tag, a MAC or HPKE,
whose open fails with 406 on a wrong `enc`).

## OPEN — Key storage is append-only; space comes back only through a reclaim that restarts the device (fw 1.3.1)

**Status:** open (documented firmware behaviour) · **Affected:**
REQ-KEY-001, REQ-KEY-006, REQ-KEY-007, REQ-SYS-038, REQ-SYS-039;
`keymgmt/create`, `update`, `delete`, `derive`, `import`; `system/defrag/*`

### Symptom
Creating or updating a key appends a record; deleting or replacing one
leaves a hole. A store that keeps creating and deleting keys runs full, and
key creation then answers 409 (OAS 349, 524-529). A broken key chain is
tolerated and reported as `keystore: "broken"`; the keys inside its broken
ranges are lost.

### Mitigation (client-side)
`system.defragCheck()` reports what a reclaim would give back;
`system.defragStart()` requests it, and the device restarts to run it
(every token dies; the library drops its cached tokens). The live suites
delete what they create and run on a fresh module per run, so they do not
fill the store. Updated records may move in the listing (OAS 4898-4899):
do not rely on the list order (difference-log row D-19).

## OPEN — Idle connections are closed after 2 s without a reply (fw 1.3.1)

**Status:** open (documented firmware behaviour) · **Affected:**
REQ-NET-011, REQ-NET-013; every endpoint, browsers and pooled HTTP clients

### Symptom
A connection whose request headers do not arrive within 2 s of the
connection start or of the previous reply is closed with no HTTP status
(OAS 52; the DoS protection, on by factory default, bounds the header block
the same way, OAS 424). A pooled or kept-alive idle connection reused after
that fails as a transport error.

### Mitigation (client-side)
The library's Node.js transport opens one connection per request, so it
never reuses an idle connection. A caller-supplied `fetch` with a
connection pool should keep idle sockets for less than 2 s or retry a
request that failed before it was sent; browsers open a new connection by
themselves.

## OPEN — Logins are slow on purpose, and slower after failures (fw 1.3.1)

**Status:** open (documented firmware behaviour) · **Affected:**
REQ-AUTH-001, REQ-AUTH-006, REQ-AUTH-027; `POST /api/auth/token`,
`POST /api/auth/ext/token`

### Symptom
Every reply of the login proof, `POST /api/auth/token`, is delayed to at
least 500 ms after the request reached the handler; after more than three
failures the minimum is 1500 ms, until a success arrives more than 15 s
after the last failure. The failure counter is shared by every client of
the device (OAS 734-739). The challenge, `GET /api/auth/token`, is not
delayed (OAS 646), so a passphrase login takes at least about 500 ms, or
1500 ms after more than three failures. The token exchange of a remote
approval, `POST /api/auth/ext/token`, has the same padding with its own
device-wide counter of remote failures; its 400, 403 and 409 are neither
delayed nor counted (OAS 1440-1444).

### Mitigation (client-side)
The session caches tokens (8 hours by default, at most 12) and logs in once
per scope or scope set; `auth.login([...])` obtains one token for up to 8
scopes with one login. Per-key crypto scopes cost one login per key, so a
caller that uses many keys should prefetch their scopes in sets. A wrong
passphrase slows every other client of the device for a while.
