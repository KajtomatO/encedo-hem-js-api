# Tests

| Project | Files | Command | Target |
|---|---|---|---|
| `node`, `browser` (unit) | `tests/unit/` | `npm run check` (with build and type-check), `npm test` | none: a substituted `fetch`, the network blocked (REQ-TEST-001) |
| `integration` | `tests/integration/` | `npm run test:integration` | the device `EHEM_TEST_URL` names; skipped without it (REQ-TEST-003) |
| `disposable` | `tests/disposable/` | `npm run test:disposable` | only a loopback virtual HEM the run created itself (REQ-TEST-004, REQ-TEST-012) |
| `attended` | `tests/attended/` | `npm run test:attended -- <file>` | a device with a person at it, the attended opt-in set (REQ-TEST-004) |

The device projects live in `vitest.integration.config.ts`; they are never part
of `npm test`, `npm run check` or `ci.yml`. Only the test harness reads the
environment; the library reads none (ARCHITECTURE.md D12).

## The local live run

```sh
npm run live:local                          # both policy legs, one fresh module each
npm run live:local -- --policy none         # policy []            (one leg)
npm run live:local -- --policy all          # raw_ecdh_enabled, pubkey_in_search, pubkey_in_list
npm run live:local -- --print-env           # the environment each step gets, passphrases masked
```

`scripts/live-local.sh` runs unattended (REQ-TEST-007, ARCHITECTURE.md §8.1):

1. a clean environment: every inherited `EHEM_*`, `VIRTUAL_*` and
   `NODE_EXTRA_CA_CERTS` variable is removed; no `hem.env` is ever read, so a
   run cannot be aimed at another device by accident;
2. `npm run build` (the init helper imports `dist/`);
3. per leg: `scripts/playground.sh up` (a fresh module), two generated
   passphrases in 0600 files under `tmp/playground/`, the init helper with the
   leg's policy, the init helper once more (it must refuse the now initialised
   module with exit 1, or the leg fails), `npm run test:integration`, `npm run test:disposable`, a
   fixed-string search of every log of the leg for both passphrases (a hit
   fails the run), `scripts/playground.sh down`;
4. a summary per leg: the playground commit, the Caddy root, the policy read
   back, the counts of each suite, the leak check, the tear-down, the time.

Logs: `tmp/playground/logs/<UTC time>/` (`summary.txt`, `<leg>-playground.log`,
`<leg>-init.log`, `<leg>-reinit.log`, `<leg>-integration.log`, `<leg>-disposable.log`; git-ignored).
A leg takes about 2.5 minutes on the development host.

Needs: Docker with Compose v2 (used directly, or through `sg docker -c` when
the user is not in the `docker` group), `git`, `curl`, `openssl`, Node 24, and
network access to github.com, the container registry, the Alpine mirror (the
app image) and `api.encedo.com` (the check-in a fresh module needs before it
can be initialised, [OAS] 863-866). The only device the run talks to is its
own module.

### `scripts/playground.sh up|down|reset|root|status|digests`

| Command | What it does |
|---|---|
| `up` | clone (or fetch) hem-playground into the git-ignored `tmp/hem-playground`, check out the pin, init only the `manager` submodule (and its `sdk`), write `.env` with `umask 077` (a session secret, a data key for the module data at rest, and a self-signed P-256 attestation pair, so attestation returns a certificate), refuse when the Compose model publishes a port outside loopback or the port is taken, build `app` (plain build log in `tmp/playground/build.log`, its resolved base image logged as `app base`), pull `redis` and `caddy`, start, wait (≤ 60 s) for `GET /api/system/version` = 200, export Caddy's root, log the commit, the submodules, the root fingerprint and the image ids |
| `root` | copy Caddy's local root CA to `tmp/playground/caddy-root.crt` (new with every fresh volume; `up` always re-exports it) and verify the module against it |
| `status` | containers, the URL and the module's version |
| `reset` | a fresh module without a new root: delete the module's Redis key, restart `app` (`-t 1`) |
| `down` | `docker compose down -v -t 1` (the app ignores SIGTERM), then delete `.env`, the attestation key, the root, the build log and the passphrase files; checks that no container and no volume of the project is left |
| `digests` | per image of the project its id and registry digests, and the app's base image as the last build resolved it (the CI job summary) |

- **Pin** (REQ-TEST-015): `scripts/hem-playground.pin` holds the one 40-hex
  commit (optionally a tag beside it) — until a step changes it
  `f475f49f0d85c915977a7e0544720f994b75ea17`, which reports
  `Encedo nGINE FW v1.3.1-sim`; reviewed and kept at the 1.0.0 release gate
  (2026-12-09). The script refuses a pin that is not 40 hex
  characters and stops when the checked-out `HEAD` differs from it. A change
  of the pin is a reviewed commit of its own with a local run of both legs on
  the new commit. The CI live job (`live.yml`, STEP-M4A-280) reads the same file.
