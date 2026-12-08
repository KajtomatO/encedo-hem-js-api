// Live: scopes and the session on firmware 1.3.1 — a scope set served by one
// token, exact scope matching, the any-token posture, and the device's own
// scope and lifetime rules probed with raw logins built past the client
// checks. Findings go to the run log (prefix `[scopes]`).
import { beforeAll, expect, it } from 'vitest';
import { getChallenge, postProof } from '../../src/api/auth.js';
import { type BindingContext, type OperationSpec, invoke, noTokens } from '../../src/api/core.js';
import { buildLoginProof, deriveLoginKey, type LoginKey } from '../../src/auth/ejwt.js';
import { contextOf } from '../../src/client.js';
import { HemBadRequestError, type HemClient, HemForbiddenError, HemValidationError } from '../../src/index.js';
import type { FetchFunction } from '../../src/transport/transport.js';
import { describeDevice, deviceClient, deviceTransport, requireDevice } from '../support/integration-env.js';
import { claimsOf } from '../support/login.js';

function log(label: string, value: unknown): void {
  process.stderr.write(`[scopes] ${label}: ${JSON.stringify(value)}\n`);
}

/** Wraps the Node transport: counts the login proofs and keeps the bearer of every other request. */
class Recorder {
  proofs = 0;
  readonly bearers: string[] = [];
  readonly fetch: FetchFunction;

  constructor(inner: FetchFunction = deviceTransport()) {
    this.fetch = async (input, init) => {
      const auth = (init.headers as Record<string, string> | undefined)?.['Authorization'];
      if (auth?.startsWith('Bearer ')) this.bearers.push(auth.slice('Bearer '.length));
      if (init.method === 'POST' && new URL(input).pathname === '/api/auth/token') this.proofs += 1;
      return inner(input, init);
    };
  }
}

/** The binding context without a session: what a raw login is sent through. */
const publicContext = (client: HemClient): BindingContext => ({ transport: contextOf(client).transport, tokens: noTokens });

