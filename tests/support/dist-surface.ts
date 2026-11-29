// The public surface of the build in `dist/`, for the Node-only surface and
// migration-notes tests.
// supports: REQ-API-015, REQ-API-016
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { exportedNames, surfaceEntries } from './surface.js';

/** Every surface entry of the package root, read from the emitted declarations under `dist`. */
export function distSurface(dist: string): Map<string, string> {
  const index = readFileSync(join(dist, 'index.d.ts'), 'utf8');
  const entries = new Map<string, string>();
  for (const [name, from] of exportedNames(index)) {
    const file = from === '' ? join(dist, 'index.d.ts') : join(dist, from.replace(/\.js$/, '.d.ts'));
    for (const [key, value] of surfaceEntries(name, readFileSync(file, 'utf8'))) entries.set(key, value);
  }
  return entries;
}
