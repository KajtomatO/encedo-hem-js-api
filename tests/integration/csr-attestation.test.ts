// Live: the CSR of the configuration write and the attestation material on
// firmware 1.3.1 — the CSR comes back as DER, the attestation `genuine` has its
// three segments with a 64-byte raw r || s signature that verifies with the
// public key of the returned certificate, and attestation takes any valid token.
// On the local virtual HEM the certificate is the attestation pair that
// scripts/playground.sh generates (docs/FW-1.3.1-DIFFERENCES.md D-12); its CSR
// reply has no `genuine` (D-24, recorded). Findings go to the run log (prefix
// `[att]`). Nothing here changes the module.
import { X509Certificate, createHash, verify } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import type { FetchFunction } from '../../src/transport/transport.js';
import { describeDevice, deviceClient, deviceTransport } from '../support/integration-env.js';
import { onSimulator } from '../support/simulator.js';

function log(label: string, value: unknown): void {
  process.stderr.write(`[att] ${label}: ${JSON.stringify(value)}\n`);
}

const fromB64 = (text: string): Uint8Array => Uint8Array.from(Buffer.from(text, 'base64'));

/** Length of a DER element whose first byte is at 0 (definite form). */
function derLength(der: Uint8Array): number {
  const first = der[1] ?? 0;
  if (first < 0x80) return 2 + first;
  const count = first & 0x7f;
  let length = 0;
  for (let i = 0; i < count; i++) length = length * 256 + (der[2 + i] ?? 0);
  return 2 + count + length;
}

/** A transport that records the bearer token of each request path. */
function bearers(inner: FetchFunction): { fetch: FetchFunction; seen: { method: string; path: string; bearer: string | undefined }[] } {
  const seen: { method: string; path: string; bearer: string | undefined }[] = [];
  const fetch: FetchFunction = (input, init) => {
    const headers = new Headers(init.headers);
    seen.push({ method: init.method ?? 'GET', path: new URL(input).pathname, bearer: headers.get('authorization') ?? undefined });
    return inner(input, init);
  };
  return { fetch, seen };
}

describeDevice('CSR and attestation material on firmware 1.3.x', () => {
  // verifies: REQ-SYS-015, REQ-API-004
  it('generates a CSR for the stored TLS key as DER bytes; whether genuine comes with it is recorded (D-24)', async () => {
    const result = await deviceClient().system.generateCsr();
    log('CSR', { bytes: result.csr.length, firstByte: result.csr[0], derLength: derLength(result.csr), genuine: result.genuine === undefined ? 'absent' : `${result.genuine.length} characters, ${result.genuine.split('.').length} segments` });
    // DER: one ASN.1 SEQUENCE spanning the whole value (OAS 10693-10696).
    expect(result.csr[0]).toBe(0x30);
    expect(derLength(result.csr)).toBe(result.csr.length);
    if (result.genuine !== undefined) expect(result.genuine.split('.')).toHaveLength(3);
  });

  // verifies: REQ-SYS-018, REQ-API-004
  it('returns attestation material whose genuine has three segments and a 64-byte raw r || s signature that verifies with the key of crt', async () => {
    const material = await deviceClient().system.attestation();
    const [skid, ts, sig] = material.genuine.split('.') as [string, string, string];
    const tsText = Buffer.from(ts, 'base64').toString('utf8');
    const present = (['crt', 'csr', 'key'] as const).filter((name) => material[name] !== undefined);
    log('attestation', { present, genuineCharacters: material.genuine.length, skidBytes: fromB64(skid).length, ts: tsText, sigBytes: fromB64(sig).length, crtBytes: material.crt?.length ?? null });
    expect(material.genuine.split('.')).toHaveLength(3);
    expect(fromB64(skid)).toHaveLength(20);
    expect(tsText).toMatch(/^\d+$/);
    expect(fromB64(sig)).toHaveLength(64);
    if (material.crt !== undefined) {
      const certificate = new X509Certificate(Buffer.from(material.crt));
      const jwk = certificate.publicKey.export({ format: 'jwk' });
      const point = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x as string, 'base64url'), Buffer.from(jwk.y as string, 'base64url')]);
      const skidMatches = createHash('sha1').update(point).digest().equals(Buffer.from(skid, 'base64'));
      // SIG: raw r || s P-256 over SHA-256 of the decimal TS string (OAS 2614-2619).
      const verified = verify('sha256', Buffer.from(tsText), { key: certificate.publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64'));
      log('attestation crt', { subject: certificate.subject, issuer: certificate.issuer, validTo: certificate.validTo, skidMatches, signatureVerifies: verified });
      expect(skidMatches).toBe(true);
      expect(verified).toBe(true);
      // D-12: on the virtual HEM the certificate is the pair scripts/playground.sh generated for this run.
      const generated = join(process.cwd(), 'tmp/playground/att.crt');
      if ((await onSimulator()) && existsSync(generated)) {
        const same = new X509Certificate(readFileSync(generated)).raw.equals(certificate.raw);
        log('attestation crt is the generated pair (D-12)', same);
        expect(same).toBe(true);
      }
    }
  });

  // verifies: REQ-AUTH-030, REQ-SYS-018
  it('takes any valid token: after a key listing the attestation reuses its token, with no other login', async () => {
    const recorder = bearers(deviceTransport());
    const client = deviceClient({ fetch: recorder.fetch });
    await client.keys.list();
    await client.system.attestation();
    const logins = recorder.seen.filter((r) => r.method === 'POST' && r.path === '/api/auth/token').length;
    const listing = recorder.seen.find((r) => r.path === '/api/keymgmt/list')?.bearer;
    const attestation = recorder.seen.find((r) => r.path === '/api/system/config/attestation')?.bearer;
    log('any token', { proofs: logins, sameBearer: listing !== undefined && listing === attestation });
    expect(attestation).toBeDefined();
    expect(attestation).toBe(listing);
    // One login proof, for the listing; none for the attestation.
    expect(logins).toBe(1);
  });
});
