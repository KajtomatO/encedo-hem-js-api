---
id: REQ-OPS-015
title: ECDH-agreed keys for HMAC, cipher and wrap
status: verified
priority: must
revision: 8
source: start_point M2.1; user decision 2026-11-29 (standing approval); ref/api/hem-api-1.3.1.yaml (OAS 85-86, 385-387, 497-501, 5306-5317, 5348-5351, 5405-5410, 6000-6012, 6305-6316, 11642-11679, 11724-11749); ref/api/hem-api-1.2.2.yaml (history); https://github.com/KajtomatO/encedo-hem-c-api
depends_on: ["REQ-OPS-001", "REQ-OPS-002", "REQ-OPS-003", "REQ-OPS-005", "REQ-OPS-008", "REQ-OPS-009", "REQ-API-019"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# ECDH-agreed keys for HMAC, cipher and wrap

The HMAC, cipher and wrap operations SHALL each accept, in addition to a
stored key alone, a key agreed by ECDH between the stored key and a peer
public key that is given either as a stored key id or as raw bytes.

On the wire the peer is `ext_kid` or `pubkey`, exactly one of them, with
the raw form of REQ-OPS-010 [OAS] 11642-11660. The device then derives the
working key itself [OAS] 5306-5317, 6000-6012, 6305-6316:

- **HMAC** (hash and verify): the raw ECDH secret is the HMAC key and `alg`
  is required; there is no HKDF input.
- **Cipher and wrap:** HKDF-SHA512 with the secret as IKM, the optional
  `hkdf_salt` as salt, and as info a fixed label followed by the optional
  `hkdf_ctx` — `encedo-encrypt:v1:<algorithm in lower case>:` for encrypt
  and decrypt, `encedo-wrap:v1:aes<bits>:` for wrap and unwrap — with the
  key size of `alg` as output length.
- **HKDF inputs:** `hkdf_ctx` and `hkdf_salt` are 1..128 bytes each; an
  `hkdf_ctx` beginning with `encedo-` is refused by the device (400)
  [OAS] 385-387, 11662-11679.

**Rationale:** The reference offers these modes for every symmetric
operation. They let two parties who each hold a key on a device share a
working key without it ever being exported. Firmware 1.2.2 derived with
HKDF-SHA256 and the info `encedo-aes` or `encedo-kek` plus a `ctx` of up to
64 bytes; 1.3.1 changed the hash, the labels and the field names. Unknown
JSON fields are ignored [OAS] 85-86, so the 0.2.1 `ctx` would be dropped
without an error and the key derived without the caller's context — a loss
of domain separation nobody would notice. The public parameter is therefore
renamed `hkdfCtx` and joined by `hkdfSalt`, so code written for 0.2.1 stops
compiling instead of deriving another key; `MAX_HKDF_CONTEXT_BYTES` becomes
128 and `MAX_HKDF_SALT_BYTES` (128) is added — Claude's proposal, on the
STEP-M4A-290 review list for the user. Material encrypted or wrapped in these modes by
1.2.2 or 1.3.0 does not decrypt or unwrap on 1.3.1 [OAS] 497-501 (migration
item, REQ-API-016). Kept from 0.2.1 as library decisions: a context or salt
only with a peer (the device validates and ignores them with a stored key
[OAS] 11662-11679); none on HMAC, whose endpoints have no HKDF fields
[OAS] 11724-11749; no `alg` on HMAC with a stored key (quirk 10). Empty
values are refused (REQ-API-019). Introduced in M2; revised in M4 for
firmware 1.3.1 — re-approved: user decision 2026-11-29 (standing approval).
Revision 7 (M4B, STEP-M4B-030): a new criterion — with a peer, the message
of the HMAC route's 406 names the agreed-key readings [OAS] 5405-5410;
class, status and body are unchanged. Re-approved: user decision 2026-12-08
(impact analysis of STEP-M4B-030, approved with OTP).

**Acceptance criteria:**
- [x] HMAC hash and verify, encrypt, decrypt, wrap and unwrap each accept a
      peer and send it as `ext_kid` or `pubkey`; cipher and wrap send
      `hkdfCtx` as `hkdf_ctx` and `hkdfSalt` as `hkdf_salt`, and no request
      body contains a `ctx` field in these modes (rewritten 2026-11-29 from
      the 0.2.1 `ctx`). — STEP-M4A-150 (2026-11-29): `tests/unit/crypto-ecdh.test.ts`.
- [x] Giving both peer forms; HMAC in this mode without `alg`; an `hkdfCtx`
      or `hkdfSalt` that is empty or longer than 128 bytes; an `hkdfCtx`
      that begins with the bytes of `encedo-`; a context or salt without a
      peer; a context or salt on HMAC; and `alg` on HMAC with a stored key
      each raise `HemValidationError` with zero `fetch` calls (rewritten
      2026-11-29 from the 64-byte `ctx` rule). — STEP-M4A-150 (2026-11-29):
      `tests/unit/crypto-ecdh.test.ts`, `tests/unit/conformance.test.ts`.
- [x] The token scope remains `keymgmt:use:<kid>` of the primary key —
      tested per operation with a peer key id that differs from `kid`.
- [x] (M2B) on the test device, encrypt with an agreed key followed by
      decrypt with the same pair returns the original message — firmware
      1.2.2 record, kept as history. Live 2026-10-27 (STEP-M2B-040): GCM
      with a 12-byte `ctx` round-trips; decrypting with another `ctx` → 406;
      wrap/unwrap in this mode round-trips (32 → 40 bytes).
- [x] (M2B) the HMAC from the device in this mode equals one computed
      locally from the ECDH secret — firmware 1.2.2 record, kept as history.
      Live 2026-10-27: HMAC-SHA256 with the raw X25519 secret as the key,
      byte for byte; the device also verifies the locally computed MAC as
      `true`.
- [x] Live on the local virtual HEM, with a device X25519 key of mode `ECDH`
      and a locally generated peer: `AES256-GCM` output made with `hkdfCtx`
      and `hkdfSalt` decrypts locally with Web Crypto under the key derived
      locally (HKDF-SHA512 over the locally computed secret, label
      `encedo-encrypt:v1:aes256-gcm:`); `AES256` wrap output unwraps locally
      with Web Crypto AES-KW under the KEK derived with
      `encedo-wrap:v1:aes256:`; ChaCha20-Poly1305 round-trips on the device;
      decrypting with another `hkdfSalt` or `hkdfCtx` raises
      `HemOperationFailedError`. — STEP-M4A-150 (2026-11-29), run 20261129T115101Z, both policy legs: all as stated (also without
      the HKDF inputs 406, and unwrap with another `hkdfCtx` 406);
      `tests/integration/ecdh.test.ts`.
- [x] Live on the local virtual HEM: the HMAC in this mode equals
      HMAC-SHA256 computed locally with the raw secret as the key, and the
      device verifies the locally computed MAC as `true`. — STEP-M4A-150 (2026-11-29), run 20261129T115101Z, both policy legs:
      `tests/integration/ecdh.test.ts`.
- [x] (M4B) the local GCM derivation check and the HMAC equality on the
      physical 1.3.1 device. — STEP-M4B-010, integration run 2026-12-05
      (`tests/integration/ecdh.test.ts`): agreed-key AES256-GCM made on the
      device decrypts locally under the HKDF-SHA512 key
      (`encedo-encrypt:v1:aes256-gcm:`) and on the device, another salt or
      context 406; the agreed-key HMAC (32 bytes) equals the local one.
- [x] With a peer, a 406 of `crypto.hmac` keeps `HemOperationFailedError` with
      its status, operation and body, and its message names an unknown `kid`
      or a repository that is not ready, a `kid` that is not an ECDH private
      key, an `ext_kid` not found, without ECDH or on another curve, a peer
      key of the wrong length or not a valid point, an ECDH or HMAC failure,
      and not the stored-key key-type reading [OAS] 5348-5351, 5405-5410. — closed by STEP-M4B-030 (2026-12-08): unit `tests/unit/crypto-ecdh.test.ts` (an `extKid` and a `pubkey` peer); no live case (none was planned by the approved analysis).
