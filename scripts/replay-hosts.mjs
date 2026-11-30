// Preloaded by the local replay of the CI live job (scripts/live-replay.mjs) into
// every Node process of the job's `hosts` step and of the steps after it, through
// NODE_OPTIONS=--import: it stands in for the line `127.0.0.1 test.localhost`
// that the job adds to the runner's /etc/hosts, which the replay does not write
// on the development machine. Node's resolver then answers `test.localhost` with
// 127.0.0.1 only, as getaddrinfo does on the runner with that line; every other
// name is resolved as before. Never loaded outside the replay.
// implements: REQ-BUILD-008 — the replay resolves the job's module name as the runner does.
import dns from 'node:dns';
import { syncBuiltinESMExports } from 'node:module';

const NAME = 'test.localhost';
const ADDRESS = { address: '127.0.0.1', family: 4 };
const isOurs = (host) => typeof host === 'string' && host.toLowerCase().replace(/\.$/, '') === NAME;
const wanted = (options) => (typeof options === 'number' ? options : (options?.family ?? 0));

const { lookup } = dns;
dns.lookup = function replayLookup(host, options, callback) {
  const cb = typeof options === 'function' ? options : callback;
  const opts = typeof options === 'function' ? {} : options;
  if (!isOurs(host)) return lookup.call(this, host, options, callback);
  const family = wanted(opts);
  process.nextTick(() => {
    if (family === 6) {
      const error = Object.assign(new Error(`getaddrinfo ENOTFOUND ${host}`), { code: 'ENOTFOUND', syscall: 'getaddrinfo', hostname: host });
      cb(error);
    } else if (opts?.all) cb(null, [ADDRESS]);
    else cb(null, ADDRESS.address, ADDRESS.family);
  });
  return {};
};

const promisesLookup = dns.promises.lookup;
dns.promises.lookup = async function replayPromisesLookup(host, options) {
  if (!isOurs(host)) return promisesLookup.call(this, host, options);
  if (wanted(options) === 6) throw Object.assign(new Error(`getaddrinfo ENOTFOUND ${host}`), { code: 'ENOTFOUND', syscall: 'getaddrinfo', hostname: host });
  return options?.all ? [ADDRESS] : { ...ADDRESS };
};

syncBuiltinESMExports();
