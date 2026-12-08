// Attended (M4B, firmware 1.3.x): the short checks left open on the physical
// unit — two concurrent ML-DSA signatures (the device-wide lock), TOTP from the
// device clock, the self-test duration, and the HTTP layer and TLS seen on raw
// connections (difference-log row D-13). None changes the configuration or a
// key other than the EHEMTEST keys it makes and deletes. Each check waits for
// its go; one per run with -t gap-mldsa, -t gap-totp, -t gap-selftest or
// -t gap-http (the oversized header block inside gap-http waits for a second
// go, step E). Findings go to the live log; durations are recorded, not
// asserted (REQ-TEST-011). Run by file with EHEM_ALLOW_DISRUPTIVE=1.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { type ConnectionOptions, connect } from 'node:tls';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { type HemClient, HemDeviceStateError } from '../../src/index.js';
import { describeAttended, say, waitForGo } from '../support/attended-env.js';
import { deviceClient, requireDevice } from '../support/device-env.js';
import { describeError, probeClient, waitForUp } from '../support/device-watch.js';
import { TestKeys } from '../support/test-keys.js';

const MINUTES = 60_000;
const GO_LIMIT = 10 * MINUTES;
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

describeAttended('short checks on the provisioned unit', () => {
  let probe: HemClient;
  let keys: TestKeys | undefined;
  beforeAll(() => {
    probe = probeClient();
    keys = new TestKeys(deviceClient());
  });
  afterAll(async () => {
    await keys?.cleanup();
  });

  // ---------------------------------------------------------------- ML-DSA
  // verifies: REQ-OPS-013, REQ-OPS-014
  it('gap-mldsa: two concurrent signatures either both succeed or one meets the device-wide lock; every signature verifies', async () => {
    await waitForGo('M', '(M) one EHEMTEST ML-DSA-65 key; two clients sign at the same time, twice (pure + pure, pure + HashML-DSA-SHA256); signatures verified; key deleted', GO_LIMIT);
    const kid = await (keys as TestKeys).create({ type: 'MLDSA65' });
    const a = deviceClient({ minIntervalMs: 0 });
    const b = deviceClient({ minIntervalMs: 0 });
    // Logins first, so the race is the signing alone (OAS 7615-7616: one device-wide lock, 30 s wait).
    await a.auth.login(`keymgmt:use:${kid}`);
    await b.auth.login(`keymgmt:use:${kid}`);
    const message = new TextEncoder().encode('EHEMTEST ML-DSA lock race');
    const digest = new Uint8Array(createHash('sha256').update(message).digest());
    type Leg = { client: HemClient; msg: Uint8Array; mode?: 'HashML-DSA-SHA256' | undefined };
    const verifyLater: { msg: Uint8Array; mode?: 'HashML-DSA-SHA256' | undefined; sign: Uint8Array }[] = [];

    for (const [name, legs] of [
      ['pure + pure', [{ client: a, msg: message }, { client: b, msg: message }]],
      ['pure + HashML-DSA-SHA256', [{ client: a, msg: message }, { client: b, msg: digest, mode: 'HashML-DSA-SHA256' }]],
    ] as [string, Leg[]][]) {
      const t0 = performance.now();
      const outcomes = await Promise.all(
        legs.map(async (leg) => {
          const started = performance.now() - t0;
          try {
            const result = await leg.client.crypto.mldsaSign({ kid, msg: leg.msg, mode: leg.mode }, { timeoutMs: 65_000 });
            verifyLater.push({ msg: leg.msg, mode: leg.mode, sign: result.signature });
            return { ok: true, mode: leg.mode ?? 'ML-DSA', startedMs: Math.round(started), ms: Math.round(performance.now() - t0 - started), bytes: result.signature.length };
          } catch (error) {
            return { ok: false, mode: leg.mode ?? 'ML-DSA', startedMs: Math.round(started), ms: Math.round(performance.now() - t0 - started), error: describeError(error), lock: error instanceof HemDeviceStateError };
          }
        }),
      );
      say(`(M) ${name}: ${JSON.stringify(outcomes)}`);
      for (const outcome of outcomes) expect(outcome.ok || outcome.lock).toBe(true);
      await sleep(1_000);
    }

    const verified: boolean[] = [];
    for (const item of verifyLater) verified.push(await a.crypto.mldsaVerify({ kid, msg: item.msg, sign: item.sign, mode: item.mode }, { timeoutMs: 65_000 }));
    say(`(M) verified each signature in its own mode: ${JSON.stringify(verified)}`);
    expect(verified.length).toBeGreaterThan(0);
    expect(verified.every(Boolean)).toBe(true);
  });

  // ---------------------------------------------------------------- TOTP
  // verifies: REQ-OPS-019, REQ-OPS-020
  it('gap-totp: a TOTP code without time uses the device clock and verifies on it', async () => {
    const before = await probe.system.status();
    say(`(T) status: clock ${before.clockSet ? 'set' : 'unset'}, device time ${String(before.time)}, host - device ${before.time === undefined ? '?' : Math.round(Date.now() / 1000 - before.time)} s`);
    await waitForGo('T', '(T) one EHEMTEST SHA1 key; TOTP without time, the same with time = step*30, and a verify without time; key deleted (a check-in only if the clock is unset)', GO_LIMIT);
    const client = deviceClient();
    if (!before.clockSet) {
      const checkin = await client.system.checkin();
      say(`(T) check-in: ${checkin.status}`);
      expect(checkin.status).toBe('OK');
      // The clock is set after the check-in reply (OAS 1951-1953): wait for the status to show it.
      for (let i = 0; i < 30 && !(await probe.system.status()).clockSet; i += 1) await sleep(1_000);
    }
    const kid = await (keys as TestKeys).create({ type: 'SHA1' });
    const s0 = (await probe.system.status()).time as number;
    const code = await client.crypto.otpGenerate({ kid, mode: 'TOTP' });
    const s1 = (await probe.system.status()).time as number;
    const reference = await client.crypto.otpGenerate({ kid, mode: 'TOTP', time: code.step * 30 });
    const verification = await client.crypto.otpVerify({ kid, mode: 'TOTP', code: code.code });
    const hostStep = Math.floor(Date.now() / 1000 / 30);
    say(`(T) device-clock TOTP: step ${code.step} (status steps ${Math.floor(s0 / 30)}..${Math.floor(s1 / 30)}, host step ${hostStep}), same as with time ${JSON.stringify(reference) === JSON.stringify(code)}, verify without time ${JSON.stringify(verification)}`);
    expect(code.code).toMatch(/^\d{6}$/);
    expect(code.step).toBeGreaterThanOrEqual(Math.floor(s0 / 30));
    expect(code.step).toBeLessThanOrEqual(Math.floor(s1 / 30));
    expect(reference).toEqual(code);
    expect(verification.verified).toBe(true);
  });

  // ---------------------------------------------------------------- self-test
  // verifies: REQ-SYS-027
  it('gap-selftest: the on-demand self-test runs three times without a restart; its duration is recorded', async () => {
    const before = await probe.system.status();
    say(`(S) before: uptime ${before.uptime} s, fls ${String(before.flsState)}, storage ${JSON.stringify(before.storage)}`);
    expect(before.flsState ?? 0).toBe(0); // a unit already in a self-test failure state is not tested further
    await waitForGo('S', '(S) the on-demand self-test, three times, 3 s apart; read-only apart from audit-log lines', GO_LIMIT);
    const client = deviceClient({ minIntervalMs: 0 });
    await client.auth.login('system:config');
    const runs: { ms: number; selftestTs: number; lastSelftestTs: number; flsState: number; katBusy?: boolean | undefined; repoStats: unknown }[] = [];
    for (let i = 1; i <= 3; i += 1) {
      const t0 = performance.now();
      const r = await client.system.selftest({ timeoutMs: 60_000 });
      const ms = Math.round(performance.now() - t0);
      runs.push({ ms, selftestTs: r.selftestTs, lastSelftestTs: r.lastSelftestTs, flsState: r.flsState, katBusy: r.katBusy, repoStats: r.repoStats });
      say(`(S) run ${i}: ${ms} ms; ${JSON.stringify({ flsState: r.flsState, lastFlsState: r.lastFlsState, ccMode: r.ccMode, selftestTs: r.selftestTs, lastSelftestTs: r.lastSelftestTs, lastKatTs: r.lastKatTs, katBusy: r.katBusy, selftests: r.selftests, repoStats: r.repoStats })}`);
      await sleep(3_000);
    }
    const after = await probe.system.status();
    const sorted = runs.map((r) => r.ms).sort((x, y) => x - y);
    say(`(S) durations min ${sorted[0]} / median ${sorted[1]} / max ${sorted[2]} ms; each run chained on the previous: ${runs.slice(1).every((r, i) => r.lastSelftestTs === runs[i]?.selftestTs)}; after: uptime ${after.uptime} s, fls ${String(after.flsState)}, storage ${JSON.stringify(after.storage)}`);
    expect(runs.every((r) => r.flsState === 0)).toBe(true);
    expect(after.uptime).toBeGreaterThan(before.uptime);
    expect(after.storage).toEqual(before.storage);
  });

  // ---------------------------------------------------------------- HTTP layer and TLS
  // verifies: REQ-TEST-016, REQ-NET-013
  it('gap-http: header limits, case-insensitive names, keep-alive, malformed requests and the TLS offer, on raw connections (D-13)', async () => {
    const env = requireDevice();
    const url = new URL(env.url);
    const host = url.host;
    const trust: ConnectionOptions = {
      host: url.hostname,
      port: url.port === '' ? 443 : Number(url.port),
      servername: url.hostname,
      ca: env.caCert === undefined ? undefined : readFileSync(env.caCert),
      rejectUnauthorized: !env.insecure,
    };
    const findings: Record<string, unknown> = {};
    const note = (name: string, value: unknown): void => {
      findings[name] = value;
      say(`(H) ${name}: ${JSON.stringify(value)}`);
    };

    // The unit's state before and between the batches: a restart (lower uptime) or a self-test failure state stops the test.
    const s0 = await probe.system.status();
    say(`(H) before: uptime ${s0.uptime} s, fls ${String(s0.flsState)}`);
    expect(s0.flsState ?? 0).toBe(0);
    await waitForGo('H', '(H) about 20 raw HTTPS connections, one at a time, 1 s apart: keep-alive, header names, request lines, 32/33 headers, idle close, TLS version and suites (two refused handshakes write one TLS-error audit line); no login, no body but one 2-byte {}', GO_LIMIT);
    const st = (extra = ''): string => `GET /api/system/status HTTP/1.1\r\nHost: ${host}\r\n${extra}`;
    const headers = (n: number): string => Array.from({ length: n }, (_, i) => `X-D13-${String(i + 1).padStart(2, '0')}: 1\r\n`).join('');

    const probes: [string, string[], number?][] = [
      ['A1 keep-alive, two requests on one connection', [st('Connection: keep-alive\r\nX-Request-ID: d13-ka.1\r\n\r\n'), st('Connection: keep-alive\r\nX-Request-ID: d13-ka.2\r\n\r\n')], 5_000],
      ['A2 no Connection header', [st('X-Request-ID: d13-ka.3\r\n\r\n')], 3_000],
      ['A4 404 keeps the connection', [`GET /api/d13-none HTTP/1.1\r\nHost: ${host}\r\nConnection: keep-alive\r\n\r\n`, st('Connection: close\r\n\r\n')]],
      ['B2 mixed-case names (Host matched: no hostname member)', [`GET /api/system/status HTTP/1.1\r\nhOsT: ${host}\r\ncOnNeCtIoN: keep-alive\r\nx-request-id: d13-case.1\r\n\r\n`, `GET /api/system/status HTTP/1.1\r\nHOST: ${host}\r\nCONNECTION: close\r\nX-REQUEST-ID: d13-case.2\r\n\r\n`]],
      ['B3 lower-case content-length on POST', [`POST /api/d13-none HTTP/1.1\r\nHost: ${host}\r\ncontent-type: application/json\r\ncontent-length: 2\r\nconnection: close\r\n\r\n{}`]],
      ['C1 HTTP/1.0 request line', [`GET /api/system/status HTTP/1.0\r\nHost: ${host}\r\n\r\n`]],
      ['C3 HTTP/2.0 request line (malformed)', [`GET /api/system/status HTTP/2.0\r\nHost: ${host}\r\n\r\n`]],
      ['C4 not HTTP at all', ['HELLO\r\n\r\n']],
      ['C5 header line without a colon', [st('NoColonHere\r\n\r\n')]],
      ['C6 unknown method', [`PUT /api/system/status HTTP/1.1\r\nHost: ${host}\r\nX-Request-ID: d13-405\r\n\r\n`]],
      ['D1 32 headers', [st(`Connection: close\r\n${headers(30)}\r\n`)]],
      ['D2 33 headers', [st(`Connection: close\r\n${headers(31)}\r\n`)]],
      ['F1 idle connection', [], 20_000],
    ];
    for (const [name, requests, waitMs] of probes) {
      note(name, await raw(trust, requests, waitMs ?? 3_000).catch((error: unknown) => ({ error: describeError(error) })));
      await sleep(1_000);
    }
    for (const [name, options] of [
      ['G1 TLS 1.2 only', { maxVersion: 'TLSv1.2' }],
      ['G2 TLS_AES_256_GCM_SHA384', { ciphers: 'TLS_AES_256_GCM_SHA384' }],
      ['G3 TLS_CHACHA20_POLY1305_SHA256', { ciphers: 'TLS_CHACHA20_POLY1305_SHA256' }],
      ['G4 TLS_AES_128_GCM_SHA256 (not offered)', { ciphers: 'TLS_AES_128_GCM_SHA256' }],
      ['G5 ALPN http/1.1 offered', { ALPNProtocols: ['http/1.1'] }],
    ] as [string, ConnectionOptions][]) {
      note(name, await handshake({ ...trust, ...options }));
      await sleep(1_000);
    }

    const sE = await probe.system.status(); // no waitForUp: an outage here is an error
    say(`(H) after the first batch: uptime ${sE.uptime} s, fls ${String(sE.flsState)}`);
    expect(sE.uptime, 'no restart during the first batch').toBeGreaterThan(s0.uptime);
    expect(sE.flsState ?? 0).toBe(0);
    await waitForGo('E', '(E) two header blocks: about 8 KB (under the 11680-byte HTTPS buffer) and about 12 KB (over it); the second must be dropped without a reply', GO_LIMIT);
    note('E1 header block ~8 KB', await raw(trust, [st(`Connection: close\r\nX-D13-Pad: ${'a'.repeat(7_900)}\r\n\r\n`)], 3_000).catch((error: unknown) => ({ error: describeError(error) })));
    await sleep(1_000);
    const sE1 = await probe.system.status();
    say(`(H) after E1: uptime ${sE1.uptime} s, fls ${String(sE1.flsState)}`);
    expect(sE1.uptime, 'no restart after E1').toBeGreaterThan(sE.uptime);
    note('E2 header block ~12 KB', await raw(trust, [st(`Connection: close\r\nX-D13-Pad: ${'a'.repeat(11_800)}\r\n\r\n`)], 3_000).catch((error: unknown) => ({ error: describeError(error) })));
    // Uptime counts whole seconds: without the pause a read in the same second as sE1 shows no increase.
    await sleep(1_000);
    const back = await waitForUp(probe, 5 * MINUTES);
    say(`(H) after: uptime ${back.uptime} s (after E1 ${sE1.uptime} s), fls ${String(back.flsState)}, initialised ${back.initialised}`);
    expect(back.initialised).toBe(true);
    expect(back.uptime, 'no restart after E2').toBeGreaterThan(sE1.uptime);
    expect(back.flsState ?? 0).toBe(0);

    const r = (name: string): RawResult => findings[name] as RawResult;
    expect(r('A1 keep-alive, two requests on one connection').replies.map((x) => x.status)).toEqual([200, 200]);
    expect(r('B2 mixed-case names (Host matched: no hostname member)').replies.map((x) => x.status)).toEqual([200, 200]);
    expect(r('D1 32 headers').replies[0]?.status).toBe(200);
    expect(r('D2 33 headers').replies).toEqual([]);
    // A drop is the device closing with no byte, not a silent or broken socket.
    for (const name of ['C3 HTTP/2.0 request line (malformed)', 'C4 not HTTP at all', 'C5 header line without a colon', 'D2 33 headers', 'E2 header block ~12 KB']) {
      expect(r(name).bytes, name).toBe(0);
      expect(r(name).closedAfterMs, name).not.toBeNull();
    }
    expect((findings['G1 TLS 1.2 only'] as Handshake).ok).toBe(false);
    expect((findings['G4 TLS_AES_128_GCM_SHA256 (not offered)'] as Handshake).ok).toBe(false);
    expect((findings['G2 TLS_AES_256_GCM_SHA384'] as Handshake).ok).toBe(true);
    expect((findings['G3 TLS_CHACHA20_POLY1305_SHA256'] as Handshake).ok).toBe(true);
  });
});