- **Compose project** `hem-js`: own containers, network and volumes; the app
  image is named `hem-js-playground:latest` (`scripts/playground.compose.yaml`),
  so building it never re-tags the `hem-playground:latest` image of another
  checkout. Another playground stack — for example the C SDK's project
  `hem-playground` on `127.0.0.1:443` — is never stopped, reused or changed.
- **Ports** (REQ-TEST-007): Caddy is published on `127.0.0.1:<port>` and
  `[::1]:<port>`, nothing else; plain HTTP (port 80) is not published.
  `scripts/compose-ports-check.mjs` reads `docker compose config` and refuses
  any publication on another address before anything starts.
- **Variables of the scripts** (kept by `live-local.sh` through its clean-up):
  `EHEM_PLAYGROUND_PORT` (default `18443`; `443` gives `https://test.localhost`),
  `EHEM_PLAYGROUND_LOOPBACK` (`both`, the default, or `127.0.0.1`: the CI live
  job's publication on 127.0.0.1 only through
  `scripts/playground.compose.ipv4.yaml`, with the port check admitting nothing
  else; `live-local.sh` clears it), `EHEM_PLAYGROUND_SOURCE` (default
  https://github.com/encedo/hem-playground; a local clone may be named to work
  without network — its `manager` and `manager/sdk` submodule checkouts are then
  the fetch sources, with `protocol.file.allow=always` for those two only).

**Deviation from the step text of STEP-M4A-060** (recorded in its evidence):
the step planned `https://test.localhost` on `127.0.0.1:443` with Node's
IPv4 fallback. On the development host `test.localhost` resolves to `::1`
only (getaddrinfo and `dns.lookup`), and Node does not fall back to IPv4 then;
and port 443 is the C SDK's playground's. So the module is
`https://test.localhost:18443`, published on both loopback addresses, under the
project `hem-js`; the disposable guard admits both addresses (`127.0.0.0/8`
and `::1`) and nothing else.

### `scripts/playground-init.mjs --policy none|all|<name,…>`

Initialises a fresh module through the library's own provisioning (STEP-M4A-050):

1. the hosted refusal and the disposable guard, before any request (exit 2);
2. `system.version()` on a client without clock recovery or check-in relay:
   `fwv` must be 1.3.x and end in `-sim`, else exit 2;
3. `system.status()`: an initialised module → exit 1, "not a fresh module";
4. clock not set → the init challenge is tried once and its 403 recorded
   ([OAS] 863-866), then `system.checkin()` through `api.encedo.com`;
5. `auth.provision()` with `EHEM_TEST_PASSPHRASE` / `EHEM_TEST_MASTER_PASSPHRASE`:
   user `SDK CI playground`, e-mail `test@playground.local`, host name = the
   parsed host of `EHEM_TEST_URL`, origin `*`, `trusted_ts`, `trusted_backend`
   and `allow_keysearch` on, storage `192.168.7.1/24`, mode 81, disk 0
   8 388 608 sectors, `dnsd` off, the leg's policy;
6. poll the status until `format` is absent or `done` (≤ 120 s, [OAS] 157-166);
   one configuration read inside the window records its 409; afterwards a read
   with the provisioning token shows that no login is needed;
7. a new client with the user passphrase reads the configuration; the policy
   read back must equal the requested one (REQ-TEST-014), else exit 1.

It prints findings only (fwv, clock, timings, policy), never a passphrase or
token. Outside `live-local.sh`: `npm run build`, then
`node scripts/playground-init.mjs --policy all` with `EHEM_TEST_DISPOSABLE=1`,
`EHEM_TEST_URL=https://test.localhost:18443`,
`EHEM_TEST_CACERT=tmp/playground/caddy-root.crt` and the two passphrase
variables set from the files `tmp/playground/user.pass` and
`tmp/playground/master.pass` (never typed on a command line).

## The live job in CI (`.github/workflows/live.yml`)

REQ-BUILD-008, ARCHITECTURE.md §8.1. `ci.yml` stays unit-only (REQ-BUILD-005);
the live suites run in a workflow of their own:

- **When:** a manual run (`workflow_dispatch`) and pushes of `v*` tags — never
  on branch pushes or pull requests. GitHub offers the manual run only for a
  workflow on the default branch, which gets this file only with a release, so
  the first CI run is the push of the release-candidate tag `v1.0.0-rc.1`
  (STEP-M4A-290); a tag push runs the tagged commit's workflow.
