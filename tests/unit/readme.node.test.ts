// The README carries the sections integrators need before first use.
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const readme = readFileSync(join(root, 'README.md'), 'utf8');

/** The text of the section under a `## ` heading. */
function section(heading: string): string {
  const start = readme.indexOf(`\n## ${heading}\n`);
  expect(start, `README section "${heading}"`).toBeGreaterThanOrEqual(0);
  const end = readme.indexOf('\n## ', start + 1);
  return readme.slice(start, end === -1 ? undefined : end);
}

describe('README', () => {
  // verifies: REQ-BUILD-004
  it('states the Node.js and the browser requirement', () => {
    const text = section('Requirements');
    expect(text).toMatch(/Node\.js 24 or later/);
    expect(text).toMatch(/X25519/);
    expect(text).toMatch(/Web Crypto/);
  });

  // verifies: REQ-API-010
  it('explains how to compare the exported API version with the firmware version, the 1.3.x-only support and the upgrade wipe', () => {
    const text = section('Checking compatibility with the device firmware');
    expect(text).toContain('HEM_API_VERSION');
    expect(text).toContain("'1.3.1'");
    expect(text).toContain('system.version()');
    expect(text).toContain('fwv');
    expect(text).toMatch(/1\.x of this package supports firmware 1\.3\.x\s+only/);
    expect(text).toMatch(/firmware 1\.2\.2 use 0\.2\.1/);
    expect(text).toMatch(/wiped and initialised again/);
    expect(text).toContain('OAS 452-463');
  });

  // verifies: REQ-API-021, REQ-API-010
  it('says HEM_API_VERSION is the contract version, not the package version, and shows the import that reads the package version', () => {
    const text = section('Checking compatibility with the device firmware');
    expect(text).toMatch(/`HEM_API_VERSION` is the version of the device API contract\s+\(`ref\/api\/hem-api-1\.3\.1\.yaml`, `info\.version`\), not of this package/);
    expect(text).toContain("import pkg from '@kajtomato/encedo-hem-sdk/package.json' with { type: 'json' };");
    expect(text).toContain('pkg.version');
  });

  // verifies: REQ-API-021
  it('says the same in the TSDoc of HEM_API_VERSION', () => {
    const source = readFileSync(join(root, 'src', 'index.ts'), 'utf8');
    const doc = source.slice(source.lastIndexOf('/**', source.indexOf('export const HEM_API_VERSION')), source.indexOf('export const HEM_API_VERSION'));
    expect(doc.replace(/\n \* ?/g, ' ')).toMatch(/version of the device API contract \(`ref\/api\/hem-api-1\.3\.1\.yaml`, `info\.version`\), not of this package/);
    expect(doc).toContain("import pkg from '@kajtomato/encedo-hem-sdk/package.json' with { type: 'json' }");
    expect(doc).not.toContain('@internal');
  });

  // verifies: REQ-API-015, REQ-API-016
  it('states the 1.x promise and links the migration notes', () => {
    const text = section('Checking compatibility with the device firmware');
    expect(text).toMatch(/Within 1\.x the public\s+surface only grows/);
    expect(text).toContain('docs/MIGRATION-1.0.md');
    expect(text).toMatch(/0\.2\.1, the last release for\s+that firmware/);
  });

  // verifies: REQ-NET-011
  it('documents browser use: 412, where the allow-list is set and read, the 1.3.1 match rules, the error class, and whose job it is', () => {
    const text = section('Using the library in a browser');
    expect(text).toContain('412');
    expect(text).toContain('HemOriginRejectedError');
    expect(text).toMatch(/provisioning/);
    expect(text).toMatch(/configuration write/);
    expect(text).toContain('hem.system.config()');
    expect(text).toContain('`*`');
    expect(text).toContain('`*.example.com`');
    expect(text).toMatch(/exactly one extra label/);
    expect(text).toMatch(/case-insensitively/);
    expect(text).toMatch(/scheme is ignored/);
    expect(text).toMatch(/only when the entry carries that port/);
    expect(text).toContain('`null` origin');
    expect(text).toMatch(/127 characters/);
    expect(text).toMatch(/exact host\[:port\]/);
    expect(text).toContain('OAS 173-182');
    expect(text).toMatch(/your\s+responsibility/);
  });

  // verifies: REQ-NET-011, REQ-NET-009, REQ-NET-014
  it('documents what a browser sees for a 412, the allowed headers, private network access, credentials and the idle close', () => {
    const text = section('Using the library in a browser');
    // A non-browser caller gets the class, a browser a transport failure.
    expect(text).toMatch(/In a browser it does not/);
    expect(text).toContain('HemUnreachableError');
    expect(text).toContain('OAS 180-183');
    for (const header of ['`Content-Type`', '`Authorization`', '`X-Request-ID`', '`Content-Disposition`']) expect(text).toContain(header);
    expect(text).not.toContain('Cache-Control');
    expect(text).toContain('Access-Control-Expose-Headers');
    expect(text).toMatch(/Private Network Access/);
    expect(text).toMatch(/an EPA does\s+not/);
    expect(text).toMatch(/local network access/);
    expect(text).toMatch(/No credentials/);
    expect(text).toMatch(/within 2 s/);
    expect(text).toContain('OAS 52, 424');
  });

  // verifies: REQ-NET-014
  it('documents the request ID: format, refusal, where it goes, and that it carries no secret', () => {
    const text = section('Quick start');
    expect(text).toContain('{ signal, timeoutMs, requestId }');
    expect(text).toContain('X-Request-ID');
    expect(text).toMatch(/1 to 64 characters/);
    expect(text).toContain('HemValidationError');
    expect(text).toMatch(/not sent on logins or to the cloud relays/);
    expect(text).toMatch(/must carry no secret/);
  });

  // verifies: REQ-NET-012
  it('documents custom TLS trust: a CA method and an IP-address method through createNodeFetch, no browser override, no TLS option, no expiry recovery', () => {
    const text = section("Trusting the device's TLS certificate");
    expect(text).toMatch(/createNodeFetch\(\{ ca:/);
    expect(text).toMatch(/createNodeFetch\(\{ servername: 'my\.ence\.do'/);
    expect(text).not.toMatch(/undici/);
    expect(text).toContain('https://192.168.7.1');
    expect(text).toMatch(/Browsers offer no such override/);
    expect(text).toMatch(/no TLS option/);
    expect(text).toMatch(/does \*\*not\*\* recover automatically from an expired/);
  });

  // verifies: REQ-NET-013, REQ-NET-006, REQ-NET-012
  it('gives the 1.3.1 reasons for the Node.js transport, the TLS 1.3 facts and the failed-handshake class', () => {
    const text = section("Trusting the device's TLS certificate");
    expect(text).toMatch(/one connection per\s+request/);
    expect(text).toContain('OAS 51');
    expect(text).toMatch(/3 HTTPS workers/);
    expect(text).toMatch(/TLS 1\.3 only/);
    expect(text).toContain('TLS_CHACHA20_POLY1305_SHA256');
    expect(text).toContain('CERT_HAS_EXPIRED');
    expect(text).not.toMatch(/answers\s+with 411/);
  });

  // verifies: REQ-API-017, REQ-API-010
  it('states the 1.0.0 status: firmware 1.3.x only, every operation bound, the migration notes, no pending step', () => {
    const status = readme.slice(0, readme.indexOf('\n## Requirements\n')).replace(/\n> /g, ' ');
    expect(status).toMatch(/firmware 1\.3\.1/);
    expect(status).toMatch(/supports firmware 1\.3\.x\s+only/);
    expect(status).toContain('docs/MIGRATION-1.0.md');
    expect(status).toContain('docs/COVERAGE.md');
    expect(status).toMatch(/73 to the public call/);
    expect(status).toMatch(/21 DIAG-only/);
    expect(status).not.toMatch(/step that binds|pending|STEP-/);
  });

  // verifies: REQ-API-002
  it('lists every error class with its status and gives the 1.3.1 meaning of 404, 406, 409 and 503', () => {
    const text = readme.slice(readme.indexOf('\n### Errors\n'), readme.indexOf('\n### Hardware builds'));
    for (const [name, status] of [
      ['HemBadRequestError', '400'], ['HemUnauthenticatedError', '401'], ['HemForbiddenError', '403'], ['HemNotFoundError', '404'],
      ['HemOperationFailedError', '406'], ['HemDeviceStateError', '409'], ['HemOriginRejectedError', '412'], ['HemPayloadTooLargeError', '413'],
      ['HemTlsRequiredError', '418'], ['HemRemoteLockError', '503'], ['HemDeviceError', '500'],
    ] as const) expect(text, name).toContain(`\`${name}\` (${status}`);
    for (const name of ['HemTimeoutError', 'HemUnreachableError', 'HemAbortError', 'HemValidationError', 'HemProtocolError', 'HemUnsupportedError', 'HemDefragRefusedError']) {
      expect(text, name).toContain(`\`${name}\``);
    }
    expect(text).toContain('OAS 334-358');
    expect(text).toMatch(/\*\*404\*\* is a path \*or an object\*/);
    expect(text).toMatch(/\*\*406\*\* means only that the operation failed/);
    expect(text).toMatch(/\*\*409\*\* is every state conflict/);
    expect(text).toContain('OAS 157-166');
    expect(text).toMatch(/\*\*503\*\* is a device soft-bricked/);
    expect(text).not.toMatch(/still catches them/);
    expect(text).toMatch(/no longer matches it/);
    expect(text).toMatch(/no longer catches a 503/);
    expect(text).toContain('OAS 357, 1927-1932');
    expect(text).toContain('OAS 4631-4637');
  });

  // verifies: REQ-API-011
  it('explains the PPA and EPA builds and the error of a mass-storage-only operation on an EPA', () => {
    const text = readme.slice(readme.indexOf('\n### Hardware builds: PPA and EPA\n'), readme.indexOf('\n## Daily usage'));
    expect(text).toContain('OAS 26-35');
    expect(text).toContain('OAS 592-606');
    expect(text).toContain('192.168.<100 + slot>.1');
    expect(text).toContain('HemUnsupportedError');
    expect(text).toMatch(/404/);
    expect(text).toMatch(/upload with 400/);
    expect(text).toMatch(/names both causes/);
    expect(text).toMatch(/Attestation and the switch to USB\s+mode exist on both builds/);
    expect(text).toContain('hwv');
  });

  // verifies: REQ-KEY-007
  it('explains the append-only key storage and the two reclaim calls', () => {
    const text = section('The full specification: administration, provisioning, upgrades, storage, pairing');
    const reclaim = text.slice(text.indexOf('**Key-storage reclaim**'), text.indexOf('**Upgrades**'));
    expect(reclaim).toMatch(/append-only store/);
    expect(reclaim).toContain('OAS 524-529');
    for (const name of ['defragCheck', 'defragStart', 'HemDefragRefusedError', 'HemRemoteLockError', 'started: false', 'started: true']) expect(reclaim, name).toContain(name);
    expect(reclaim).toMatch(/restarts the device/);
  });

  // verifies: REQ-NET-012, REQ-NET-011
  it('notes that a device upgraded from 1.2.2 has no HTTPS until wiped and initialised again, and what HSTS means for the plain-HTTP wipe', () => {
    const tls = section("Trusting the device's TLS certificate");
    expect(tls).toMatch(/no HTTPS until it is wiped and\s+initialised again/);
    expect(tls).toContain('OAS 452-463');
    expect(tls).toMatch(/HSTS is off by factory default\s+\(OAS 330\)/);
    expect(tls).toMatch(/plain-HTTP wipe from a browser page then fails/);
    expect(tls).toContain('docs/MIGRATION-1.0.md');
    const browser = section('Using the library in a browser');
    expect(browser).toMatch(/\*\*HSTS\*\* is off by factory default \(OAS 330\)/);
  });

  // verifies: REQ-TEST-016
  it('names the live suites, the local virtual-HEM run and the difference log in the test section', () => {
    const text = section('Development');
    for (const name of ['npm run live:local', 'npm run test:integration', 'npm run test:disposable', 'npm run test:attended', 'tests/integration/', 'tests/disposable/', 'tests/attended/', 'scripts/hem-playground.pin', 'https://test.localhost:18443']) {
      expect(text, name).toContain(name);
    }
    expect(text).toContain('docs/FW-1.3.1-DIFFERENCES.md');
    expect(text).toMatch(/\*\.playground\.ence\.do/);
  });

  it('references no file outside this repository', () => {
    expect(readme).not.toMatch(/\]\((?!https?:\/\/|#)[^)]*\.\.\//);
    expect(readme).not.toMatch(/\/home\/|[A-Z]:\\|~\//);
    for (const url of readme.match(/https:\/\/github\.com\/[^\s)]+/g) ?? []) {
      expect(url, 'other repositories are cited only as a whole').toMatch(/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/?[.,]?$/);
    }
  });
});
