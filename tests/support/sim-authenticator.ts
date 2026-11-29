// A simulated external authenticator: everything the Encedo mobile app does
// cryptographically, so pairing and mobile approval run unattended against the
// device — no phone, no broker. Web Crypto only (X25519, HMAC-SHA256,
// AES-128-CBC), so it runs in Node and in the browser. It plugs into the
// library as a pairing relay and an approval relay, so the library's own pairing
// and approval code runs unchanged.
//
// The constructions, from the reference (ref/api/hem-api-1.3.1.yaml, "OAS"):
//   - every JWT has the header {"ecdh":"x25519","alg":"HS256","typ":"JWT"}; claim
//     values that are bytes are padded standard base64 (OAS 362-376);
//   - pairing: the device's `request` is MAC-ed with X25519(EID, relay key); the
//     app's `reply` carries jti, iss (the app key), label and epk (a confirmation
//     key) and is MAC-ed with X25519(app key, EID); the device's confirmation code
//     is HMAC-SHA256 over the reply string keyed with X25519(confirmation key,
//     EID) (OAS 1077-1082, 1133-1162, 9733-9825);
//   - approval: the `authreq` is MAC-ed with X25519(EID, relay key); each paired
//     app's entry, keyed by base64(pid), is "A" + base64(ct || mac) with
//     K = HMAC-SHA256(X25519(EID, app key), jti bytes), ct = AES-128-CBC(K[0..15],
//     IV K[16..31], scope padded with 1..16 bytes of the pad length) and
//     mac = HMAC-SHA256(K, unpadded scope); the sealed scope is the values
//     joined by single spaces (OAS 1337-1342, 9892-9940);
//   - the `authreply` carries iss, jti, pid, scope (sealed the same way) and the
//     request's ctx, which firmware 1.3.x binds into the jti MAC (OAS 1318-1323,
//     1432-1438, 9954-10006), MAC-ed with X25519(app key, EID).
//
// Modelled on the simulated authenticator of
// https://github.com/KajtomatO/encedo-hem-c-api (verified there on the virtual
// HEM for firmware 1.3.1).
// implements: REQ-TEST-013
import { EJWT_HEADER } from '../../src/auth/ejwt.js';
import { base64UrlToBytes, bytesToBase64, bytesToBase64Url, strictBase64ToBytes } from '../../src/codec/base64.js';
import { utf8Decode, utf8Encode } from '../../src/codec/utf8.js';
import type {
  ApprovalCheck,
  ApprovalRelay,
  ApprovalSubmission,
  PairingCheck,
  PairingConfirmation,
  PairingHandle,
  PairingRegistration,
  PairingRelay,
} from '../../src/index.js';

const subtle = (): SubtleCrypto => globalThis.crypto.subtle;
const buf = (bytes: Uint8Array): ArrayBuffer => bytes.slice().buffer;

/** Why the simulated authenticator refused something it was handed. */
export class SimRefusal extends Error {
  override readonly name = 'SimRefusal';
}

// --- X25519, HMAC, AES ---------------------------------------------------------

/** An X25519 key pair; the private key is extractable so a fixture can record it. */
export interface SimKeyPair {
  readonly privateKey: CryptoKey;
  readonly publicKey: Uint8Array;
}

// DER prefix of a PKCS#8 PrivateKeyInfo for X25519 (OID 1.3.101.110) holding a 32-byte key.
const PKCS8_PREFIX = Uint8Array.from([0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x6e, 0x04, 0x22, 0x04, 0x20]);
const BASE_POINT = Uint8Array.from({ length: 32 }, (_, i) => (i === 0 ? 9 : 0));

/** A fresh X25519 key pair. */
export async function simKeyPair(): Promise<SimKeyPair> {
  const pair = (await subtle().generateKey({ name: 'X25519' }, true, ['deriveBits'])) as CryptoKeyPair;
  return { privateKey: pair.privateKey, publicKey: new Uint8Array(await subtle().exportKey('raw', pair.publicKey)) };
}

/** The key pair of a recorded 32-byte private key. */
export async function simKeyPairFrom(privateKey: Uint8Array): Promise<SimKeyPair> {
  if (privateKey.length !== 32) throw new RangeError('An X25519 private key is 32 bytes');
  const pkcs8 = new Uint8Array(PKCS8_PREFIX.length + 32);
  pkcs8.set(PKCS8_PREFIX);
  pkcs8.set(privateKey, PKCS8_PREFIX.length);
  const key = await subtle().importKey('pkcs8', pkcs8, { name: 'X25519' }, true, ['deriveBits']);
  return { privateKey: key, publicKey: await x25519(key, BASE_POINT) };
}

