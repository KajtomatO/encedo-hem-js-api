// The TSDoc of the key-storage reclaim calls states the firmware 1.3.1 facts
// their requirements name, in the emitted declarations: the report and its
// 503 retry (REQ-SYS-038), the boot-time reclaim, the restart and the
// statuses of the start (REQ-SYS-039), and the refusal error class.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { docText, documentedMethods } from '../support/doc-check.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const declarations = join(root, 'dist/api/system.d.ts');

/** The TSDoc of a SystemApi method as one line. */
function doc(method: string): string {
  expect(existsSync(declarations), 'run `npm run build` first').toBe(true);
  const found = documentedMethods(readFileSync(declarations, 'utf8')).find((m) => m.className === 'SystemApi' && m.method === method);
  expect(found, method).toBeDefined();
  return docText(found?.doc ?? '').replace(/\s+/g, ' ');
}

const expectAll = (text: string, parts: readonly string[]): void => {
  for (const part of parts) expect(text, part).toContain(part);
};

describe('key-storage reclaim documentation (firmware 1.3.1)', () => {
  // verifies: REQ-SYS-038
  it('defragCheck: the report fields, reclaimable, the lock, the 503 retry, and keystore "broken" pointing here', () => {
    expectAll(doc('defragCheck'), [
      'a dry run that changes nothing',
      'append-only log',
      '`keys`',
      '`deleted`, `deletedSize`',
      '`invalid`',
      '`duplicates`',
      '`broken`, `brokenSize`',
      '`reserved`',
      'whether a reclaim start would run (`reclaimable`)',
      '(`reclaimableSize`)',
      'Status `keystore: "broken"`',
      'holds the key-storage lock (key operations wait)',
      'about 144 KB of free RAM',
      'answers 503',
      'retry later',
      'Device call: `GET /api/system/defrag/check`.',
      '@throws HemDeviceStateError (409)',
      '@throws HemRemoteLockError (503)',
      '@throws HemDeviceError (500)',
      'Token scope: `system:config`',
      'Introduced in M4.',
    ]);
  });

  // verifies: REQ-SYS-039, REQ-API-012, REQ-API-013
  it('defragStart: the boot-time reclaim, what is kept and lost, the restart, the statuses and the defrag "service" risk', () => {
    expectAll(doc('defragStart'), [
      '**202**',
      'restarts about 2 s later',
      'The reclaim runs at that boot',
      'key ids, labels and key material of the kept keys do not change',
      '**keys inside broken ranges are lost for good**',
      'every token dies with the restart',
      'every cached token is dropped; the credential is kept',
      '**locks the key storage**',
      '`defrag: "service"`',
      '**200** — nothing to reclaim',
      'the tokens stay cached',
      '**409 with the report**',
      '`HemDefragRefusedError`',
      '**503** — not enough free RAM for the check now: retry later',
      '`acknowledged: false` and `started: true`',
      'a call of its own and never a side effect of the check',
      'Device call: `GET /api/system/defrag/start`.',
      '@throws HemDefragRefusedError (409 with the report)',
      'Token scope: `system:config`',
      'Introduced in M4.',
    ]);
  });

  // verifies: REQ-SYS-039, REQ-API-002
  it('HemDefragRefusedError: the 409 with the report, its class and code, and the report property', () => {
    const errors = readFileSync(join(root, 'dist/errors.d.ts'), 'utf8');
    const block = /(\/\*\*(?:(?!\*\/)[\s\S])*\*\/)\s*export declare class HemDefragRefusedError\b/.exec(errors)?.[1] ?? '';
    expectAll(docText(block).replace(/\s+/g, ' '), ['HTTP 409 with the reclaim report', 'OAS 4099-4108', 'Code `DEVICE_STATE`', 'HemDeviceStateError', '`invalid` > 0', '@since M4']);
    expect(errors).toMatch(/readonly report: DefragReport;/);
  });
});
