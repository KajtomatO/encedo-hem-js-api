// Target guards of the live harness: which device URL a run may talk to at all,
// which one a disruptive (disposable-class) test or the init helper may talk to,
// and which firmware the live suites accept. Pure functions, plus one DNS lookup.
//
// Written as erasable TypeScript with only `node:` imports, so that
// scripts/playground-init.mjs can import this very file under Node 24's type
// stripping and the tests and the helper share one rule.
//
// implements: REQ-TEST-008 — hostedRefusal: the hosted playground modules are never a target.
// implements: REQ-TEST-010 — firmwareIs13x: the 1.3.x rule of the firmware gate.
// implements: REQ-TEST-012 — disposableUrlRefusal / resolvesToLoopbackOnly / disposableRefusal, isSimFirmware.
// implements: REQ-TEST-009 — disposableUrlRefusal: the disposable suite never reaches a non-loopback host such as the physical unit.
import { lookup as dnsLookup } from 'node:dns/promises';

/** One resolved address, as `dns.lookup(host, { all: true })` returns it. */
export interface ResolvedAddress {
  readonly address: string;
  readonly family: number;
}

/** Resolve every address of a host name (an injectable `dns.lookup(host, { all: true })`). */
export type LookupAll = (host: string) => Promise<readonly ResolvedAddress[]>;

/** The system resolver, which is what the Node transport uses for the request. */
export const systemLookup: LookupAll = (host) => dnsLookup(host, { all: true, verbatim: true });

/** The hosted playground domain (https://github.com/encedo/hem-playground). */
const HOSTED_DOMAIN = 'playground.ence.do';

/** The host the WHATWG URL parser (the parser of the request) gives, or `undefined`. */
function parsedHostname(url: string): string | undefined {
  try {
    return new URL(url).hostname;
  } catch {
    return undefined;
  }
}

/**
 * Why a URL must never be a test target, or `null`: its parsed host is
 * `playground.ence.do` or ends in `.playground.ence.do` (lowercased by the
 * parser, a trailing dot removed). No variable lifts this. A URL that does
 * not parse is not refused here; it fails at its first request instead.
 */
export function hostedRefusal(url: string): string | null {
  const parsed = parsedHostname(url);
  if (parsed === undefined) return null;
  const host = parsed.replace(/\.+$/, '');
  if (host === HOSTED_DOMAIN || host.endsWith(`.${HOSTED_DOMAIN}`)) {
    return `refused: ${host} is a hosted playground module, never a test target (REQ-TEST-008); no variable lifts this — start a local module with scripts/playground.sh up`;
  }
  return null;
}

/** The loopback host names of the host rule. */
const LOOPBACK_NAMES = new Set(['127.0.0.1', '[::1]', 'localhost']);
const LOCALHOST_SUFFIX = '.localhost';

/**
 * The synchronous part of the disposable-module guard: the opt-in and the
 * parsed URL. Returns why a disruptive test must not run against `url`, or
 * `null` when the opt-in is exactly `"1"` and the URL is an `http:` or
 * `https:` URL without userinfo, query or fragment whose host is `127.0.0.1`,
 * `[::1]`, `localhost` or a name ending in `.localhost` with no empty label
 * and no trailing dot.
 */
export function disposableUrlRefusal(url: string | undefined, optIn: string | undefined): string | null {
  const why = (condition: string): string => `disposable guard (REQ-TEST-012): ${condition}`;
  if (optIn !== '1') return why('EHEM_TEST_DISPOSABLE is not exactly "1" (the opt-in that says the module is the run\'s own, to wipe)');
  if (url === undefined || url === '') return why('EHEM_TEST_URL is not set');
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return why('EHEM_TEST_URL does not parse as a URL');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return why(`the scheme ${parsed.protocol} is neither https: nor http:`);
  if (parsed.username !== '' || parsed.password !== '') return why('the URL carries userinfo');
  if (parsed.search !== '' || url.includes('?')) return why('the URL carries a query');
  if (parsed.hash !== '' || url.includes('#')) return why('the URL carries a fragment');
  const host = parsed.hostname;
  if (LOOPBACK_NAMES.has(host)) return null;
  if (host.length > LOCALHOST_SUFFIX.length && host.endsWith(LOCALHOST_SUFFIX) && !host.split('.').includes('')) return null;
  return why(`the host ${host || '(empty)'} is not a loopback host (127.0.0.1, [::1], localhost or a name under .localhost)`);
}

