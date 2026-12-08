---
id: REQ-TEST-014
title: Policy-dependent live tests assert the branch of the module's own policy
status: verified
priority: must
revision: 7
source: user decision 2026-11-29 (standing approval; decision 5 — policy matrix 0x0 / 0x7, no policy names vs raw_ecdh_enabled + pubkey_in_search + pubkey_in_list); ref/api/hem-api-1.3.1.yaml (OAS 380-384 the policy is set once at init, 9655-9664 `policy` in the init configuration, 4343-4347 `pubkey_in_list`, 4455-4459 `pubkey_in_search`, 6590-6598 and 6700-6703 `raw_ecdh_enabled`); https://github.com/KajtomatO/encedo-hem-c-api (the same two legs for its 2.0.0)
depends_on: ["REQ-TEST-007", "REQ-TEST-012"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#8-testing-policy"]
---

# Policy-dependent live tests assert the branch of the module's own policy

A live test whose expected outcome depends on the device policy SHALL read
the policy from the device in the same run and assert the outcome that
policy prescribes, never skip because of it.

- **The policy** is an array of names set once at initialisation and
  read-only afterwards [OAS] 380-384, 9655-9664; the test reads it from the
  configuration call.
- **The branches** of firmware 1.3.1: raw ECDH without `alg` returns `Z`
  with `raw_ecdh_enabled` or an `ECDH_RAW` key, otherwise 403 after the
  agreement [OAS] 6590-6598, 6700-6703; `list/{o}/{l}/pubkey` adds public
  keys only with `pubkey_in_list`, otherwise it is accepted and ignored
  [OAS] 4343-4347; `return_pubkey` of search adds them only with
  `pubkey_in_search` [OAS] 4455-4459.
- **The legs:** the init helper (REQ-TEST-012) takes the policy as an
  argument; a run uses one module per leg — `[]` and `["raw_ecdh_enabled",
  "pubkey_in_search", "pubkey_in_list"]` — so that every branch is
  asserted in one leg or the other. The CI live job runs both legs
  (REQ-BUILD-008); a local gate run runs both too.

**Rationale:** The policy cannot be changed after initialisation, so
either branch of a policy-gated operation can only be observed on a module
initialised with that policy. Reading the policy instead of assuming it
keeps the tests valid on any target, the physical unit included, whose
policy is the user's choice (REQ-TEST-011); asserting rather than skipping
keeps both branches covered when the two legs run. The C client of the same
API runs the same two legs [C-SDK]. Introduced in M4. Approved: user
decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] The init helper accepts the policy as an argument, initialises with
      it and reads it back; it exits non-zero when the read-back differs. — STEP-M4A-060 (2026-11-29): `scripts/playground-init.mjs --policy none|all|<names>`: provisions with it, reads it back with the user passphrase and exits 1 when it differs; both legs read back the requested policy in the baseline run.
- [x] The raw-ECDH, list-with-public-keys and search-with-public-keys live
      tests read the policy and assert the branch it prescribes; none
      skips because of the policy (code review, list in the step evidence). — STEP-M4A-130 (2026-11-29): code review of the live tests: raw ECDH — tests/integration/ecdh.test.ts (raw X25519, P-384, stored peer: `raw_ecdh_enabled` read, 403 asserted without it) and tests/integration/keys-secp-mode.test.ts (`alg` chosen from the policy; the `ECDH_RAW` key is policy-independent, OAS 474-477); list and search with public keys — tests/integration/keys-extras.test.ts (`pubkey_in_list` / `pubkey_in_search` read, either branch asserted). None skips because of the policy; both legs passed in run 20261129T103553Z. Raw-ECDH tests added by STEP-M4A-160 follow the same rule — confirmed STEP-M4A-160 (2026-11-29): in tests/integration/ecdh.test.ts the raw requests with keys of mode `ECDH` (X25519 by `pubkey` and by stored peer, P-384) read `raw_ecdh_enabled` and assert the 403 or the local secret; the `ECDH_RAW`, digest and HKDF tests are policy-independent (OAS 474-477, 6590-6599) and asserted on both legs; none skips; both legs passed in run 20261129T123819Z.
- [x] Local run: both legs, each on a fresh module, pass the integration
      and disposable suites; the run log shows each leg's policy read back
      (STEP-M4A-290). — STEP-M4A-290 (2026-11-30): gate run 20261130T025205Z on 061df80 (version 1.0.0-rc.1), re-run 20261130T032432Z on the final candidate commit 791813a with the same results (leg `all` 380 s), hem-playground f475f49f0d85c915977a7e0544720f994b75ea17 (manager 171dde8, manager/sdk 612d14c): leg `none` "policy read back [], requested []", integration 26 files / 170 passed, disposable 12 files / 42 passed, 2 skipped (D-25, D-27), 377 s; leg `all` "policy read back ["raw_ecdh_enabled","pubkey_in_search","pubkey_in_list"]" (as requested), the same counts, 379 s; no test `todo`; leak check clean on both legs.
- [x] (M4B) on the physical unit the same tests pass with the unit's own
      policy, recorded in REQ-TEST-009. — STEP-M4B-010, integration run
      2026-12-05: the policy read back is `["pubkey_in_search",
      "pubkey_in_list"]` (REQ-TEST-009); the raw-ECDH tests asserted the 403
      branch and the list and search tests the public-key branches, and all
      passed (`tests/integration/ecdh.test.ts`, `keys-secp-mode.test.ts`,
      `keys-extras.test.ts`).
