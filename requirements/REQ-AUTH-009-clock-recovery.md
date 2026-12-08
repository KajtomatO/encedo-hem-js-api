---
id: REQ-AUTH-009
title: Login recovery when the device clock is wrong
status: verified
priority: must
revision: 8
source: ARCHITECTURE.md §5; https://github.com/KajtomatO/encedo-hem-c-api (uptime-clock rule, 2.0.0); user decision 2026-11-29 (firmware 1.3.x only; M3B cancelled; standing approval); OAS 643-646, 685-687, 741-768, 9387-9389, 9486-9493, 9606-9609 (ref/api/hem-api-1.3.1.yaml)
depends_on: ["REQ-AUTH-001", "REQ-SYS-007"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#52-session-behaviour", "ARCHITECTURE.md#11-risks--open-questions"]
---

# Login recovery when the device clock is wrong

When a login fails because the device clock is unset or has drifted, the
session SHALL run one check-in and repeat the login once.

The two triggers:

- the challenge request is answered with 403 — on firmware 1.3.1 this
  means the `trusted_ts` policy is on and the clock is not set (OAS
  643-646, 685-687);
- the proof is answered with 401 while the challenge shows drift, that
  is, the challenge `exp` is an epoch time (at least 1631050000) and `exp`
  minus 60 seconds differs from the local time by more than 60 seconds
  [C-SDK]. A challenge `exp` below 1631050000 is the device uptime plus 60
  seconds — the clock is not set and `trusted_ts` is off (OAS 9387-9389) —
  and is no drift evidence.

**Rationale:** The clock is unset after a cold boot; on firmware 1.2.2 it
also ran about 8 % fast, so a correct passphrase was eventually rejected
[C-SDK]; check-in is the trusted way to set the clock. Without this
recovery an unattended consumer stops working after a power cut. The drift
test keeps a plain wrong passphrase from triggering cloud traffic.
Introduced in M1. Revision 5 (M4, meaning change): firmware 1.3.1 changes
the clock rules. With `trusted_ts` on (OAS 9606-9609), an unset clock is a
403 on the challenge (as on 1.2.2). With `trusted_ts` off
there is no 403: the challenge `exp` is uptime + 60 while the clock is
unset, an epoch proof `exp` always passes, and a successful login sets the
device clock from the proof's `iat` (OAS 741-768, 9486-9493) — the client's
clock becomes the device clock. Applying the old drift test to an uptime
`exp` would call every 401 "drift" and run a check-in for a wrong
passphrase; the uptime floor 1631050000 is the contract's own lower bound
for a clock-setting `iat` (OAS 741-742) and the rule [C-SDK] adopted. On
1.3.1 the physical unit's clock ran about 46-48 ppm slow (M4B box below).
The M1B evidence is from firmware 1.2.2. Re-approved: user decision
2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] A 403 on the challenge leads to one check-in and a repeated login that
      succeeds.
- [x] A 401 on the proof with drift evidence does the same, using a fresh
      challenge.
- [x] A 401 on the proof without drift evidence raises
      `HemUnauthenticatedError` with zero check-in requests.
- [x] A 401 on the proof after a challenge whose `exp` is below 1631050000
      raises `HemUnauthenticatedError` with zero check-in requests, whatever
      the local time. — STEP-M4A-070 (2026-11-29):
      `tests/unit/scope-sets.test.ts` (challenge `exp` 101, zero check-ins;
      `showsDrift` below the floor at any local time).
- [x] At most one recovery check-in happens per token acquisition; a second
      failure is reported.
- [x] With recovery switched off, or with no check-in relay configured, the
      original error is reported and no check-in is attempted.
- [x] If the check-in itself fails, the login error is reported with the
      check-in failure attached as its cause.
- [x] (M1B) attended: after a power cycle a call succeeds through an
      automatic check-in — 2026-10-12: unplugged and replugged; the device
      came back with its clock unset; the next call succeeded in 3.75 s with
      one login and exactly one automatic check-in, clock set afterwards.
      Firmware 1.2.2 evidence.
