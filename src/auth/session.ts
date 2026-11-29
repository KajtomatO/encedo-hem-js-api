/**
 * The session engine: tokens cached per scope set, a call served by any
 * unexpired entry whose set holds every value it needs, renewed on demand
 * before it expires, attached only to operations that declare a scope.
 *
 * @packageDocumentation
 */
import { redact, type TokenProvider } from '../api/core.js';
import { base64UrlToBytes } from '../codec/base64.js';
import { utf8Decode } from '../codec/utf8.js';
import { HemAbortError, HemError, HemUnauthenticatedError, HemUnsupportedError } from '../errors.js';
import type { CallOptions } from '../transport/transport.js';
import type { LoginKey } from './ejwt.js';
import type { Clock, IssuedToken } from './login.js';
import { type Scope, asRequested, checkScope, scopeSetKey } from './scope.js';

/** Seconds before a token's expiry at which it is no longer used. */
export const RENEWAL_MARGIN_SECONDS = 60;

/**
 * Lifetime assumed for a token whose `exp` cannot be read and for which no
 * expiry was requested (a mobile approval): the device's own default for a
 * token without `exp` (OAS 231, 1455-1458).
 */
export const FALLBACK_TOKEN_LIFETIME_SECONDS = 300;

/** The scope the any-token posture logs in for when nothing is cached (REQ-AUTH-030). */
export const ANY_TOKEN_LOGIN_SCOPE = 'keymgmt:list';

/**
 * The role the device granted, from the `sub` claim of the issued token:
 * `U` is the user, `M` the master, anything else a paired mobile app
 * identified by that value.
 */
export type Role = { readonly kind: 'user' } | { readonly kind: 'master' } | { readonly kind: 'app'; readonly id: string };

/**
 * A session as reported to the caller: the scope asked for, every value of
 * the token that serves it, the role the device granted and the expiry —
 * never the token itself.
 */
export interface SessionInfo {
  /** The scope as it was asked for: a string for one value, an array (in the caller's order) for a set. */
  readonly scope: Scope;
  /**
   * Every scope value of the token that serves the request, in the order it
   * was obtained for — the asked-for values, or more when a cached token of
   * a larger set covers them.
   */
  readonly scopes: readonly string[];
  /** The role from the token's `sub` claim; `undefined` when the token carries none. */
  readonly role: Role | undefined;
  /**
   * Expiry in Unix seconds: the token's `exp` claim, else the expiry that was
   * requested, else 300 seconds after the token arrived.
   */
  readonly expiresAt: number;
}

/** Something that can obtain a token for a scope set: passphrase login or mobile approval. */
export interface TokenSource {
  /** One acquisition for the checked values (one login or one approval). */
  acquire(scopes: readonly string[], options: CallOptions): Promise<IssuedToken>;
  /** Forget every credential. */
  discard(): void;
  /** Use another derived key from now on; only a passphrase source can. */
  replace?(key: LoginKey): void;
  /** The derived key this source logs in with, for the device identity `eid`; only a passphrase source has one. */
  current?(eid: string): Promise<LoginKey>;
}

interface CacheEntry {
  readonly token: string;
  /** The values the token was obtained for, in the order they were requested. */
  readonly scopes: readonly string[];
  /** Expiry, Unix seconds. */
  readonly exp: number;
  readonly sub: string | undefined;
}

interface Inflight {
  readonly scopes: readonly string[];
  readonly promise: Promise<CacheEntry>;
}

