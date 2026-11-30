#!/usr/bin/env node
// Reads `docker compose config --format json` on stdin and exits 1, naming each
// one, when the Compose model publishes a port on any address other than the
// two loopback addresses 127.0.0.1 and ::1 (an empty host_ip means every
// interface), or puts a service on the host's network (`network_mode: host`,
// which publishes everything it listens on). `--only 127.0.0.1` narrows the
// admitted addresses to that one (the CI live job, REQ-BUILD-008). Used by
// scripts/playground.sh before `up`; the rule is unit-tested in
// tests/unit/live-scripts.node.test.ts.
// implements: REQ-TEST-007 — the module is published on loopback only.
// implements: REQ-BUILD-008 — the CI job's model is refused unless it publishes on 127.0.0.1 only.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** The host addresses a published port may bind to. */
export const LOOPBACK_HOST_IPS = Object.freeze(['127.0.0.1', '::1']);

/** Every publication of `model` that is not on one of `allowed`, as `service: host_ip:published->target`. */
export function nonLoopbackPublications(model, allowed = LOOPBACK_HOST_IPS) {
  for (const address of allowed) if (!LOOPBACK_HOST_IPS.includes(address)) throw new RangeError(`not a loopback address: ${address}`);
  const out = [];
  for (const [name, service] of Object.entries(model?.services ?? {})) {
    if (service?.network_mode === 'host') out.push(`${name}: network_mode host (every port on every interface)`);
    for (const port of service?.ports ?? []) {
      if (typeof port !== 'object' || port === null) {
        out.push(`${name}: ${String(port)} (short form, address unknown)`);
        continue;
      }
      const hostIp = typeof port.host_ip === 'string' ? port.host_ip.replace(/^\[(.*)\]$/, '$1') : '';
      if (!allowed.includes(hostIp)) out.push(`${name}: ${hostIp || '(every interface)'}:${port.published ?? '?'}->${port.target ?? '?'}`);
    }
  }
  return out;
}

/** The admitted addresses of a command line: every one, or the one after `--only`. */
export function allowedOf(argv) {
  if (argv.length === 0) return LOOPBACK_HOST_IPS;
  if (argv.length === 2 && argv[0] === '--only' && LOOPBACK_HOST_IPS.includes(argv[1])) return Object.freeze([argv[1]]);
  throw new RangeError(`usage: compose-ports-check.mjs [--only ${LOOPBACK_HOST_IPS.join('|')}], not ${JSON.stringify(argv)}`);
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  let allowed;
  try {
    allowed = allowedOf(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exit(2);
  }
  const model = JSON.parse(readFileSync(0, 'utf8'));
  const bad = nonLoopbackPublications(model, allowed);
  if (bad.length > 0) {
    process.stderr.write(`refused: the Compose model publishes ports outside ${allowed.join(', ')}: ${bad.join('; ')}\n`);
    process.exit(1);
  }
  const published = Object.entries(model?.services ?? {}).flatMap(([name, s]) => (s?.ports ?? []).map((p) => `${name} ${p.host_ip}:${p.published}->${p.target}`));
  process.stdout.write(`published on loopback only (${allowed.join(', ')}): ${published.join(', ') || '(nothing)'}\n`);
}
