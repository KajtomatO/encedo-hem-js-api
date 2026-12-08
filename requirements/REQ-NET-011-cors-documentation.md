---
id: REQ-NET-011
title: Browser use and the device's origin allow-list documented
status: verified
priority: must
revision: 8
source: start_point §6 Q6; user decision 2026-11-29 (standing approval; M3B cancelled, carried boxes re-labelled); ref/api/hem-api-1.3.1.yaml (OAS 52 DoS protection, 103 Origin length, 168-202 CORS, 351 status 412, 418-420 CORS changes, 9601 / 10378 / 10571 config field `origin`)
depends_on: ["REQ-API-002"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#7-transport", "ARCHITECTURE.md#11-risks--open-questions"]
---

# Browser use and the device's origin allow-list documented

The README SHALL document that browser use requires the calling origin to be
on the device's `origin` allow-list, and that configuring that list is the
caller's responsibility.

**Rationale:** When a request carries an `Origin` header, firmware 1.3.1
compares the part after `scheme://` (host[:port], the scheme ignored)
case-insensitively with the space-separated allow-list in the configuration
field `origin` (factory default `*`, at most 127 characters): `*` matches
any origin, `*.domain` exactly one non-empty extra label (a port matches
only when the entry carries it), anything else is an exact host[:port]; no
match, an `Origin` without `://` (such as `null`) or an empty list gives
412 and closes the connection [OAS] 168-182, 351. Since 1.3.1 the 412
carries no `Access-Control-Allow-Origin`, so a browser cannot read it: the
browser blocks the response and `fetch` rejects, which the library reports
as a transport failure, while a non-browser caller that sets `Origin` sees
the 412 [OAS] 180-183 (that the browser outcome is `HemUnreachableError`
is an inference to be checked, below). An `Origin` over 256 characters is a
400 [OAS] 103, 184-187. The device sends no `Access-Control-Allow-Credentials`
[OAS] 193-194, and the library asks for no credentials. On the PPA build a
preflight with `Access-Control-Request-Private-Network: true` is answered
with `Access-Control-Allow-Private-Network: true` [OAS] 199-202; Chromium
still asked the user for local-network access on firmware 1.2.2
(2026-10-12). The DoS protection, on by factory default, closes a
connection whose header block has not arrived 2 s after the connection
start or the previous request, without a status [OAS] 52 — a browser's
idle pre-opened connection is closed that way and the browser retries. The
list is set at provisioning (`cfg.origin`, [OAS] 9601) and through the
configuration write [OAS] 10571, and read back with the configuration
[OAS] 10378; the library binds both, but which origins to allow stays the
caller's decision. This is the answer to open question Q6. Revised in M4
for firmware 1.3.1 — re-approved: user decision 2026-11-29 (standing
approval). Introduced in M1.

**Acceptance criteria:**
- [x] The README has a section on browser use covering: what 412 means;
      where the allow-list is set (provisioning and configuration write)
      and read; and the 1.3.1 match rules — host[:port] after the scheme,
      case-insensitive, `*`, `*.domain` as exactly one extra label, a port
      only when the entry has it, the `null` origin refused, at most 127
      characters [OAS] 173-182. — STEP-M4A-260 (2026-11-30): README "Using
      the library in a browser"; `tests/unit/readme.node.test.ts`.
- [x] It names the error class a non-browser caller gets for 412
      (REQ-API-002) and says what a browser caller sees instead (the
      blocked response, reported as a transport failure). — STEP-M4A-260
      (2026-11-30): `HemOriginRejectedError` outside a browser,
      `HemUnreachableError` in one, marked as following from [OAS] 180-183
      and confirmed at M4B; `tests/unit/readme.node.test.ts`.
- [x] It covers Private Network Access (answered on the PPA build only),
      the browser's local-network permission, that no credentials are used,
      and the 2 s close of an idle connection. — STEP-M4A-260
      (2026-11-30): README "Using the library in a browser" (also the
      allowed headers and the unreadable `X-Request-ID` echo);
      `tests/unit/readme.node.test.ts`.
- [ ] Live on a disposable local virtual HEM module (`EHEM_TEST_DISPOSABLE=1`,
      loopback guard), headless Chromium: with the allow-list narrowed by a
      configuration write to one origin, a call from that origin succeeds
      and a call from another origin fails as the README says, and the
      error class is recorded; the list is restored afterwards. If the
      virtual HEM does not model the CORS check of [OAS] 168-202, that is
      recorded in `docs/FW-1.3.1-DIFFERENCES.md` and the case is settled by
      the (M4B) criterion alone.
- [x] (M4B) attended: a call from a browser page is made with an allowed and
      with a disallowed origin against the 1.3.1 device (the allow-list
      narrowed by a configuration write and restored afterwards); the
      outcomes, the error class of the disallowed call and the device's
      allow-list are recorded — carried from M3B — user decision
      2026-11-29. History, firmware 1.2.2, 2026-10-12: the allow-list was
      `*` (any origin); allowed origins succeeded (REQ-NET-009); a
      disallowed origin could not occur under `*`, and changing the list
      was a configuration write, which REQ-TEST-005 did not permit in M1B,
      so the disallowed-origin case was carried to M3B (user decision
      2026-10-12). Also found then: Chromium blocks every request from
      another origin to the device's local address until the user allows
      local network access (documented in the README). — STEP-M4B-010,
      attended run 2026-12-07 (`tests/attended/browser-cors-m4.test.ts`,
      headless Chromium). The device's allow-list was `*.ence.do
      *.encedo.com *.onchato.com encedo.github.io`, which already admits the
      test's allowed origin `https://app.ence.do` and refuses its other
      origin `https://app.example`. No narrowing write was made and nothing
      had to be restored: the user accepted the unit's own allow-list in
      place of the narrowing configuration write (user decision
      2026-12-07). Allowed origin: status and a login with `keys.list` (3 keys)
      succeeded (REQ-NET-009). Disallowed origin: the preflight was 412 with
      only `X-Request-ID` echoed, no `Access-Control-Allow-Origin` ([OAS]
      180-183); in the page both the status call and the login failed with
      `HemUnreachableError` (cause `TypeError: Failed to fetch`), as the
      README says.
