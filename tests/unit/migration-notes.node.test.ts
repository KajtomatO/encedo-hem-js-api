// The migration notes 0.2.1 → 1.0.0 name every removed or changed entry of
// the 0.2.1 surface (REQ-API-016), and the 0.2.1 snapshot itself stays as
// tagged (REQ-API-015).
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { distSurface } from '../support/dist-surface.js';
import { brokenKeys, parseSurface, unlistedChanges } from '../support/surface.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const dist = join(root, 'dist');
const read = (path: string): string => readFileSync(join(root, path), 'utf8');
const notes = read('docs/MIGRATION-1.0.md');
const v021Text = read('tests/surface/public-api-0.2.1.txt');
const v021 = parseSurface(v021Text);

/**
 * SHA-256 of `git show v0.2.1:tests/surface/public-api.txt` (tag commit
 * 6fb07dcf), checked when the file was committed (STEP-M4A-010).
 */
const V021_SHA256 = '06c0e9dd1f6c42b39768048d1a0cabebed89de89f973ab75449bc0dc384acd6f';

describe('0.2.1 surface snapshot', () => {
  // verifies: REQ-API-015
  it('is the snapshot of tag v0.2.1, unedited', () => {
    expect(createHash('sha256').update(v021Text).digest('hex')).toBe(V021_SHA256);
    expect(v021.size).toBe(446);
    expect(v021.get('HEM_API_VERSION')).toBe('export declare const HEM_API_VERSION="1.2.2"');
  });
});

describe('docs/MIGRATION-1.0.md', () => {
  // verifies: REQ-API-016
  it('names every entry of the 0.2.1 surface that the build removes or changes', () => {
    expect(existsSync(join(dist, 'index.d.ts')), 'run `npm run build` first').toBe(true);
    const current = distSurface(dist);
    expect(unlistedChanges(v021, current, notes), 'REQ-API-016: add these entries to docs/MIGRATION-1.0.md').toEqual([]);
    // The two surface changes of the contract baseline are among them.
    expect(brokenKeys(v021, current)).toEqual(expect.arrayContaining(['DeviceConfig.devid', 'HEM_API_VERSION']));
  });

  // verifies: REQ-API-016
  it('lists the changed outcomes the 1.3.1 contract forces, with what a 0.2.1 caller changes', () => {
    for (const cite of ['OAS 339', 'OAS 346', 'OAS 436', 'OAS 437', 'OAS 452-463', 'OAS 478-480', 'OAS 11397-11415', 'OAS 11662-11679', 'OAS 11708-11709', 'OAS 108']) {
      expect(notes, cite).toContain(cite);
    }
    for (const name of ['HemNotFoundError', 'NOT_FOUND', 'HemRemoteLockError', 'verified: false', 'r || s', 'hkdfCtx', 'hkdfSalt', 'MAX_FIRMWARE_BYTES', 'CSR']) {
      expect(notes, name).toContain(name);
    }
    // Every item says what to change.
    const items = notes.split('\n### ').slice(1);
    expect(items.length).toBeGreaterThanOrEqual(12);
    for (const item of items) expect(item, item.split('\n')[0]).toContain('*What to change:*');
  });

  // verifies: REQ-API-016
  it('describes the 1.0.0 build as it is: no done or planned state markers and no workplan steps', () => {
    expect(notes).not.toMatch(/\*\*(done|planned)\b/i);
    expect(notes).not.toMatch(/\b(done|planned) \(STEP-/i);
    expect(notes).not.toMatch(/STEP-M\d/);
  });

  // verifies: REQ-API-016
  it('gives the upgrade path from firmware 1.2.2 and what does not come back', () => {
    const item = notes.slice(notes.indexOf('\n### A device upgraded from 1.2.2'), notes.indexOf('\n## Removed or changed exports'));
    for (const step of ['system.wipe()', 'auth.provision', 'system.recoverTls()', 'system.importTls()', 'OAS 452-463', 'OAS 330', 'OAS 5155-5162', 'OAS 497-501']) {
      expect(item, step).toContain(step);
    }
    expect(item).toMatch(/plain HTTP/);
    expect(item).toMatch(/keys derived by `keys\.derive` under 1\.2\.x/);
    expect(item).toMatch(/ECDH-agreed key mode/);
  });

  // verifies: REQ-API-016
  it('is linked from the README and the CHANGELOG', () => {
    expect(read('README.md')).toContain('docs/MIGRATION-1.0.md');
    expect(read('CHANGELOG.md')).toContain('docs/MIGRATION-1.0.md');
  });
});