interface Reply {
  status: number;
  statusLine: string;
  headers: Record<string, string>;
  body: string;
}
interface RawResult {
  replies: Reply[];
  /** Every byte the device sent. */
  bytes: number;
  /** Whether the device closed the connection, and when, from the end of the handshake. */
  closedAfterMs: number | null;
}

/**
 * One TLS connection: each request is written in one piece once the previous
 * reply has fully arrived (never pipelined); then the connection is watched
 * for `waitMs` for the device to close it. A 20 s limit ends it in any case.
 */
function raw(trust: ConnectionOptions, requests: readonly string[], waitMs: number): Promise<RawResult> {
  return new Promise((resolve, reject) => {
    const replies: Reply[] = [];
    let buffer = Buffer.alloc(0);
    let bytes = 0;
    let sent = 0;
    let t0 = 0;
    let done = false;
    let idle: NodeJS.Timeout | undefined;
    const socket = connect(trust);
    const finish = (closed: boolean): void => {
      if (done) return;
      done = true;
      clearTimeout(idle);
      clearTimeout(limit);
      socket.destroy();
      resolve({ replies, bytes, closedAfterMs: closed ? Math.round(performance.now() - t0) : null });
    };
    const limit = setTimeout(() => finish(false), 20_000);
    const next = (): void => {
      if (sent < requests.length) {
        socket.write(requests[sent] as string);
        sent += 1;
      } else {
        clearTimeout(idle);
        idle = setTimeout(() => finish(false), waitMs);
      }
    };
    socket.on('secureConnect', () => {
      t0 = performance.now();
      next();
    });
    socket.on('data', (chunk: Buffer) => {
      bytes += chunk.length;
      buffer = Buffer.concat([buffer, chunk]);
      for (;;) {
        const end = buffer.indexOf('\r\n\r\n');
        if (end < 0) return;
        const head = buffer.subarray(0, end).toString('latin1').split('\r\n');
        const headers: Record<string, string> = {};
        for (const line of head.slice(1)) {
          const colon = line.indexOf(':');
          if (colon > 0) headers[line.slice(0, colon).toLowerCase()] = line.slice(colon + 1).trim();
        }
        const length = Number(headers['content-length'] ?? '0');
        if (buffer.length < end + 4 + length) return;
        const statusLine = head[0] ?? '';
        replies.push({ status: Number(statusLine.split(' ')[1]), statusLine, headers: pick(headers), body: buffer.subarray(end + 4, end + 4 + length).toString('utf8').slice(0, 200) });
        buffer = buffer.subarray(end + 4 + length);
        next();
      }
    });
    socket.on('end', () => finish(true));
    socket.on('close', () => finish(true));
    socket.on('error', (error) => {
      if (t0 === 0) {
        done = true;
        clearTimeout(limit);
        reject(error);
      } else finish(true);
    });
  });
}

/** The reply headers worth recording. */
function pick(headers: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(headers).filter(([name]) => ['connection', 'content-length', 'x-request-id', 'content-type'].includes(name)));
}

interface Handshake {
  ok: boolean;
  protocol?: string | null;
  cipher?: string;
  alpn?: string | false | null;
  error?: unknown;
}

/** One TLS handshake with the given options; nothing is sent over it. */
function handshake(options: ConnectionOptions): Promise<Handshake> {
  return new Promise((resolve) => {
    const socket = connect(options);
    const limit = setTimeout(() => {
      socket.destroy();
      resolve({ ok: false, error: 'no handshake within 20 s' });
    }, 20_000);
    socket.on('secureConnect', () => {
      clearTimeout(limit);
      resolve({ ok: true, protocol: socket.getProtocol(), cipher: socket.getCipher().name, alpn: socket.alpnProtocol });
      socket.end();
    });
    socket.on('error', (error) => {
      clearTimeout(limit);
      resolve({ ok: false, error: describeError(error) });
    });
  });
}
