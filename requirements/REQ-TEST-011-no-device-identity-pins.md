---
id: REQ-TEST-011
title: Live tests assume no device identity beyond what the target reports
status: verified
priority: must
revision: 5
source: user decision 2026-11-29 (standing approval; decisions 4 and 5 — the same live suite runs on the local virtual HEM, in CI and on the physical 1.3.1 unit); ref/api/hem-api-1.3.1.yaml (OAS 1565-1568 `hostname` in status depends on the `Host` header, 1644-1647 bootloader fields and release CIDs depend on the build, 40-43 factory addresses and host names by build); https://github.com/KajtomatO/encedo-hem-c-api (the same rule and `EHEM_TEST_HOSTNAME` for its 2.0.0)
depends_on: ["REQ-TEST-003", "REQ-TEST-006", "REQ-TEST-010"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#8-testing-policy"]
---

# Live tests assume no device identity beyond what the target reports

Integration, attended and disposable tests SHALL NOT assert a device
identity — a host name, a key inventory, a build variant, a firmware build
string or a timing trait of one unit — that the target has not reported in
the same run, an expected host name coming only from the optional
environment variable `EHEM_TEST_HOSTNAME`.

- **Host name:** when `EHEM_TEST_HOSTNAME` is set, tests compare the
  device's host name with it; when it is not, they assert only that a
  reported host name is non-empty and print it. The expected name is never
  derived from `EHEM_TEST_URL`: a device may be addressed by IP, the
  virtual HEM is reached through a front end, and `status` omits
  `hostname` when the `Host` header starts with it [OAS] 1565-1568.
- **Key inventory:** a test asserts nothing about keys other than its own
  `EHEMTEST` keys (REQ-TEST-006); a test that needs a key creates one. No
  test assumes that the TLS records or a paired authenticator exist, or
  that the store is otherwise empty. The protected-set checks of
  REQ-TEST-009 compare a listing with an earlier listing of the same run.
- **Build variant:** PPA or EPA, DIAG builds, the bootloader fields and the
  release CIDs are read from what the device returns, never presumed; an
  assertion on such a field is conditional on its presence [OAS] 1644-1647.
- **Firmware string:** beyond the gate of REQ-TEST-010 no test pins a patch
  level or a suffix (`-sim`, `-DIAG`); the disposable guard's `-sim` check
  (REQ-TEST-012) and the simulator-only skips of a logged difference
  (REQ-TEST-016) are target checks, not test assertions.
- **Timing:** no test depends on one unit's clock offset, speed or reboot
  time.
- Unit-test fixtures (recorded wire shapes) and the library's documented
  default URL are not pins in this sense.

**Rationale:** The same suite runs on a fresh local module, in the CI live
job and on the physical unit after its upgrade (user decision 2026-11-29).
A test that knows `my.ence.do`, a protected key or a firmware patch level
tests one unit, not the library. Today `tests/integration/reach.test.ts`
expects `fwv` to contain `1.2.2`, and `tests/integration/keys-secp-mode.test.ts`
records a 1.2.2 behaviour; both fail on any 1.3.x target for that reason
alone. The C client of the same API adopted the same rule for its port to
1.3.1 [C-SDK]. Introduced in M4. Approved: user decision 2026-11-29
(standing approval).

**Acceptance criteria:**
- [x] `EHEM_TEST_HOSTNAME` is read by `tests/support/device-env.ts`,
      covered by its unit test, and documented there and in
      `tests/README.md`. — STEP-M4A-060 (2026-11-29): `DeviceEnv.hostname`; vectors in `tests/unit/harness.node.test.ts` "device environment"; `tests/README.md` "Environment".
- [x] No file under `tests/integration/`, `tests/attended/` or
      `tests/disposable/` compares with `my.ence.do` or with a firmware
      version other than through the gate (grep-style unit test; comments
      are allowed). — STEP-M4A-060 (2026-11-29): `tests/unit/harness.node.test.ts` "no device-identity pins in live tests" (comments stripped; a negative case for each pattern); `reach.test.ts` lost its `fwv` 1.2.2 pin and `keys-secp-mode.test.ts` its 1.2.2 record (a todo for STEP-M4A-120). STEP-M4A-120 (2026-11-29): that todo is the 1.3.1 `SECP256R1` derive test again, and the 1.2.2 derive echo probe of `keys-m2.test.ts` is replaced by the 1.3.1 contract's 400 for an unsupported target; no 1.2.2 derive record is left in the live tests.
- [x] A review of every live test file for inventory, build-variant and
      timing assumptions, each finding fixed or justified (list in the
      STEP-M4A-060 evidence). — STEP-M4A-060 (2026-11-29): the list is in the STEP-M4A-060 evidence (fixed: reach, keys-secp-mode, device-policy, the wipe test's storage settings; justified: the rest).
- [x] Live on the local virtual HEM: the host-name test passes once with
      `EHEM_TEST_HOSTNAME` unset and once set to the module's configured
      host name, and a control run with a wrong name fails (run log). — STEP-M4A-060 (2026-11-29): run hostname-20261129T050534Z on a fresh module (f475f49): `config-logger.test.ts` host-name test passed with EHEM_TEST_HOSTNAME unset (printed test.localhost) and with test.localhost, and failed with wrong.example (control).
- [x] (M4B) the live suite runs on the physical unit with no source edit,
      only environment variables. — STEP-M4B-010, integration run 2026-12-05,
      from a clean environment with only `EHEM_TEST_*` set and no source edit:
      26 files, 169 of 170 tests passed. The one failure
      (`tests/integration/scopes.test.ts`): the unit accepted a raw login for
      `storage:disk2` instead of refusing it with 400, as a DEBUG build does
      ([OAS] 35, 287, 9206-9207: disk 2 exists only in DEBUG builds; row
      D-32 of `docs/FW-1.3.1-DIFFERENCES.md`). User decision 2026-12-07: a
      fix step, STEP-M4B-050, makes that test accept `storage:disk2` when the
      firmware string carries `-DEBUG` (naming row D-32), and the refusal by
      a release build, not observable on this unit, is carried to a release
      image. After that fix the test passed on the unit, 5 of 5
      (STEP-M4B-050, run 2026-12-08).
