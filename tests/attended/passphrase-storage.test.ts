// Attended (M4B): the three checks of the passphrase-and-storage group on the
// user's provisioned unit — (p) the user passphrase changed and back, (l) the
// storage lock and unlock seen from the USB host, (d) a key-storage reclaim.
// Each waits for its go (only read-only calls come before it) and leaves the
// unit as it found it: the passphrase is the run's again, the disks are in
// their starting modes, and the reclaim keeps every key with the same id,
// label and type, and the key material of a key made for it. Run by file with
// EHEM_ALLOW_DISRUPTIVE=1, one check per run: -t check-p, -t check-l or
// -t check-d (no other test name contains these). No passphrase is written to
// the log; the temporary one is the run's passphrase followed by " (changed)".
import { execFileSync } from 'node:child_process';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { contextOf } from '../../src/client.js';
import { type DefragReport, type HemClient, HemOperationFailedError, HemUnauthenticatedError, type KeyEntry, type StorageSlot } from '../../src/index.js';
import { describeAttended, say, waitForGo } from '../support/attended-env.js';
import { deviceClient, requireDevice } from '../support/device-env.js';
import { DeviceRecorder, describeError, probeClient, waitForRestart, waitForUp } from '../support/device-watch.js';
import { TestKeys } from '../support/test-keys.js';

const MINUTES = 60_000;
/** How long a check waits for its go; the project's test limit (60 min) covers it plus a restart. */
const GO_LIMIT = 10 * MINUTES;
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** The host's view of the HEM disks (Linux `lsblk`): name, size, read-only flag; empty when it cannot be read. */
function hostDisks(): string[] {
  try {
    return execFileSync('lsblk', ['-dnro', 'NAME,SIZE,RO,MODEL'], { encoding: 'utf8', timeout: 5_000 })
      .split('\n')
      .filter((line) => line.includes('SD/MMC'))
      .map((line) => line.split(' ').slice(0, 3).join(' '));
  } catch {
    return [];
  }
}

/** Every key on the unit as id, label and type, sorted. */
const keyRecord = (keys: readonly KeyEntry[]): string[] => keys.map((key) => `${key.kid} ${JSON.stringify(key.label)} ${JSON.stringify(key.type)}`).sort();

