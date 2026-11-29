// Live: the system replies of firmware 1.3.1 — status, version and the firmware
// compatibility check, the configuration with the device policy, a configuration
// write that is read back and restored, and the self-test with two overlapping
// runs. Build fields (bootloader group, release CIDs, SD registers) are asserted
// only when the device reports them (REQ-TEST-011). Findings go to the run log
// (prefix `[sys]`); values that are the owner's data are reported by presence only.
import { expect, it } from 'vitest';
import { DEVICE_POLICY_NAMES, type DeviceConfig, HemDeviceStateError, type HemClient, MIN_FIRMWARE_VERSION, type SelftestResult } from '../../src/index.js';
import type { FetchFunction } from '../../src/transport/transport.js';
import { RequestRecorder } from '../support/policy.js';
import { describeDevice, deviceClient, deviceTransport } from '../support/integration-env.js';

function log(label: string, value: unknown): void {
  process.stderr.write(`[sys] ${label}: ${JSON.stringify(value)}\n`);
}

/** A transport that keeps the raw body of the last reply of each path, for the record of fields the library does not map. */
function rawReplies(inner: FetchFunction): { fetch: FetchFunction; last: Map<string, unknown> } {
  const last = new Map<string, unknown>();
  const fetch: FetchFunction = async (input, init) => {
    const response = await inner(input, init);
    if (response.status === 200 && (response.headers.get('content-type') ?? '').includes('json')) {
      last.set(`${init.method ?? 'GET'} ${new URL(input).pathname}`, await response.clone().json());
    }
    return response;
  };
  return { fetch, last };
}

/** The payload claims of a JWT-shaped token. */
function claims(token: string): Record<string, unknown> {
  const part = token.split('.')[1] ?? '';
  const text = atob(part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '='));
  return JSON.parse(text) as Record<string, unknown>;
}

const bytesEqual = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((byte, i) => byte === b[i]);

