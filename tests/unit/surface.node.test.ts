// Public-surface rule (REQ-API-015): the build matches the working snapshot
// of the 1.0.0 surface. Until the freeze at the M4A gate (STEP-M4A-290) a step
// that removes or changes an entry edits tests/surface/public-api.txt by hand
// and names the 0.2.1 entry in docs/MIGRATION-1.0.md (REQ-API-016); after the
// freeze a frozen entry may not be removed or changed. Regenerate after an
// intended addition: `npm run surface:update` (writes additions only).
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
 * The freeze switch: `null` while the 1.0.0 surface is being built; the M4A
 * gate (STEP-M4A-290) commits the frozen copy and sets its path here, in the
 * same commit that sets the version to 1.0.0-rc.1.
 */
const FROZEN_SNAPSHOT: string | null = null;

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

  it('covers every declaration file of the build', () => {
    const files = readdirSync(dist, { recursive: true }).map(String).filter((f) => f.endsWith('.d.ts'));
    expect(files.length).toBeGreaterThan(5);
  });
});