describeAttended('passphrase and storage on the provisioned unit', () => {
  let probe: HemClient;
  beforeAll(() => {
    probe = probeClient();
  });

  /** The mode (`rw`, `ro`, `-`) of each disk in the public status, `<sectors-1>:<mode>` (OAS 10049-10062). */
  const modes = async (): Promise<string[]> => ((await probe.system.status()).storage ?? []).map((entry) => entry.split(':')[1] ?? '?');

  describeAttended('(p) passphrase', () => {
    let original = '';
    let next = '';
    /** Set once the go came: from then on afterAll makes sure the original passphrase is the device's. */
    let changing = false;
    /** Set when a configuration write failed with 406: what is stored is not defined until a good write (OAS 2264-2278). */
    let undefinedWrite = false;
    beforeAll(() => {
      original = requireDevice().passphrase as string;
      next = `${original} (changed)`;
    });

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

    /** Which passphrase the device takes now, after it answers again; up to three tries when the answer is an error. */
    async function current(): Promise<'original' | 'temporary' | 'neither'> {
      for (let attempt = 1; ; attempt += 1) {
        await waitForUp(probe, 10 * MINUTES);
        const a = await logsIn(original);
        if (a === true) return 'original';
        const b = a === false ? await logsIn(next) : a;
        if (b === true) return 'temporary';
        if (a === false && b === false) return 'neither';
        say(`(p) check ${attempt}: no clear answer — ${JSON.stringify(describeError(b))}`);
        if (attempt === 3) return 'neither';
        await sleep(5_000);
      }
    }

    const stop = (why: string): Error => {
      const text = `(p) STOP: ${why}. Do not restart the unit and do not run check-d. The temporary passphrase is the run's passphrase followed by " (changed)"; running check-p again changes it back.`;
      say(text);
      return new Error(text);
    };

    afterAll(async () => {
      if (!changing) return; // no go, nothing was sent
      let now = await current();
      for (let attempt = 1; now === 'temporary' && attempt <= 3; attempt += 1) {
        say(`(p) RESTORE ${attempt}: the temporary passphrase is in force; changing back`);
        await deviceClient({ passphrase: next })
          .auth.changePassphrase(original)
          .catch((error: unknown) => {
            if (error instanceof HemOperationFailedError) undefinedWrite = true;
            say(`(p) RESTORE ${attempt} failed: ${JSON.stringify(describeError(error))}`);
          });
        now = await current();
      }
      say(`(p) end: the device takes the ${now} passphrase`);
      if (now !== 'original') throw stop(`the device takes the ${now} passphrase`);
      if (undefinedWrite) throw stop('a configuration write failed with 406, so the stored copy may hold the temporary passphrase and a restart could bring it back');
    });

    // verifies: REQ-SYS-013, REQ-AUTH-011
    it('check-p: changes the user passphrase, logs in with the new one only, and changes it back', async () => {
      const client = deviceClient();
      const keysBefore = keyRecord(await client.keys.listAll());
      expect((await client.auth.login('system:config')).role).toEqual({ kind: 'user' });

      await waitForGo('p', '(p) the client changes the user passphrase to a temporary one, checks it, and changes it back', GO_LIMIT);
      changing = true;
      const change = async (to: string): Promise<number> => {
        const started = Date.now();
        try {
          await client.auth.changePassphrase(to);
        } catch (error) {
          if (error instanceof HemOperationFailedError) undefinedWrite = true;
          say(`(p) change FAILED: ${JSON.stringify(describeError(error))}`);
          throw error;
        }
        return Date.now() - started;
      };

      const forwardMs = await change(next);
      const cachedAfter = contextOf(client).tokens.has('system:config');
      await client.keys.list(); // the same client goes on with the new credential
      const newLogsIn = await logsIn(next);
      const old = await deviceClient({ passphrase: original }).auth.login('keymgmt:list').catch((e: unknown) => e);
      say(`(p) changed in ${forwardMs} ms; config token kept ${cachedAfter}; same client continues; new passphrase logs in ${String(newLogsIn)}; old one: ${JSON.stringify(describeError(old))}`);

      const backMs = await change(original);
      const originalBack = await logsIn(original);
      const keysAfter = keyRecord(await deviceClient().keys.listAll());
      say(`(p) changed back in ${backMs} ms; original logs in ${String(originalBack)}; keys unchanged ${JSON.stringify(keysAfter) === JSON.stringify(keysBefore)} (${keysAfter.length})`);

      expect(cachedAfter).toBe(false);
      expect(newLogsIn).toBe(true);
      expect(old).toBeInstanceOf(HemUnauthenticatedError);
      expect(originalBack).toBe(true);
      expect(keysAfter).toEqual(keysBefore);
    });
  });

  describeAttended('(l) storage', () => {
    let client: HemClient;
    let start: string[] = [];
    /** Set once the go came; afterAll sends nothing before that. */
    let changing = false;
    beforeAll(() => {
      client = deviceClient();
    });

    afterAll(async () => {
      if (!changing) return;
      // Back to the starting mode, only for a disk that is not in it.
      const now = await modes().catch(() => [] as string[]);
      for (const slot of [0, 1] as const) {
        const mode = start[slot];
        if (now[slot] === mode) continue;
        const restore = mode === 'ro' || mode === 'rw' ? client.storage.unlock(slot, mode) : client.storage.lock(slot);
        await restore.catch((error: unknown) => say(`(l) RESTORE of disk ${slot} failed: ${JSON.stringify(describeError(error))}`));
      }
      const end = await modes();
      say(`(l) end: status ${JSON.stringify(end)} (start ${JSON.stringify(start)}), host ${JSON.stringify(hostDisks())}`);
      expect(end).toEqual(start);
    });

    // verifies: REQ-SYS-030, REQ-SYS-031, REQ-API-011
    it('check-l: locks and unlocks disk 0 and opens disk 1 read-only, seen from the status and the USB host; ends in the starting modes', async () => {
      start = await modes();
      say(`(l) start: status ${JSON.stringify(start)}, host ${JSON.stringify(hostDisks())}`);
      await waitForGo('l', '(l) the client locks disk 0, unlocks it ro, then rw (plain path), opens disk 1 ro and locks it again', GO_LIMIT);
      changing = true;

      const steps: [string, () => Promise<void>, StorageSlot, string][] = [
        ['lock disk 0', () => client.storage.lock(0), 0, '-'],
        ['unlock disk 0 ro', () => client.storage.unlock(0, 'ro'), 0, 'ro'],
        ['unlock disk 0 rw (plain path)', () => client.storage.unlock(0, 'rw', { plainPath: true }), 0, 'rw'],
        ['unlock disk 1 ro', () => client.storage.unlock(1, 'ro'), 1, 'ro'],
        ['lock disk 1', () => client.storage.lock(1), 1, '-'],
      ];
      const seen: string[] = [];
      for (const [what, run, slot] of steps) {
        await run();
        await sleep(3_000);
        const now = await modes();
        say(`(l) ${what}: status ${JSON.stringify(now)}, host ${JSON.stringify(hostDisks())}`);
        seen.push(now[slot] ?? '?');
      }
      expect(seen).toEqual(steps.map((s) => s[3]));
    });
  });

  describeAttended('(d) key-storage reclaim', () => {
    let recorder: DeviceRecorder;
    let client: HemClient;
    let keys: TestKeys | undefined;
    beforeAll(() => {
      recorder = new DeviceRecorder();
      client = deviceClient({ fetch: recorder.fetch });
      keys = new TestKeys(deviceClient());
    });

    afterAll(async () => {
      await keys?.cleanup();
    });

    /** A report the reclaim may go on from: holes only — nothing invalid, broken or duplicated, RESERVED idle, a plan that frees bytes (OAS 11169-11216, 4016-4050). */
    const clean = (r: DefragReport): boolean => r.invalid === 0 && r.broken === 0 && r.duplicates === 0 && r.reserved === 'idle' && r.reclaimable && r.reclaimableSize > 0;

    // verifies: REQ-SYS-039, REQ-SYS-038, REQ-API-013
    it('check-d: reclaims the holes; every key keeps its id, label and type, a key made for it its key material; the unit comes back', async () => {
      const first = await client.system.defragCheck();
      say(`(d) report: ${JSON.stringify(first)}; ${clean(first) ? 'clean' : 'NOT clean — the reclaim will not be requested'}`);
      expect(clean(first)).toBe(true);

      await waitForGo('d', '(d) the client requests the key-storage reclaim; the unit restarts and rewrites its key storage — DO NOT UNPLUG until the end line', GO_LIMIT);
      const kept = await (keys as TestKeys).create({ type: 'SHA2-256' });
      const msg = new TextEncoder().encode('kept across the reclaim');
      const macBefore = await client.crypto.hmac({ kid: kept, msg });
      const before = keyRecord(await client.keys.listAll());
      const report = await client.system.defragCheck(); // again, right before the request
      if (!clean(report)) say(`(d) STOP: the report changed and is not clean: ${JSON.stringify(report)}`);
      expect(clean(report)).toBe(true);

      const watching = waitForRestart(probe, 15 * MINUTES);
      watching.catch(() => undefined); // awaited below only when a restart was requested
      await sleep(2_000);
      const sent = Date.now();
      const result = await client.system.defragStart().catch((error: unknown) => {
        say(`(d) start FAILED: ${JSON.stringify(describeError(error))}`);
        throw error;
      });
      say(`(d) start: started ${result.started}, acknowledged ${result.acknowledged}, report ${JSON.stringify(result.report)}`);
      expect(result.started).toBe(true);

      const restart = await watching;
      const status = restart.status;
      say(`(d) back ${Math.round((Date.now() - sent) / 1000)} s after the request: uptime ${status.uptime} s, clock ${status.clockSet ? 'set' : 'unset'}, key storage locked ${status.keyStorageLocked}, key chain broken ${status.keyChainBroken}, disks ${JSON.stringify(await modes())}`);

      const proofs = recorder.proofs;
      const macAfter = await client.crypto.hmac({ kid: kept, msg });
      const after = keyRecord(await client.keys.listAll());
      const reclaimed = await client.system.defragCheck();
      const sameMac = Buffer.from(macAfter).equals(Buffer.from(macBefore));
      say(`(d) after: new logins ${recorder.proofs - proofs}; same HMAC ${sameMac}; same keys ${JSON.stringify(after) === JSON.stringify(before)} (${after.length}); report ${JSON.stringify(reclaimed)}`);
      say('(d) end: the unit may be unplugged again');

      expect(status.keyStorageLocked).toBe(false);
      expect(status.keyChainBroken).toBe(false);
      expect(sameMac).toBe(true);
      expect(after).toEqual(before);
      expect(reclaimed.deleted).toBeLessThan(report.deleted);
      expect(reclaimed.invalid).toBe(0);
    });
  });
});
