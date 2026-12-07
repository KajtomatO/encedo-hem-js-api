// Attended (M4B, firmware 1.3.x): the library in a real browser (headless
// Chromium) against the device's own origin allow-list — a page from an
// allowed origin and one from a refused origin — and the device's preflight
// answer for each, read from Node. The unit's allow-list is read, not changed:
// on a unit whose list does not already refuse the test's second origin the
// test says so and fails, and no configuration is written. The page is served
// by Playwright's request interception, so the browser sends a genuine
// cross-origin request with its real Origin header and CORS preflight. Run by
// file with EHEM_ALLOW_DISRUPTIVE=1 after `npm run build`.
import { readFileSync } from 'node:fs';
import { request as httpsRequest } from 'node:https';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { expect, it } from 'vitest';
import { describeAttended, say } from '../support/attended-env.js';
import { deviceClient, requireDevice } from '../support/device-env.js';

const dist = resolve('dist');
const ALLOWED = 'https://app.ence.do';
const REFUSED = 'https://app.example';
const REQUEST_ID = 'm4b-cors.1';

type Outcome = { ok: true; detail?: unknown } | { ok: false; error: unknown };

/** Whether the device's allow-list admits `origin` (OAS 168-183: `*`, `*.domain` with exactly one more label, or an exact host[:port]). */
function admits(list: string, origin: string): boolean {
  const host = origin.replace(/^[a-z]+:\/\//i, '').toLowerCase();
  return list
    .split(' ')
    .filter((entry) => entry !== '')
    .some((entry) => {
      const e = entry.toLowerCase();
      if (e === '*') return true;
      if (e.startsWith('*.')) {
        const domain = e.slice(1);
        return host.endsWith(domain) && host.length > domain.length && !host.slice(0, -domain.length).includes('.');
      }
      return host === e;
    });
}

/** The device's answer to a CORS preflight from `origin`, as a browser would send it (status and the CORS headers). */
function preflight(url: string, origin: string): Promise<{ status: number; headers: Record<string, string | string[] | undefined> }> {
  return new Promise((done, fail) => {
    const req = httpsRequest(
      new URL('/api/keymgmt/list', url),
      {
        method: 'OPTIONS',
        timeout: 10_000,
        headers: {
          Origin: origin,
          'Access-Control-Request-Method': 'GET',
          'Access-Control-Request-Headers': 'authorization,x-request-id',
          'Access-Control-Request-Private-Network': 'true',
          'X-Request-ID': REQUEST_ID,
        },
      },
      (res) => {
        res.resume();
        const pick = Object.fromEntries(Object.entries(res.headers).filter(([name]) => name.startsWith('access-control-') || ['vary', 'x-request-id', 'private-network-access-name'].includes(name)));
        res.on('end', () => done({ status: res.statusCode ?? 0, headers: pick }));
      },
    );
    req.on('timeout', () => req.destroy(new Error('preflight timed out')));
    req.on('error', fail);
    req.end();
  });
}

describeAttended('the library in a browser against the 1.3.x allow-list', () => {
  // verifies: REQ-NET-009, REQ-NET-011
  it('a page from an allowed origin logs in and lists keys with a caller-supplied X-Request-ID; a page from a refused origin fails as the README says', async () => {
    const env = requireDevice();
    const list = (await deviceClient().system.config()).origin ?? '';
    say(`cors: device allow-list ${JSON.stringify(list)}; ${ALLOWED} admitted ${admits(list, ALLOWED)}, ${REFUSED} admitted ${admits(list, REFUSED)}`);
    expect(admits(list, ALLOWED)).toBe(true);
    expect(admits(list, REFUSED)).toBe(false);

    for (const origin of [ALLOWED, REFUSED]) {
      const answer = await preflight(env.url, origin).catch((error: unknown) => ({ status: -1, headers: { error: String(error) } }));
      say(`cors: preflight from ${origin}: ${answer.status} ${JSON.stringify(answer.headers)}`);
    }

    const browser = await chromium.launch({ headless: true });
    const results: Record<string, Record<string, Outcome>> = {};
    try {
      for (const origin of [ALLOWED, REFUSED]) {
        // The local-network permission is granted, as a user clicking "Allow" would; only the origin check differs.
        const context = await browser.newContext({ permissions: ['local-network-access'] });
        const page = await context.newPage();
        await page.route(`${origin}/**`, async (route) => {
          const path = new URL(route.request().url()).pathname;
          if (path === '/') {
            return route.fulfill({
              contentType: 'text/html',
              body: '<!doctype html><title>encedo-hem-js-api browser test</title><script type="module">import * as lib from "/dist/index.js"; window.hemLib = lib;</script>',
            });
          }
          return route.fulfill({ contentType: 'text/javascript', body: readFileSync(join(dist, path.replace(/^\/dist\//, ''))) });
        });
        await page.goto(`${origin}/`);
        await page.waitForFunction(() => (window as unknown as { hemLib?: unknown }).hemLib !== undefined);
        results[origin] = await page.evaluate(
          async ({ url, passphrase, requestId }) => {
            const describe = (e: unknown): unknown =>
              e instanceof Error ? { name: e.name, message: e.message, status: (e as { status?: number }).status, cause: String((e as { cause?: unknown }).cause ?? '') } : String(e);
            const run = async (fn: () => Promise<unknown>): Promise<{ ok: true; detail?: unknown } | { ok: false; error: unknown }> => {
              try {
                return { ok: true, detail: await fn() };
              } catch (e) {
                return { ok: false, error: describe(e) };
              }
            };
            const lib = (window as unknown as { hemLib: typeof import('../../src/index.js') }).hemLib;
            const client = new lib.HemClient({ url, passphrase });
            return {
              origin: { ok: true, detail: location.origin },
              'status (simple GET)': await run(async () => (await client.system.status()).initialised),
              'login + keys.list with X-Request-ID (preflighted)': await run(async () => (await client.keys.list(undefined, { requestId })).total),
            };
          },
          { url: env.url, passphrase: env.passphrase as string, requestId: REQUEST_ID },
        );
        say(`cors: browser page at ${origin}: ${JSON.stringify(results[origin])}`);
        await context.close();
      }
    } finally {
      await browser.close();
    }

    expect(results[ALLOWED]?.['status (simple GET)']?.ok).toBe(true);
    expect(results[ALLOWED]?.['login + keys.list with X-Request-ID (preflighted)']?.ok).toBe(true);
    const refused = results[REFUSED]?.['login + keys.list with X-Request-ID (preflighted)'];
    expect(refused?.ok).toBe(false);
    // README "Using the library in a browser": in a browser a refused origin is a blocked response, a transport failure.
    expect((refused as { error?: { name?: string } } | undefined)?.error?.name).toBe('HemUnreachableError');
  });
});
