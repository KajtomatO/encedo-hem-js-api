// Attended (M4B, firmware 1.3.x): four items left open on the physical unit
// (user decision 2026-12-08), each waiting for its own go; one per run with
// -t item-stale, -t item-tts, -t item-search or -t item-load (no other test
// name contains these). Run by file with EHEM_ALLOW_DISRUPTIVE=1; the guide
// follows tmp/attended.log. What each does to the unit:
// - item-stale (D-17): changes the user passphrase to a temporary one, lets a
//   second client that logged in before the change try another change (the
//   unit must refuse it), and changes the passphrase back. If anything goes
//   wrong, afterAll finds the passphrase in force and changes it back.
// - item-tts (D-02): switches the trusted-time option off, makes one fresh
//   login (with the option off a login sets the unit's clock from the
//   login's own time), measures the clock, and switches the option back on.
//   afterAll checks that it is on again.
// - item-search (quirk 20): sends one approval push for key search to the
//   paired phone; the person tries to approve it. Nothing is changed.
// - item-load: one minute of back-to-back status and key-list calls (30 s one
//   at a time, 30 s three at once). Nothing is changed, but the 1.2.2 unit
//   could stall under load and then needed a power cycle.
// No passphrase is written to the log; the temporary ones are the run's
// passphrase followed by " (changed)" and " (third)".
import { afterAll, beforeAll, expect, it } from 'vitest';
import {
  type ConfigUpdateResult,
  HemApprovalRejectedError,
  HemApprovalTimeoutError,
  HemBadRequestError,
  type HemClient,
  HemError,
  HemOperationFailedError,
  HemUnauthenticatedError,
  type SystemStatus,
} from '../../src/index.js';
import { describeAttended, say, step, waitForGo } from '../support/attended-env.js';
import { deviceClient, requireDevice } from '../support/device-env.js';
import { DeviceRecorder, describeError, probeClient, waitForUp } from '../support/device-watch.js';

const MINUTES = 60_000;
/** How long an item waits for its go. */
const GO_LIMIT = 10 * MINUTES;
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
/** A rejection as an Error: anything else is wrapped, so it can never pass for one of the library's typed errors. */
const asError = (error: unknown): Error => (error instanceof Error ? error : new Error(String(error)));

/** Whether `passphrase` logs in as the user: true, false on a 401, or the error of anything else. */
async function logsIn(passphrase: string): Promise<boolean | Error> {
  try {
    const session = await deviceClient({ passphrase }).auth.login('keymgmt:list');
    return session.role?.kind === 'user';
  } catch (error) {
    if (error instanceof HemUnauthenticatedError) return false;
    return error instanceof Error ? error : new Error(String(error));
  }
}

/** Host − device clock offset in seconds: the window that holds it, from the ticks of the device's whole-second `time`. */
interface ClockOffset {
  low: number;
  high: number;
  mid: number;
  /** The window of each tick, before the intersection. */
  ticks: [number, number][];
  rttMs: number[];
}

/**
 * Poll the public status about 80 ms apart until the device's `time` has
 * moved on by one second twice. At a tick to `t` the device's second boundary
 * fell after the previous request left and before this reply arrived, so the
 * host − device offset lies in [prevSent, thisArrived] − t; the result is the
 * intersection over the ticks.
 */
async function clockOffset(probe: HemClient): Promise<ClockOffset> {
  const ticks: [number, number][] = [];
  const rttMs: number[] = [];
  let prev: { time: number; sent: number } | undefined;
  const started = Date.now();
  while (ticks.length < 2) {
    if (Date.now() - started > 20_000) throw new Error('No two clock ticks seen within 20 s');
    const sent = Date.now();
    const status = await probe.system.status();
    const arrived = Date.now();
    rttMs.push(arrived - sent);
    if (status.time === undefined) throw new Error('The device clock is not set: status has no time');
    if (prev !== undefined && status.time === prev.time + 1) ticks.push([(prev.sent - status.time * 1000) / 1000, (arrived - status.time * 1000) / 1000]);
    prev = { time: status.time, sent };
    await sleep(80);
  }
  const low = Math.max(...ticks.map((t) => t[0]));
  const high = Math.min(...ticks.map((t) => t[1]));
  return { low, high, mid: (low + high) / 2, ticks, rttMs };
}

