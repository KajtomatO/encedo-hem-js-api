// The default pairing relay against canned broker responses (M3).
import { describe, expect, it } from 'vitest';
import { EncedoPairingRelay, HemRelayError } from '../../src/index.js';
import { FakeFetch } from '../support/fake-fetch.js';

const EPK = 'AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=';
const EID = 'AgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgI=';
const relayWith = (cloud: FakeFetch, url?: string): EncedoPairingRelay => new EncedoPairingRelay({ fetch: cloud.fetch, url });

describe('EncedoPairingRelay', () => {
  // verifies: REQ-AUTH-026
  it('getKey: POST /session with {eid} — the device-bound form — returns epk', async () => {
    const cloud = new FakeFetch().on('POST', '/notify/session', { body: { epk: EPK, exp: 1800000000, paired: 0 } });
    expect(await relayWith(cloud).getKey(EID)).toBe(EPK);
    expect(cloud.last.url.href).toBe('https://api.encedo.com/notify/session');
    expect(cloud.last.method).toBe('POST');
    expect(cloud.last.json()).toEqual({ eid: EID });
  });

  // verifies: REQ-AUTH-026
  it('register: POST /register/init with {epk, eid, request} returns rid and link', async () => {
    const cloud = new FakeFetch().on('POST', '/notify/register/init', { body: { rid: 'rid-1', link: 'https://api.encedo.com/notify/register/challenge/rid-1' } });
    expect(await relayWith(cloud).register({ epk: EPK, eid: EID, request: 'r.e.q' })).toEqual({ rid: 'rid-1', link: 'https://api.encedo.com/notify/register/challenge/rid-1' });
    expect(cloud.last.url.href).toBe('https://api.encedo.com/notify/register/init');
    expect(cloud.last.json()).toEqual({ epk: EPK, eid: EID, request: 'r.e.q' });
  });

  // verifies: REQ-AUTH-026
  it('check: GET /register/check/<rid> maps 202 to pending and 200 {pid, reply} to completed', async () => {
    const cloud = new FakeFetch().on('GET', '/notify/register/check/rid-1', { status: 202 }, { status: 200, body: { pid: 'cGlk', reply: 'r.e.p' } });
    const relay = relayWith(cloud);
    expect(await relay.check('rid-1')).toEqual({ status: 'pending' });
    expect(await relay.check('rid-1')).toEqual({ status: 'completed', pid: 'cGlk', reply: 'r.e.p' });
    expect(cloud.requests.every((r) => r.url.href === 'https://api.encedo.com/notify/register/check/rid-1')).toBe(true);
  });

  // verifies: REQ-AUTH-026
  it('finalise: POST /register/finalise/<rid> with {kid, code} passed through unchanged', async () => {
    const cloud = new FakeFetch().on('POST', '/notify/register/finalise/rid-1', { status: 200 });
    await expect(relayWith(cloud).finalise('rid-1', { kid: '00112233445566778899aabbccddeeff', code: 'Y29kZQ==' })).resolves.toBeUndefined();
    expect(cloud.last.url.href).toBe('https://api.encedo.com/notify/register/finalise/rid-1');
    expect(cloud.last.json()).toEqual({ kid: '00112233445566778899aabbccddeeff', code: 'Y29kZQ==' });
  });

  // verifies: REQ-AUTH-026
  it.each([
    ['POST', '/notify/session', (r: EncedoPairingRelay) => r.getKey(EID), 500],
    ['POST', '/notify/register/init', (r: EncedoPairingRelay) => r.register({ epk: EPK, eid: EID, request: 'q' }), 401],
    ['GET', '/notify/register/check/x', (r: EncedoPairingRelay) => r.check('x'), 404],
    ['POST', '/notify/register/finalise/x', (r: EncedoPairingRelay) => r.finalise('x', { kid: 'k', code: 'c' }), 400],
  ] as const)('raises HemRelayError carrying status and body for %s %s answering %i', async (method, path, run, status) => {
    const cloud = new FakeFetch().on(method, path, { status, body: { error: 'nope' } });
    const error = await run(relayWith(cloud)).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HemRelayError);
    expect((error as HemRelayError).status).toBe(status);
    expect((error as HemRelayError).body).toEqual({ error: 'nope' });
  });

  // verifies: REQ-AUTH-026
  it('raises HemRelayError when a reply lacks its string field', async () => {
    const cloud = new FakeFetch().on('POST', '/notify/register/init', { body: { rid: 'rid-1' } });
    await expect(relayWith(cloud).register({ epk: EPK, eid: EID, request: 'q' })).rejects.toThrow(HemRelayError);
  });

  // verifies: REQ-AUTH-026
  it('uses the configured base URL', async () => {
    const cloud = new FakeFetch().on('POST', '/broker/session', { body: { epk: EPK } });
    await relayWith(cloud, 'https://relay.example/broker/').getKey(EID);
    expect(cloud.last.url.href).toBe('https://relay.example/broker/session');
  });
});
