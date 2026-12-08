---
id: REQ-KEY-009
title: Derive a key by HKDF from an ECDH secret or an HMAC key
status: verified
priority: must
revision: 8
source: start_point §4; start_point G16; user decision 2026-10-27 (SECP default mode); user decision 2026-11-29 (standing approval; the open M2B box); ref/api/hem-api-1.3.1.yaml (OAS 5132-5290 derive, 5142-5153 IKM, 5155-5162 KDF, 5164-5172 target flags, 5174-5176 scope, 5240-5277 statuses, 11576-11640 request); https://github.com/KajtomatO/encedo-hem-c-api
depends_on: ["REQ-AUTH-005", "REQ-API-005", "REQ-API-002", "REQ-API-019", "REQ-KEY-014"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Derive a key by HKDF from an ECDH secret or an HMAC key

The library SHALL provide a call for `POST /api/keymgmt/derive` that stores
a new key derived from a stored parent key — with a peer public key, from
their ECDH secret; without a peer, from the secret of an HMAC `SHA2-*`
parent — and returns the new key id.

The peer is given as a stored key id (`ext_kid`) or as raw public-key bytes
(`pubkey`, 1 to 67 bytes), at most one of the two. Target types are the 18
of [OAS] 11590-11596: those of key create without the `MLKEM*` and
`MLDSA*` types. The optional `mode` is one of the six create modes; `HPKE`
is accepted only for `SECP256R1`, `SECP384R1`, `SECP521R1`, `CURVE25519`
and `CURVE448` targets [OAS] 5249-5252. An optional HKDF salt of 1 to 128
bytes is sent as `hkdf_salt` [OAS] 11629-11636. For a `SECP*` target the
library sends `mode: ECDH` when the caller gives no mode.

**Rationale:** Firmware 1.3.x redesigned derive [OAS]:
- IKM: with a peer, the full ECDH secret Z of the parent (a private key
  with `ECDH`: `SECP*`, `CURVE25519`, `CURVE448`, `ED25519`+`ECDH`) and a
  same-curve peer; with neither, the secret of an HMAC `SHA2-256` /
  `SHA2-384` / `SHA2-512` parent (a key hierarchy diversified by the
  salt); both is a 400 5142-5153;
- KDF: HKDF-SHA512 with salt = `hkdf_salt` (absent = none) and info =
  `encedo-derive:v1:<target type, lowercase>`; the output is the key as is
  (`SECP*` targets: reduced to a scalar) — so a party with the same inputs
  reproduces the key outside the device; keys derived by 1.2.x are not
  reproduced 5155-5162;
- `SECP*` targets derive (the firmware 1.2.2 device refused them with 406,
  quirk 21); a `SECP*` target still gets only its `mode` flags, none
  without 5164-5165, so the `ECDH` default of key create (REQ-KEY-001,
  user decision 2026-10-27) stays; derived keys never carry `ATT` 5138;
- deriving the same key twice is 409 (was 406) 5170-5171, 5273-5277; an
  unknown or unsuitable parent or peer is 406 — not 404 — 5264-5272;
- ML-KEM / ML-DSA and unknown targets are 400 (the 1.2.2 echo of the source
  key id is gone) 5170, 5240-5253; the library keeps its echo guard as
  a defence (decision by Claude under the standing approval of
  2026-11-29);
- the device accepts `keymgmt:derive` or `keymgmt:gen` and needs no
  `keymgmt:use:<kid>` for the parent 5174-5176; the library keeps
  `keymgmt:gen`, one token shared with create (decision by Claude under
  the standing approval of 2026-11-29);
- the peer `pubkey` is at most 70 bytes on the wire 11603-11611; the
  library caps it at 67, the largest valid peer (a P-521 compressed point,
  5021-5024), as the C-SDK does.

The open (M2B) box of revision 5 (a `SECP256R1` derive without `mode`, not
observable on firmware 1.2.2) is rewritten as the virtual-HEM criterion
below, with an (M4B) criterion for the physical unit — user decision
2026-11-29. The record-returning form and
`return_pubkey` are REQ-KEY-013. Introduced in M2; revised in M4 for
firmware 1.3.1 — re-approved: user decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] The body is `{kid, label, type}` plus `ext_kid` or `pubkey` when a
      peer is given, `mode` (the caller's, else `ECDH` for a `SECP*` target,
      else none), `descr` and `hkdf_salt` (base64) when given; with no peer
      neither peer member is sent; the scope used is `keymgmt:gen` —
      unit-tested over all 18 target types. STEP-M4A-120 (2026-11-29):
      `tests/unit/keys-update-import-derive.test.ts` (each of the 18 targets
      with `ext_kid` and with no peer; `hkdf_salt` last; the OAS
      `hmacParent` example).
