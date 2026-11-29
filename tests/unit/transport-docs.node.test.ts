// The TSDoc of the transport in the emitted declarations: the request ID of
// CallOptions (REQ-NET-014, OAS 111, 194, 331) and the 1.3.1 reasons for the
// Node.js transport and its TLS facts (REQ-NET-013, OAS 45-52, 298-302).
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { docText } from '../support/doc-check.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const flat = (text: string): string => text.replace(/\s+/g, ' ');

function declarations(file: string): string {
  const path = join(root, 'dist/transport', file);
  expect(existsSync(path), 'run `npm run build` first').toBe(true);
  return readFileSync(path, 'utf8');
}

/** The JSDoc of one member of an interface, as one line. */
function memberDoc(text: string, interfaceName: string, member: string): string {
  const body = new RegExp(`export interface ${interfaceName}(?: extends \\w+)? \\{([\\s\\S]*?)\\n\\}`).exec(text)?.[1] ?? '';
  const match = new RegExp(`(/\\*\\*(?:(?!\\*/)[\\s\\S])*\\*/)\\s*(?:readonly )?${member}\\??:`).exec(body);
  return flat(docText(match?.[1] ?? ''));
}

describe('transport documentation', () => {
  // verifies: REQ-NET-014
  it('CallOptions.requestId states the format, the refusal, where it goes, no secret, and the unreadable echo', () => {
    const doc = memberDoc(declarations('transport.d.ts'), 'CallOptions', 'requestId');
    expect(doc).toContain('X-Request-ID');
    expect(doc).toMatch(/1 to 64 characters of `A-Z`, `a-z`, `0-9`, `\.`, `_` and `-`/);
    expect(doc).toContain('HemValidationError');
    expect(doc).toMatch(/repeat after a re-login/);
    expect(doc).toMatch(/not on a login/);
    expect(doc).toMatch(/`ext\/request`, `ext\/token`/);
    expect(doc).toMatch(/never to the cloud relays/);
    expect(doc).toMatch(/travels in clear/);
    expect(doc).toMatch(/never put a secret/);
    expect(doc).toMatch(/does not return the echo/);
    expect(doc).toMatch(/a browser could not read it/);
    expect(doc).toContain('Access-Control-Expose-Headers');
    expect(doc).toContain('Introduced in M4');
  });

  // verifies: REQ-NET-013, REQ-NET-006
  it('createNodeFetch states one connection per request, TLS 1.3 only and the failed-handshake class', () => {
    const text = flat(docText(declarations('node-https.d.ts')));
    expect(text).toMatch(/Each request opens its own connection/);
    expect(text).toMatch(/TLS 1\.3 only/);
    expect(text).toContain('TLS_AES_256_GCM_SHA384');
    expect(text).toMatch(/expired or mismatched certificate — gets no HTTP reply and is reported as `HemUnreachableError`/);
  });
});