- **What:** one job on `ubuntu-24.04`, matrix `policy: [none, all]`,
  `fail-fast: false`, `permissions: contents: read`, no repository secret. Per
  leg: hem-playground checked out at the commit of `scripts/hem-playground.pin`
  (no ref of its own, no persisted credentials); `npm ci && npm run build`; two
  passphrases generated into 0600 files under `$RUNNER_TEMP/live-pass`, masked,
  never in `$GITHUB_ENV`, an output or an artifact; `127.0.0.1 test.localhost`
  added to `/etc/hosts` (the job checks that Node's resolver answers
  `test.localhost` with `127.0.0.1` and nothing else — no `::1` beside it,
  since nothing is published there and the tests connect to the first
  address); `scripts/playground.sh up` with
  `EHEM_PLAYGROUND_PORT=443` and `EHEM_PLAYGROUND_LOOPBACK=127.0.0.1` — Caddy
  published on `127.0.0.1:443` only, the port check refusing anything else,
  the module reached as `https://test.localhost` with Caddy's root as
  `EHEM_TEST_CACERT` (the only extra anchor; `NODE_EXTRA_CA_CERTS` stays unset,
  so `tests/integration/reach.test.ts` also checks that the default trust
  refuses the module); the init helper with `EHEM_TEST_DISPOSABLE=1` and the
  leg's policy, then once more (it must refuse the initialised module);
  `npm run test:integration`, then `npm run test:disposable` with
  `EHEM_TEST_DISPOSABLE=1` (each runs when the one before failed, as long as
  the init passed; one attempt per test); the leak check; the upload; the job
  summary; `scripts/playground.sh down` and the passphrase files removed in an
  `always()` step.
- **What it contacts:** its own module only. The hosted `*.playground.ence.do`
  modules are refused by the harness and never configured. Outbound:
  github.com (this repository, hem-playground and its `manager` submodules over
  HTTPS), the container registries and the Alpine package mirror (the module's
  images), the npm registry and `api.encedo.com` (the check-in a fresh module
  needs, [OAS] 863-866, and the tests that contact it).
- **What it uploads:** after a fixed-string search of every log for both
  passphrases (`grep -F -f`; a hit fails the job and the upload is skipped),
  the artifact `live-logs-<policy>` with the logs of `$RUNNER_TEMP/live-logs/`
  only (`playground.log`, `init.log`, `reinit.log`, `integration.log`,
  `disposable.log`), kept 7 days.
- **The job summary:** the hem-playground commit and its submodules, the
  published address, the image ids and registry digests with the app's base
  image, the policy read back, the counts of both suites, the leak check and
  the time of each step.

**Local replay** of the committed file, step by step (`scripts/live-replay.mjs`):

```sh
npm run live:replay -- --policy both          # or none / all; --keep keeps the workspaces
EHEM_PLAYGROUND_SOURCE=../hem-playground npm run live:replay   # a local clone: no network for the checkout
```

Per leg a fresh clone of `HEAD` is the workspace and a fresh directory the
runner temp; each `run:` step runs as GitHub's `shell: bash` does
(`bash --noprofile --norc -eo pipefail`) with the workflow, job and step `env:`,
its `if:` (the status functions, `steps.<id>.outcome`, `matrix`, `runner`,
`github`), `$GITHUB_OUTPUT`, `$GITHUB_ENV`, `$GITHUB_STEP_SUMMARY` and
`::add-mask::`. The actions are stood in for (checkout: the fresh clone, and a
clone of hem-playground at the step's `ref`; setup-node: the local Node major;
upload-artifact: a copy). Differences from a GitHub runner, printed at the
start: the port is `EHEM_PLAYGROUND_PORT` (default 18443, never 443, which
another playground stack may hold) with `EHEM_TEST_URL` to match; `/etc/hosts`
is not written — instead the Node processes of the hosts step (its
resolution check) and of the later steps preload `scripts/replay-hosts.mjs`
(`NODE_OPTIONS=--import`), which answers `test.localhost` with `127.0.0.1`
only, as the runner's resolver does with the job's line, so the check and the
tests make the same assumption as on the runner (here the system answers
`::1` first, which the job's check refuses, and
`tests/integration/reach.test.ts` connects to the first address it is
given); hem-playground comes from `EHEM_PLAYGROUND_SOURCE`
when set.
It starts from a clean environment (no `EHEM_*`, `VIRTUAL_*`, `GITHUB_*`,
`RUNNER_*` or `NODE_EXTRA_CA_CERTS`) and refuses a URL the hosted refusal or
the disposable host rule would refuse. Output: `tmp/replay/<UTC time>/<leg>/`
(`console.log`, `summary.md`, `artifacts/`), and beyond the job a check that no
masked value appears in the console log or the uploaded files.

