/**
 * Validators for the hard input limits of the HEM API contract
 * (ref/api/hem-api-1.3.1.yaml; request limits OAS 95-111). Each one
 * raises {@link HemValidationError} naming the parameter, before anything
 * is sent, and never echoes the offending value. Validators never alter
 * caller data, except that a key id is normalised to lower case.
 *
 * @packageDocumentation
 */
import { HemValidationError } from '../errors.js';
import { strictBase64ToBytes } from './base64.js';
import { utf8Length } from './utf8.js';

/** Largest serialised JSON request body the device accepts, in bytes (OAS 104). */
export const MAX_JSON_BODY_BYTES = 7300;
/** Most structural JSON tokens (`{` `[` `,` `:` outside strings) a request body may hold (OAS 105). */
export const MAX_JSON_TOKENS = 128;
/** Deepest nesting of objects and arrays in a request body; the outermost value is level 1 (OAS 106). */
export const MAX_JSON_DEPTH = 8;
/** Largest key label, in printable ASCII characters (OAS 11397-11404). */
export const MAX_LABEL_LENGTH = 64;
/** Largest key description, in bytes (OAS 11406-11415). */
export const MAX_DESCRIPTION_BYTES = 128;
/** Largest message for a crypto operation, in bytes (OAS 5391, 5819, 6091, 6384). */
export const MAX_MESSAGE_BYTES = 2048;
/** Largest ciphertext of a decrypt or an unwrap, in bytes: a message plus one AES block (OAS 6239, 6524). */
export const MAX_CIPHERTEXT_BYTES = 2064;

const KID = /^[0-9a-fA-F]{32}$/;
const PRINTABLE_ASCII = /^[\x20-\x7e]*$/;

function fail(parameter: string, problem: string): never {
  throw new HemValidationError(`Invalid ${parameter}: ${problem}`, { parameter });
}

function requireBytes(value: unknown, parameter: string): asserts value is Uint8Array {
  if (!(value instanceof Uint8Array)) fail(parameter, 'must be a Uint8Array');
}

/** A key id: exactly 32 hexadecimal characters. Returns it in lower case. */
// implements: REQ-API-005
export function validateKid(kid: unknown, parameter = 'kid'): string {
  if (typeof kid !== 'string' || !KID.test(kid)) fail(parameter, 'must be exactly 32 hexadecimal characters');
  return kid.toLowerCase();
}

/**
 * Text limited in bytes: its UTF-8 encoding must be `min` to `max` bytes
 * long. With `printable`, only printable ASCII (0x20..0x7E) is allowed, so
 * a byte is a character. Returns the text unchanged.
 */
// implements: REQ-API-020
export function validateText(value: unknown, parameter: string, { min, max, printable = false }: { min: number; max: number; printable?: boolean }): string {
  if (typeof value !== 'string') fail(parameter, 'must be a string');
  if (printable) {
    if (!PRINTABLE_ASCII.test(value)) fail(parameter, 'must contain only printable ASCII characters');
    if (value.length < min || value.length > max) fail(parameter, `must be ${min} to ${max} characters long`);
    return value;
  }
  const size = utf8Length(value);
  if (size < min || size > max) fail(parameter, `must be ${min} to ${max} bytes long as UTF-8 (is ${size})`);
  return value;
}

/** A key label: 1 to 64 printable ASCII characters (OAS 11397-11404). */
// implements: REQ-API-005
export function validateLabel(label: unknown, parameter = 'label'): string {
  return validateText(label, parameter, { min: 1, max: MAX_LABEL_LENGTH, printable: true });
}

/** The reserved description prefix of a pairing record: the ASCII bytes `EXTAID` (OAS 481-483, 11285-11295). */
const RESERVED_DESCRIPTION_PREFIX = Uint8Array.from([0x45, 0x58, 0x54, 0x41, 0x49, 0x44]);

/**
 * Refuse a description whose first six bytes are `EXTAID`: firmware 1.3.1
 * reserves the prefix for paired authenticator apps and answers 400 in
 * create, import, derive and update (OAS 478-483, 4767-4768, 4915,
 * 5038-5040, 5170-5172). Only the prefix counts: `EXTAI`, or `EXTAID` later
 * in the description, is ordinary.
 */
// implements: REQ-KEY-014
function refuseReservedPrefix(description: Uint8Array, parameter: string): Uint8Array {
  if (description.length >= RESERVED_DESCRIPTION_PREFIX.length && RESERVED_DESCRIPTION_PREFIX.every((byte, i) => description[i] === byte)) {
    fail(parameter, 'must not start with the reserved prefix EXTAID (the description of a paired authenticator app)');
  }
  return description;
}

/**
 * A key description as key update takes it: at most 128 bytes
 * (OAS 11406-11415), not starting with the reserved `EXTAID`. An empty one
 * is allowed here; it is the key update's way to remove the description
 * (OAS 478-480). Where the description is optional, use
 * {@link validateKeyDescription}.
 */
// implements: REQ-API-005, REQ-KEY-014
export function validateDescription(description: unknown, parameter = 'descr'): Uint8Array {
  requireBytes(description, parameter);
  if (description.length > MAX_DESCRIPTION_BYTES) fail(parameter, `must be at most ${MAX_DESCRIPTION_BYTES} bytes`);
  return refuseReservedPrefix(description, parameter);
}

