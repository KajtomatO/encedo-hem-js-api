---
id: REQ-TEST-012
title: Disposable-module guard — disruptive live tests and the init helper run only against a loopback module with an explicit opt-in
status: verified
priority: must
revision: 4
source: "user decision 2026-11-29 (standing approval; decision 5 — disruptive tests automatically only against a disposable loopback module the run itself created, behind EHEM_TEST_DISPOSABLE=1 and a parsed-loopback-host guard: WHATWG URL, userinfo, query, fragment and non-loopback hosts refused); https://github.com/encedo/hem-playground (local and hosted modules report the same `-sim` firmware); ref/api/hem-api-1.3.1.yaml (OAS 1622-1634 version readable without a token in any state); https://github.com/KajtomatO/encedo-hem-c-api (the same guard and refusal vectors for its 2.0.0, there on libcurl's parser)"
depends_on: ["REQ-TEST-003", "REQ-TEST-008", "REQ-TEST-010"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#8-testing-policy", "ARCHITECTURE.md#1-decisions-fixed"]
---

# Disposable-module guard — disruptive live tests and the init helper run only against a loopback module with an explicit opt-in

A disposable-class test and the init helper SHALL proceed only when
`EHEM_TEST_DISPOSABLE` is exactly `"1"`, `EHEM_TEST_URL` parses as a WHATWG
URL without userinfo, query or fragment whose host is a loopback host, and
every address that host resolves to is a loopback address; otherwise,
before any device request, the test is skipped with the reason and the
helper exits non-zero.

- **The host rule** on `new URL(EHEM_TEST_URL).hostname` (the parser the
  Node transport uses for the request; it lowercases the host and
  normalises numeric IPv4 forms): equal to `127.0.0.1`, `[::1]` or
  `localhost`, or longer than `.localhost` and ending with `.localhost`.
  Everything else is refused, in particular a URL that does not parse, a
  non-empty `username` or `password`, a non-empty `search` or `hash`, a
  trailing dot, the bare `.localhost`, an empty label (`a..localhost`),
  `[::ffff:127.0.0.1]` and every other address, and names that merely
  contain a loopback name (`x.localhost.evil`, `127.0.0.1.evil`).
- **The resolved addresses:** Node resolves `*.localhost` through the
  system resolver, so a hosts entry or a DNS answer could point an accepted
  name elsewhere. The guard looks the host up (all addresses) and refuses
  unless every address is in `127.0.0.0/8` or is `::1`. A lookup is not a
  device request.
- **After the guard:** one unauthenticated version read must report a
  `fwv` ending in `-sim` — defence in depth against a physical device
  forwarded to a loopback port [OAS] 1622-1634; then the firmware gate
  (REQ-TEST-010), then the test. A hosted module forwarded to a loopback
  port passes both checks and is kept out by the opt-in alone; REQ-TEST-008
  refuses it by name.
- **The opt-in** says "this module is mine to wipe": any value other than
  exactly `1` refuses. The local live script and the CI live job
  (REQ-BUILD-008) set it only for the init helper and the disposable suite.
- **Where:** one pure function in `tests/support/`, used by the
  disposable project's global setup (before its first request), by the
  guarded `describe` that opens every disposable test file, and by the
  init helper, which also refuses an initialised module.
- The skip or exit message names the failed condition and never a
  passphrase.

**Rationale:** REQ-TEST-004 lets initialisation, wipe, reboot, shutdown,
upgrade and defragmentation run unattended, but only against a module the
run itself created (user decision 2026-11-29). Such a test destroys a
module's identity, so it must be impossible to aim it at the hosted
playground or at the physical unit by a mistaken environment. Two
independent conditions do that: the explicit opt-in, and a host that can
only be this machine. The firmware string cannot tell local from hosted,
because both report `-sim` (https://github.com/encedo/hem-playground). The
C client of the same API found that a text check of the URL misses
userinfo, query and fragment forms (`https://localhost:x@evil/` has the
host `evil`) and parses the URL instead [C-SDK]; unlike libcurl, Node does
not resolve `*.localhost` to loopback by itself, hence the address check.
Introduced in M4. Approved: user decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] Unit (node): with the opt-in `"1"` and a lookup returning loopback
      addresses the function accepts `https://test.localhost`,
      `https://test.localhost:8443/`, `https://127.0.0.1/`,
      `http://localhost:8080`, `https://[::1]/`, `https://[::1]:443/`,
      `https://LOCALHOST/`, `https://Test.LocalHost/` and `https://127.1/`;
      it refuses `https://localhost:x@evil/`, `https://[::1]@evil/`,
      `https://user@test.localhost/`, `https://evil?.localhost`,
      `https://evil#.localhost`, `https://test.localhost/?x=1`,
      `https://test.localhost/#x`, `https://x.localhost.evil/`,
      `https://127.0.0.1.evil/`, `https://localhost./`,
      `https://test.localhost./`, `https://.localhost/`,
      `https://a..localhost/`, `https://[::ffff:127.0.0.1]/`,
      `https://127.0.0.2/`, `https://my.ence.do`,
      `https://x.playground.ence.do`, `localhost` (no scheme), `https://`
      and `''`. It pins the parser facts the rule relies on: the
      `hostname` of `https://localhost:x@evil/` is `evil`, of
      `https://LOCALHOST/` is `localhost`, of `https://127.1/` is
      `127.0.0.1`, of `https://[::1]/` is `[::1]`. — STEP-M4A-060 (2026-11-29): `disposableUrlRefusal` / `resolvesToLoopbackOnly` / `disposableRefusal` in `tests/support/target-guard.ts`; every vector and the parser facts in `tests/unit/live-guards.node.test.ts`.
- [x] Unit (node): every accepted URL is refused with the opt-in unset,
      `''`, `'0'`, `'yes'`, `'true'`, `'1 '` or `' 1'`, and with a lookup
      that returns one non-loopback address beside loopback ones. — STEP-M4A-060 (2026-11-29): `tests/unit/live-guards.node.test.ts` (all seven opt-in values, a lookup with 192.0.2.10 beside 127.0.0.1).
- [x] Unit (node): the disposable global setup and the init helper, given a
      refused environment, end with the reason while a spy on `node:https`,
      `node:http` and `fetch` records no call. — STEP-M4A-060 (2026-11-29): `tests/unit/live-guards.node.test.ts`: the disposable setup without the opt-in and with a non-loopback lookup records no node:http(s), dns or fetch call and provides the reason; the init helper exits 2 for four refused environments with a network spy that records nothing (a control run shows the spy works).
- [x] Every file under `tests/disposable/` opens with the guarded
      `describe`, and the init helper calls the guard before its first
      request (grep-style unit test). — STEP-M4A-060 (2026-11-29): `tests/unit/harness.node.test.ts` "disposable tests" (the guarded describe; the init helper's guard before the library import and its first request).
- [x] In the local live script and in the CI live job the disposable tests
      run, not skipped, on both policy legs (counts in the run log).
      Partial (STEP-M4A-280, 2026-11-30): the local script (runs since
      STEP-M4A-060) and the replay run 20261130T012459Z of the committed `live.yml` (21ba00e) by `scripts/live-replay.mjs`: 12 files, 42 passed, 2 skipped (the two
      skips are the simulator differences D-25 and D-27 of
      `15-tls-import-recovery.test.ts`, not the guard) on both legs; the
      GitHub-hosted run of the job is evidenced at the `v1.0.0-rc.1` push
      (STEP-M4A-290). Completed (STEP-M4A-290, 2026-12-02): on GitHub
      the disposable suite ran on both legs in the tag run 46443152183 and in the
      dispatched run 46974958222 (12 files, 42 passed, 2 skipped per leg, counts in
      the uploaded logs).
- [x] `tests/README.md` documents `EHEM_TEST_DISPOSABLE`, the host rule,
      the address check and the disposable project. — STEP-M4A-060 (2026-11-29): "Environment", "Guards" item 2 and "The disposable project".
