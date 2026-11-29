// An authorization request captured from the virtual HEM (POST /api/auth/ext/request
// with a two-value scope, a ctx and a note, for a pairing made by the simulated
// authenticator; tests/disposable/40-ext-authenticator.test.ts wrote it), opened
// offline: its MAC verifies with X25519(relay key, EID), and the entry sealed for
// the app decrypts to the space-joined set (OAS 1337-1342, 9892-9940). The keys
// in the fixture are test keys of a module that was torn down after the run.
import { describe, expect, it } from 'vitest';
import { base64ToBytes, bytesToBase64 } from '../../src/codec/base64.js';
import { AUTHREQ_FIXTURE as fx } from '../fixtures/ext-auth/authreq-1.3.1-sim.js';
import { SimRefusal, SimulatedAuthenticator, openJwt, openScope, peekJwt, simKeyPairFrom, x25519 } from '../support/sim-authenticator.js';

async function authenticator(): Promise<SimulatedAuthenticator> {
  const identity = await simKeyPairFrom(base64ToBytes(fx.appPrivateKey));
  const sim = await SimulatedAuthenticator.create('EHEMTEST-fixture', { identity, confirm: identity, pid: base64ToBytes(fx.pid) });
  sim.eid = base64ToBytes(fx.eid);
  return sim;
}

describe('an authreq captured from the virtual HEM', () => {
  // verifies: REQ-TEST-013, REQ-AUTH-014, REQ-AUTH-029
  it('verifies with the relay key and decrypts offline to the space-joined scope set, with ctx and note', async () => {
    const relay = await simKeyPairFrom(base64ToBytes(fx.relayPrivateKey));
    expect(bytesToBase64(relay.publicKey)).toBe(fx.epk);
    const claims = await openJwt(fx.authreq, await x25519(relay.privateKey, base64ToBytes(fx.eid)));
    expect(Object.keys(claims).sort()).toEqual(['aud', 'ctx', 'exp', 'iat', 'iss', 'jti', 'note', 'scope']);
    expect(claims).toMatchObject({ iss: fx.eid, aud: fx.epk, ctx: fx.ctx, note: fx.note });
    expect(Number(claims['exp']) - Number(claims['iat'])).toBe(3600);

    const sim = await authenticator();
    sim.adoptRelayKey(relay);
    const opened = await sim.openRequest(fx.authreq, fx.epk);
    expect(opened.scope).toBe('keymgmt:list keymgmt:gen');
    expect(opened.scope).toBe(fx.scope);
    // The reply the app would send echoes the ctx and seals the same scope.
    const reply = peekJwt(await sim.authreply(opened)).claims;
    expect(reply).toMatchObject({ iss: bytesToBase64(sim.identity.publicKey), jti: claims['jti'], pid: fx.pid, ctx: fx.ctx });
    expect(await openScope(String(reply['scope']), opened.jti, await x25519(sim.identity.privateKey, base64ToBytes(fx.eid)))).toBe(fx.scope);
  });

  // verifies: REQ-TEST-013
  it('refuses the capture with another relay key, another app key or a changed entry', async () => {
    const relay = await simKeyPairFrom(base64ToBytes(fx.relayPrivateKey));
    const wrongRelay = await simKeyPairFrom(new Uint8Array(32).fill(3));
    await expect(openJwt(fx.authreq, await x25519(wrongRelay.privateKey, base64ToBytes(fx.eid)))).rejects.toThrow(SimRefusal);
    const claims = await openJwt(fx.authreq, await x25519(relay.privateKey, base64ToBytes(fx.eid)));
    const entry = (claims['scope'] as Record<string, string>)[fx.pid] as string;
    const jti = base64ToBytes(String(claims['jti']));
    const other = await simKeyPairFrom(new Uint8Array(32).fill(4));
    await expect(openScope(entry, jti, await x25519(other.privateKey, base64ToBytes(fx.eid)))).rejects.toThrow(SimRefusal);
    const appEcdh = await x25519((await simKeyPairFrom(base64ToBytes(fx.appPrivateKey))).privateKey, base64ToBytes(fx.eid));
    const changed = `${entry.slice(0, 5)}${entry[5] === 'A' ? 'B' : 'A'}${entry.slice(6)}`;
    await expect(openScope(changed, jti, appEcdh)).rejects.toThrow(SimRefusal);
    expect(await openScope(entry, jti, appEcdh)).toBe(fx.scope);
  });
});