/**
 * The optional description of key create, import and derive: `undefined`
 * stays `undefined`; a given one is 1 to 128 bytes (OAS 11406-11415; an
 * empty one is refused, REQ-API-019) and must not start with the reserved
 * `EXTAID` (REQ-KEY-014).
 */
// implements: REQ-API-005, REQ-API-019, REQ-KEY-014
export function validateKeyDescription(description: unknown, parameter = 'descr'): Uint8Array | undefined {
  const bytes = validateOptionalBytes(description, parameter, MAX_DESCRIPTION_BYTES);
  return bytes === undefined ? undefined : refuseReservedPrefix(bytes, parameter);
}

/**
 * A key search pattern: 1 to 128 bytes (OAS 4424, 11426-11435). It is not
 * a description, so the `EXTAID` refusal does not apply: `^EXTAID` is how
 * pairing records are found (OAS 4472-4475).
 */
// implements: REQ-KEY-003, REQ-API-005
export function validateSearchPattern(pattern: unknown, parameter = 'descr'): Uint8Array {
  requireBytes(pattern, parameter);
  if (pattern.length === 0) fail(parameter, 'must not be empty');
  if (pattern.length > MAX_DESCRIPTION_BYTES) fail(parameter, `must be at most ${MAX_DESCRIPTION_BYTES} bytes`);
  return pattern;
}

/**
 * An optional binary parameter: `undefined` stays `undefined`; a given
 * value must be a non-empty `Uint8Array` of at most `max` bytes. Firmware
 * 1.3.1 refuses a present but empty optional binary field with 400, and
 * absence is how to say "none" (OAS 5343-5346, 11662-11679, 12730).
 */
// implements: REQ-API-019
export function validateOptionalBytes(value: unknown, parameter: string, max?: number): Uint8Array | undefined {
  if (value === undefined) return undefined;
  requireBytes(value, parameter);
  if (value.length === 0) fail(parameter, 'must not be empty; omit it for none');
  if (max !== undefined && value.length > max) fail(parameter, `must be at most ${max} bytes`);
  return value;
}

/**
 * A message for a crypto operation: at most `max` bytes (2048 by default;
 * {@link MAX_CIPHERTEXT_BYTES} for a decrypt or unwrap ciphertext), and not
 * empty unless `allowEmpty`.
 */
// implements: REQ-API-005
export function validateMessage(message: unknown, parameter = 'msg', { allowEmpty = false, max = MAX_MESSAGE_BYTES }: { allowEmpty?: boolean; max?: number } = {}): Uint8Array {
  requireBytes(message, parameter);
  if (message.length === 0 && !allowEmpty) fail(parameter, 'must not be empty');
  if (message.length > max) fail(parameter, `must be at most ${max} bytes`);
  return message;
}

/**
 * Base64 text the library would forward to the device: it must be strict
 * canonical standard base64 (OAS 362-366), and decode to exactly `bytes`
 * bytes when given. Returns the text unchanged (strict base64 is canonical).
 */
// implements: REQ-API-018
export function validateBase64(value: unknown, parameter: string, { bytes }: { bytes?: number } = {}): string {
  const decoded = typeof value === 'string' ? strictBase64ToBytes(value) : undefined;
  const form = 'canonical padded standard base64 (no URL-safe alphabet, no whitespace)';
  if (decoded === undefined) fail(parameter, bytes === undefined ? `must be ${form}` : `must be ${form} of ${bytes} bytes`);
  if (bytes !== undefined && decoded.length !== bytes) fail(parameter, `must be ${form} of ${bytes} bytes`);
  return value as string;
}

/**
 * A serialised JSON request body: at most 7300 bytes as UTF-8 (413 above,
 * OAS 104), at most 128 structural tokens — `{` `[` `,` `:` outside
 * strings — and at most 8 levels of objects and arrays (both 400,
 * OAS 105-106). Returns the body unchanged.
 */
// implements: REQ-API-005
export function validateBodySize(json: string, parameter = 'body'): string {
  const size = utf8Length(json);
  if (size > MAX_JSON_BODY_BYTES) fail(parameter, `request body is ${size} bytes; the device accepts at most ${MAX_JSON_BODY_BYTES}`);
  let tokens = 0;
  let depth = 0;
  let deepest = 0;
  let inString = false;
  for (let i = 0; i < json.length; i += 1) {
    const c = json.charCodeAt(i);
    if (inString) {
      if (c === 0x5c) i += 1; // backslash: skip the escaped character
      else if (c === 0x22) inString = false;
      continue;
    }
    if (c === 0x22) inString = true;
    else if (c === 0x7b || c === 0x5b) {
      tokens += 1;
      depth += 1;
      if (depth > deepest) deepest = depth;
    } else if (c === 0x7d || c === 0x5d) depth -= 1;
    else if (c === 0x2c || c === 0x3a) tokens += 1;
  }
  if (tokens > MAX_JSON_TOKENS) fail(parameter, `request body has ${tokens} structural JSON tokens; the device accepts at most ${MAX_JSON_TOKENS}`);
  if (deepest > MAX_JSON_DEPTH) fail(parameter, `request body is nested ${deepest} levels deep; the device accepts at most ${MAX_JSON_DEPTH}`);
  return json;
}
