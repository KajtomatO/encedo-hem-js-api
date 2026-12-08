---
id: REQ-OPS-013
title: ML-DSA signature
status: verified
priority: must
revision: 6
source: start_point §4; user decision 2026-11-29 (standing approval); ref/api/hem-api-1.3.1.yaml (OAS 502, 7590-7703, 7596-7625, 7673-7694, 12703-12745); ref/api/hem-api-1.2.2.yaml (history); https://github.com/KajtomatO/encedo-hem-c-api
depends_on: ["REQ-AUTH-005", "REQ-API-005", "REQ-API-002", "REQ-API-019", "REQ-NET-003"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# ML-DSA signature

The library SHALL provide a call for `POST /api/crypto/pqc/mldsa/sign` that
signs with a stored ML-DSA key in the mode the caller selects.

- **Modes** [OAS] 7600-7610, 12703-12711: `ML-DSA` (default, pure; the
  message is 1..2048 bytes), `HashML-DSA-SHA256`, `-SHA384`, `-SHA512`
  (the message is the caller's digest of exactly 32, 48 or 64 bytes),
  `ML-DSA-mu` (the message is the caller's mu of exactly 64 bytes; no
  context).
- **Context:** 1..255 bytes; absent means the empty context
  [OAS] 7612, 12726-12732.
- **Signature:** 2420, 3309 or 4627 bytes for ML-DSA-44, -65 and -87
  [OAS] 7625.

**Rationale:** The modes are new in 1.3.1. `ML-DSA-mu` is how a message
longer than 2048 bytes gets an ordinary pure signature [OAS] 7606-7610; the
caller computes mu, because Web Crypto has no SHAKE256 and the library adds
no dependency (REQ-BUILD-002, REQ-BUILD-003). Signing is hedged
[OAS] 7596-7597. The key must be an ML-DSA private key made in the device
[OAS] 7614-7615. Statuses: 400 for field, mode and key errors
[OAS] 7673-7681; 404 for an unknown key and also for a seed-format key whose
regeneration did not get the device-wide ML-DSA lock within 30 s
[OAS] 7616-7620, 7685-7690; 406 only for a signing failure; 409 for a device
state and for the lock not obtained within 30 s at the signing step
[OAS] 502, 7693-7694. The lock wait equals the transport's default request
timeout of 30 s, so the TSDoc advises a longer timeout under concurrent use
([C-SDK] advises at least 65 s). Library decisions: `mode` is sent only when
given (the pure body stays that of 0.2.1); an unknown mode, a message that
does not fit the mode and a context with `ML-DSA-mu` are refused before
sending (REQ-API-005's convention; [C-SDK] passes unknown names through);
the signature length is checked against the reply's parameter set. These
are Claude's proposals, on the STEP-M4A-290 review list for the user.
Introduced in M2; revised in M4 for firmware 1.3.1 — re-approved: user
decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] The body is `{kid, msg}` plus `ctx` when given; the scope used is
      `keymgmt:use:<kid>`; the result contains the parameter-set name and
      the signature as bytes — `crypto.mldsaSign` → `{ alg, signature }`,
      STEP-M2A-050 (2026-10-27).
- [x] `MLDSA_MODES` lists the five modes and `mode` is in the body only when
      given; an unknown mode, a message that is not 32, 48 or 64 bytes in
      the matching `HashML-DSA-*` mode or not 64 bytes in `ML-DSA-mu`, or a
      context with `ML-DSA-mu` raises `HemValidationError` with zero `fetch`
      calls — STEP-M4A-180 (2026-11-29): `tests/unit/crypto-pqc.test.ts`, `tests/unit/conformance.test.ts` (boundary vectors).
- [x] An empty context or one longer than 255 bytes raises
      `HemValidationError` (rewritten 2026-11-29: 0.2.1 sent an empty
      context, which 1.3.1 refuses) — STEP-M4A-180 (2026-11-29): `tests/unit/crypto-pqc.test.ts`, `tests/unit/conformance.test.ts`.
- [x] A 400 raises `HemBadRequestError`, a 404 the not-found class, a 406
      `HemOperationFailedError` and a 409 `HemDeviceStateError`; a reply
      whose signature length does not match its `alg` raises
      `HemProtocolError`; the TSDoc states the 30 s lock and the timeout
      advice — STEP-M4A-180 (2026-11-29): `tests/unit/crypto-pqc.test.ts`, `tests/unit/pqc-docs.node.test.ts`.
- [x] (M2B) a signature is made on the test device with an `MLDSA65` key;
      its length is recorded — firmware 1.2.2 record, kept as history. Live
      2026-10-27 (STEP-M2B-050): 3309 bytes, `alg` `MLDSA65`; with a context
      also 3309 bytes, and that signature verifies only with the same
      context; key generation took 0.3 s.
- [x] Live on the local virtual HEM with an `MLDSA65` key: each of the five
      modes signs (mu and the digests computed in the test with
      `node:crypto`), each signature is 3309 bytes and verifies through
      REQ-OPS-014 in its mode; the `ML-DSA-mu` signature also verifies as a
      pure signature of the message; a context changes the signature's
      validity as in revision 3 — STEP-M4A-180 (2026-11-29): `tests/integration/pqc.test.ts`, run 20261129T142602Z, both policy legs, hem-playground f475f49f (five modes, 3309 B each, each verifies in its mode; mu also as pure; HashML-DSA-SHA256 not as pure; context only with the same context).
- [x] (M4B) on the physical 1.3.1 device a pure and a `HashML-DSA-SHA256`
      signature verify; two concurrent signatures either both succeed or
      one raises `HemDeviceStateError` (lock), and the outcome and timings
      are recorded (the virtual HEM has no ML-DSA lock [C-SDK]). —
      STEP-M4B-010, attended run 2026-12-07
      (`tests/attended/short-gaps-m4.test.ts`, gap-mldsa), an `MLDSA65` key:
      two clients signed at the same time, twice — pure + pure 634 / 277 ms,
      pure + `HashML-DSA-SHA256` over a SHA-256 digest 664 / 533 ms; both
      signatures succeeded each time (3309 bytes each), no
      `HemDeviceStateError` (lock) was seen, and all four signatures verified
      in their modes.
