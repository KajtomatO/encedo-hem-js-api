---
id: REQ-OPS-010
title: ECDH shared secret
status: verified
priority: must
revision: 6
source: start_point §4; user decision 2026-11-29 (standing approval; policy matrix 0x0 / 0x7 on the virtual HEM); ref/api/hem-api-1.3.1.yaml (OAS 345, 380-384, 472-477, 6575-6737, 6582-6599, 6685-6715, 11642-11660, 12276-12356); ref/api/hem-api-1.2.2.yaml (history); https://github.com/KajtomatO/encedo-hem-c-api
depends_on: ["REQ-AUTH-005", "REQ-API-005", "REQ-API-002", "REQ-NET-003"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# ECDH shared secret

The library SHALL provide a call for `POST /api/crypto/ecdh` that returns
the shared secret, raw or as its digest, between a stored private key and a
peer public key.

- **Peer:** a stored key id (`ext_kid`) or raw public-key bytes (`pubkey`):
  compressed X9.63 for `SECP*` curves (33, 49 or 67 bytes), the
  little-endian u-coordinate for X25519 (32) and X448 (56), at most
  70 bytes [OAS] 11650-11660.
- **Digest:** with an `alg` of `SHA2-*` or `SHA3-*` the device returns the
  digest of the full secret (32, 48 or 64 bytes) [OAS] 12295-12312.
- **Raw:** without `alg` the device returns the secret at full length —
  32 bytes for P-256, secp256k1 and X25519, 48 for P-384, 66 for P-521,
  56 for X448 [OAS] 12352-12356 — only when it was provisioned with the
  policy `raw_ecdh_enabled` or the key has the `ECDH_RAW` flag; otherwise
  403 after the agreement, the secret wiped [OAS] 380-384, 6590-6599,
  6699-6703.

**Rationale:** Firmware 1.2.2 always returned the raw secret, truncated to
32 bytes (quirk 9, device record 2026-10-27); 1.3.1 returns it in full but
gates it [OAS] 472-477. The library raises `HemForbiddenError` for that 403
with a message naming both remedies (the device policy, a key of mode
`ECDH_RAW`) — Claude's proposal, as [C-SDK] does; the same status also means
a missing scope [OAS] 345. The `HKDF-SHA2-*` algorithms of this endpoint are
refused on this call and served by REQ-OPS-016, so this call keeps one
output shape (Claude's proposal; [C-SDK] splits it
the same way). Statuses: 400 for field errors, a missing peer, a `kid` that
is not an ECDH private key, a peer of another curve and a bad or low-order
point [OAS] 6685-6694; 404 for an unknown `kid` and every failed `ext_kid`
lookup [OAS] 6704-6708; 406 only for a computation failure [OAS] 6709-6711.
An Ed25519 key with the `ECDH` flag is accepted and converted to X25519
[OAS] 6582-6588. Keys of mode `ECDH_RAW` come from key creation (KEY area);
the policy from provisioning (REQ-AUTH-031). The virtual-HEM runs use the
policy matrix 0x0 / 0x7 (user decision 2026-11-29), which covers both
branches of the rule. The agreed-key modes of the symmetric operations are
REQ-OPS-015. Introduced in M2; revised in M4 for firmware 1.3.1 —
re-approved: user decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] The body is `{kid}` plus exactly one of `ext_kid` or `pubkey`, and
      `alg` when given; the scope used is `keymgmt:use:<kid>`; the result is
      the secret as bytes — `crypto.ecdh`, STEP-M2A-040 (2026-10-27).
- [x] Giving both peers or neither raises `HemValidationError` (the shared
      `peer: { extKid } | { pubkey }` parameter of `src/api/peer.ts`).
- [x] An `alg` outside the six hash names (in particular an `HKDF-SHA2-*`
      name), or a raw peer key that is empty or longer than 70 bytes, raises
      `HemValidationError` with zero `fetch` calls. — STEP-M4A-160 (2026-11-29): `tests/unit/crypto-ecdh.test.ts` (the three `HKDF-SHA2-*` names, `HKDF-SHA3-256`, `SHA1`, lower case, empty, a number; 70 bytes sent, 71 refused) and `tests/unit/conformance.test.ts` (70 / 71 boundary).