/** Claims of a JWT-shaped token, or `undefined` when it cannot be decoded. */
function decodeClaims(token: string): Record<string, unknown> | undefined {
  const payload = token.split('.')[1];
  if (payload === undefined) return undefined;
  try {
    const claims: unknown = JSON.parse(utf8Decode(base64UrlToBytes(payload)));
    return typeof claims === 'object' && claims !== null && !Array.isArray(claims) ? (claims as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

/** The caller-facing description of a cached token. */
function describe(scope: Scope, entry: CacheEntry): SessionInfo {
  return { scope, scopes: entry.scopes, role: entry.sub === undefined ? undefined : roleOf(entry.sub), expiresAt: entry.exp };
}

/** Map a `sub` claim to a role. */
export function roleOf(sub: string): Role {
  if (sub === 'U') return { kind: 'user' };
  if (sub === 'M') return { kind: 'master' };
  return { kind: 'app', id: sub };
}

/** Whether every value of `wanted` is in `held`. */
function covers(held: readonly string[], wanted: readonly string[]): boolean {
  return wanted.every((value) => held.includes(value));
}

/**
 * Wait for a shared promise on behalf of one caller: the caller's abort
 * rejects only this caller's wait, never the shared work.
 */
function waitFor<T>(shared: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  if (!signal) return shared;
  const abort = (): HemAbortError => new HemAbortError('auth.login: cancelled by the caller', { operation: 'auth.login', cause: signal.reason });
  if (signal.aborted) return Promise.reject(abort());
  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => reject(abort());
    signal.addEventListener('abort', onAbort, { once: true });
    shared.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

/** Whether a secret string appears anywhere in an error's visible form. */
function mentions(error: HemError, secret: string): boolean {
  return [error.message, error.bodyText ?? '', JSON.stringify(error), String(error.cause ?? '')].some((text) => text.includes(secret));
}

const is401 = (error: unknown): boolean => error instanceof HemUnauthenticatedError && error.status === 401;

/**
 * Token cache and acquisition for one client. Tokens live in memory only,
 * one entry per scope set; a lookup is served by any unexpired entry whose
 * set contains every value it needs. No timer runs in the background.
 */
// implements: REQ-AUTH-004, REQ-AUTH-005, REQ-AUTH-007, REQ-AUTH-011
export class Session implements TokenProvider {
  readonly #source: TokenSource | null;
  readonly #now: Clock;
  /** Entries by order-independent set key; insertion order is the order they were obtained in. */
  readonly #cache = new Map<string, CacheEntry>();
  /** Acquisitions in flight, one per set, shared by every caller whose values the set covers. */
  readonly #inflight = new Map<string, Inflight>();
  #loggedOut = false;
  #role: Role | undefined;

  constructor(source: TokenSource | null, now: Clock) {
    this.#source = source;
    this.#now = now;
  }

  /** The role of the most recently issued token; `undefined` before the first login. */
  get role(): Role | undefined {
    return this.#role;
  }

  /** The cached sets, each as its values sorted and joined by spaces. */
  get cachedScopes(): string[] {
    return [...this.#cache.keys()];
  }

  #usable(entry: CacheEntry): boolean {
    return entry.exp - this.#now() / 1000 > RENEWAL_MARGIN_SECONDS;
  }

  /** The most recently obtained usable entry whose set holds every value of `values`. */
  #lookup(values: readonly string[]): CacheEntry | undefined {
    let found: CacheEntry | undefined;
    for (const entry of this.#cache.values()) if (this.#usable(entry) && covers(entry.scopes, values)) found = entry;
    return found;
  }

  /** Remove `entry` if it is still cached. */
  #drop(entry: CacheEntry): void {
    const key = scopeSetKey(entry.scopes);
    if (this.#cache.get(key) === entry) this.#cache.delete(key);
  }

  /** Drop every cached entry whose set contains `value`. */
  // implements: REQ-KEY-007 — the per-key token of a deleted key is not kept, also inside a larger set.
  forget(value: string): void {
    for (const [key, entry] of this.#cache) if (entry.scopes.includes(value)) this.#cache.delete(key);
  }

  /** Whether a usable cached token covers `scope` (a value or a set). */
  has(scope: Scope): boolean {
    const values = typeof scope === 'string' ? [scope] : scope;
    return this.#lookup(values) !== undefined;
  }

  /** Whether any usable token is cached. */
  // implements: REQ-AUTH-030
  hasAny(): boolean {
    return this.#lookup([]) !== undefined;
  }

  /** Drop every cached token and keep the credential: the next call logs in again. */
  // implements: REQ-API-013 — tokens die when the device restarts.
  forgetAll(): void {
    this.#cache.clear();
  }

  /**
   * The credential is now `key` (the device's user key was rotated to it)
   * and every cached token is dropped; the next call logs in with it.
   */
  // implements: REQ-SYS-013
  replaceCredential(key: LoginKey): void {
    if (!this.#source?.replace) throw new HemUnsupportedError('Only a passphrase client can change the passphrase', { operation: 'auth.changePassphrase' });
    this.#source.replace(key);
    this.#cache.clear();
    this.#inflight.clear();
  }

  /** Whether the credential is a passphrase-derived key the session can use as a proof (not a mobile approval, not none). */
  get holdsKey(): boolean {
    return !this.#loggedOut && this.#source?.current !== undefined;
  }

  /**
   * The derived key the session logs in with, for the device identity
   * `eid` — the current user key of a user-role session, which a user-key
   * change must prove (OAS 2247-2255).
   */
  // implements: REQ-SYS-013
  currentKey(eid: string): Promise<LoginKey> {
    this.#ensureLoggedIn();
    if (!this.#source?.current) return Promise.reject(new HemUnsupportedError('Only a passphrase client can change the passphrase', { operation: 'auth.changePassphrase' }));
    return this.#source.current(eid);
  }

  /** Discard the credential and every cached token. Authenticated calls fail afterwards. */
  logout(): void {
    this.#loggedOut = true;
    this.#cache.clear();
    this.#inflight.clear();
    this.#role = undefined;
    this.#source?.discard();
  }

  /**
   * A usable token for `scope` — a cached one covering it, else one
   * acquisition for the whole value or set — described without the token.
   */
  // implements: REQ-AUTH-027, REQ-AUTH-029
  async login(scope: Scope, options: CallOptions = {}): Promise<SessionInfo> {
    const values = checkScope(scope);
    return describe(asRequested(scope, values), await this.#token(values, options));
  }

  /**
   * Run `send` with a token covering `scope`. After a 401 the entry whose
   * token was sent is discarded, its whole set obtained again in one
   * acquisition, and `send` repeated exactly once — unless `repeat` is
   * `false`, when the 401 is raised after the entry is discarded.
   */
  // implements: REQ-AUTH-008, REQ-AUTH-028
  // implements: REQ-SYS-013 — `repeat: false` for a request with a single-use value: the dead token is dropped, nothing is sent again.
  async withToken<T>(scope: Scope, options: CallOptions, send: (bearer: string) => Promise<T>, repeat = true): Promise<T> {
    const values = checkScope(scope);
    let entry = await this.#token(values, options);
    try {
      return await this.#send(entry, send);
    } catch (error) {
      if (!is401(error)) throw error;
      if (!repeat) {
        this.#drop(entry);
        throw error;
      }
      // Tokens die when the device reboots; the 401 is how the client finds out. The set comes back with one login.
      this.#drop(entry);
      entry = await this.#renew(entry.scopes, options);
      try {
        return await this.#send(entry, send);
      } catch (retryError) {
        // The repeated call failed too: a token the device has just rejected is never kept.
        if (is401(retryError)) this.#drop(entry);
        throw retryError;
      }
    }
  }

  /**
   * Run `send` with any valid token: the most recently obtained usable one,
   * else a token for {@link ANY_TOKEN_LOGIN_SCOPE} through the normal
   * acquisition. After a 401 that entry is dropped, a new token for its
   * set is obtained (never another cached one) and the call repeated once.
   */
  // implements: REQ-AUTH-030, REQ-SYS-037
  async withAnyToken<T>(options: CallOptions, send: (bearer: string) => Promise<T>): Promise<T> {
    let entry = await this.#anyToken(options);
    try {
      return await this.#send(entry, send);
    } catch (error) {
      if (!is401(error)) throw error;
      this.#drop(entry);
      entry = await this.#renew(entry.scopes, options);
      try {
        return await this.#send(entry, send);
      } catch (retryError) {
        if (is401(retryError)) this.#drop(entry);
        throw retryError;
      }
    }
  }

  #anyToken(options: CallOptions): Promise<CacheEntry> {
    this.#ensureLoggedIn();
    const cached = this.#lookup([]);
    return cached ? Promise.resolve(cached) : this.#token([ANY_TOKEN_LOGIN_SCOPE], options);
  }

  async #send<T>(entry: CacheEntry, send: (bearer: string) => Promise<T>): Promise<T> {
    try {
      return await send(entry.token);
    } catch (error) {
      // implements: REQ-API-009 — an error that somehow quotes the token loses its body.
      throw error instanceof HemError && mentions(error, entry.token) ? redact(error) : error;
    }
  }

  #ensureLoggedIn(): void {
    if (this.#loggedOut) {
      throw new HemUnauthenticatedError('Logged out: the credential and all tokens were discarded', { operation: 'auth.login' });
    }
  }

  /**
   * A new token for `values` after the device rejected one. No cached entry
   * is used: a 401 on an unexpired token means the per-boot session key
   * changed (reboot or remote lock, OAS 216-221), so every token cached
   * before it is just as dead. An acquisition in flight is joined.
   */
  // implements: REQ-AUTH-008, REQ-AUTH-030
  #renew(values: readonly string[], options: CallOptions): Promise<CacheEntry> {
    this.#ensureLoggedIn();
    if (!this.#source) throw new HemUnsupportedError('This client has no credentials for authenticated operations');
    return waitFor(this.#shared(values, options), options.signal);
  }

  /** A usable entry covering `values`: a cached one unless within the renewal margin, else one acquisition. */
  async #token(values: readonly string[], options: CallOptions): Promise<CacheEntry> {
    this.#ensureLoggedIn();
    const cached = this.#lookup(values);
    if (cached) return cached;
    // An entry for exactly this set that is inside its margin is replaced by the new acquisition.
    const stale = this.#cache.get(scopeSetKey(values));
    if (stale) this.#drop(stale);
    if (!this.#source) throw new HemUnsupportedError('This client has no credentials for authenticated operations');
    return waitFor(this.#shared(values, options), options.signal);
  }

  /**
   * The acquisition in flight whose set covers `values`, or a new one for
   * exactly `values`. It is not tied to any caller's signal, and a failure
   * is not remembered.
   */
  // implements: REQ-AUTH-013, REQ-AUTH-029, REQ-NET-005
  #shared(values: readonly string[], options: CallOptions): Promise<CacheEntry> {
    for (const pending of this.#inflight.values()) if (covers(pending.scopes, values)) return pending.promise;
    const key = scopeSetKey(values);
    const promise = this.#acquire(values, { timeoutMs: options.timeoutMs });
    const pending: Inflight = { scopes: values, promise };
    this.#inflight.set(key, pending);
    const clear = (): void => {
      if (this.#inflight.get(key) === pending) this.#inflight.delete(key);
    };
    promise.then(clear, clear);
    return promise;
  }

  async #acquire(values: readonly string[], options: CallOptions): Promise<CacheEntry> {
    const issued = await (this.#source as TokenSource).acquire(values, options);
    return this.#remember(values, issued);
  }

  /**
   * Cache a token obtained outside the session's own acquisition (a redeemed
   * mobile approval, the provisioning token) under the scope it was
   * requested for.
   */
  store(scope: Scope, issued: IssuedToken): SessionInfo {
    const values = checkScope(scope);
    return describe(asRequested(scope, values), this.#remember(values, issued));
  }

  #remember(values: readonly string[], issued: IssuedToken): CacheEntry {
    const claims = decodeClaims(issued.token);
    const claimed = claims?.['exp'];
    // implements: REQ-AUTH-004 — a finite expiry always: the claim, else the requested one, else the device's 5-minute default.
    const exp =
      typeof claimed === 'number' && Number.isFinite(claimed)
        ? claimed
        : issued.requestedExp ?? Math.floor(this.#now() / 1000) + FALLBACK_TOKEN_LIFETIME_SECONDS;
    const sub = typeof claims?.['sub'] === 'string' ? claims['sub'] : undefined;
    const entry: CacheEntry = { token: issued.token, scopes: values, exp, sub };
    this.#ensureLoggedIn();
    const key = scopeSetKey(values);
    // Re-inserted, so the newest entry is last in the map's order.
    this.#cache.delete(key);
    this.#cache.set(key, entry);
    // implements: REQ-AUTH-010
    if (sub !== undefined) this.#role = roleOf(sub);
    return entry;
  }
}