describeDevice('system replies on firmware 1.3.x', () => {
  // verifies: REQ-SYS-001, REQ-TEST-011
  it('parses the status of the initialised module; the field names the module sends are recorded', async () => {
    const raw = rawReplies(deviceTransport());
    const status = await deviceClient({ fetch: raw.fetch }).system.status();
    const reply = raw.last.get('GET /api/system/status') as Record<string, unknown>;
    log('status (parsed)', status);
    log('status reply fields', Object.keys(reply).sort());
    expect(status.initialised).toBe(true);
    expect(status.ccMode).toBeTypeOf('number');
    expect(status.flsState).toBe(0);
    expect(status.keyStorageLocked).toBe(false);
    expect(status.keyChainBroken).toBe(false);
    // Optional fields only when present (REQ-TEST-011): a host name only when the Host header does not start with it.
    if (status.hostname !== undefined) expect(status.hostname.length).toBeGreaterThan(0);
    if (status.storage !== undefined) expect(status.storage.every((slot) => /^\d+:(rw|ro|-)$/.test(slot))).toBe(true);
  });

  // verifies: REQ-SYS-003
  it('reports the initialised module with its clock set as healthy, with every fact of firmware 1.3.x', async () => {
    const client = deviceClient();
    if (!(await client.system.status()).clockSet) await client.system.checkin();
    const health = await client.system.health();
    const { status: _status, ...facts } = health;
    log('health', facts);
    expect(health).toMatchObject({ reachable: true, initialised: true, selfTestOk: true, clockSet: true, keyStorageUsable: true, remoteLocked: false, healthy: true });
  });

  // verifies: REQ-SYS-002, REQ-SYS-033, REQ-TEST-011
  it('reads the version, passes the firmware check, and records whether fwk equals the check-in aud', async () => {
    const client = deviceClient();
    const version = await client.system.version();
    const present = (['fwc', 'blv', 'blk', 'bls', 'blc', 'sdCsd', 'sdCid', 'uis'] as const).filter((name) => version[name] !== undefined);
    log('version', { hwv: version.hwv, fwv: version.fwv, fwkBytes: version.fwk.length, fwsBytes: version.fws.length, present, blv: version.blv ?? null, fwc: version.fwc ?? null, blc: version.blc ?? null });
    expect(version.hwv.length).toBeGreaterThan(0);
    expect(version.fwk).toHaveLength(32);
    expect(version.fws).toHaveLength(64);
    // Build fields: asserted only when reported (OAS 1644-1647).
    for (const cid of [version.fwc, version.blc]) if (cid !== undefined) expect(cid).toMatch(/^b[a-z2-7]{58}$/);
    if (version.blk !== undefined) expect(version.blk).toHaveLength(32);
    if (version.bls !== undefined) expect(version.bls).toHaveLength(64);

    const support = await client.system.checkFirmwareSupport();
    log('firmware check', { firmware: support.firmware, minimum: MIN_FIRMWARE_VERSION });
    expect(support.fwv).toBe(version.fwv);
    // No patch level is pinned (REQ-TEST-011): the parsed numbers are the ones fwv names.
    expect(version.fwv).toContain(`v${support.firmware.major}.${support.firmware.minor}.${support.firmware.patch}`);

    // OAS 10149-10151: fwk is the check-in `aud`. Recorded, not asserted: the simulator differs (D-16).
    const aud = claims(await client.system.getCheckin())['aud'];
    const audBytes = typeof aud === 'string' ? Uint8Array.from(atob(aud), (c) => c.charCodeAt(0)) : undefined;
    log('fwk and the check-in aud', {
      audPresent: aud !== undefined,
      fwkEqualsAud: audBytes !== undefined && bytesEqual(audBytes, version.fwk),
      blkEqualsFwk: version.blk !== undefined && bytesEqual(version.blk, version.fwk),
      blkEqualsAud: version.blk !== undefined && audBytes !== undefined && bytesEqual(version.blk, audBytes),
    });
  });

  // verifies: REQ-SYS-008, REQ-AUTH-031, REQ-TEST-014
  it('reads the configuration with its device policy, the same as the reply sends, without devid', async () => {
    const recorder = new RequestRecorder();
    const config: DeviceConfig = await deviceClient({ fetch: recorder.fetch }).system.config();
    log('configuration', {
      policy: config.policy,
      instanceid: config.instanceid !== undefined,
      eidBytes: config.eid.length,
      spkBytes: config.spk.length,
      nonceBytes: config.nonce.length,
      optionalPresent: (['instanceid', 'genuineId', 'storageMode', 'storageDisk0Size', 'storageCapacity'] as const).filter((name) => config[name] !== undefined),
    });
    expect(config.policy).toEqual(recorder.rawPolicy);
    const names: readonly string[] = DEVICE_POLICY_NAMES;
    expect(config.policy.every((name) => names.includes(name))).toBe(true);
    expect(new Set(config.policy).size).toBe(config.policy.length);
    expect(config.instanceid).toBeTypeOf('string');
    expect(config.nonce).toHaveLength(32);
    expect('devid' in config).toBe(false);
  });

  // verifies: REQ-SYS-012
  it('changes user and allow_keysearch, reads them back, and restores both', async () => {
    const client: HemClient = deviceClient();
    const before = await client.system.config();
    const newUser = before.user === 'EHEMTEST user' ? 'EHEMTEST user 2' : 'EHEMTEST user';
    try {
      const changed = await client.system.updateConfig({ user: newUser, allowKeysearch: !before.allowKeysearch });
      log('update', changed);
      expect(changed.updated).toBe(true);
      const after = await client.system.config();
      log('read back', { userChanged: after.user === newUser, allowKeysearch: after.allowKeysearch, updatedAtMoved: after.updatedAt >= before.updatedAt });
      expect(after.user).toBe(newUser);
      expect(after.allowKeysearch).toBe(!before.allowKeysearch);
      // Nothing changes the second time: the device says so (OAS 2257-2263).
      const again = await client.system.updateConfig({ user: newUser });
      log('same value again', again);
      expect(again.updated).toBe(false);
    } finally {
      const restored = await client.system.updateConfig({ user: before.user, allowKeysearch: before.allowKeysearch });
      log('restore', restored);
    }
    const final = await client.system.config();
    expect(final.user).toBe(before.user);
    expect(final.allowKeysearch).toBe(before.allowKeysearch);
  }, 60_000);

  // verifies: REQ-SYS-027
  it('runs the self-test and parses every field of firmware 1.3.x; two overlapping runs are recorded', async () => {
    const client = deviceClient();
    const result = await client.system.selftest();
    log('selftest', { ...result, repoStats: { ...result.repoStats } });
    expect(result.flsState).toBe(0);
    expect(result.ccMode).toBeTypeOf('number');
    expect(result.flsRaw).toBeTypeOf('number');
    // Presence and types only: the simulator's fragmented / freeslots do not follow the reference (D-07).
    for (const value of Object.values(result.repoStats)) expect(Number.isInteger(value)).toBe(true);

    // Two clients have separate request queues, so their runs overlap at the device (OAS 1728-1734).
    const a = deviceClient();
    const b = deviceClient();
    await Promise.all([a.auth.login('system:config'), b.auth.login('system:config')]);
    await new Promise((resolve) => setTimeout(resolve, 2_000)); // the first run's lock has ended
    const outcomes = await Promise.allSettled([a.system.selftest(), b.system.selftest()]);
    const shape = outcomes.map((o) => (o.status === 'fulfilled' ? 'result' : `${(o.reason as Error).name} ${(o.reason as { status?: number }).status ?? ''}`.trim()));
    log('two overlapping runs', shape);
    const results = outcomes.filter((o): o is PromiseFulfilledResult<SelftestResult> => o.status === 'fulfilled');
    expect(results.length).toBeGreaterThanOrEqual(1);
    for (const o of outcomes) if (o.status === 'rejected') expect(o.reason).toBeInstanceOf(HemDeviceStateError);
    await new Promise((resolve) => setTimeout(resolve, 2_000)); // leave no run behind for the next file
  }, 60_000);
});
