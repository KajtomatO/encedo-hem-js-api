// Attended (M4B): the two restarts that leave the device silent until a person
// power-cycles it — USB mode and shutdown. Each waits for its go; then the
// client sends the request, the test watches the device go silent, records what
// the host sees on USB, and asks the person to unplug and replug it. Run by file
// with EHEM_ALLOW_DISRUPTIVE=1.
import { execFileSync } from 'node:child_process';
import { beforeAll, expect, it } from 'vitest';
import type { HemClient } from '../../src/index.js';
import { describeAttended, say, waitForGo, yourTurn } from '../support/attended-env.js';
import { deviceClient } from '../support/device-env.js';
import { DeviceRecorder, describeError, probeClient, waitForDown, waitForUp } from '../support/device-watch.js';

const MINUTES = 60_000;

/** The host's USB device list, one line per device (Linux `lsusb`); empty when it cannot be read. */
function usbDevices(): string[] {
  try {
    return execFileSync('lsusb', { encoding: 'utf8', timeout: 5_000 }).split('\n').filter((line) => line.trim() !== '');
  } catch {
    return [];
  }
}

/** The lines of `after` that are not in `before`, and the reverse. */
function usbChange(before: readonly string[], after: readonly string[]): { added: string[]; removed: string[] } {
  const strip = (line: string): string => line.replace(/^Bus \d+ Device \d+: /, '');
  const b = before.map(strip);
  const a = after.map(strip);
  return { added: a.filter((line) => !b.includes(line)), removed: b.filter((line) => !a.includes(line)) };
}

describeAttended('restarts that need a power cycle', () => {
  let recorder: DeviceRecorder;
  let client: HemClient;
  let probe: HemClient;
  beforeAll(() => {
    recorder = new DeviceRecorder();
    client = deviceClient({ fetch: recorder.fetch });
    probe = probeClient();
    say('plan: (u) USB mode, then unplug + replug; (s) shutdown, then unplug + replug. Each waits for go.');
  });

  // The restart into USB mode and what the USB host then sees are row D-34 of docs/FW-1.3.1-DIFFERENCES.md.
  // verifies: REQ-SYS-026, REQ-API-013
  it('USB mode: acknowledged, silent on the network, then back after a power cycle', async () => {
    await client.keys.list();
    const usbBefore = usbDevices();
    await waitForGo('u', '(u) the client restarts the device into USB mode with system.rebootIntoUsbMode()');
    const sent = Date.now();
    const result = await client.system.rebootIntoUsbMode();
    const down = await waitForDown(probe, 2 * MINUTES);
    say(`(u) USB mode: acknowledged ${result.acknowledged}; silent after ${Math.round((Date.now() - sent) / 1000)} s; probe ${JSON.stringify(describeError(down))}`);
    await new Promise((resolve) => setTimeout(resolve, 5_000));
    const change = usbChange(usbBefore, usbDevices());
    say(`(u) host USB view: added ${JSON.stringify(change.added)}, removed ${JSON.stringify(change.removed)}`);

    yourTurn('(u) unplug the HEM, wait about 5 seconds, plug it back in');
    const back = await waitForUp(probe, 15 * MINUTES);
    const proofs = recorder.proofs;
    await client.keys.list();
    say(`(u) back: uptime ${back.uptime} s, clock ${back.clockSet ? 'set' : 'unset'}; first call needed ${recorder.proofs - proofs} new login(s)`);
    expect(result.acknowledged).toBe(true);
  });

  // verifies: REQ-SYS-028, REQ-API-013
  it('shutdown: acknowledged, silent, then back after a power cycle', async () => {
    await client.keys.list();
    const usbBefore = usbDevices();
    await waitForGo('s', '(s) the client shuts the device down with system.shutdown()');
    const sent = Date.now();
    const result = await client.system.shutdown();
    const down = await waitForDown(probe, 2 * MINUTES);
    say(`(s) shutdown: acknowledged ${result.acknowledged}; silent after ${Math.round((Date.now() - sent) / 1000)} s; probe ${JSON.stringify(describeError(down))}`);
    await new Promise((resolve) => setTimeout(resolve, 5_000));
    const change = usbChange(usbBefore, usbDevices());
    say(`(s) host USB view: added ${JSON.stringify(change.added)}, removed ${JSON.stringify(change.removed)}`);

    yourTurn('(s) unplug the HEM, wait about 5 seconds, plug it back in');
    const back = await waitForUp(probe, 15 * MINUTES);
    const proofs = recorder.proofs;
    await client.keys.list();
    say(`(s) back: uptime ${back.uptime} s, clock ${back.clockSet ? 'set' : 'unset'}; first call needed ${recorder.proofs - proofs} new login(s)`);
    expect(result.acknowledged).toBe(true);
  });
});