/** The 32-byte private key of a pair, for a fixture. */
export async function exportPrivate(pair: SimKeyPair): Promise<Uint8Array> {
  return new Uint8Array(await subtle().exportKey('pkcs8', pair.privateKey)).slice(-32);
}

/** X25519(privateKey, publicKey). */
export async function x25519(privateKey: CryptoKey, publicKey: Uint8Array): Promise<Uint8Array> {
  const peer = await subtle().importKey('raw', buf(publicKey), { name: 'X25519' }, true, []);
  return new Uint8Array(await subtle().deriveBits({ name: 'X25519', public: peer }, privateKey, 256));
}

/** HMAC-SHA256(key, data). */
export async function hmac(key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const k = await subtle().importKey('raw', buf(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await subtle().sign('HMAC', k, buf(data)));
}

function equal(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= (a[i] as number) ^ (b[i] as number);
  return diff === 0;
}

/** Strict standard base64 of exactly 32 bytes, or a refusal naming `what`. */
export function key32(text: unknown, what: string): Uint8Array {
  const bytes = typeof text === 'string' ? strictBase64ToBytes(text) : undefined;
  if (bytes?.length !== 32) throw new SimRefusal(`${what} is not strict base64 of 32 bytes`);
  return bytes;
}

// --- compact HS256 JWTs ------------------------------------------------------------

/** A compact JWT with the eJWT header, MAC-ed with `key`. */
export async function buildJwt(claims: Readonly<Record<string, unknown>>, key: Uint8Array): Promise<string> {
  const signed = `${bytesToBase64Url(utf8Encode(EJWT_HEADER))}.${bytesToBase64Url(utf8Encode(JSON.stringify(claims)))}`;
  return `${signed}.${bytesToBase64Url(await hmac(key, utf8Encode(signed)))}`;
}

function split(jwt: string): [string, string, string] {
  const parts = jwt.split('.');
  if (parts.length !== 3 || parts.some((part) => part === '')) throw new SimRefusal('not a compact JWT of three non-empty segments');
  return parts as [string, string, string];
}

/** The header and claims of a JWT, without checking its MAC. */
export function peekJwt(jwt: string): { header: Record<string, unknown>; claims: Record<string, unknown> } {
  const [h, p] = split(jwt);
  try {
    return { header: JSON.parse(utf8Decode(base64UrlToBytes(h))) as Record<string, unknown>, claims: JSON.parse(utf8Decode(base64UrlToBytes(p))) as Record<string, unknown> };
  } catch (error) {
    throw new SimRefusal(`JWT segments do not decode: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/** The claims of a JWT whose HS256 MAC checks out with `key`; anything else is a refusal. */
export async function openJwt(jwt: string, key: Uint8Array): Promise<Record<string, unknown>> {
  const [h, p, s] = split(jwt);
  const { header, claims } = peekJwt(jwt);
  if (header['alg'] !== 'HS256' || header['ecdh'] !== 'x25519') throw new SimRefusal('JWT header is not the eJWT header');
  const expected = await hmac(key, utf8Encode(`${h}.${p}`));
  let got: Uint8Array;
  try {
    got = base64UrlToBytes(s);
  } catch {
    throw new SimRefusal('JWT MAC is not base64url');
  }
  if (!equal(got, expected)) throw new SimRefusal('JWT MAC does not check out');
  return claims;
}

// --- scheme A: the sealed scope ----------------------------------------------------

async function schemeKey(ecdh: Uint8Array, jti: Uint8Array): Promise<Uint8Array> {
  return hmac(ecdh, jti);
}

/** "A" + base64(AES-128-CBC(scope) || HMAC(scope)) under K = HMAC(ecdh, jti). */
export async function sealScope(scope: string, jti: Uint8Array, ecdh: Uint8Array): Promise<string> {
  const k = await schemeKey(ecdh, jti);
  const plain = utf8Encode(scope);
  const aes = await subtle().importKey('raw', buf(k.slice(0, 16)), { name: 'AES-CBC' }, false, ['encrypt']);
  // Web Crypto's AES-CBC pads with PKCS#7: 1..16 bytes of the pad length, as the device does.
  const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-CBC', iv: buf(k.slice(16, 32)) }, aes, buf(plain)));
  const mac = await hmac(k, plain);
  const blob = new Uint8Array(ct.length + mac.length);
  blob.set(ct);
  blob.set(mac, ct.length);
  return `A${bytesToBase64(blob)}`;
}

/** The scope inside a sealed value; a wrong scheme, bad base64, short input, bad padding or a MAC mismatch is a refusal. */
export async function openScope(value: string, jti: Uint8Array, ecdh: Uint8Array): Promise<string> {
  if (typeof value !== 'string' || !value.startsWith('A')) throw new SimRefusal('sealed scope: not scheme A');
  const blob = strictBase64ToBytes(value.slice(1));
  if (blob === undefined) throw new SimRefusal('sealed scope: not strict base64');
  if (blob.length < 16 + 32 || (blob.length - 32) % 16 !== 0) throw new SimRefusal('sealed scope: not whole AES blocks and a 32-byte MAC');
  const k = await schemeKey(ecdh, jti);
  const aes = await subtle().importKey('raw', buf(k.slice(0, 16)), { name: 'AES-CBC' }, false, ['decrypt']);
  let plain: Uint8Array;
  try {
    plain = new Uint8Array(await subtle().decrypt({ name: 'AES-CBC', iv: buf(k.slice(16, 32)) }, aes, buf(blob.slice(0, blob.length - 32))));
  } catch {
    throw new SimRefusal('sealed scope: decryption or padding failed');
  }
  if (!equal(await hmac(k, plain), blob.slice(blob.length - 32))) throw new SimRefusal('sealed scope: MAC mismatch');
  return utf8Decode(plain);
}

// --- the authenticator ---------------------------------------------------------------

/** What the app does with an approval request. */
export type SimDecision = 'approve' | 'reject' | 'expire';

/** An approval request the authenticator opened. */
export interface OpenedRequest {
  /** The `authreq` as submitted. */
  readonly authreq: string;
  /** Its claims; the MAC was checked with the relay key it was made for. */
  readonly claims: Readonly<Record<string, unknown>>;
  /** The scope sealed for this app, `#…` key info included. */
  readonly scope: string;
  /** The raw `jti`. */
  readonly jti: Uint8Array;
}

/** Overrides for building an `authreply`. */
export interface AuthreplyOptions {
  /** The `ctx` claim: `undefined` echoes the request's, `null` leaves it out, a string replaces it. */
  ctx?: string | null | undefined;
  /** The scope to seal; default the scope sealed in the request, `#…` key info removed. */
  scope?: string | undefined;
  /** The `exp` claim; default 900 s from `nowSeconds`. */
  exp?: number | undefined;
}

/** A step the authenticator took, for the test log (never a key). */
export interface SimEvent {
  readonly step: string;
  readonly detail?: Readonly<Record<string, unknown>>;
}

let counter = 0;

/**
 * One simulated authenticator app: its own identity key (the key the device
 * stores), confirmation key and pairing id, all new for every instance.
 */
export class SimulatedAuthenticator {
  /** The app's identity key: what `ext/validate` stores and `ext/token` authenticates. */
  readonly identity: SimKeyPair;
  /** The confirmation key of the pairing reply (`epk` claim). */
  readonly confirm: SimKeyPair;
  /** The pairing id, 32 bytes. */
  readonly pid: Uint8Array;
  /** Label of the stored app key (`label` claim): an `EHEMTEST` test-key label. */
  readonly label: string;
  /** What the app answers to the next approval requests. */
  decision: SimDecision = 'approve';
  /** Pending checks the pairing relay reports before the app's answer. */
  pairingDelayChecks = 0;
  /** The steps taken, in order. */
  readonly events: SimEvent[] = [];
  /** The device identity key, learned at pairing. */
  eid: Uint8Array | undefined;
  /** The key id the device stored, learned when the relay is told. */
  kid: string | undefined;
  /** Every approval request opened, in order. */
  readonly opened: OpenedRequest[] = [];
  /** Clock in Unix seconds, for the `exp` claim. */
  nowSeconds: () => number = () => Math.floor(Date.now() / 1000);

  readonly #relayKeys = new Map<string, SimKeyPair>();
  readonly #pairings = new Map<string, { eid: Uint8Array; reply: string; checks: number }>();
  readonly #approvals = new Map<string, OpenedRequest>();

  private constructor(identity: SimKeyPair, confirm: SimKeyPair, pid: Uint8Array, label: string) {
    this.identity = identity;
    this.confirm = confirm;
    this.pid = pid;
    this.label = label;
  }

  /** A new authenticator whose stored key carries `label` (1..64 printable ASCII, OAS 9796-9802). */
  static async create(label: string, keys?: { identity: SimKeyPair; confirm: SimKeyPair; pid: Uint8Array }): Promise<SimulatedAuthenticator> {
    if (!/^[\x20-\x7e]{1,64}$/.test(label)) throw new RangeError('A pairing label is 1 to 64 printable ASCII characters');
    const identity = keys?.identity ?? (await simKeyPair());
    const confirm = keys?.confirm ?? (await simKeyPair());
    const pid = keys?.pid ?? crypto.getRandomValues(new Uint8Array(32));
    return new SimulatedAuthenticator(identity, confirm, pid, label);
  }

  #note(step: string, detail?: Record<string, unknown>): void {
    this.events.push(detail === undefined ? { step } : { step, detail });
  }

  async #newRelayKey(): Promise<string> {
    const pair = await simKeyPair();
    const text = bytesToBase64(pair.publicKey);
    this.#relayKeys.set(text, pair);
    return text;
  }

  #relayKey(epk: string): SimKeyPair {
    const pair = this.#relayKeys.get(epk);
    if (pair === undefined) throw new SimRefusal('the request was made for a key this relay did not hand out');
    return pair;
  }

  /** The relay key pair this authenticator handed out as `epk`, for a fixture. */
  relayKeyOf(epk: string): SimKeyPair {
    return this.#relayKey(epk);
  }

  /** Remember a recorded relay key pair (an offline fixture). */
  adoptRelayKey(pair: SimKeyPair): string {
    const text = bytesToBase64(pair.publicKey);
    this.#relayKeys.set(text, pair);
    return text;
  }

  /** The device identity key, or a refusal before pairing. */
  #eid(): Uint8Array {
    if (this.eid === undefined) throw new SimRefusal('not paired: the device identity key is unknown');
    return this.eid;
  }

  // --- pairing ------------------------------------------------------------------

  /**
   * The app's pairing `reply` to a device `request` made for relay key
   * `epk`: the request's MAC is checked with X25519(relay key, EID) and its
   * `aud` / `iss`; the reply echoes `jti` and is MAC-ed with X25519(app key, EID).
   */
  async pairingReply(request: string, epk: string, eidText: string): Promise<string> {
    const eid = key32(eidText, 'eid');
    const claims = await openJwt(request, await x25519(this.#relayKey(epk).privateKey, eid));
    if (claims['aud'] !== epk) throw new SimRefusal('pairing request: aud is not the relay key');
    if (claims['iss'] !== eidText) throw new SimRefusal('pairing request: iss is not the device identity key');
    key32(claims['jti'], 'pairing request jti');
    const reply = await buildJwt(
      { jti: claims['jti'], iss: bytesToBase64(this.identity.publicKey), label: this.label, epk: bytesToBase64(this.confirm.publicKey) },
      await x25519(this.identity.privateKey, eid),
    );
    this.eid = eid;
    return reply;
  }

  /** The confirmation code the device must return for `reply`: HMAC-SHA256(reply, X25519(confirmation key, EID)). */
  async expectedCode(reply: string): Promise<Uint8Array> {
    return hmac(await x25519(this.confirm.privateKey, this.#eid()), utf8Encode(reply));
  }

  /** This authenticator as the library's pairing relay. */
  pairingRelay(): PairingRelay {
    return {
      getKey: async (eid: string): Promise<string> => {
        key32(eid, 'eid');
        this.#note('pairing.getKey');
        return this.#newRelayKey();
      },
      register: async (registration: PairingRegistration): Promise<PairingHandle> => {
        const reply = await this.pairingReply(registration.request, registration.epk, registration.eid);
        counter += 1;
        const rid = `sim-pair-${counter}`;
        this.#pairings.set(rid, { eid: key32(registration.eid, 'eid'), reply, checks: 0 });
        this.#note('pairing.register', { rid });
        return { rid, link: `sim://pair/${rid}` };
      },
      check: (rid: string): Promise<PairingCheck> => {
        const pairing = this.#pairings.get(rid);
        if (pairing === undefined) return Promise.reject(new SimRefusal(`unknown pairing ${rid}`));
        pairing.checks += 1;
        this.#note('pairing.check', { rid, n: pairing.checks });
        if (pairing.checks <= this.pairingDelayChecks) return Promise.resolve({ status: 'pending' });
        return Promise.resolve({ status: 'completed', pid: bytesToBase64(this.pid), reply: pairing.reply });
      },
      finalise: async (rid: string, confirmation: PairingConfirmation): Promise<void> => {
        const pairing = this.#pairings.get(rid);
        if (pairing === undefined) throw new SimRefusal(`unknown pairing ${rid}`);
        const code = strictBase64ToBytes(confirmation.code);
        if (code === undefined || !equal(code, await this.expectedCode(pairing.reply))) throw new SimRefusal('the confirmation code does not match the reply');
        this.kid = confirmation.kid;
        this.#note('pairing.finalise', { rid, kid: confirmation.kid });
      },
    };
  }

  // --- approval -------------------------------------------------------------------

  /**
   * Open an `authreq` made for relay key `epk`: check its MAC with
   * X25519(relay key, EID) and its `aud`, then open this app's entry.
   */
  async openRequest(authreq: string, epk: string): Promise<OpenedRequest> {
    const eid = this.#eid();
    const claims = await openJwt(authreq, await x25519(this.#relayKey(epk).privateKey, eid));
    return this.openVerified(authreq, claims, epk);
  }

  /** Open this app's entry of an `authreq` whose MAC was already checked. */
  async openVerified(authreq: string, claims: Record<string, unknown>, epk: string): Promise<OpenedRequest> {
    const eid = this.#eid();
    if (claims['aud'] !== epk) throw new SimRefusal('authreq: aud is not the relay key');
    if (claims['iss'] !== bytesToBase64(eid)) throw new SimRefusal('authreq: iss is not the device identity key');
    const jti = key32(claims['jti'], 'authreq jti');
    const entries = claims['scope'];
    if (typeof entries !== 'object' || entries === null) throw new SimRefusal('authreq: scope is not an object');
    const entry = (entries as Record<string, unknown>)[bytesToBase64(this.pid)];
    if (typeof entry !== 'string') throw new SimRefusal('authreq: no entry sealed for this app');
    const scope = await openScope(entry, jti, await x25519(this.identity.privateKey, eid));
    const opened = { authreq, claims, scope, jti };
    this.opened.push(opened);
    return opened;
  }

  /** The app's `authreply` to an opened request: iss, jti, pid, the sealed scope, the request's ctx and exp. */
  async authreply(opened: OpenedRequest, options: AuthreplyOptions = {}): Promise<string> {
    const eid = this.#eid();
    const scope = options.scope ?? opened.scope.split('#')[0] ?? '';
    const claims: Record<string, unknown> = {
      iss: bytesToBase64(this.identity.publicKey),
      jti: opened.claims['jti'],
      pid: bytesToBase64(this.pid),
      scope: await sealScope(scope, opened.jti, await x25519(this.identity.privateKey, eid)),
      exp: options.exp ?? this.nowSeconds() + 900,
    };
    const ctx = options.ctx === undefined ? opened.claims['ctx'] : options.ctx;
    if (typeof ctx === 'string') claims['ctx'] = ctx;
    return buildJwt(claims, await x25519(this.identity.privateKey, eid));
  }

  /** This authenticator as the library's approval relay: it answers by {@link SimulatedAuthenticator.decision}. */
  approvalRelay(): ApprovalRelay {
    return {
      getKey: async (): Promise<string> => {
        this.#note('approval.getKey');
        return this.#newRelayKey();
      },
      submit: async (submission: ApprovalSubmission): Promise<string> => {
        const opened = await this.openRequest(submission.authreq, submission.epk);
        counter += 1;
        const handle = `sim-event-${counter}`;
        this.#approvals.set(handle, opened);
        this.#note('approval.submit', { handle, scope: opened.scope, ctx: opened.claims['ctx'], note: opened.claims['note'] });
        return handle;
      },
      check: async (handle: string): Promise<ApprovalCheck> => {
        const opened = this.#approvals.get(handle);
        if (opened === undefined) throw new SimRefusal(`unknown approval ${handle}`);
        this.#note('approval.check', { handle, decision: this.decision });
        if (this.decision === 'reject') return { status: 'rejected' };
        if (this.decision === 'expire') return { status: 'expired' };
        return { status: 'approved', authreply: await this.authreply(opened) };
      },
    };
  }
}
