/**
 * Result of a verify operation, read fail-closed. Firmware 1.3.1 answers
 * every valid verify request with 200 and `{"verified": true}` or
 * `{"verified": false}` — "clients must read the field" (OAS 339,
 * 5443-5447, 5870-5874, 7722-7728); each reply schema requires the field
 * (OAS 11796-11806, 12013-12021, 12771-12777). Only a JSON boolean `true`
 * in a 200 reply is a match. Any other reply raises: a non-200 status
 * carries its own error class (REQ-API-002) and is never read as `false`;
 * a 200 whose `verified` is missing, `null`, not a boolean or given twice,
 * an empty body and a body that is not one JSON object are
 * `HemProtocolError`.
 *
 * @packageDocumentation
 */
import { HemProtocolError } from '../errors.js';
import type { CallOptions, TransportResponse } from '../transport/transport.js';
import { type BindingContext, type Invocation, type OperationSpec, type ResponseObject, invokeRaw, parseResponse, redact } from './core.js';

/** A verify reply: the device's verdict and the whole parsed object (OTP verify also reads `step`). */
export interface VerifyReply {
  readonly verified: boolean;
  readonly response: ResponseObject;
}

/**
 * Run a verify operation and read its verdict: see {@link readVerified}.
 * Every failure of the request — validation, TLS guard, transport, any
 * error status — propagates unchanged; nothing is turned into a verdict.
 * For a `sensitive` operation (OTP verify, whose request carries the code)
 * a malformed reply's error carries neither the body nor a cause.
 */
// implements: REQ-OPS-004, REQ-OPS-020
export async function invokeVerify(context: BindingContext, spec: OperationSpec, invocation: Invocation, options?: CallOptions): Promise<VerifyReply> {
  const response = await invokeRaw(context, spec, invocation, options);
  try {
    return readVerified(spec, response);
  } catch (error) {
    // implements: REQ-API-009
    throw spec.sensitive ? redact(error) : error;
  }
}

/**
 * Read the verdict of a completed verify reply. The spec must require
 * `verified` and must not accept an empty response.
 */
// implements: REQ-OPS-004
export function readVerified(spec: OperationSpec, response: TransportResponse): VerifyReply {
  if (spec.emptyResponse || !spec.required.includes('verified')) {
    throw new TypeError(`${spec.name}: a verify operation must require "verified" and must not accept an empty response`);
  }
  const fail = (detail: string, body?: ResponseObject): HemProtocolError =>
    new HemProtocolError(`${spec.name}: ${detail}`, { operation: spec.name, status: response.status, ...(body === undefined ? {} : { body }) });
  // Only 200 carries a verdict (OAS 339); another 2xx is not documented for these routes.
  if (response.status !== 200) throw fail(`expected HTTP 200 with a verdict, got ${response.status}`);
  // Empty, non-UTF-8, non-JSON, non-object bodies and a missing or null `verified` raise here.
  const object = parseResponse(spec, response);
  const value = object['verified'];
  if (typeof value !== 'boolean') throw fail('response field "verified" is not a boolean', object);
  // JSON.parse keeps the last of duplicate members: two `verified` members are no answer, whatever their order.
  if (topLevelKeyCount(response.text(), 'verified') !== 1) throw fail('response has more than one "verified" field', object);
  return { verified: value, response: object };
}

/**
 * How often `key` occurs as a member name of the top-level object of a JSON
 * text already known to parse as an object. Escaped names are decoded, so
 * `"verified"` counts too.
 */
function topLevelKeyCount(text: string, key: string): number {
  let count = 0;
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '{' || c === '[') depth++;
    else if (c === '}' || c === ']') depth--;
    else if (c === '"') {
      const start = i;
      for (i++; i < text.length && text[i] !== '"'; i++) if (text[i] === '\\') i++;
      const token = text.slice(start, i + 1);
      let next = i + 1;
      while (next < text.length && /\s/.test(text[next] as string)) next++;
      if (depth === 1 && text[next] === ':' && JSON.parse(token) === key) count++;
    }
  }
  return count;
}
