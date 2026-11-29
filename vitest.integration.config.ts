// Device tests. They are never part of `npm test`, `npm run check` or CI: this is a
// separate configuration, reached only through `npm run test:integration`,
// `npm run test:disposable` and `npm run test:attended`, and every test in it
// skips without EHEM_TEST_URL.
// implements: REQ-TEST-003 — separate command and configuration; the skip itself is in tests/support/integration-env.ts.
// implements: REQ-TEST-004 — attended tests are their own project, started by file, behind EHEM_ALLOW_DISRUPTIVE=1;
//   disposable tests are their own project too, behind the guard of REQ-TEST-012, ordered so that shutdown runs last.
import { defineConfig } from 'vitest/config';

/** The part of a Vitest test specification the sequencer reads. */
interface Spec {
  readonly moduleId: string;
}

/** Path of a spec, with forward slashes. */
const pathOf = (spec: Spec): string => spec.moduleId.split('\\').join('/');

/**
 * A fixed order of the device test files (no `vitest/node` import: the unit
 * test of this configuration loads it inside a test worker): by path, with two
 * fixed points — the integration project's device-policy check, which looks at
 * the repository after the run, comes after the other integration files, and
 * the disposable files run in name order (`NN-name.test.ts`; the shutdown file
 * has the highest number and leaves the module stopped) after everything else.
 */
export class DeviceSequencer {
  constructor(_ctx?: unknown) {}

  shard<T extends Spec>(files: T[]): T[] {
    return files;
  }

  sort<T extends Spec>(files: T[]): T[] {
    const byPath = [...files].sort((a, b) => pathOf(a).localeCompare(pathOf(b)));
    const disposable = byPath.filter((spec) => pathOf(spec).includes('/tests/disposable/'));
    const last = byPath.filter((spec) => pathOf(spec).endsWith('/tests/integration/device-policy.test.ts'));
    const rest = byPath.filter((spec) => !disposable.includes(spec) && !last.includes(spec));
    return [...rest, ...last, ...disposable];
  }
}

/** Shared by the three device projects; it reads the project's name (Vitest runs a root-level one with no name). */
const GLOBAL_SETUP = 'tests/support/integration-global-setup.ts';

export default defineConfig({
  test: {
    // One device: test files run one after another, never side by side.
    fileParallelism: false,
    // A project with no files yet (attended, before its first test) is not a failure.
    passWithNoTests: true,
    // Not tests/support/setup.ts — that one blocks the network.
    setupFiles: ['tests/support/integration-setup.ts'],
    sequence: { sequencer: DeviceSequencer },
    projects: [
      {
        extends: true,
        test: {
          name: 'integration',
          environment: 'node',
          // Once per project: hosted refusal, disposable guard, firmware gate, then the EHEMTEST sweep.
          globalSetup: [GLOBAL_SETUP],
          include: ['tests/integration/**/*.test.ts'],
          // Login runs 600 000 PBKDF2 iterations and the device delays login replies.
          testTimeout: 120_000,
          hookTimeout: 120_000,
        },
      },
      {
        extends: true,
        test: {
          name: 'disposable',
          environment: 'node',
          // Once per project: hosted refusal, disposable guard, firmware gate, then the EHEMTEST sweep.
          globalSetup: [GLOBAL_SETUP],
          include: ['tests/disposable/**/*.test.ts'],
          // A wipe, a check-in through api.encedo.com and a provisioning with its disk format in one test.
          testTimeout: 300_000,
          hookTimeout: 300_000,
        },
      },
      {
        extends: true,
        test: {
          name: 'attended',
          environment: 'node',
          // Once per project: hosted refusal, disposable guard, firmware gate, then the EHEMTEST sweep.
          globalSetup: [GLOBAL_SETUP],
          include: ['tests/attended/**/*.test.ts'],
          // A person acts between steps; the limit only catches a forgotten test.
          testTimeout: 3_600_000,
          hookTimeout: 3_600_000,
        },
      },
    ],
  },
});
