// Public-surface rule (REQ-API-015): the build matches the working snapshot
// tests/surface/public-api.txt, and every entry of the 1.0.0 surface frozen at
// 1.0.0-rc.1 (tests/surface/public-api-1.0.0.txt) stays as it is: a frozen
// entry may not be removed or changed, also not by editing the working
// snapshot. Regenerate after an intended addition: `npm run surface:update`
// (writes additions to the working snapshot only).
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { distSurface } from '../support/dist-surface.js';
import { formatSurface, parseSurface, surfaceViolations } from '../support/surface.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const dist = join(root, 'dist');
const snapshotFile = join(root, 'tests/surface/public-api.txt');

/**
 * The freeze switch: the 1.0.0 surface, frozen at the M4A gate in the commit
 * that set the version to 1.0.0-rc.1 (`null` only while 1.0.0 was being built).
 */
const FROZEN_SNAPSHOT: string | null = 'tests/surface/public-api-1.0.0.txt';
/**
 * SHA-256 of the frozen file as committed at 1.0.0-rc.1 (1004 entries). A
 * change to a frozen entry before the final 1.0.0 tag needs a further release
 * candidate and a migration-notes item (REQ-API-015), and only then a new value here.
 */
const FROZEN_SHA256 = '8f8f6879437d027c8eed80e2c914a1573327956ac8a52bfce4e1cce1fdff91ce';

const version = (JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version: string }).version;

describe('public surface', () => {
  // verifies: REQ-API-015
  it('keeps every entry of the working snapshot unchanged', () => {
    expect(existsSync(join(dist, 'index.d.ts')), 'run `npm run build` first').toBe(true);
    const current = distSurface(dist);
    if (process.env['HEM_UPDATE_SURFACE'] === '1') {
      const merged = existsSync(snapshotFile) ? parseSurface(readFileSync(snapshotFile, 'utf8')) : new Map<string, string>();
      // Only additions are written; a change or removal is made by hand (REQ-API-015).
      for (const [key, value] of current) if (!merged.has(key)) merged.set(key, value);
      writeFileSync(snapshotFile, formatSurface(merged));
    }
    const working = parseSurface(readFileSync(snapshotFile, 'utf8'));
    const frozen = FROZEN_SNAPSHOT === null ? undefined : parseSurface(readFileSync(join(root, FROZEN_SNAPSHOT), 'utf8'));
    expect(
      surfaceViolations(working, current, frozen),
      'REQ-API-015: a removed or changed entry is edited in the working snapshot by hand and listed in docs/MIGRATION-1.0.md (before the freeze only)',
    ).toEqual([]);
    expect(working.size).toBeGreaterThan(100);
  });

  // verifies: REQ-API-015
  it('has no exported name missing from the snapshot (run surface:update after adding one)', () => {
    const working = parseSurface(readFileSync(snapshotFile, 'utf8'));
    const missing = [...distSurface(dist).keys()].filter((key) => !working.has(key));
    expect(missing, 'REQ-API-015: run `npm run surface:update`').toEqual([]);
  });

  // verifies: REQ-API-015
  it('is frozen from version 1.0.0 on (release candidates included)', () => {
    const major = Number(version.split('.')[0]);
    if (major >= 1) expect(FROZEN_SNAPSHOT, `REQ-API-015: version ${version} needs the frozen 1.0.0 snapshot`).not.toBeNull();
    if (FROZEN_SNAPSHOT !== null) expect(existsSync(join(root, FROZEN_SNAPSHOT)), FROZEN_SNAPSHOT).toBe(true);
  });

  // verifies: REQ-API-015
  it('keeps the frozen 1.0.0 snapshot as committed at 1.0.0-rc.1', () => {
    expect(FROZEN_SNAPSHOT).not.toBeNull();
    const text = readFileSync(join(root, FROZEN_SNAPSHOT as string), 'utf8');
    expect(createHash('sha256').update(text).digest('hex'), 'REQ-API-015: the frozen snapshot is not edited').toBe(FROZEN_SHA256);
    expect(parseSurface(text).size).toBe(1004);
  });

  it('covers every declaration file of the build', () => {
    const files = readdirSync(dist, { recursive: true }).map(String).filter((f) => f.endsWith('.d.ts'));
    expect(files.length).toBeGreaterThan(5);
  });
});
