// Live, read-only: the device configuration and the audit log. No key is created
// and nothing is changed. Values that are the owner's data (user, email,
// hostname, ip) are reported by presence only. Findings go to the run log
// (prefix `[cfg]`).
import { expect, it } from 'vitest';
import { base64UrlToBytes } from '../../src/codec/base64.js';
import { type DeviceConfig, type HemClient, HemDeviceStateError, verifyLoggerKeyProof } from '../../src/index.js';
import { describeDevice, deviceClient, requireDevice } from '../support/integration-env.js';

function log(label: string, value: unknown): void {
  process.stderr.write(`[cfg] ${label}: ${JSON.stringify(value)}\n`);
}

const same = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((byte, i) => byte === b[i]);

/** Ed25519 verification through Web Crypto, independent of the library's own check. */
async function ed25519(publicKey: Uint8Array, signature: Uint8Array, message: Uint8Array): Promise<boolean> {
  const key = await crypto.subtle.importKey('raw', new Uint8Array(publicKey), { name: 'Ed25519' }, false, ['verify']);
  return crypto.subtle.verify({ name: 'Ed25519' }, key, new Uint8Array(signature), new Uint8Array(message));
}

/**
 * A test-side check of the v2 lines (OAS 8239-8261) — the library leaves it to
 * the caller: each header (type 0, subject v2) carries a per-file key certified
 * by the device log key; every line is signed by the latest header's key over
 * its text up to and including the last `|`; gaps in `seq` are counted.
 */
async function verifyLogLines(deviceKey: Uint8Array, lines: readonly string[]): Promise<{ lines: number; headers: number; bad: number[]; seqGaps: number }> {
  let fileKey: Uint8Array | undefined;
  let headers = 0;
  let seqGaps = 0;
  let previous: number | undefined;
  const bad: number[] = [];
  for (const [index, line] of lines.entries()) {
    const cut = line.lastIndexOf('|');
    const fields = line.split('|');
    const signed = new TextEncoder().encode(line.slice(0, cut + 1));
    const signature = base64UrlToBytes(line.slice(cut + 1));
    const seq = Number.parseInt(fields[0] ?? '', 16);
    if (previous !== undefined && seq !== previous + 1) seqGaps += 1;
    previous = seq;
    if (fields[2] === '0' && fields[4] === 'v2') {
      const data = base64UrlToBytes(fields[5] ?? '');
      const nextKey = data.subarray(0, 32);
      if (data.length !== 96 || !(await ed25519(deviceKey, data.subarray(32), nextKey))) bad.push(index);
      fileKey = nextKey;
      headers += 1;
    }
    if (fileKey === undefined || !(await ed25519(fileKey, signature, signed))) bad.push(index);
  }
  return { lines: lines.length, headers, bad, seqGaps };
}

