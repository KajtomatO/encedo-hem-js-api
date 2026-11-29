// Preloaded with `node --import` by tests/unit/live-guards.node.test.ts in front of
// scripts/playground-init.mjs: every network entry point a script could use —
// node:http / node:https requests, node:dns lookups, node:net / node:tls
// connections and fetch — is replaced by a spy that writes one line
// `NETWORK-SPY <what>` to stderr and fails. The test then checks that a refused
// environment produced no such line.
// supports: REQ-TEST-008, REQ-TEST-012
import { createRequire, syncBuiltinESMExports } from 'node:module';

const require = createRequire(import.meta.url);
const report = (what) => {
  process.stderr.write(`NETWORK-SPY ${what}\n`);
  throw new Error(`network spy: ${what}`);
};
for (const name of ['http', 'https']) {
  const mod = require(`node:${name}`);
  mod.request = () => report(`node:${name}.request`);
  mod.get = () => report(`node:${name}.get`);
}
const dns = require('node:dns');
dns.lookup = () => report('node:dns.lookup');
dns.resolve = () => report('node:dns.resolve');
const dnsPromises = require('node:dns/promises');
dnsPromises.lookup = async () => report('node:dns/promises.lookup');
dnsPromises.resolve = async () => report('node:dns/promises.resolve');
require('node:net').connect = () => report('node:net.connect');
require('node:net').createConnection = () => report('node:net.createConnection');
require('node:tls').connect = () => report('node:tls.connect');
globalThis.fetch = async (input) => report(`fetch ${String(input)}`);
syncBuiltinESMExports();
