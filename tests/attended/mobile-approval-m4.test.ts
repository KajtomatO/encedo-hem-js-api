// Attended (M4B, firmware 1.3.x): the paired phone approves a scope set with one
// push, and a request that carries `ctx`. Two pushes, both to APPROVE; each waits
// for go. Run by file with EHEM_ALLOW_DISRUPTIVE=1; the person is guided from
// tmp/attended.log. The ctx outcome is a finding either way: the reply is redeemed
// (the app echoes ctx) or the device refuses it with 401 (it does not).
import { expect, it } from 'vitest';
import { HemUnauthenticatedError, createNodeFetch } from '../../src/index.js';
import type { FetchFunction } from '../../src/transport/transport.js';
import { describeAttended, say, step, waitForGo } from '../support/attended-env.js';
import { customTrust, deviceClient, deviceFetch, requireDevice } from '../support/device-env.js';
import { claimsOf } from '../support/login.js';
import { TestKeys } from '../support/test-keys.js';

const MINUTE = 60_000;

/** Counts approval requests (one push each) and keeps the claims of each token the device issues through `ext/token`. */
class ApprovalRecorder {
  pushes = 0;
  readonly issued: Record<string, unknown>[] = [];
  readonly fetch: FetchFunction;
  constructor() {
    const env = requireDevice();
    const inner = customTrust(env) ? deviceFetch(env) : createNodeFetch();
    this.fetch = async (input, init) => {
      const path = new URL(input).pathname;
      if (init.method === 'POST' && path === '/api/auth/ext/request') this.pushes += 1;
      const response = await inner(input, init);
      if (init.method === 'POST' && path === '/api/auth/ext/token' && response.ok) {
        const body = (await response.clone().json()) as { token?: string };
        if (typeof body.token === 'string') this.issued.push(claimsOf(body.token));
      }
      return response;
    };
  }
}

describeAttended('mobile approval on the paired phone, firmware 1.3.x', () => {
  // verifies: REQ-AUTH-029, REQ-AUTH-015
  it('push 6 — one approval covers a two-value scope set; both operations run on it without another push', async () => {
    const keys = new TestKeys(deviceClient()); // created with the passphrase, so no push
    try {
      const kid = await keys.create({ type: 'SHA2-256' });
      const recorder = new ApprovalRecorder();
      const mobile = deviceClient({ passphrase: undefined, fetch: recorder.fetch });
      const set = ['keymgmt:list', `keymgmt:use:${kid}`];

      await waitForGo('6', 'push 6 — you will APPROVE it (one push for two scopes: key list + one key)');
      say('(6) push being sent — APPROVE it');
      const session = await step('6', () => mobile.auth.approve(set, { note: 'EHEMTEST (6): APPROVE (scope set)' }, { timeoutMs: 3 * MINUTE }));
      const afterApproval = recorder.pushes;
      const page = await step('6', () => mobile.keys.list());
      const mac = await step('6', () => mobile.crypto.hmac({ kid, msg: Uint8Array.from([1, 2, 3]) }));
      const claims = recorder.issued.at(-1) ?? {};
      say(`(6) approved: session scopes ${JSON.stringify(session.scopes)}, role ${JSON.stringify(session.role)}, good for ${Math.round(session.expiresAt - Date.now() / 1000)} s`);
      say(`(6) token claims: scope ${JSON.stringify(claims['scope'])}, sub ${JSON.stringify(claims['sub'])}, exp-iat ${Number(claims['exp']) - Number(claims['iat'])} s`);
      say(`(6) keys.list ${page.total} keys, HMAC ${mac.length} bytes; approval requests ${afterApproval} (drift resubmits included), after both operations ${recorder.pushes}`);
      expect(session.scopes).toEqual(set);
      expect(claims['scope']).toEqual(set);
      expect(mac).toHaveLength(32);
      expect(recorder.pushes).toBe(afterApproval);
    } finally {
      await keys.cleanup();
    }
  });

  // The app's reply to a request with ctx is row D-33 of docs/FW-1.3.1-DIFFERENCES.md.
  // verifies: REQ-AUTH-014
  it('push 7 — a request with ctx: does the app echo it (redeemed) or not (401)?', async () => {
    const recorder = new ApprovalRecorder();
    const mobile = deviceClient({ passphrase: undefined, fetch: recorder.fetch });
    const ctx = 'EHEMTEST-ctx-m4b';

    await waitForGo('7', 'push 7 — you will APPROVE it (it carries an application context)');
    say('(7) push being sent — APPROVE it');
    const outcome = await mobile.auth.approve('keymgmt:list', { note: 'EHEMTEST (7): APPROVE (ctx)', ctx }, { timeoutMs: 3 * MINUTE }).catch((e: unknown) => e);
    if (outcome instanceof Error) {
      const status = (outcome as { status?: number }).status;
      say(`(7) FINDING: the reply was not redeemed — ${outcome.name}${status === undefined ? '' : ` ${status}`}: ${outcome.message}`);
      expect(outcome).toBeInstanceOf(HemUnauthenticatedError);
    } else {
      const claims = recorder.issued.at(-1) ?? {};
      say(`(7) FINDING: redeemed — the app echoes ctx; token ctx claim ${JSON.stringify(claims['ctx'])}`);
      expect(claims['ctx']).toBe(ctx);
    }
  });
});