const showOffset = (o: ClockOffset): string =>
  `[${o.low.toFixed(3)}, ${o.high.toFixed(3)}] s (mid ${o.mid.toFixed(3)}${o.low > o.high ? ', EMPTY intersection' : ''}; ticks ${JSON.stringify(o.ticks.map((t) => t.map((x) => Number(x.toFixed(3)))))}; rtt ${JSON.stringify(o.rttMs)} ms)`;

/** min / median / p95 / max of the latencies, in ms. */
function latencyStats(values: readonly number[]): { min: number; median: number; p95: number; max: number } | undefined {
  if (values.length === 0) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  const at = (q: number): number => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] as number;
  return { min: sorted[0] as number, median: at(0.5), p95: at(0.95), max: sorted[sorted.length - 1] as number };
}

describeAttended('open items on the provisioned unit, firmware 1.3.x', () => {
  let probe: HemClient;
  beforeAll(() => {
    probe = probeClient();
  });

  // ---------------------------------------------------------------- stale session (D-17)
  describeAttended('stale session passphrase change', () => {
    let original = '';
    let next = '';
    let third = '';
    /** Set once the go came: from then on afterAll makes sure the original passphrase is the device's. */
    let changing = false;
    /** Set when a configuration write failed with 406: what is stored is not defined until a good write (OAS 2264-2278). */
    let undefinedWrite = false;
    beforeAll(() => {
      original = requireDevice().passphrase as string;
      next = `${original} (changed)`;
      third = `${original} (third)`;
    });

    type Which = 'original' | 'next' | 'third' | 'neither';

    /** Which passphrase the device takes now, after it answers again; up to three tries when an answer is an error. */
    async function current(): Promise<Which> {
      for (let attempt = 1; ; attempt += 1) {
        await waitForUp(probe, 10 * MINUTES);
        let unclear: Error | undefined;
        for (const [name, passphrase] of [
          ['original', original],
          ['next', next],
          ['third', third],
        ] as const) {
          const result = await logsIn(passphrase);
          if (result === true) return name;
          if (result instanceof Error) unclear = result;
        }
        if (unclear === undefined) return 'neither';
        say(`(stale) check ${attempt}: no clear answer — ${JSON.stringify(describeError(unclear))}`);
        if (attempt === 3) return 'neither';
        await sleep(5_000);
      }
    }

    const stop = (why: string): Error => {
      const text = `(stale) STOP: ${why}. Do not restart the unit. Use the fallback: the temporary passphrases are the run's passphrase followed by " (changed)" or " (third)"; change back to the run's passphrase from the one in force.`;
      say(text);
      return new Error(text);
    };

    afterAll(async () => {
      if (!changing) return; // no go, nothing was sent
      let now = await current();
      for (let attempt = 1; (now === 'next' || now === 'third') && attempt <= 3; attempt += 1) {
        say(`(stale) RESTORE ${attempt}: the ${now} temporary passphrase is in force; changing back`);
        await deviceClient({ passphrase: now === 'next' ? next : third })
          .auth.changePassphrase(original)
          .catch((error: unknown) => {
            if (error instanceof HemOperationFailedError) undefinedWrite = true;
            say(`(stale) RESTORE ${attempt} failed: ${JSON.stringify(describeError(error))}`);
          });
        now = await current();
      }
      say(`(stale) end: the device takes the ${now} passphrase`);
      if (now !== 'original') throw stop(`the device takes the ${now} passphrase`);
      if (undefinedWrite) throw stop('a configuration write failed with 406, so the stored copy may hold a temporary passphrase and a restart could bring it back');
    });

    // verifies: REQ-SYS-013, REQ-TEST-016
    it('item-stale: a session whose passphrase another client changed cannot change it again (400, nothing changes); the passphrase is changed back', async () => {
      const stale = deviceClient();
      expect((await stale.auth.login('system:config')).role).toEqual({ kind: 'user' });

      await waitForGo('stale', '(stale) one client changes the user passphrase to a temporary one; a second client, logged in before that, tries another change, which the unit must refuse with 400; the first client changes the passphrase back', GO_LIMIT);
      changing = true;
      const change = async (who: HemClient, to: string): Promise<void> => {
        try {
          await who.auth.changePassphrase(to);
        } catch (error) {
          if (error instanceof HemOperationFailedError) undefinedWrite = true;
          throw error;
        }
      };

      const other = deviceClient();
      await step('stale', () => change(other, next));
      say('(stale) the other client changed the passphrase to the temporary one');

      // The stale client still holds the key of the original passphrase: its proof of the current key does not check out (OAS 2247-2255).
      const refused = await change(stale, third).then(
        () => undefined,
        (error: unknown) => error,
      );
      const body = refused instanceof HemError ? (refused.body === undefined ? 'none' : JSON.stringify(refused.body)) : 'n/a';
      say(`(stale) FINDING: the stale change ${refused === undefined ? 'SUCCEEDED (unexpected)' : `was refused — ${JSON.stringify(describeError(refused))}, status ${String((refused as { status?: unknown }).status)}`}; body ${body} (reference {"updated":false}, the virtual HEM none)`);

      const nextStill = await logsIn(next);
      say(`(stale) after the refused change the temporary passphrase logs in: ${String(nextStill)}`);
      await step('stale', () => change(other, original));
      const originalBack = await logsIn(original);
      say(`(stale) changed back; the original passphrase logs in: ${String(originalBack)}`);

      expect(refused).toBeInstanceOf(HemBadRequestError);
      expect((refused as HemBadRequestError).status).toBe(400);
      expect(nextStill).toBe(true);
      expect(originalBack).toBe(true);
    });
  });

  // ---------------------------------------------------------------- trusted time off (D-02)
  describeAttended('trusted time off: a login sets the clock', () => {
    /** Set once the go came: from then on afterAll makes sure trusted time is on. */
    let changing = false;
    /** Set when a configuration write failed with 406: the running configuration is the old one, but the next boot may restore the new one from the copy (OAS 2264-2278). */
    let undefinedWrite = false;

    /** One trusted-time write; a 406 is remembered for afterAll. */
    const writeTrustedTime = async (client: HemClient, on: boolean): Promise<ConfigUpdateResult> => {
      try {
        return await client.system.updateConfig({ trustedTime: on });
      } catch (error) {
        if (error instanceof HemOperationFailedError) undefinedWrite = true;
        throw error;
      }
    };

    /** Switch trusted time back on and read it back: up to three attempts. */
    async function trustedTimeOn(client: HemClient, label: string): Promise<boolean> {
      for (let attempt = 1; attempt <= 3; attempt += 1) {
        try {
          const result = await writeTrustedTime(client, true);
          const config = await client.system.config();
          say(`(tts) ${label} ${attempt}: updated ${result.updated}, reboot required ${String(result.rebootRequired)}, read back trustedTime ${config.trustedTime}`);
          if (config.trustedTime) return true;
        } catch (error) {
          say(`(tts) ${label} ${attempt} failed: ${JSON.stringify(describeError(error))}`);
        }
        await sleep(2_000);
      }
      return false;
    }

    const stopTts = (why: string): Error => {
      const text = `(tts) STOP: ${why}. Do not restart the unit; switch trusted time on with system.updateConfig({ trustedTime: true }) and read the configuration back before anything else.`;
      say(text);
      return new Error(text);
    };

    afterAll(async () => {
      if (!changing) return;
      await waitForUp(probe, 10 * MINUTES).catch((error: unknown) => {
        say(`(tts) end: the unit does not answer status — ${JSON.stringify(describeError(error))}`);
      });
      const now = await deviceClient()
        .system.config()
        .then((c) => c.trustedTime)
        .catch((error: unknown) => {
          say(`(tts) end check failed: ${JSON.stringify(describeError(error))}`);
          return false;
        });
      if (now) say('(tts) end: trusted time is on');
      else {
        const restored = await trustedTimeOn(deviceClient(), 'END RESTORE');
        if (!restored) throw stopTts('trusted time (trusted_ts) is still OFF on the unit');
        say('(tts) end: trusted time is on again');
      }
      if (undefinedWrite) throw stopTts('a configuration write failed with 406, so the stored copy may hold trusted_ts off and a restart could bring it back');
    });

    // verifies: REQ-SYS-012, REQ-TEST-016
    it('item-tts: with trusted time off one fresh login sets the device clock to the login time; trusted time is switched back on', async () => {
      const client = deviceClient();
      const config = await client.system.config();
      say(`(tts) start: trustedTime ${config.trustedTime}`);
      expect(config.trustedTime, 'the unit is recorded with trusted_ts on').toBe(true);
      const before = await clockOffset(probe);
      say(`(tts) host − device before: ${showOffset(before)}`);
      // With trusted_ts off the login sets the unit's clock to the host's: a host clock far from the unit's is not used.
      expect(Math.abs(before.mid), 'the host clock is within 60 s of the unit (recorded about 4.4 s)').toBeLessThan(60);

      await waitForGo('tts', '(tts) trusted_ts is switched OFF, one fresh login lets its time set the device clock, the clock is measured, and trusted_ts is switched back ON', GO_LIMIT);
      changing = true;
      let after: ClockOffset | undefined;
      let restored = false;
      let clockSet = false;
      let loginWorks: boolean | Error = false;
      try {
        // A user token may write trusted_ts (OAS 2232-2233, 10580-10582); the OAS names no reboot_required for it.
        const off = await step('tts', () => writeTrustedTime(client, false));
        const offConfig = await client.system.config();
        const offStatus: SystemStatus = await probe.system.status();
        say(`(tts) off: updated ${off.updated}, reboot required ${String(off.rebootRequired)}, read back trustedTime ${offConfig.trustedTime}; status while off: trustedTime ${offStatus.trustedTime} (tts present only when off, OAS 10028-10031), clockSet ${offStatus.clockSet}, time ${String(offStatus.time)}`);
        expect(offConfig.trustedTime).toBe(false);

        // A fresh session: its login proof carries iat = host now, which sets the RTC with trusted_ts off (OAS 741-747).
        const fresh = deviceClient();
        const t0 = Date.now();
        const session = await step('tts', () => fresh.auth.login('keymgmt:list'));
        const t1 = Date.now();
        const page = await step('tts', () => fresh.keys.list());
        say(`(tts) fresh login in ${t1 - t0} ms (host ${new Date(t0).toISOString()}), role ${JSON.stringify(session.role)}; keys.list ${page.total} keys`);

        after = await clockOffset(probe);
        say(`(tts) host − device after: ${showOffset(after)}; before ${showOffset(before)}; moved ${(before.mid - after.mid).toFixed(3)} s`);
      } finally {
        restored = await trustedTimeOn(client, 'RESTORE');
        if (restored) {
          const status = await probe.system.status().catch(asError);
          clockSet = !(status instanceof Error) && status.clockSet;
          loginWorks = await logsIn(requireDevice().passphrase as string);
          say(`(tts) restored: trustedTime on; status ${status instanceof Error ? JSON.stringify(describeError(status)) : `clockSet ${status.clockSet}, trustedTime ${status.trustedTime}`}; a new login works ${String(loginWorks)}`);
        }
      }

      expect(restored).toBe(true);
      expect(clockSet).toBe(true);
      expect(loginWorks).toBe(true);
      const moved = after as ClockOffset;
      // The RTC is set to the whole-second iat (OAS 741-747); whether the device's sub-second phase restarts is not
      // stated, so the offset after may lie anywhere from about -1 s to just over 1 s.
      expect(moved.mid).toBeGreaterThanOrEqual(-1.1);
      expect(moved.mid).toBeLessThanOrEqual(1.2);
      expect(Math.abs(before.mid - moved.mid)).toBeGreaterThan(1);
    });
  });

  // ---------------------------------------------------------------- key search approval (quirk 20)
  // verifies: REQ-AUTH-018
  it('item-search: a keymgmt:search approval push ends as a session or a typed error', async () => {
    const mobile = deviceClient({ passphrase: undefined });
    await waitForGo('search', 'one keymgmt:search approval push — try to APPROVE it; tell the guide what the app shows', GO_LIMIT);
    say('(search) push being sent — try to APPROVE it');
    const t0 = Date.now();
    const outcome = await mobile.auth.approve('keymgmt:search', { note: 'EHEMTEST (search): APPROVE' }, { timeoutMs: 3 * MINUTES }).catch(asError);
    const seconds = Math.round((Date.now() - t0) / 1000);
    if (outcome instanceof Error) {
      const kind = outcome instanceof HemApprovalTimeoutError ? 'timed out' : outcome instanceof HemApprovalRejectedError ? 'rejected' : 'failed';
      say(`(search) FINDING: ${kind} after ${seconds} s — ${outcome.name} ${String((outcome as { status?: unknown }).status)}: ${outcome.message}. Ask the person what the app showed.`);
      expect(outcome).toBeInstanceOf(HemError);
      return;
    }
    say(`(search) FINDING: approved after ${seconds} s — scopes ${JSON.stringify(outcome.scopes)}, role ${JSON.stringify(outcome.role)}. Ask the person what the app showed.`);
    const page = await mobile.keys.search({ descr: Uint8Array.from([0x45, 0x48]) }).catch(asError);
    if (page instanceof Error) {
      say(`(search) the search on the approved session failed: ${JSON.stringify(describeError(page))}`);
      expect(page).toBeInstanceOf(HemError);
    } else {
      say(`(search) search for "EH" on the approved session: total ${page.total}, matches ${page.keys.length}`);
    }
  });

  // ---------------------------------------------------------------- sustained load
  it('item-load: one minute of back-to-back calls, one at a time and three at once; the unit keeps answering without a restart', async () => {
    const before = await probe.system.status();
    say(`(load) before: uptime ${before.uptime} s, fls ${String(before.flsState)}`);
    expect(before.flsState).toBe(0); // a unit already in a fault state is not loaded

    await waitForGo('load', '(load) 30 s of back-to-back status and key-list calls one at a time, then 30 s three at once (the unit has 3 HTTPS workers, OAS 46). The run stops at the first failure. On its earlier firmware the unit could stall under load and then needed a power cycle — stand by', GO_LIMIT);
    const recorder = new DeviceRecorder();
    const make = (): HemClient => deviceClient({ minIntervalMs: 0, fetch: recorder.fetch });
    const a = make();
    await step('load', () => a.auth.login('keymgmt:list'));

    interface Phase {
      name: string;
      ms: number;
      calls: number;
      errors: { loop: number; call: string; atMs: number; error: unknown }[];
      latencies: number[];
      newLogins: number;
    }
    /** Back-to-back loops, one per client, alternating status and key list, until the time is up or the first error stops them all. */
    async function phase(name: string, clients: readonly HemClient[], durationMs: number): Promise<Phase> {
      const result: Phase = { name, ms: 0, calls: 0, errors: [], latencies: [], newLogins: 0 };
      const proofs = recorder.proofs;
      const t0 = performance.now();
      const deadline = t0 + durationMs;
      let stopped = false;
      await Promise.all(
        clients.map(async (client, loop) => {
          for (let n = loop; !stopped && performance.now() < deadline; n += 1) {
            const call = n % 2 === 0 ? 'status' : 'keys.list';
            const started = performance.now();
            try {
              if (call === 'status') await client.system.status();
              else await client.keys.list();
              result.latencies.push(Math.round(performance.now() - started));
              result.calls += 1;
            } catch (error) {
              stopped = true;
              result.errors.push({ loop, call, atMs: Math.round(performance.now() - t0), error: describeError(error) });
              say(`(load) ${name}: ERROR on loop ${loop}, ${call}, ${Math.round(performance.now() - t0)} ms in — ${JSON.stringify(describeError(error))}; stopping`);
            }
          }
        }),
      );
      result.ms = Math.round(performance.now() - t0);
      result.newLogins = recorder.proofs - proofs;
      say(`(load) ${name}: ${result.calls} calls in ${result.ms} ms, ${result.errors.length} errors, new logins ${result.newLogins}, latency ${JSON.stringify(latencyStats(result.latencies))} ms`);
      return result;
    }

    const one = await phase('phase 1 (one at a time)', [a], 30_000);
    let three: Phase | undefined;
    if (one.errors.length === 0) {
      const b = make();
      const c = make();
      await step('load', () => b.auth.login('keymgmt:list'));
      await step('load', () => c.auth.login('keymgmt:list'));
      three = await phase('phase 2 (three at once)', [a, b, c], 30_000);
    } else say('(load) phase 2 not run: phase 1 failed');

    await sleep(1_000); // uptime counts whole seconds
    const back = await waitForUp(probe, 2 * MINUTES);
    say(`(load) after: uptime ${back.uptime} s (before ${before.uptime} s, ${back.uptime > before.uptime ? 'no restart' : 'RESTARTED'}), fls ${String(back.flsState)}`);
    say(`(load) FINDINGS: ${JSON.stringify({ phase1: { calls: one.calls, errors: one.errors, newLogins: one.newLogins, latencyMs: latencyStats(one.latencies) }, phase2: three === undefined ? 'not run' : { calls: three.calls, errors: three.errors, newLogins: three.newLogins, latencyMs: latencyStats(three.latencies) } })}`);

    expect(one.errors).toEqual([]);
    expect(back.uptime, 'no restart during the load').toBeGreaterThan(before.uptime);
  });
});
