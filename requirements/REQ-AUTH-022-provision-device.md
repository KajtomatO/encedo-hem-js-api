---
id: REQ-AUTH-022
title: Device provisioning
status: verified
priority: must
revision: 6
source: start_point §5; start_point M3.2; https://github.com/KajtomatO/encedo-hem-api-doc; https://github.com/KajtomatO/encedo-hem-c-api (device init on 1.3.1, 2.0.0); user decision 2026-11-29 (firmware 1.3.x only; breaking changes allowed in 1.0.0; M3B cancelled; virtual HEM policy; standing approval); OAS 157-166, 920-1056, 9504-9563, 9565-9704 (ref/api/hem-api-1.3.1.yaml)
depends_on: ["REQ-AUTH-021", "REQ-AUTH-003", "REQ-API-004", "REQ-API-005", "REQ-API-012", "REQ-API-020"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#5-auth--session", "ARCHITECTURE.md#11-risks--open-questions"]
---

# Device provisioning

The library SHALL provide a dedicated call that provisions a factory-fresh
device through `POST /api/auth/init`.

The caller gives the user passphrase, the master passphrase and the
configuration values. The library derives both key pairs with the derivation
of REQ-AUTH-003 (salt = the challenge `eid`), places the two public keys in
the configuration as `userkey` and `masterkey`, and sends `{"init": "<signed
JWT>"}`.

Configuration [OAS] (OAS 9565-9669), with the limits the library checks
before any request (the device would otherwise cut strings silently):

| Field | Rule |
|---|---|
| `user`, `email` | required, 1..63 UTF-8 bytes |
| `hostname` | required, 1..55 UTF-8 bytes |
| `origin` | required, 1..127 UTF-8 bytes (space-separated allow-list) |
| `trusted_ts`, `trusted_backend`, `allow_keysearch` | required booleans |
| `ip` | PPA: required, `a.b.c.d[/prefix]`, prefix 0..32 |
| `storage_mode` | PPA: required, one of 80, 81, 83, 160, 161, 163 |
| `storage_disk0size` | PPA: required, a sector count ≥ 0 |
| `dnsd` | PPA: required boolean |
| `ctx` | optional integer |
| `gen_csr` | optional boolean |
| `policy` | optional, REQ-AUTH-031 |

`cc_mode` is never sent: the device then keeps CC mode, all self-tests run
(OAS 9649-9657).

**Rationale:** Taking a factory-fresh device to a working state is part of
the M3 goal. Provisioning is one-shot and decides which passphrases will ever
work, so it is its own call (REQ-API-012). The JWT layout — the login-proof
header, the claims `jti`, `aud`, `exp` (the challenge's), `iat`, `iss` (the
master public key) and `cfg`, signed with X25519(master private key, `spk`)
— was confirmed on a device by [C-SDK] (its M10 gate, 2026-10-10) and is
the one Encedo Manager builds [MGR]; 1.3.1 requires `iss`, `jti` and `cfg`,
treats `exp` as optional and ignores `aud` / `iat` (OAS 9516-9541). Source
conflict on the master key, recorded 2026-11-03 and not resolved here (1.3.1
does not change it): [MGR] and [C-SDK] derive it from a BIP39 mnemonic seed
(32 bytes, Manager-style), not from a passphrase; this requirement derives
it from a master passphrase with the login derivation, so a master login
with this library works only for a device provisioned by this library or
with a matching key. Introduced in M3. Revision 3 (M4, meaning change),
from the 1.3.1 contract: (1) the string limits are now documented
(OAS 9576-9605) — `user` was limited to 32 characters, it follows the
device's 63 bytes; (2) PPA `storage_mode` is an enumeration and `ip` a
pattern, both refused with 400 (OAS 9619-9633); `storage_disk0size` counts
sectors (OAS 9634-9639); (3) "already initialised" is 409 (with busy and the
self-test failure state, OAS 1038-1040) and 406 now means that writing the
configuration failed and the device stays uninitialised, so the call can
be repeated with a new challenge (OAS 943-946, 1035-1037); a 500 can come
after the configuration was stored (OAS 1045-1054); (4) only `instanceid`
is required in the reply; `token` is absent when it could not be built,
which is still a success (OAS 9671-9692); `csr` is base64 DER, not PEM
(OAS 9693-9697), and is returned as bytes (REQ-API-004) — a breaking
change, allowed in 1.0.0 (user decision 2026-11-29); (5) on PPA the disks
are formatted after the reply and every endpoint except status and version
answers 409 until that is done (OAS 157-166, 966-969); the call documents
this and does not wait, as [C-SDK]; (6) `cc_mode` (OAS 9649-9657) is not
exposed — Claude's choice under the standing approval, following [C-SDK],
on the STEP-M4A-290 review list. Re-approved: user decision 2026-11-29
(standing approval).

**Acceptance criteria:**
- [x] Missing required configuration, or a value outside the table above,
      raises `HemValidationError` before any request (rewritten 2026-11-29:
      the limits are added) — STEP-M4A-050 (2026-11-29): `provisionConfig` in
      `src/api/auth-api.ts` (UTF-8 byte limits through `validateText`,
      `STORAGE_MODES`, `ip` as `a.b.c.d[/0..32]` with octets 0..255, sector
      count, booleans); `tests/unit/provisioning.test.ts` (multi-byte values
      at each limit accepted, one byte more refused, every storage mode,
      address and count case, zero requests) and the limit table of
      `tests/unit/conformance.test.ts`.
- [x] The result contains `instanceid`, plus `reboot_required`, `csr` (as
      DER bytes) and `genuine` when present, and never the token; a reply
      without `token` resolves successfully, caches nothing and says that no
      token was issued (rewritten 2026-11-29; `token` was required and `csr`
      was PEM text) — STEP-M4A-050 (2026-11-29): `AUTH_INIT.required` is
      `instanceid` only; `ProvisionResult.tokenIssued` (new) and `csr` as
      `Uint8Array`; `tests/unit/provisioning.test.ts` (full reply; reply
      without token: `tokenIssued: false`, no `system:config` token cached).
- [x] The returned token is cached under `system:config`.
- [x] A 409 raises `HemDeviceStateError` ("already initialised, busy or in a
      self-test failure state"); a 406 raises `HemOperationFailedError`
      stating that the configuration was not written and the device is
      still uninitialised; a 500 raises an error stating that the device may
      already be initialised; the call is never repeated automatically
      (rewritten 2026-11-29; "already initialised" was a 406) — STEP-M4A-050 (2026-11-29):
      `initError` in `src/api/auth-api.ts` (the 500 stays `HemDeviceError`);
      `tests/unit/provisioning.test.ts` (409 of either request, 406, 500, 403,
      401: one submission each).
- [x] The posted `cfg` carries no `cc_mode` member — STEP-M4A-050 (2026-11-29):
      `ProvisionConfig` has no such field and `provisionConfig` builds `cfg`
      from the known fields only; `tests/unit/provisioning.test.ts` (no
      `cc_mode` / `ccMode`, also when an untyped caller passes them).
- [x] The TSDoc states the post-init busy window (409 until the disk format
      is done, visible in `system.status()`) and that the call does not wait
      for it — STEP-M4A-050 (2026-11-29): `AuthApi.provision` TSDoc in
      `src/api/auth-api.ts` (OAS 157-166, 966-969), also in the README.
- [x] Live on a disposable local virtual HEM: a module the run created is provisioned
      through this call after a check-in; afterwards a login with the user
      passphrase and one with the master passphrase succeed, and a second
      provisioning is refused with `HemDeviceStateError`. This settles the
      claim layout and the signing key of the init JWT against the 1.3.1
      contract's implementation. Rewritten 2026-11-29 from the (M3B) box
      "attended and destructive, only if the user chooses to: the claim
      layout and the signing key of the init JWT are confirmed against a
      device, and a login with the user passphrase works afterwards" (M3B
      cancelled, user decision 2026-11-29). — STEP-M4A-060 (2026-11-29): `scripts/playground-init.mjs` on two fresh modules and the re-provisioning of `tests/disposable/10-wipe-reinit.test.ts` (baseline run 20261129T045940Z, hem-playground f475f49, both policy legs): provisioned after a check-in in about 260 ms, tokenIssued true (the configuration read afterwards needs no login), 409 inside the format window of about 4.1 s; user login role user, master login role master; the second provisioning HemDeviceStateError 409.
- [ ] (M4B) attended and destructive, physical 1.3.1 device after its
      upgrade and wipe: the device is provisioned through this call and a
      login with the user passphrase works afterwards — carried from M3B —
      user decision 2026-11-29. — STEP-M4B-010: not run, the unit was
      provisioned by the user before the step and the step made no wipe and
      no provisioning; needs a unit in factory state; carried to a future
      unit that may be wiped by the user decision of 2026-12-05, confirmed
      2026-12-07; 1.0.0 is not blocked.