describeDevice('scopes and scope sets', () => {
  let key: LoginKey;
  let rawClient: HemClient;

  beforeAll(async () => {
    rawClient = deviceClient();
    const challenge = await getChallenge(publicContext(rawClient));
    // PBKDF2 once, for the raw logins below (the eid is constant per device).
    key = await deriveLoginKey(requireDevice().passphrase as string, challenge.eid);
  }, 60_000);

  /** A login proof built past the client checks: any scope claim, any lifetime. */
  async function rawLogin(scope: string | readonly string[], lifetimeSeconds: number): Promise<string> {
    const challenge = await getChallenge(publicContext(rawClient));
    const iat = Math.floor(Date.now() / 1000);
    const proof = await buildLoginProof(key, { jti: challenge.jti, spk: challenge.spk, exp: iat + lifetimeSeconds, iat, scope });
    return postProof(publicContext(rawClient), proof);
  }

  // verifies: REQ-AUTH-029, REQ-AUTH-027, REQ-AUTH-004
  it('a login for the set {keymgmt:list, keymgmt:search} is issued an array scope, and that one token serves keys.list and keys.search', async () => {
    const recorder = new Recorder();
    const client = deviceClient({ fetch: recorder.fetch });
    const session = await client.auth.login(['keymgmt:list', 'keymgmt:search']);
    expect(session.role).toEqual({ kind: 'user' });
    expect(session.scope).toEqual(['keymgmt:list', 'keymgmt:search']);
    await client.keys.list();
    await client.keys.search({ descr: Uint8Array.from([0x45, 0x48]) });
    expect(recorder.proofs).toBe(1);
    expect(recorder.bearers.length).toBeGreaterThanOrEqual(2);
    expect(new Set(recorder.bearers).size).toBe(1);
    const claims = claimsOf(recorder.bearers[0] as string);
    log('set token claims', { scope: claims['scope'], sub: claims['sub'], lifetime: (claims['exp'] as number) - (claims['iat'] as number) });
    expect(claims['scope']).toEqual(['keymgmt:list', 'keymgmt:search']);
  });

  // verifies: REQ-AUTH-005
  it('matches scopes exactly: keys.list sent with a keymgmt:search token is refused with 403', async () => {
    const client = deviceClient();
    const wrong: OperationSpec = { name: 'test.listWithSearchScope', group: 'keymgmt', method: 'GET', path: '/api/keymgmt/list', scope: 'keymgmt:search', tlsOnly: true, required: [] };
    const error = await invoke(contextOf(client), wrong, {}).catch((e: unknown) => e);
    log('keymgmt/list with a keymgmt:search token', { error: error instanceof Error ? `${error.name} ${(error as HemForbiddenError).status}` : error });
    expect(error).toBeInstanceOf(HemForbiddenError);
    expect((error as HemForbiddenError).status).toBe(403);
  });

  // verifies: REQ-AUTH-030, REQ-SYS-037, REQ-OPS-017
  it('an any-token call (crypto.random(16)) is served by the cached token of a preceding key operation, with no extra login', async () => {
    const recorder = new Recorder();
    const client = deviceClient({ fetch: recorder.fetch });
    await client.keys.list();
    expect(await client.crypto.random(16)).toHaveLength(16);
    expect(recorder.proofs).toBe(1);
    expect(recorder.bearers).toHaveLength(2);
    expect(recorder.bearers[1]).toBe(recorder.bearers[0]);
    expect(claimsOf(recorder.bearers[1] as string)['scope']).toBe('keymgmt:list');
  });

  // verifies: REQ-AUTH-028
  // D-32 (docs/FW-1.3.1-DIFFERENCES.md): `storage:disk2` names the internal
  // volume, which only a DEBUG build has (OAS 287, 7821, 9206-9207); DEBUG is
  // an R&D build, not a release image (OAS 35). A DEBUG build issues the
  // token, any other build refuses it with 400. The token is never used.
  it('the device refuses the raw logins the client grammar refuses: storage:disk2 (issued on a DEBUG build, D-32) and a nine-value array, with 400', async () => {
    const nine = ['keymgmt:list', 'keymgmt:search', 'keymgmt:gen', 'keymgmt:del', 'keymgmt:upd', 'keymgmt:imp', 'keymgmt:derive', 'keymgmt:get', 'logger:get'];
    const { fwv } = await rawClient.system.version();
    const debugBuild = fwv.includes('-DEBUG');
    const outcomes: Record<string, string> = {};
    for (const [name, scope] of [
      ['storage:disk2', 'storage:disk2'],
      ['nine values', nine],
    ] as const) {
      const result = await rawLogin(scope, 300).then(
        (token) => ({ token }),
        (error: unknown) => ({ error }),
      );
      if ('token' in result) {
        outcomes[name] = 'issued a token';
        expect(debugBuild && name === 'storage:disk2', `${name} issued a token on ${fwv}`).toBe(true);
        expect(claimsOf(result.token)['scope']).toBe('storage:disk2');
        continue;
      }
      const error = result.error;
      outcomes[name] = error instanceof Error ? `${error.name} ${(error as HemBadRequestError).status}` : String(error);
      expect(debugBuild && name === 'storage:disk2', `${name} refused on a DEBUG build`).toBe(false);
      expect(error, name).toBeInstanceOf(HemBadRequestError);
      expect((error as HemBadRequestError).status, name).toBe(400);
    }
    log('raw logins outside the grammar', { fwv, branch: debugBuild ? 'DEBUG build (D-32)' : 'release or simulator build', ...outcomes });
    // The client refuses both before any request.
    expect(() => deviceClient().auth.login('storage:disk2')).toThrow(HemValidationError);
    expect(() => deviceClient().auth.login(nine)).toThrow(HemValidationError);
  }, 60_000);

  // verifies: REQ-AUTH-006
  it('caps the lifetime at 12 hours: a raw login for 86 400 s is issued at most 43 200 s; the client refuses the option', async () => {
    const token = await rawLogin('keymgmt:list', 86_400);
    const claims = claimsOf(token);
    const issued = (claims['exp'] as number) - (claims['iat'] as number);
    log('raw login for 86400 s', { issuedFor: issued });
    expect(issued).toBeLessThanOrEqual(43_200);
    expect(issued).toBeGreaterThan(43_200 - 120);
    expect(() => deviceClient({ tokenLifetimeSeconds: 86_400 })).toThrow(HemValidationError);
  }, 60_000);
});