## Environment (`tests/support/device-env.ts`)

| Variable | Meaning |
|---|---|
| `EHEM_TEST_URL` | the target; unset → every device test is skipped |
| `EHEM_TEST_PASSPHRASE` | the user passphrase |
| `EHEM_TEST_CACERT` | a CA file, the **only** trust anchor (`createNodeFetch({ ca })`, the README's custom-trust method); for the virtual HEM its Caddy root |
| `EHEM_TEST_INSECURE=1` | accept any certificate — never used for the virtual HEM |
| `EHEM_TEST_PACE_MS` | minimum interval between device requests; default 150 |
| `EHEM_TEST_DISPOSABLE=1` | exactly `1`: "this module is the run's own, to wipe"; required by the disposable project and the init helper |
| `EHEM_TEST_MASTER_PASSPHRASE` | the master passphrase of the run's module (disposable tests only) |
| `EHEM_TEST_ANY_FIRMWARE=1` | exactly `1`: the firmware gate is off (a stderr line says so) |
| `EHEM_TEST_HOSTNAME` | the host name the device is expected to report; unset → only a non-empty name is asserted and printed (REQ-TEST-011) |
| `EHEM_ALLOW_DISRUPTIVE` | the attended opt-in (exactly `1`, set by the person who starts an attended test); no script, hook or workflow sets it |

**Trust.** Every live transport — the clients of `deviceClient()` and the
recording wrappers of the tests (`deviceTransport()`) — uses
`createNodeFetch({ ca })` when `EHEM_TEST_CACERT` is set, so the virtual HEM is
reached without `NODE_EXTRA_CA_CERTS`; that variable is only a fallback and the
local run clears it. `tests/integration/reach.test.ts` checks that the module
is reached with the root as the only anchor and not without it.

## Guards, in the order of the global setup

`tests/support/integration-global-setup.ts` runs once per device project
(integration, disposable, attended), before any test file; the rules are pure
functions in `tests/support/target-guard.ts`, shared with the init helper.

1. **Hosted modules are refused** (REQ-TEST-008). A URL whose parsed host is
   `playground.ence.do` or ends in `.playground.ence.do` (lowercased by the
   WHATWG parser, a trailing dot removed) fails the run — a failure, never a
   skip — in every device project and in the init helper. **No variable lifts
   this.** The firmware string cannot tell a hosted module from a local one;
   only the host can.
2. **The disposable guard** (REQ-TEST-012; disposable project and init helper
   only). The target is admitted only when `EHEM_TEST_DISPOSABLE` is exactly
   `1` and `EHEM_TEST_URL` parses (WHATWG `new URL()`, the parser of the
   request) as an `http:`/`https:` URL without userinfo, query or fragment
   whose host is `127.0.0.1`, `[::1]`, `localhost` or a name ending in
   `.localhost` with no empty label and no trailing dot — and **every address
   the host resolves to** (`dns.lookup(host, { all: true })`) is in
   `127.0.0.0/8` or is `::1`: Node resolves `*.localhost` through the system
   resolver, so a hosts entry or a DNS answer could point it elsewhere. A
   refusal sends nothing; every disposable test skips with the reason
   (`describeDisposable`), the init helper exits 2. Once admitted, one
   unauthenticated version read must report a `fwv` ending in `-sim` (defence
   against a physical device forwarded to a loopback port).
3. **The firmware gate** (REQ-TEST-010). One `system.version()` on a client
   with `clockRecovery: false` and no check-in relay; the run fails unless the
   last `v<major>.<minor>.<patch>[-suffix]` token of `fwv` has major 1 and
   minor 3 (`Encedo nGINE FW v1.3.1-sim` passes, `… v1.2.2-DIAG`, `… v1.4.0`,
   `… v1.30.0` do not). A failed read fails the run too. The gate logs the
   `fwv` once per project. `EHEM_TEST_ANY_FIRMWARE=1` skips the read with a
   stderr line (not in the disposable project, whose guard needs it).
4. **The sweep** (REQ-TEST-006): leftover `EHEMTEST` keys of an interrupted run
   are deleted; the other keys are listed as the run's protected set, which
   `tests/integration/device-policy.test.ts` compares at the end of the run
   (REQ-TEST-011). A module that is not initialised fails here with "module not
   initialised — run scripts/playground-init.mjs".

## The disposable project

`tests/disposable/NN-name.test.ts`, run in name order after the other device
files (`DeviceSequencer` in `vitest.integration.config.ts`); the shutdown file
has the highest number, because the module is stopped afterwards. Every file
opens with `describeDisposable` (`tests/support/disposable-env.ts`), which
skips the block with the guard's reason unless the target is admitted and both
passphrases are set. The baseline files:

| File | What it does |
|---|---|
| `10-wipe-reinit.test.ts` | classic wipe → not initialised → self-test and attestation without a token → login challenge before the check-in (D-03) and the init challenge's 403 → check-in → provisioning again with the personalisation and policy read before the wipe → user and master login → the same calls with a token → a second provisioning refused (409) |
| `20-master-role.test.ts` | a master login reports the master role, reads the configuration and is refused a key list (403) |
| `25-passphrase-change.test.ts` | user passphrase change forward and back (64-byte proof), a stale current key refused with 400 (D-17), the master recovery form (32-byte proof); the run's user passphrase is restored through the master role if a test failed |
| `30-reboot.test.ts` | an API reboot, then a login through the clock recovery (one check-in) |
| `40-ext-authenticator.test.ts` | pairing and mobile approval through the simulated authenticator (`tests/support/sim-authenticator.ts`, plugged in as the pairing and approval relays, no phone, no broker): pair → the `EXTAID` record with an `EHEMTEST` label → the same app key again (409) → a mobile-mode login with a `ctx` → a two-value set → the `ctx` binding (401, then the right reply) → a rejected approval → a low-order `epk` claim (D-22); the pairing records are deleted afterwards, pass or fail; writes the `authreq` capture of the offline fixture to `tmp/ext-auth/` |
| `50-storage.test.ts` | the storage lock of slots 0 and 1, then each unlock (`ro`, `rw`; the suffixed paths and the plain path) of each slot, the mode read back from the public status, and the slot locked again; every disk is locked afterwards, pass or fail. On hardware this changes what the USB host sees, so it is disposable-class |
| `90-shutdown.test.ts` | shutdown; the next status call finds no device (D-04) |

Later steps add the factory wipe (STEP-M4A-220), defragmentation (240), and
the upgrade family and USB mode (250). Outside `tests/unit/`, a call of a
disruptive operation (init, wipe, reboot, shutdown, install, USB mode,
defragmentation start) appears only under `tests/attended/`,
`tests/disposable/` and in the init helper (`tests/unit/harness.node.test.ts`).

## Rules for live tests

- **Policy legs** (REQ-TEST-014). A test whose outcome depends on the device
  policy reads it (`readDevicePolicy()`, `tests/support/policy.ts`, which reads
  `DeviceConfig.policy`) and asserts
  the branch it prescribes — for example raw ECDH returns `Z` with
  `raw_ecdh_enabled` and 403 without ([OAS] 6590-6598) — never skips because of
  it. The two legs of the local run cover both branches.
- **No device identity** (REQ-TEST-011). No live test compares with
  `my.ence.do`, a serial number, a key inventory, a build variant, a firmware
  patch level or one unit's timing; the host name comes only from
  `EHEM_TEST_HOSTNAME`; optional reply fields are asserted only when present.
  A grep-style unit test checks the first two.
- **The difference log** (REQ-TEST-016). Where the virtual HEM differs from the
  reference, the row in [docs/FW-1.3.1-DIFFERENCES.md](../docs/FW-1.3.1-DIFFERENCES.md)
  comes first. A test that cannot pass on the simulator calls
  `skipOnSimulator(context, 'D-<nn>', why)` (`tests/support/simulator.ts`,
  detected by the `-sim` suffix) and is skipped there only; a test that
  accepts both answers names its row in a comment.
  `tests/unit/differences-log.node.test.ts` cross-checks tests and rows.
- **Later steps.** A live test of behaviour a later M4A step implements is
  written as `itLater('STEP-M4A-<nnn>', name, body)`: reported as `todo` with
  the step, never run; that step turns it back into `it` and puts its
  `verifies:` tag back (a todo carries no tag, so the trace matrix never
  counts it). The list must be empty by STEP-M4A-290.
- **Keys** (REQ-TEST-006). Tests create keys only through `TestKeys`
  (`EHEMTEST-<time>-<n>` labels) and delete them in teardown.

## The physical device (M4B)

The same integration suite runs on the physical unit with only environment
variables (REQ-TEST-009, REQ-TEST-011): `EHEM_TEST_URL`, the passphrase, the
trust, optionally `EHEM_TEST_HOSTNAME`. The disposable project skips there (its
guard refuses any non-loopback host); every disruptive test on the unit is
attended, started by the user.
