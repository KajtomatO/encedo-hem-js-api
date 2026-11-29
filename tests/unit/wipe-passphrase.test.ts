// Wipe and user passphrase change (M3): the two credential-affecting uses of
// the configuration write, each a call of its own.
import { describe, expect, it } from 'vitest';
import { contextOf } from '../../src/client.js';
import { HemBadRequestError, HemOperationFailedError, HemProtocolError, HemUnauthenticatedError, HemUnsupportedError, HemValidationError, WIPE_MODES } from '../../src/index.js';
import { loggedInClient, loginDevice, loginScopes, operationRequests } from '../support/device.js';
import { FakeFetch } from '../support/fake-fetch.js';
import { claimsOf } from '../support/login.js';
import { loginVector as v, passphraseChangeVector as pc } from '../support/vectors.js';

const CONFIG = {
  iat: 1, uts: 2, eid: pc.eid, eid_sign: 'Ag==', user: 'u', email: 'e', hostname: 'h', dnsd: true, trusted_ts: true,
  trusted_backend: false, allow_keysearch: true, policy: [], origin: '*', ctx: 0, ip: '192.168.7.1/24', http_option_hsts: false, http_option_dosprot_mode: 0, spk: pc.spk, nonce: pc.nonce,
};
const KEYS = { offset: 0, deleted: 0, total: 0, listed: 0, list: [] };