- [x] Both peers, a peer `pubkey` of 0 or more than 67 bytes, a salt of 0 or
      more than 128 bytes, a target type outside the 18, a mode outside the
      six, or `HPKE` with a target outside the five raises
      `HemValidationError` with zero `fetch` calls; no peer, a 67-byte peer
      and a 128-byte salt are sent. STEP-M4A-120 (2026-11-29):
      `tests/unit/keys-update-import-derive.test.ts`; also `peer: null`,
      `peer: {}` and a non-`Uint8Array` salt are refused.
- [x] A reply whose key id equals the source key id raises
      `HemProtocolError`.
- [x] A 409 raises `HemDeviceStateError` whose message names a key already
      derived among the causes; a 406 raises `HemOperationFailedError`
      whose message names an unsuitable or unknown parent or peer.
      STEP-M4A-120 (2026-11-29): a 503 and a 400 keep their messages;
      `tests/unit/keys-update-import-derive.test.ts`.
- [x] The documentation states the IKM rules, the KDF formula and that the
      result is reproducible, the targets, the `SECP*` default mode, the
      409 duplicate and the 406 meanings; the migration notes (REQ-API-016)
      state that the peer is optional and that keys derived under 1.2.2
      are not reproduced. STEP-M4A-120 (2026-11-29): TSDoc of
      `KeysApi.derive` and `DeriveKeyParams`
      (`tests/unit/keys-derive-docs.node.test.ts`); `docs/MIGRATION-1.0.md`
      "Key derive: …"; the formula is reproduced off the device in
      `tests/unit/keys-derive-kdf.test.ts` (independent vectors).
- [x] (M2B) a key is derived on the test device from two X25519 keys and
      appears in the list — firmware 1.2.2 record, kept as history. Live
      2026-10-27 (STEP-M2B-010): type `AES256`, listed with its label;
      deriving the same key again → 406 (quirk 12).
- [x] (M2B) the echo behaviour is probed with an unrecognised type sent
      outside the library's validation, and the result recorded — firmware
      1.2.2 record, kept as history. Live 2026-10-27 (STEP-M2B-010): an
      arbitrary string (`EHEMTEST-NOT-A-TYPE`) is refused with 400; a known
      type the derive cannot produce (`MLKEM768`) is answered 200 with the
      *source* key id and no key is created — the echo of quirk 4, exactly
      as the reference describes.
- [x] Live on the local virtual HEM, byte-exact: a `SHA2-256` key derived
      from a device `CURVE25519` key and a local X25519 public key, with and
      without a salt, gives a device HMAC equal to HMAC-SHA256 keyed with
      HKDF-SHA512(Z, salt, `encedo-derive:v1:sha2-256`, 32) computed with
      Web Crypto, and its key id is the first 16 bytes of SHA-1 of that
      key; a `SHA2-256` child derived from such a parent with no peer is
      byte-exact the same way. STEP-M4A-120 (2026-11-29), run 20261129T100117Z, both
      policy legs: `tests/integration/keys-derive.test.ts` (also `SHA1`,
      `CURVE25519` and `SECP256R1` targets byte-exact by key id and public
      key).
- [x] Live on the local virtual HEM: a `SECP256R1` key derived without
      `mode` is listed with the `ECDH` flag — the open (M2B) box of revision 5,
      not observable on firmware 1.2.2 (2026-10-27, STEP-M2B-075: every
      `SECP*` target refused with 406, quirk 21), rewritten for 1.3.1
      ([OAS] 5158, 5164-5165), carried from M2B — user decision
      2026-11-29. Deriving the same key again → 409 `HemDeviceStateError`;
      an `HPKE`-only parent → 406 `HemOperationFailedError`. STEP-M4A-120
      (2026-11-29), run 20261129T100117Z, both policy legs: listed
      `PKEY,ECDH,SECP256R1` and completes an ECDH; again → 409
      (`tests/integration/keys-secp-mode.test.ts`); the `HPKE`-only parent
      and a peerless `CURVE25519` parent → 406
      (`tests/integration/keys-derive.test.ts`).
- [x] (M4B) on the physical 1.3.1 device: the `SECP256R1` derive without
      `mode` (quirk 21 of 1.2.2) and the byte-exact `SHA2-256` case —
      carried from M2B — user decision 2026-11-29. — STEP-M4B-010, integration
      run 2026-12-05 (`tests/integration/keys-secp-mode.test.ts`,
      `keys-derive.test.ts`): a `SECP256R1` target derived without `mode` is
      listed `PKEY,ECDH,SECP256R1` and completes an ECDH (32 bytes), the same
      derive again 409; a `SHA2-256` key from a `CURVE25519` parent and a
      local X25519 peer is HKDF-SHA512(Z, salt, `encedo-derive:v1:sha2-256`) —
      HMAC and key id match, without and with a salt.
