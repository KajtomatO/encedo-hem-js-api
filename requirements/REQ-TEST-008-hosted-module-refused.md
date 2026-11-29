---
id: REQ-TEST-008
title: The hosted playground modules are never a test target
status: approved
priority: must
revision: 2
source: user decision 2026-11-29 (standing approval; decision 5 — the hosted modules *.playground.ence.do are never a test target, refused by default by the harness); https://github.com/encedo/hem-playground (the hosted modules run the same simulator and report the same "-sim" firmware string as a local one)
depends_on: ["REQ-TEST-003"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#8-testing-policy"]
---

# The hosted playground modules are never a test target

The test harness SHALL refuse, before any request, every device URL whose
host — as WHATWG `new URL()` parses it — is `playground.ence.do` or ends in
`.playground.ence.do`, in the integration, attended and disposable
projects and in the init helper.

- **Rule:** the parsed `hostname`, lowercased by the parser, with a
  trailing dot removed, compared with `playground.ence.do` and the suffix
  `.playground.ence.do`. The parser is the one the Node transport uses for
  the request, so userinfo, query and fragment tricks cannot hide the
  host.
- **Effect:** a configured run turns red with a message naming the refused
  host and this requirement; it is not reported as skipped. No variable
  lifts the refusal.
- **Where:** in the shared global setup of the device projects, before the
  firmware gate (REQ-TEST-010) and the key sweep, and in the init helper
  before its first request.

**Rationale:** The hosted modules belong to a shared service outside
any test run; the user ruled that they are never a test target (user
decision 2026-11-29). The firmware
string cannot keep a run off them, because they report the same `-sim`
firmware as a local module (https://github.com/encedo/hem-playground);
only the host can. The shared `hem.env` of the developer's machine names a
hosted module, so a mis-sourced environment is a real risk. Introduced in
M4. Approved: user decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] Unit (node): the refusal function refuses
      `https://x.playground.ence.do`, `https://X.Playground.Ence.Do/`,
      `https://x.playground.ence.do./`, `https://playground.ence.do`,
      `https://a@x.playground.ence.do/`, `https://x.playground.ence.do:8443/`
      and accepts `https://test.localhost`, `https://my.ence.do`,
      `https://playground.ence.do.example/` and
      `https://evil/?h=.playground.ence.do`. — STEP-M4A-060 (2026-11-29): `hostedRefusal` in `tests/support/target-guard.ts`; the vectors (and the user's own hosted module) in `tests/unit/live-guards.node.test.ts`.
- [x] Unit (node): the global setup of the device projects and the init
      helper, given `EHEM_TEST_URL=https://x.playground.ence.do`, fail with
      the refusal while a spy on `node:https`, `node:http`, `node:dns` and
      `fetch` records no call. — STEP-M4A-060 (2026-11-29): `tests/unit/live-guards.node.test.ts`: `runGlobalSetup` in each project (also with the opt-ins and a passphrase set) rejects with the refusal while spies on node:http, node:https, node:dns, node:dns/promises and fetch record nothing; the init helper exits 2 with a network spy preloaded that records nothing.
- [x] `tests/README.md` states the rule and that no variable lifts it. — STEP-M4A-060 (2026-11-29): "Guards, in the order of the global setup", item 1.