- [x] (M1B) whether a soft reboot clears the clock is recorded
      (ARCHITECTURE.md §11, risk 4) — 2026-10-12: **yes.** Clock set before
      the soft reboot, unset after it; recovered by one automatic check-in.
      Firmware 1.2.2 evidence.
- [x] Live on a disposable local virtual HEM (`trusted_ts` on): after
      `system.reboot()` the first call recovers through exactly one automatic
      check-in (or, if the module keeps its clock across the reboot, needs
      none — the observed behaviour is recorded in
      docs/FW-1.3.1-DIFFERENCES.md). — STEP-M4A-070 (2026-11-29):
      `tests/disposable/30-reboot.test.ts`, run 20261129T055827Z,
      hem-playground f475f49, both policy legs: the module came back with
      `clockSet` false after 0.9 s; the first login ran exactly one automatic
      check-in (one proof); recorded as D-02 in docs/FW-1.3.1-DIFFERENCES.md.
- [ ] (M4B) attended, physical 1.3.1 device: after a power cycle a call
      succeeds through the recovery; with `trusted_ts` off the challenge
      `exp` is observed to be an uptime value until the first login sets the
      clock (the virtual HEM reports epoch time here [C-SDK], so only the
      device can show it). — Recovery after a power cycle, with `trusted_ts`
      on (the unit's configuration): STEP-M4B-010, attended run 2026-12-05
      (`tests/attended/power-cycle.test.ts`): after a soft reboot (uptime 7 s)
      and after an unplug and replug (uptime 8 s) the clock was unset; with
      `trusted_ts` on the challenge is 403 until the clock is set ([OAS]
      643-644, 687), and the first call succeeded in 1323 ms and 1601 ms
      through exactly one automatic check-in and one login each, the clock set
      afterwards; on 2026-12-07 the first call after the shutdown and power
      cycle (`tests/attended/restart-modes.test.ts`) and after the reclaim
      restart (`tests/attended/passphrase-storage.test.ts`) also succeeded
      with the clock unset before it. With `trusted_ts` off, attended run
      2026-12-08 (`tests/attended/open-items-m4.test.ts`, item-tts): the
      option was written off with the clock set (host − device between 4.648
      and 4.787 s); one fresh login (852 ms) set the device clock to the
      login's `iat` — host − device between −0.368 and −0.157 s afterwards
      ([OAS] 741-747); the option was written back on and a new login
      worked. The uptime `exp` with `trusted_ts` off ([OAS] 9389) was not
      observable: the clock stayed set, and the uptime is the device time
      only before the first RTC set ([OAS] 747) — that part is carried by
      the user decision of 2026-12-07.
- [x] (M4B) the drift rate of the physical device's clock on 1.3.1 is
      measured and recorded (1.2.2: about 8 % fast). — STEP-M4B-010,
      read-only status reads against the NTP-synchronised host clock: host −
      device 1 s, rounded to the whole second, at 2026-12-07T16:14:21Z
      (`tests/attended/short-gaps-m4.test.ts`, gap-totp; the true offset
      between about −0.6 and +1.5 s), and between 4.35 and 4.43 s at
      2026-12-08T12:51:58Z, measured at the tick of the device's whole-second
      `time` (60 ms round trip), about 74 257 s later with no restart between
      (uptime 6122 → 80 378 s; the clock last set by the client's automatic
      check-in after the last restart on 2026-12-07). The device clock runs
      slow by about 38-68 ppm (about 3.3-5.9 s a day), central estimate about
      46 ppm (about 4 s a day) — far below the 1.2.2 drift. Third point,
      2026-12-08T14:46:36Z (`tests/attended/open-items-m4.test.ts`,
      item-tts, before the option was switched): host − device between 4.648
      and 4.787 s, about 6 878 s after the second point, measured the same
      way — 32-63 ppm from these two tick measurements alone, consistent with
      the first rate; combined, about 38-63 ppm (central estimate about 46-48
      ppm, about 4 s a day). That run then set the device clock to the
      host's (above).
