---
id: REQ-AUTH-031
title: Device policy set at provisioning
status: verified
priority: must
revision: 4
source: user decision 2026-11-29 (firmware 1.3.x only; virtual HEM policy matrix 0x0 / 0x7; standing approval); OAS 380-384, 939, 1005-1007, 9658-9664 (ref/api/hem-api-1.3.1.yaml); https://github.com/KajtomatO/encedo-hem-c-api (device init policy, 2.0.0)
depends_on: ["REQ-AUTH-022", "REQ-API-005"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#5-auth--session"]
---

# Device policy set at provisioning

The provisioning call SHALL accept an optional device policy — a list of
the names `raw_ecdh_enabled`, `pubkey_in_search` and `pubkey_in_list` — and
send it as `cfg.policy`.

- Each name appears once in the request, in the order `raw_ecdh_enabled`,
  `pubkey_in_search`, `pubkey_in_list`, whatever the caller's order or
  repetitions.
- An absent or empty policy sends no `policy` member (all off, OAS
  9663-9664).
- An unknown name, or a value that is not a list of strings, raises
  `HemValidationError` before any request.
- The policy names are one exported type, shared with the configuration
  read that reports the policy (REQ-SYS-008).

**Rationale:** Firmware 1.3.1 sets the device policy once, at
personalisation, and keeps it read-only afterwards (OAS 380-384); the
policies gate raw ECDH secrets and public keys in key search and key list.
Without this option a device provisioned by the library could never enable
them. The virtual-HEM test runs cover both "no policy" and "all three"
(user decision 2026-11-29, policy matrix 0x0 / 0x7), so the option is also
what the harness provisions with. The device refuses an unknown name with
400 (OAS 939, 1005-1007); refusing it locally keeps the one-shot call from
consuming its challenge.

**Acceptance criteria:**
- [x] Unit: no policy and `[]` produce a `cfg` without `policy`; all three
      names in any order, with a repetition, produce
      `"policy":["raw_ecdh_enabled","pubkey_in_search","pubkey_in_list"]`;
      `['pubkey_in_list']` produces `["pubkey_in_list"]` — STEP-M4A-050 (2026-11-29):
      `ProvisionConfig.policy`, `DEVICE_POLICY_NAMES` / `DevicePolicyName`
      exported from `src/api/system.ts` for REQ-SYS-008;
      `tests/unit/provisioning.test.ts` "auth.provision device policy".
- [x] Unit: an unknown name and a non-string item raise `HemValidationError`
      with zero requests — STEP-M4A-050 (2026-11-29): also another case, a string
      instead of a list and `null` (`tests/unit/provisioning.test.ts`).
- [x] Live on a disposable local virtual HEM: a module provisioned with all three
      names reports them in `system.config()`, and a module provisioned with
      none reports an empty policy (the two legs of the policy matrix). — STEP-M4A-060 (2026-11-29): init helper (baseline run 20261129T045940Z, hem-playground f475f49, both policy legs): leg `all` read back ["raw_ecdh_enabled","pubkey_in_search","pubkey_in_list"], leg `none` read back []; the same after the wipe and re-provisioning (`tests/disposable/10-wipe-reinit.test.ts`). Read from the configuration reply below the library until `DeviceConfig.policy` (STEP-M4A-080).
- [x] (M4B) attended, physical 1.3.1 device: the policy chosen with the user
      at provisioning is reported back by `system.config()`. — STEP-M4B-010,
      integration run 2026-12-05: the unit was provisioned by the user before
      the step, its own policy read back (user decision 2026-12-05: no wipe,
      no provisioning); `system.config()` reports
      `["pubkey_in_search", "pubkey_in_list"]`, the same as the attestation
      token's `device.policy` (`tests/integration/system.test.ts`,
      `attestation-token.test.ts`).
