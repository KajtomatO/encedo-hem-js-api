// KNOWN-ISSUES.md describes the firmware 1.3.1 behaviours callers trip over,
// each in the entry format of the file and cited from the contract.
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const text = readFileSync(join(root, 'KNOWN-ISSUES.md'), 'utf8');
// The entry template sits in an HTML comment; it is not an entry.
const entries = text.replace(/<!--[\s\S]*?-->/g, '').split('\n## ').slice(1);

describe('KNOWN-ISSUES.md', () => {
  it('has the five firmware 1.3.1 entries, each with its contract citation', () => {
    const expected: [RegExp, string][] = [
      [/^OPEN — ML-DSA runs one operation at a time/, 'OAS 502'],
      [/^OPEN — ML-KEM and X-Wing decapsulation succeed on a tampered ciphertext/, 'OAS 7109-7111'],
      [/^OPEN — Key storage is append-only/, 'OAS 349, 524-529'],
      [/^OPEN — Idle connections are closed after 2 s/, 'OAS 52'],
      [/^OPEN — Logins are slow on purpose/, 'OAS 734-739'],
    ];
    for (const [title, cite] of expected) {
      const entry = entries.find((e) => title.test(e));
      expect(entry, String(title)).toBeDefined();
      expect(entry, String(title)).toContain(cite);
      expect(entry, String(title)).toMatch(/\(fw 1\.3\.1\)\n/);
    }
  });

  it('keeps the entry format: status, affected, symptom and the client-side mitigation', () => {
    expect(entries.length).toBeGreaterThanOrEqual(5);
    for (const entry of entries) {
      const title = entry.split('\n')[0] as string;
      expect(title).toMatch(/^(OPEN|RESOLVED) — .+ \(fw [\d.x]+\)$/);
      expect(entry, title).toMatch(/\*\*Status:\*\* .+ · \*\*Affected:\*\*/);
      expect(entry, title).toContain('### Symptom');
      expect(entry, title).toContain('### Mitigation (client-side)');
    }
  });

  it('limits the login delay to the proof and the ext/token exchange, not the challenge', () => {
    const entry = entries.find((e) => e.startsWith('OPEN — Logins are slow')) ?? '';
    expect(entry).toContain('OAS 646');
    expect(entry).toContain('OAS 1440-1444');
    expect(entry).toMatch(/at least about 500 ms/);
    expect(entry).not.toMatch(/about 1 s|other `\/api\/auth\/\*`/);
  });

  it('names the default timeout the ML-DSA lock wait collides with, and the way out', () => {
    const entry = entries.find((e) => e.startsWith('OPEN — ML-DSA')) ?? '';
    expect(entry).toContain('DEFAULT_TIMEOUT_MS');
    expect(entry).toContain('{ timeoutMs: 65_000 }');
    expect(entry).toContain('HemDeviceStateError');
  });
});
