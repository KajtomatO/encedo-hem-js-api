---
id: REQ-TEST-016
title: Differences between the virtual HEM and the reference are logged and settled on hardware
status: verified
priority: must
revision: 6
source: user decision 2026-11-29 (standing approval; decisions 4 and 5 — the virtual HEM is the M4A test vehicle, the physical 1.3.1 unit validates the release candidate in M4B); ref/api/README.md (the virtual HEM is a test vehicle, not a source; differences go to docs/FW-1.3.1-DIFFERENCES.md); https://github.com/encedo/hem-playground; https://github.com/KajtomatO/encedo-hem-c-api (its difference log of the same simulator against the same reference)
depends_on: ["REQ-TEST-007", "REQ-TEST-009"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#8-testing-policy", "ARCHITECTURE.md#10-milestones"]
---

# Differences between the virtual HEM and the reference are logged and settled on hardware

Every observed difference between the virtual HEM's behaviour and the
vendored reference, and every reference behaviour the virtual HEM cannot
show, SHALL be recorded as a row of `docs/FW-1.3.1-DIFFERENCES.md`
before a live test is adapted to it, skipped for it or left without it.

- **A row** names the operation, what the reference says (`OAS <line>`),
  what the virtual HEM does (observed in a run, with the playground commit
  of REQ-TEST-015), the effect on this library's tests, and the state:
  *open* (to be settled on the physical unit), *settled* (with the M4B
  finding and date) or *simulator only* (an artefact of the playground,
  such as its request rate limit, with no device counterpart).
- **The code follows the reference**, never the simulator: where the two
  differ, the library implements the reference; a live test that cannot
  pass on the simulator for that reason names its row in a comment and is
  skipped on the simulator only (detected by the reported `fwv` suffix),
  not removed.
- **Settling:** at M4B every *open* row is checked on the physical unit
  and set to *settled*, or carried forward by an explicit user decision.

**Rationale:** The release candidate is cut on live runs against a
simulator (user decision 2026-11-29), and a simulator is not the
contract: REQUIREMENTS-MANAGEMENT.md §8 makes the device the final
arbiter and does not list the simulator as a source, and `ref/api/README.md`
says differences are logged and settled by the physical validation. Known examples, from the
C client's log of the same simulator [C-SDK] and from the playground
itself (https://github.com/encedo/hem-playground): its TLS is terminated by
a proxy with a local CA, so TLS import, provisioning and the device's own
certificate cannot be shown; a container restart is not a power cycle and
shutdown is final until the module is reset; the clock comes from the
host, so clock drift cannot be provoked; the check order of some auth
replies differs. Without a log such gaps would read as verified.
Introduced in M4. Approved: user decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] `docs/FW-1.3.1-DIFFERENCES.md` exists with the row format above,
      started from the baseline live run of STEP-M4A-060. — STEP-M4A-060 (2026-11-29): rows D-01..D-15 with the baseline run section; observed rows from that run.
- [x] Every live test skipped on the simulator names a row of the log, and
      every row whose effect is a skipped or adapted test names that test
      (unit test cross-checking the two). — STEP-M4A-060 (2026-11-29): `tests/unit/differences-log.node.test.ts` (with negative cases); no live test is skipped on the simulator yet, four adapted tests name their rows (D-01, D-03, D-04, D-10).
- [x] The README test section and `KNOWN-ISSUES.md` point to the log. — STEP-M4A-060 (2026-11-29): README "Device tests", KNOWN-ISSUES.md introduction, `tests/README.md`; checked by `tests/unit/differences-log.node.test.ts`.
- [x] (M4B) every *open* row is settled on the physical unit or carried
      forward by a recorded user decision; none is left open at the 1.0.0
      release gate. — STEP-M4B-010 (2026-12-05 to 2026-12-08): what the unit
      showed is recorded per row in `docs/FW-1.3.1-DIFFERENCES.md`, among
      them D-13 (the HTTP layer and TLS) from the raw-connection probes of the
      attended runs 2026-12-08 (`tests/attended/short-gaps-m4.test.ts`,
      gap-http; REQ-NET-013), including the header-block limit: about 8 KB
      answered 200, about 12 KB dropped without a byte ([OAS] 52, 100).
      Settled by the attended runs 2026-12-08
      (`tests/attended/open-items-m4.test.ts`): D-17 (item-stale: the stale
      proof refused with 400 and the reference's body `{"updated":false}`)
      and D-02 (item-tts: a `trusted_ts`-off login set the clock to its
      `iat`; the drift measured 2026-12-07 and 2026-12-08), its
      `trusted_ts`-off challenge `exp` carried by the user decision of
      2026-12-07. Carried by the user decision of 2026-12-05 (no wipe, no
      provisioning; these checks not chosen): D-03, D-11, D-15, D-25, D-26,
      D-28 and D-31 (not its `usbmode` part, which stays open with D-34);
      D-22 and D-27 by that decision, confirmed 2026-12-07; D-05 (check-in
      cloud actions and `newcrt`, which only `api.encedo.com` can trigger)
      by the user decision of 2026-12-08, to a later session or unit; 1.0.0
      is not blocked. D-34 (USB mode), with the `usbmode` part of D-31: user
      decision 2026-12-09 ("For now lets leave D-34 (USB mode) as open
      point. It is not a priority right now."); carried like D-05 (the
      user's answer of 2026-12-09, "Carry it, like D-05"), to a host that
      survives the re-enumeration (ARCHITECTURE.md §11 risk 21), 1.0.0 not
      blocked. Checked 2026-12-09, every row whose state is *open* and its
      carrying decision: D-03, D-11, D-15, D-25, D-26, D-28 (2026-12-05);
      D-22, D-27 (2026-12-05, confirmed 2026-12-07); D-31 (2026-12-05; its
      `usbmode` part with D-34); D-05 (2026-12-08); D-34 (2026-12-09). Every other *open* row has one; carried
      rows keep the state *open* with their decision in **Effect**, as the
      log's rules say. The release gate
      (STEP-M4B-020) re-reads the log for the gate-time clause. Re-read
      at the release gate, STEP-M4B-020 (2026-12-09), row by row (34
      rows): settled D-01, D-02, D-04, D-06, D-07, D-10, D-13, D-14, D-16
      to D-21, D-23, D-24, D-30, D-32, D-33 (D-02 and D-32 with a part
      carried by the user decision of 2026-12-07); simulator only D-08,
      D-09, D-12, D-29; open and carried D-03, D-11, D-15, D-25, D-26,
      D-28 (2026-12-05), D-22, D-27 (2026-12-05, confirmed 2026-12-07),
      D-31 (2026-12-05; its `usbmode` part with D-34), D-05 (2026-12-08),
      D-34 (2026-12-09, "Carry it, like D-05"). No row is open without a
      recorded carrying decision; D-34's **Effect** now uses the log's
      wording `Carried by the user decision of 2026-12-09 (…)`.
