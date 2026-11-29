---
id: REQ-API-009
title: Secrets never logged, stored or put into error messages
status: needs-reverify
priority: must
revision: 8
source: start_point G13; ARCHITECTURE.md §1; user decision 2026-11-29 (standing approval); ref/api/hem-api-1.3.1.yaml (OAS 6144, 6435, 6575, 6739, 5572, 6872-7005, 7006-7332, 7488 operations that return secret material)
depends_on: []
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#1-decisions-fixed", "ARCHITECTURE.md#52-session-behaviour"]
---

# Secrets never logged, stored or put into error messages

The library SHALL NOT write passphrases, derived keys, shared secrets,
secret operation outputs or bearer tokens to any log, console, storage or
error message.

**Rationale:** The library handles the credential that unlocks an HSM.
Anything it leaks into logs or error reports ends up in places with weaker
protection than the process memory. Firmware 1.3.1 adds operations whose
replies are secret material: ECDH outputs (raw `Z` and the hashed / HKDF
outputs) [OAS] 6575, `crypto/kdf` [OAS] 6739, HMAC OTP [OAS] 5572,
`crypto/random` [OAS] 6872-7005, the ML-KEM and X-Wing shared secrets
[OAS] 7006-7332 and the HPKE-opened plaintext [OAS] 7488, besides the
decrypted and unwrapped data of 1.2.2 [OAS] 6144, 6435. A reply of such an
operation that fails to parse (a missing required field) must not carry the
rest of the reply into the error, because the fields it does carry are the
secret. "Secret operation output" is added to the statement for that
reason. Introduced in M1; revised in M4 for firmware 1.3.1 — re-approved:
user decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] A static check shows `src/` contains no console output and no use of
      persistent storage (web storage, IndexedDB, files, environment
      variables).
- [x] A unit test inspects the error of a failed login — message, properties
      and JSON form — and finds neither the passphrase, the eJWT nor a
      token.
- [x] A unit test does the same for a failed authenticated call and finds no
      token.
- [x] For every operation whose reply carries secret material (decrypt,
      unwrap, ECDH, KDF, OTP, random, ML-KEM encapsulate / decapsulate,
      X-Wing encapsulate / decapsulate, HPKE open), a unit test feeds a 200
      reply with a required field missing and a non-JSON 200 reply, and
      finds neither the secret value nor its base64 text in the error's
      message, properties or JSON form. — closed by STEP-M4A-190 (2026-11-29) with HPKE open (`tests/unit/crypto-hpke.test.ts`); the others: decrypt, unwrap, ECDH (STEP-M4A-150 / -160), KDF, OTP, random (STEP-M4A-170), ML-KEM and X-Wing (STEP-M4A-180).
- [x] The passphrase-change call with the current-key proof leaves neither
      the current nor the new passphrase in any error it raises. — STEP-M4A-090 (2026-11-29): `tests/unit/passphrase-change.test.ts` (400, 401, 403, 406, 409, a read without `spk`, a non-JSON reply: message, properties, JSON form, stack and causes).
