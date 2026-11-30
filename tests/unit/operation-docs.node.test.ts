// Every public operation's documentation states its token scope and milestone,
// and the comments reach the emitted type declarations.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ALL_OPERATIONS } from '../../src/api/operations.js';
import { type DocumentedMethod, docProblems, docText, documentedMethods, scopeWording } from '../support/doc-check.js';
import { parseSurface } from '../support/surface.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const dist = join(root, 'dist');

function declarationFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? declarationFiles(path) : path.endsWith('.d.ts') ? [path] : [];
  });
}

const methods: DocumentedMethod[] = existsSync(dist)
  ? declarationFiles(dist).flatMap((file) => documentedMethods(readFileSync(file, 'utf8')))
  : [];
const namespaceClass: Record<string, string> = { system: 'SystemApi', keys: 'KeysApi', crypto: 'CryptoApi', auth: 'AuthApi', logger: 'LoggerApi', storage: 'StorageApi' };

/**
 * The milestone each public operation of release 0.2.1 states, read from the
 * declarations built from tag v0.2.1 (2026-11-30). 1.0.0 keeps them.
 */
const MILESTONES_021: Record<string, string> = {
  'AuthApi.approve': 'M1', 'AuthApi.beginApproval': 'M1', 'AuthApi.login': 'M1', 'AuthApi.logout': 'M1',
  'AuthApi.pollApproval': 'M1', 'AuthApi.redeemApproval': 'M1', 'AuthApi.requestApproval': 'M1', 'AuthApi.waitForApproval': 'M1',
  'CryptoApi.decrypt': 'M2', 'CryptoApi.ecdh': 'M2', 'CryptoApi.encrypt': 'M2', 'CryptoApi.hmac': 'M1',
  'CryptoApi.hmacVerify': 'M2', 'CryptoApi.mldsaSign': 'M2', 'CryptoApi.mldsaVerify': 'M2', 'CryptoApi.mlkemDecaps': 'M2',
  'CryptoApi.mlkemEncaps': 'M2', 'CryptoApi.sign': 'M2', 'CryptoApi.unwrap': 'M1', 'CryptoApi.verify': 'M2', 'CryptoApi.wrap': 'M1',
  'KeysApi.create': 'M1', 'KeysApi.delete': 'M1', 'KeysApi.derive': 'M2', 'KeysApi.findByDescription': 'M1', 'KeysApi.get': 'M1',
  'KeysApi.import': 'M2', 'KeysApi.list': 'M1', 'KeysApi.listAll': 'M1', 'KeysApi.search': 'M1', 'KeysApi.update': 'M2',
  'LoggerApi.download': 'M2', 'LoggerApi.key': 'M2', 'LoggerApi.list': 'M2',
  'SystemApi.checkin': 'M1', 'SystemApi.config': 'M2', 'SystemApi.getCheckin': 'M1', 'SystemApi.health': 'M1',
  'SystemApi.postCheckin': 'M1', 'SystemApi.status': 'M1', 'SystemApi.version': 'M1',
};

/** The operations milestone M3 added on the development branch after 0.2.1, before the move to firmware 1.3.1. */
const MILESTONE_M3 = new Set([
  'AuthApi.beginPairing', 'AuthApi.changePassphrase', 'AuthApi.identityProof', 'AuthApi.initChallenge', 'AuthApi.pair',
  'AuthApi.pairingReply', 'AuthApi.pairingRequest', 'AuthApi.provision', 'AuthApi.waitForPairing',
  'StorageApi.lock', 'StorageApi.unlock',
  'SystemApi.activateDashboard', 'SystemApi.attestation', 'SystemApi.checkDashboard', 'SystemApi.checkFirmware',
  'SystemApi.generateCsr', 'SystemApi.importTls', 'SystemApi.installFirmware', 'SystemApi.reboot', 'SystemApi.rebootIntoUsbMode',
  'SystemApi.recoverTls', 'SystemApi.selftest', 'SystemApi.shutdown', 'SystemApi.updateConfig', 'SystemApi.uploadDashboard',
  'SystemApi.uploadFirmware', 'SystemApi.wipe', 'SystemApi.writeAttestationCertificate',
]);

describe('operation documentation in the emitted declarations', () => {
  // verifies: REQ-API-007
  it('covers the public namespaces', () => {
    expect(existsSync(dist), 'run `npm run build` first').toBe(true);
    expect(new Set(methods.map((m) => m.className))).toEqual(new Set(Object.values(namespaceClass)));
    expect(methods.length).toBeGreaterThan(15);
  });

  // verifies: REQ-API-007
  it('states the token scope and the milestone for every public operation', () => {
    const problems = methods.flatMap((m) => docProblems(m.doc).map((problem) => `${m.className}.${m.method}: ${problem}`));
    expect(problems).toEqual([]);
  });

  // verifies: REQ-API-007
  it('states the scope of each bound device operation as its description declares it, and "none" for public ones', () => {
    const checked: string[] = [];
    for (const spec of ALL_OPERATIONS) {
      const [namespace, method] = spec.name.split('.') as [string, string];
      const documented = methods.find((m) => m.className === namespaceClass[namespace] && m.method === method);
      if (!documented) continue; // internal device calls (the login challenge and proof) have no public method
      // A method covering several path variants (storage.unlock) lists each variant's scope after one "Token scope:".
      expect(documented.doc, spec.name).toContain('Token scope: ');
      // verifies: REQ-API-007 — "any valid token" for an any-token operation, every value of a set joined by "and".
      expect(docText(documented.doc), spec.name).toContain(scopeWording(spec.scope));
      // verifies: REQ-API-011 — operations that exist only on mass-storage hardware say so.
      expect(docProblems(documented.doc, { mscOnly: spec.mscOnly === true }), spec.name).toEqual([]);
      checked.push(spec.name);
    }
    expect(checked.length).toBeGreaterThanOrEqual(ALL_OPERATIONS.length - 4);
  });

  // verifies: REQ-API-007
  it('keeps the milestone of every 0.2.1 operation and states M4 for every operation added for firmware 1.3.1', () => {
    const v021 = parseSurface(readFileSync(join(root, 'tests/surface/public-api-0.2.1.txt'), 'utf8'));
    // The table above is the whole 0.2.1 operation list: each of its entries is a method of the 0.2.1 surface.
    for (const name of Object.keys(MILESTONES_021)) expect(v021.has(name), `${name} in the 0.2.1 surface`).toBe(true);
    const methods021 = [...v021].filter(([key, entry]) => /^\w+Api\.\w+$/.test(key) && entry.startsWith(`${key.split('.')[1] as string}(`)).map(([key]) => key);
    expect(methods021.sort()).toEqual(Object.keys(MILESTONES_021).sort());
    const stated = new Map(methods.map((m) => [`${m.className}.${m.method}`, /Introduced in (M\d+)\./.exec(m.doc)?.[1]]));
    for (const [name, milestone] of Object.entries(MILESTONES_021)) expect(stated.get(name), name).toBe(milestone);
    for (const name of MILESTONE_M3) expect(stated.get(name), name).toBe('M3');
    const added = [...stated.keys()].filter((name) => !(name in MILESTONES_021) && !MILESTONE_M3.has(name));
    expect(added.length).toBeGreaterThanOrEqual(17);
    for (const name of added) expect(stated.get(name), `${name}: added for firmware 1.3.1`).toBe('M4');
    // None of the added ones is a 0.2.1 method.
    for (const name of added) expect(v021.has(name), name).toBe(false);
  });
});
