---
id: REQ-TEST-004
title: Disruptive tests run attended, or in the disposable class against the run's own module
status: needs-reverify
priority: must
revision: 7
source: CLAUDE.md; ARCHITECTURE.md §8; ARCHITECTURE.md §1; user decision 2026-11-29 (standing approval; decision 5 — disruptive tests run automatically only against a disposable loopback module the run itself created, behind EHEM_TEST_DISPOSABLE=1 and a parsed-loopback-host guard; on hosted or physical modules they stay attended); ref/api/hem-api-1.3.1.yaml (OAS 852 auth/init, 2228-2235 wipeout, 3082-3088 usbmode, 3218-3224 install_fw, 3350 install_ui, 3858-3865 reboot, 3908-3915 shutdown, 4016-4026 defrag/start, 544-547 the API reboots); https://github.com/KajtomatO/encedo-hem-c-api (the same disposable class for its 2.0.0)
depends_on: ["REQ-TEST-003", "REQ-TEST-012"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#8-testing-policy", "ARCHITECTURE.md#1-decisions-fixed"]
---

# Disruptive tests run attended, or in the disposable class against the run's own module

A test that initialises, wipes, reboots, shuts down, upgrades, switches to
USB mode or defragments a device SHALL NOT run unless either a person has
set `EHEM_ALLOW_DISRUPTIVE=1` and started that specific attended test, or
it is a disposable-class test that the disposable-module guard
(REQ-TEST-012) admits for a module the run itself created.

- **The operations** on firmware 1.3.1: `POST /api/auth/init` [OAS] 852;
  `POST /api/system/config` with `wipeout` (classic or `"factory"`)
  [OAS] 2228-2235; `GET /api/system/reboot` [OAS] 3858-3865; `GET
  /api/system/shutdown`, after which the device needs a power cycle
  [OAS] 3908-3915; `GET /api/system/upgrade/install_fw` and `install_ui`
  [OAS] 3218-3224, 3350; `GET /api/system/upgrade/usbmode`
  [OAS] 3082-3088; `GET /api/system/defrag/start`, which restarts the
  device [OAS] 4016-4026. Each of these restarts or stops the device or
  replaces its identity ([OAS] 544-547 lists the API reboots).
- **Attended class:** `tests/attended/`, the vitest project `attended`,
  `npm run test:attended`, gated by `EHEM_ALLOW_DISRUPTIVE=1`, which no
  script, hook or workflow sets. It is the only class allowed against a
  physical device (REQ-TEST-009); the hosted playground modules are no
  target at all (REQ-TEST-008).
- **Disposable class:** `tests/disposable/`, the vitest project
  `disposable`, `npm run test:disposable`; never part of `npm test`,
  `npm run test:integration` or the push and pull-request CI. It runs in
  the local live script and in the CI live job (REQ-BUILD-008), after the
  integration suite, against the fresh local module of REQ-TEST-007. A
  test that leaves the module stopped (shutdown) is the last of the run.
- **Uploads** (`upload_fw`, `upload_ui`, `check_fw`, `check_ui`) do not
  restart the device; they belong to the class only because the install
  that follows them does.
- The offline unit tests of these bindings stay mandatory (REQ-TEST-001).

**Rationale:** These actions can leave a device unusable until someone
power-cycles or re-provisions it, and on a device someone depends on they
happen only when the user has decided to do them. Introduced in M1B.
Revised in M4 (2026-11-29): a module the run starts itself on this
machine's loopback, used by nobody else and thrown away afterwards, can be
initialised, wiped, rebooted, defragmented and upgraded without anybody's
loss, and the virtual HEM's upgrade flow accepts a test image
(https://github.com/encedo/hem-playground). The user allowed such tests
there, unattended, and only there (user decision 2026-11-29); on hosted
and physical modules the attended rule stays. The C client of the same API
made the same change for its 2.0.0 [C-SDK]. Defragmentation and USB mode
are named now because firmware 1.3.x adds `defrag/start`, which restarts
the device, and because `usbmode` restarts it into the bootloader.
Re-approved: user decision 2026-11-29 (standing approval).

**Revision 5 (2026-11-29):** rev 4 (title "Disruptive tests never run
automatically") allowed such a test only when a person had set the opt-in
and started it. Rev 5 adds the disposable class. The first criterion of
rev 4 ("such tests live under `tests/attended/` and are excluded from the
default command, the integration command and CI") no longer holds for
every disruptive test and is replaced by the two class criteria below; the
other three rev-4 criteria still hold for the attended class and keep
their ticks.

**Acceptance criteria:**
- [x] Attended tests live under `tests/attended/` and are excluded from
      the default, integration and disposable commands and from every CI
      workflow, `live.yml` included (unit test over the vitest
      configuration, `package.json` and `.github/workflows/`). — STEP-M4A-060 (2026-11-29): `tests/unit/harness.node.test.ts` "attended tests": the attended project only includes `tests/attended/`, no other project, npm command, `scripts/live-local.sh` or workflow under `.github/workflows/` (all files, so `live.yml` of STEP-M4A-280 too) names it.
- [x] Disposable tests live under `tests/disposable/`, in a project of
      their own, excluded from the default and integration commands and
      from `ci.yml`; every file opens with the guarded `describe` of
      REQ-TEST-012 (unit test over the configuration and the files). — STEP-M4A-060 (2026-11-29): `tests/unit/harness.node.test.ts` "disposable tests": project `disposable` (`tests/disposable/**/*.test.ts`), `npm run test:disposable`, not in the default, check, unit or integration commands nor in `ci.yml`; every file imports and opens with `describeDisposable` and uses no other describe.
- [x] Each attended test checks the opt-in variable and skips without it
      (`describeAttended` in the test harness).
- [x] No script, hook or CI job sets `EHEM_ALLOW_DISRUPTIVE`.
- [x] Each attended test prints what it is about to do to the device
      before doing it — `say`/`yourTurn` in the harness: the power-cycle
      test prints its plan and each requested action before waiting for
      it; the parallel probe says what it does before sending
      (tests/attended/, 2026-10-12).
- [x] Outside `tests/unit/`, a call of the library's init, wipe, reboot,
      shutdown, install, USB-mode or defragmentation-start operation
      appears only under `tests/attended/`, `tests/disposable/` and in the
      init helper script, which REQ-TEST-012 guards (grep-style unit test,
      extending `tests/unit/harness.node.test.ts`). — STEP-M4A-250 (2026-11-30):
      `tests/unit/harness.node.test.ts` "disruptive calls" (provision, wipe,
      reboot, shutdown, firmware install, dashboard activation, USB mode,
      reclaim start; the attended M3B cycle script stays allowed, STEP-M4A-290
      review list), with the new `tests/disposable/60-upgrade.test.ts` and
      `70-usbmode.test.ts`; live run 20261129T220653Z, hem-playground f475f49, both legs: the disposable suite ran after the
      integration suite, the shutdown file last.
- [x] In a local run against a fresh module, the disposable suite runs
      after the integration suite and the shutdown test, if present, runs
      last (run log in the STEP-M4A-060 evidence). — STEP-M4A-060 (2026-11-29): baseline run 20261129T045940Z, hem-playground f475f49, both policy legs: per leg the integration suite (15 files, device-policy last) then the disposable suite in name order — 10-wipe-reinit, 20-master-role, 30-reboot, 90-shutdown (last; the module answers 502 through the proxy afterwards, D-04); `DeviceSequencer` in `vitest.integration.config.ts`.