describe('system.wipe', () => {
  // verifies: REQ-SYS-016, REQ-API-012, REQ-AUTH-005
  it('posts exactly {wipeout: true} with scope system:config and resolves acknowledged on a 200', async () => {
    const fake = loginDevice().on('POST', '/api/system/config', { status: 200 });
    expect(await loggedInClient(fake).system.wipe()).toEqual({ acknowledged: true });
    expect(loginScopes(fake)).toEqual(['system:config']);
    const [request] = operationRequests(fake);
    expect(request?.method).toBe('POST');
    expect(request?.url.href).toBe('https://my.ence.do/api/system/config');
    expect(request?.json()).toEqual({ wipeout: true });
  });

  // verifies: REQ-SYS-016, REQ-API-013
  it('resolves with acknowledged: false when the connection drops after the request', async () => {
    const fake = loginDevice().on('POST', '/api/system/config', new Error('socket hang up'));
    expect(await loggedInClient(fake).system.wipe()).toEqual({ acknowledged: false });
  });

  // verifies: REQ-SYS-016, REQ-AUTH-011
  it('logs the session out afterwards: no token is cached and the credential is gone', async () => {
    const fake = loginDevice().on('POST', '/api/system/config', { status: 200 }).always('GET', '/api/keymgmt/list', { body: KEYS });
    const client = loggedInClient(fake);
    await client.keys.list();
    await client.system.wipe();
    expect(contextOf(client).tokens.has('system:config')).toBe(false);
    expect(contextOf(client).tokens.has('keymgmt:list')).toBe(false);
    await expect(client.keys.list()).rejects.toThrow(HemUnauthenticatedError);
    expect(loginScopes(fake)).toEqual(['keymgmt:list', 'system:config']);
  });

  // verifies: REQ-SYS-016
  it('maps a 400 (wipe refused, OAS 2327) to HemBadRequestError and keeps the session', async () => {
    const fake = loginDevice().on('POST', '/api/system/config', { status: 400 });
    const client = loggedInClient(fake);
    await expect(client.system.wipe()).rejects.toThrow(HemBadRequestError);
    expect(contextOf(client).tokens.has('system:config')).toBe(true);
  });

  // verifies: REQ-SYS-016, REQ-NET-003
  it('works on an http: client — a device upgraded from 1.2.2 serves plain HTTP only (OAS 452-463)', async () => {
    const fake = loginDevice().on('POST', '/api/system/config', { status: 200 });
    expect(await loggedInClient(fake, { url: 'http://192.168.7.1' }).system.wipe({ mode: 'factory' })).toEqual({ acknowledged: true });
    expect(fake.requests.every((r) => r.url.protocol === 'http:')).toBe(true);
  });

  // verifies: REQ-SYS-035, REQ-API-012
  it('sends {wipeout: true} without a form or with classic, and {wipeout: "factory"} only with the factory form', async () => {
    const fake = loginDevice().always('POST', '/api/system/config', { status: 200 });
    await loggedInClient(fake).system.wipe();
    await loggedInClient(fake).system.wipe({});
    await loggedInClient(fake).system.wipe({ mode: undefined });
    await loggedInClient(fake).system.wipe({ mode: 'classic' });
    await loggedInClient(fake).system.wipe({ mode: 'factory', timeoutMs: 5_000 });
    expect(fake.requestsTo('POST', '/api/system/config').map((r) => r.json())).toEqual([{ wipeout: true }, { wipeout: true }, { wipeout: true }, { wipeout: true }, { wipeout: 'factory' }]);
    expect(WIPE_MODES).toEqual(['classic', 'factory']);
  });

  // verifies: REQ-SYS-035, REQ-API-005
  it.each(['Factory', 'FACTORY', 'full', '', true, 1, null])('refuses the form %j with HemValidationError and sends nothing', async (mode) => {
    const fake = loginDevice().always('POST', '/api/system/config', { status: 200 });
    const error = await loggedInClient(fake).system.wipe({ mode } as never).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe('mode');
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-SYS-035, REQ-API-013, REQ-AUTH-011
  it('the factory wipe resolves on a dropped connection and logs the session out like the classic one', async () => {
    const fake = loginDevice().on('POST', '/api/system/config', new Error('socket hang up')).always('GET', '/api/keymgmt/list', { body: KEYS });
    const client = loggedInClient(fake);
    expect(await client.system.wipe({ mode: 'factory' })).toEqual({ acknowledged: false });
    expect(contextOf(client).tokens.has('system:config')).toBe(false);
    await expect(client.keys.list()).rejects.toThrow(HemUnauthenticatedError);
  });
});

describe('auth.changePassphrase', () => {
  const device = (): FakeFetch =>
    loginDevice().always('GET', '/api/system/config', { body: CONFIG }).on('POST', '/api/system/config', { body: { updated: true } });

  // verifies: REQ-SYS-013, REQ-AUTH-003
  it('reads the configuration, then posts userkey, userkey_hmac and userkey_nonce together — the recorded user-role vector', async () => {
    const fake = device();
    await expect(loggedInClient(fake).auth.changePassphrase(pc.passphrase)).resolves.toBeUndefined();
    expect(operationRequests(fake).map((r) => `${r.method} ${r.path}`)).toEqual(['GET /api/system/config', 'POST /api/system/config']);
    expect(loginScopes(fake)).toEqual(['system:config']);
    expect(operationRequests(fake)[1]?.json()).toEqual({ userkey: pc.userkey, userkey_hmac: pc.userkeyHmacUser, userkey_nonce: pc.nonce });
  });

  // verifies: REQ-SYS-013, REQ-AUTH-011
  it('makes the new key the credential and empties the token cache: the next login signs with the new key', async () => {
    const fake = device().always('GET', '/api/keymgmt/list', { body: KEYS });
    const client = loggedInClient(fake);
    await client.auth.changePassphrase(pc.passphrase);
    expect(contextOf(client).tokens.has('system:config')).toBe(false);
    await client.keys.list();
    const proofs = fake.requestsTo('POST', '/api/auth/token').map((r) => claimsOf((r.json() as { auth: string }).auth)['iss']);
    expect(proofs).toEqual([v.iss, pc.userkey]);
  });

  // verifies: REQ-SYS-013
  it('maps a 406 (configuration not written) to HemOperationFailedError and keeps the old credential', async () => {
    const fake = loginDevice().always('GET', '/api/system/config', { body: CONFIG }).on('POST', '/api/system/config', { status: 406 }).always('GET', '/api/keymgmt/list', { body: KEYS });
    const client = loggedInClient(fake);
    await expect(client.auth.changePassphrase(pc.passphrase)).rejects.toThrow(HemOperationFailedError);
    await client.keys.list();
    const proofs = fake.requestsTo('POST', '/api/auth/token').map((r) => claimsOf((r.json() as { auth: string }).auth)['iss']);
    expect(proofs.every((iss) => iss === v.iss)).toBe(true);
  });

  // verifies: REQ-SYS-013, REQ-API-005
  it.each(['', 7, undefined])('refuses newPassphrase %j with zero fetch calls', async (passphrase) => {
    const fake = device();
    const error = await loggedInClient(fake).auth.changePassphrase(passphrase as never).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemValidationError);
    expect((error as HemValidationError).parameter).toBe('newPassphrase');
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-SYS-013
  it('never sends the three fields individually, and never through updateConfig', async () => {
    const fake = device();
    const client = loggedInClient(fake);
    for (const field of ['userkey', 'userkey_hmac', 'userkey_nonce']) {
      await expect(client.system.updateConfig({ [field]: 'AQ==' } as never)).rejects.toThrow(HemValidationError);
    }
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-SYS-013
  it('fails on a mobile-mode client before any request', async () => {
    const fake = new FakeFetch();
    await expect(loggedInClient(fake, { passphrase: undefined, mobileApproval: true }).auth.changePassphrase('x')).rejects.toThrow(HemUnsupportedError);
    expect(fake.requests).toHaveLength(0);
  });

  // verifies: REQ-SYS-013, REQ-API-006
  it('raises HemProtocolError when the configuration lacks the session key or the nonce', async () => {
    const { spk: _spk, ...withoutSpk } = CONFIG;
    const fake = loginDevice().always('GET', '/api/system/config', { body: withoutSpk });
    await expect(loggedInClient(fake).auth.changePassphrase(pc.passphrase)).rejects.toThrow(HemProtocolError);
  });
});