/** Whether one resolved address is in 127.0.0.0/8 or is ::1. */
export function isLoopbackAddress(address: ResolvedAddress): boolean {
  if (address.family === 4) {
    const octets = address.address.split('.');
    return octets.length === 4 && octets[0] === '127' && octets.every((octet) => /^\d{1,3}$/.test(octet) && Number(octet) <= 255);
  }
  if (address.family === 6) return address.address === '::1' || address.address === '0:0:0:0:0:0:0:1';
  return false;
}

/**
 * Why `hostname` (as the URL parser gives it; brackets of an IPv6 literal are
 * removed here) is not certainly this machine, or `null` when it resolves to
 * at least one address and every address is loopback. A lookup is not a
 * device request; a hosts entry or a DNS answer could point a `.localhost`
 * name elsewhere, since Node resolves it through the system resolver.
 */
export async function resolvesToLoopbackOnly(hostname: string, lookup: LookupAll = systemLookup): Promise<string | null> {
  const host = hostname.startsWith('[') && hostname.endsWith(']') ? hostname.slice(1, -1) : hostname;
  let addresses: readonly ResolvedAddress[];
  try {
    addresses = await lookup(host);
  } catch (error) {
    return `disposable guard (REQ-TEST-012): ${host} does not resolve (${error instanceof Error ? error.message : String(error)})`;
  }
  if (addresses.length === 0) return `disposable guard (REQ-TEST-012): ${host} resolves to no address`;
  const outside = addresses.filter((address) => !isLoopbackAddress(address));
  if (outside.length > 0) return `disposable guard (REQ-TEST-012): ${host} resolves to a non-loopback address (${outside.map((a) => a.address).join(', ')})`;
  return null;
}

/**
 * The whole disposable-module guard before any device request: the opt-in,
 * the parsed URL and the resolved addresses. `null` admits the target; the
 * `-sim` read and the firmware gate follow it.
 */
export async function disposableRefusal(url: string | undefined, optIn: string | undefined, lookup: LookupAll = systemLookup): Promise<string | null> {
  const refusal = disposableUrlRefusal(url, optIn);
  if (refusal !== null) return refusal;
  return resolvesToLoopbackOnly(new URL(url as string).hostname, lookup);
}

/** The version tokens of a firmware name: `v<major>.<minor>.<patch>` with an optional `-suffix`. */
const VERSION_TOKEN = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-[A-Za-z0-9][A-Za-z0-9.-]*)?$/;

/** The last version token of `fwv`, or `undefined`. */
function lastVersion(fwv: string): RegExpExecArray | undefined {
  let found: RegExpExecArray | undefined;
  for (const token of fwv.split(/\s+/)) {
    const match = VERSION_TOKEN.exec(token);
    if (match !== null) found = match;
  }
  return found;
}

/**
 * The firmware rule of the live gate: the last `v<major>.<minor>.<patch>`
 * token of `fwv` (optionally with a `-suffix`) has major 1 and minor 3.
 * `fwv` is the firmware footer name, for example `Encedo nGINE FW v1.3.1`
 * (OAS 10145-10147).
 */
export function firmwareIs13x(fwv: string): boolean {
  const version = lastVersion(fwv);
  return version !== undefined && version[1] === '1' && version[2] === '3';
}

/** Whether `fwv` names the virtual HEM's build (`-sim` suffix), as hem-playground reports it. */
export function isSimFirmware(fwv: string): boolean {
  return fwv.endsWith('-sim') && lastVersion(fwv) !== undefined;
}

/** The refusal of the firmware gate, naming the reported and the required firmware. */
export function firmwareRefusal(fwv: string): string | null {
  if (firmwareIs13x(fwv)) return null;
  return `firmware gate (REQ-TEST-010): the target reports fwv ${JSON.stringify(fwv)}; the live suites need firmware 1.3.x (set EHEM_TEST_ANY_FIRMWARE=1 to run anyway)`;
}