- [x] A 403 to a request without `alg` raises `HemForbiddenError` whose
      message names the `raw_ecdh_enabled` policy and the `ECDH_RAW` key
      mode; a 404 raises the not-found class. — STEP-M4A-160 (2026-11-29): `tests/unit/crypto-ecdh.test.ts` (403 without `alg`: status, operation, both names and `crypto.ecdhHkdf` in the message; 403 with `alg` without the hint; 400 / 404 / 406 / 409 classes).
- [x] The TSDoc states the full raw length per curve, the raw-secret rule
      and its 403 (rewritten 2026-11-29 from the 1.2.2 truncation note). — STEP-M4A-160 (2026-11-29): `CryptoApi.ecdh` and `EcdhParams.alg` in `src/api/crypto.ts` (lengths per curve, the rule, the 403 after the agreement, the 400 / 404 / 406 / 409 meanings).
- [x] (M2B) for an X25519 key on the test device and a locally generated
      peer, the device's raw secret equals the one computed locally with Web
      Crypto — firmware 1.2.2 record, kept as history. Live 2026-10-27
      (STEP-M2B-040): equal, 32 bytes; with `alg: SHA2-384` the device
      returns the 48-byte digest of that secret; the same secret through the
      peer imported as a stored key.
- [x] (M2B) the raw output length for a P-384 key is recorded — firmware
      1.2.2 record, kept as history (the truncation is gone on 1.3.1).
      Live 2026-10-27: 32 bytes for P-384 and for Curve448 (quirk 9
      confirmed). Findings on the way: a `SECP*` key created *without*
      `mode` carries no `ECDH` flag on firmware 1.2.2-DIAG and every ECDH
      with it is 406 (quirk 11 corrected); a `SECP*` peer given raw must be
      compressed X9.63 (uncompressed → 406); a `SECP*` peer imported without
      `mode` cannot serve as `ext_kid` either (406).
- [x] Live on the local virtual HEM, policy leg 0x0: raw ECDH with an X25519
      key of mode `ECDH` raises `HemForbiddenError`; with an X25519 key of
      mode `ECDH_RAW` the raw secret equals the one computed locally with
      Web Crypto (32 bytes), also through the peer imported as a stored key;
      P-384 and P-521 keys of mode `ECDH_RAW` give 48 and 66 bytes, equal to
      the local secrets; `alg: SHA2-384` on the mode-`ECDH` key gives the
      48-byte digest of the local secret. — STEP-M4A-160 (2026-11-29): `tests/integration/ecdh.test.ts`, run 20261129T123819Z (hem-playground f475f49), leg `none`: the 403 (message naming both remedies) also for a stored peer and a mode-`ECDH` P-384 key; every equality above held.
- [x] Live on the local virtual HEM, policy leg 0x7 (`raw_ecdh_enabled`
      set): raw ECDH with an X25519 key of mode `ECDH` returns the secret. — STEP-M4A-160 (2026-11-29): run 20261129T123819Z, leg `all`: equal to the local secret (32 bytes), also through a stored peer, and a mode-`ECDH` P-384 key gives the local 48-byte secret; the `ECDH_RAW` and digest results as on leg 0x0.
- [x] (M4B) on the physical 1.3.1 device: raw ECDH with a key of mode `ECDH`
      gives the 403 or the secret as the device's provisioned policy says,
      and the raw secret of an `ECDH_RAW` X25519 key equals the local one. —
      STEP-M4B-010, integration run 2026-12-05
      (`tests/integration/ecdh.test.ts`), policy without `raw_ecdh_enabled`:
      raw ECDH with keys of mode `ECDH` (X25519 by public key and by stored
      peer, P-384) 403 `HemForbiddenError`, the message naming the policy; the
      raw secret of an `ECDH_RAW` X25519 key (32 bytes) equals the local Web
      Crypto one, also through the stored peer.
