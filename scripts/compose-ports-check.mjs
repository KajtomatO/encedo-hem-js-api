#!/usr/bin/env node
// Reads `docker compose config --format json` on stdin and exits 1, naming each
// one, when the Compose model publishes a port on any address other than the
// two loopback addresses 127.0.0.1 and ::1 (an empty host_ip means every
// interface). Used by scripts/playground.sh before `up`; the rule is unit-tested
// in tests/unit/live-scripts.node.test.ts.
// implements: REQ-TEST-007 — the module is published on loopback only.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** The host addresses a published port may bind to. */
export const LOOPBACK_HOST_IPS = Object.freeze(['127.0.0.1', '::1']);

/** Every publication of `model` that is not on loopback, as `service: host_ip:published->target`. */
export function nonLoopbackPublications(model) {
  const out = [];
  for (const [name, service] of Object.entries(model?.services ?? {})) {
    for (const port of service?.ports ?? []) {
      if (typeof port !== 'object' || port === null) {
        out.push(`${name}: ${String(port)} (short form, address unknown)`);
        continue;
      }
      const hostIp = typeof port.host_ip === 'string' ? port.host_ip.replace(/^\[(.*)\]$/, '$1') : '';
      if (!LOOPBACK_HOST_IPS.includes(hostIp)) out.push(`${name}: ${hostIp || '(every interface)'}:${port.published ?? '?'}->${port.target ?? '?'}`);
    }
  }
  return out;
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  const model = JSON.parse(readFileSync(0, 'utf8'));
  const bad = nonLoopbackPublications(model);
  if (bad.length > 0) {
    process.stderr.write(`refused: the Compose model publishes ports outside loopback (127.0.0.1, ::1): ${bad.join('; ')}\n`);
    process.exit(1);
  }
  const published = Object.entries(model?.services ?? {}).flatMap(([name, s]) => (s?.ports ?? []).map((p) => `${name} ${p.host_ip}:${p.published}->${p.target}`));
  process.stdout.write(`published on loopback only: ${published.join(', ') || '(nothing)'}\n`);
}