describeDevice('configuration and audit log on the device', () => {
  const client: HemClient = deviceClient();
  let config: DeviceConfig;

  // verifies: REQ-TEST-011
  it('reports the host name the environment expects (EHEM_TEST_HOSTNAME), or a non-empty one when none is given', async () => {
    const expected = requireDevice().hostname;
    const reported = (await client.system.config()).hostname;
    // The host name is the device's own setting, not a secret of the owner; it is printed for the run log.
    log('host name', { reported, expected: expected ?? '(EHEM_TEST_HOSTNAME unset)' });
    if (expected !== undefined) expect(reported).toBe(expected);
    else expect(reported.length).toBeGreaterThan(0);
  });

  // verifies: REQ-SYS-008, REQ-API-011
  it('reads the configuration; optional fields and the hardware build are recorded', async () => {
    config = await client.system.config();
    const optional = ['instanceid', 'genuineId', 'storageMode', 'storageDisk0Size', 'storageCapacity'] as const;
    log('config', {
      createdAt: config.createdAt,
      updatedAt: config.updatedAt,
      eidBytes: config.eid.length,
      eidSignBytes: config.eidSign.length,
      spkBytes: config.spk.length,
      nonceBytes: config.nonce.length,
      hasUser: config.user.length > 0,
      hasEmail: config.email.length > 0,
      hasHostname: config.hostname.length > 0,
      ipIsCidr: /^\d+\.\d+\.\d+\.\d+\/\d+$/.test(config.ip),
      origin: config.origin,
      dnsd: config.dnsd,
      trustedTime: config.trustedTime,
      trustedBackend: config.trustedBackend,
      allowKeysearch: config.allowKeysearch,
      ctx: config.ctx,
      hsts: config.hsts,
      dosProtectionMode: config.dosProtectionMode,
      optionalPresent: optional.filter((name) => config[name] !== undefined),
      storageMode: config.storageMode ?? null,
      storageDisk0Size: config.storageDisk0Size ?? null,
      storageCapacity: config.storageCapacity ?? null,
    });
    expect(config.eid).toHaveLength(32);
    expect(config.eidSign).toHaveLength(32);
    expect(config.spk).toHaveLength(32);
    const status = await client.system.status();
    const version = await client.system.version();
    log('hardware build', { hwv: version.hwv, fwv: version.fwv, statusStorage: status.storage ?? null, sdCsd: version.sdCsd !== undefined, uis: version.uis !== undefined });
  }, 60_000);

  // verifies: REQ-SYS-009, REQ-SYS-041
  it('reads the logger key: lengths recorded, the labelled proof verifies locally and the older raw-nonce proof does not', async () => {
    const material = await client.logger.key();
    log('logger key', { keyBytes: material.key.length, nonceBytes: material.nonce.length, nonceSignedBytes: material.nonceSigned.length });
    expect(material.key).toHaveLength(32);
    expect(material.nonce).toHaveLength(32);
    expect(material.nonceSigned).toHaveLength(64);
    const valid = await verifyLoggerKeyProof(material);
    const rawNonce = await ed25519(material.key, material.nonceSigned, material.nonce);
    log('logger key proof', { labelled: valid, rawNonce });
    expect(valid).toBe(true);
    expect(rawNonce).toBe(false);
    const again = await client.logger.key();
    log('logger key: second call', { sameKey: same(material.key, again.key), sameNonce: same(material.nonce, again.nonce) });
    expect(same(material.key, again.key)).toBe(true);
  }, 60_000);

  // verifies: REQ-SYS-040, REQ-SYS-041, REQ-API-004
  it.each([32, 64])('signs a %i-byte caller challenge: echoed exactly, the proof verifies with it as the expected nonce, the key is the plain call\'s', async (length) => {
    const challenge = crypto.getRandomValues(new Uint8Array(length));
    const reply = await client.logger.keyChallenge(challenge);
    const plain = await client.logger.key();
    const valid = await verifyLoggerKeyProof(reply, challenge);
    log('logger key challenge', { challengeBytes: length, echoedBytes: reply.nonce.length, valid, sameKey: same(reply.key, plain.key) });
    expect(reply.nonce).toEqual(challenge);
    expect(valid).toBe(true);
    expect(same(reply.key, plain.key)).toBe(true);
    // Another challenge does not pass as this one.
    expect(await verifyLoggerKeyProof(reply, crypto.getRandomValues(new Uint8Array(length)))).toBe(false);
  }, 60_000);

  // verifies: REQ-SYS-010, REQ-API-011
  it('lists the log files with the listing statistics; a limit of 1 gives at most one id; an offset of total gives an empty page', async () => {
    const page = await client.logger.list();
    log('logger list', {
      offset: page.offset,
      total: page.total,
      listed: page.listed,
      idsOnPage: page.ids.length,
      fields: Object.keys(page).filter((k) => k !== 'ids'),
      currentListed: page.current !== undefined && page.ids.includes(page.current),
    });
    expect(page.offset).toBe(0);
    expect(page.listed).toBe(page.ids.length);
    expect(page.ids.every((id) => /^[0-9a-f]{8}$/.test(id))).toBe(true);
    // The current session's file is never listed (OAS 12817-12820).
    if (page.current !== undefined) expect(page.ids).not.toContain(page.current);
    if (page.total > 0) {
      expect(page.oldest).toBeDefined();
      expect(page.newest).toBeDefined();
    }
    const one = await client.logger.list({ limit: 1 });
    log('logger list, limit 1', { offset: one.offset, total: one.total, listed: one.listed, idsOnPage: one.ids.length });
    expect(one.ids.length).toBeLessThanOrEqual(1);
    expect(one.listed).toBeLessThanOrEqual(1);
    if (page.total > 0) expect(one.ids).toEqual(page.ids.slice(0, 1));
    const past = await client.logger.list({ offset: page.total, limit: 1 });
    log('logger list, offset = total', { offset: past.offset, total: past.total, listed: past.listed, idsOnPage: past.ids.length });
    expect(past.offset).toBe(page.total);
    expect(past.ids).toEqual([]);
    expect(past.listed).toBe(0);
    // Paging the whole listing by one: as many ids as `total`, none the current one.
    const all: string[] = [];
    for (let offset = 0; offset < page.total && offset < 32; offset += 1) all.push(...(await client.logger.list({ offset, limit: 1 })).ids);
    log('logger list, paged by one', { ids: all.length, total: page.total });
    if (page.total <= 32) expect(all).toEqual(page.ids.slice(0, page.total));
  }, 120_000);

  // verifies: REQ-SYS-011, REQ-SYS-009, REQ-API-011
  it('downloads a listed file: a `# ` line, a v2 header certified by the logger key, every line signed; the current file is 409; the line terminator is recorded (D-23)', async () => {
    const page = await client.logger.list();
    const newest = page.newest ?? [...page.ids].sort().at(-1);
    expect(newest, 'a downloadable log file (the module has booted before)').toBeDefined();
    const file = await client.logger.download(newest as string);
    const text = file.text();
    // D-23: the reference says CRLF (OAS 8242); split on either and record which.
    const terminator = text.includes('\r\n') ? 'CRLF' : text.includes('\n') ? 'LF' : 'none';
    const lines = text.split(/\r?\n/).filter((line) => line !== '');
    const sample = lines.slice(0, 3).map((line) => line.replace(/[A-Za-z0-9_-]{40,}/g, (h) => `<${h.length} chars>`));
    log('logger download', { id: file.id, bytes: file.bytes.length, contentType: file.contentType ?? null, lines: lines.length, terminator, sample });
    expect(file.contentType).toMatch(/^text\/plain/);
    expect(lines[0]).toMatch(/^# /);
    expect(lines[1]).toMatch(/^0\|[0-9a-fA-F]+\|0\|0\|v2\|[A-Za-z0-9_-]+\|[A-Za-z0-9_-]+$/);
    const { key } = await client.logger.key();
    const checked = await verifyLogLines(key, lines.slice(1));
    log('logger download: line signatures', checked);
    expect(checked.headers).toBeGreaterThanOrEqual(1);
    expect(checked.bad).toEqual([]);
    // A gap in `seq` is a deleted line (OAS 8244): recorded, not asserted.

    if (page.current !== undefined) {
      const current = await client.logger.download(page.current).catch((error: unknown) => error);
      log('logger download of the current session file', { error: (current as Error).name, status: (current as { status?: number }).status });
      expect(current).toBeInstanceOf(HemDeviceStateError);
      expect((current as HemDeviceStateError).status).toBe(409);
    }
    const unknown = await client.logger.download('00000000').then(
      () => 'downloaded',
      (error: unknown) => `${(error as Error).name} ${(error as { status?: number }).status ?? ''}`,
    );
    log('logger download of an unknown id', unknown);
    expect(unknown).toBe('HemUnsupportedError 404');
  }, 120_000);
});
