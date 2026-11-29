/**
 * The key-storage reclaim (defragmentation) of firmware 1.3.x (M4): the
 * dry-run report `GET /api/system/defrag/check` and the request
 * `GET /api/system/defrag/start` (OAS 3946-4120, report
 * `SystemOpsDefragReport` OAS 11169-11216). The public methods are
 * `system.defragCheck` and `system.defragStart`.
 *
 * @packageDocumentation
 */
import { HemDefragRefusedError, HemDeviceStateError, HemProtocolError, HemRemoteLockError, HemUnreachableError, copyError } from '../errors.js';
import type { CallOptions, TransportResponse } from '../transport/transport.js';
import { type BindingContext, type OperationSpec, type ResponseObject, type RestartResult, invoke, invokeRaw, parseResponse, readBoolean, readInteger, readString } from './core.js';

/**
 * The state of the RESERVED flash sector in a reclaim report (`reserved`,
 * OAS 11211-11216): `idle` no reclaim running or requested, `ours` a
 * reclaim entry (the journal of an interrupted reclaim, or a request still
 * pending), `erased` all 0xFF, `foreign` anything else (a DIAG bootloader
 * image, for example).
 *
 * @since M4
 */
export type DefragReservedState = 'idle' | 'ours' | 'erased' | 'foreign';

/**
 * The key-storage reclaim report (`SystemOpsDefragReport`, OAS
 * 11169-11216). Sizes are in bytes. The key storage is an append-only log:
 * a deleted or replaced key leaves a hole that only a reclaim removes
 * (OAS 524-529).
 *
 * @since M4
 */
export interface DefragReport {
  /** Bytes of the key log in use, broken ranges included (`used`). */
  readonly used: number;
  /** Live key records outside broken ranges (`keys`). */
  readonly keys: number;
  /** Deleted records, the holes (`deleted`). */
  readonly deleted: number;
  /** Bytes held by the deleted records (`deleted_size`); 8 KB or more does not by itself make the storage reclaimable. */
  readonly deletedSize: number;
  /** Live records that fail the record check while the chain goes on after them (`invalid`); any of them makes the reclaim start refuse with 409. */
  readonly invalid: number;
  /** Key ids stored more than once (`duplicates`); the reclaim deletes the older copy first. */
  readonly duplicates: number;
  /**
   * `true` when {@link SystemApi.defragStart} would request the reclaim
   * (202): no invalid records, and duplicates or a feasible plan (OAS
   * 11197-11200). `false` means the start answers 200 and does nothing.
   */
  readonly reclaimable: boolean;
  /** Bytes the plan frees (`reclaimable_size`); 0 when no plan is feasible or duplicates or invalid records were found. */
  readonly reclaimableSize: number;
  /**
   * Broken ranges of the key chain (`broken`, firmware 1.3.1): the keys in
   * them are lost, the others stay usable, and only a reclaim removes the
   * ranges. 0 means the chain is whole; status `keystore: "broken"`
   * ({@link SystemStatus.keyChainBroken}) points here.
   */
  readonly broken: number;
  /** Bytes in the broken ranges (`broken_size`), lost and left out by the reclaim. */
  readonly brokenSize: number;
  /** The RESERVED sector's state (`reserved`); a value the reference does not list is passed through. */
  readonly reserved: DefragReservedState | (string & {});
}

/**
 * Result of {@link SystemApi.defragStart} (REQ-SYS-039, REQ-API-013).
 * `acknowledged` is `true` when the device answered (200 or 202) and
 * `false` when the connection dropped after the request was sent.
 *
 * @since M4
 */
export interface DefragStartResult extends RestartResult {
  /**
   * `true` when the reclaim was requested and the device restarts (202), or
   * when the connection dropped before a status arrived (treated as a
   * restart); `false` when there was nothing to reclaim (200, no restart).
   */
  readonly started: boolean;
  /** The report the device took before deciding; absent when the device sent none or the connection dropped. */
  readonly report?: DefragReport;
}

/** The eleven report fields, all required by the reference (OAS 11172). */
const REPORT_FIELDS = ['used', 'keys', 'deleted', 'deleted_size', 'invalid', 'duplicates', 'reclaimable', 'reclaimable_size', 'broken', 'broken_size', 'reserved'] as const;

/**
 * `GET /api/system/defrag/check`: read-only, every build, plain HTTP
 * allowed, scope exactly `system:config` of any role. An uninitialised
 * device answers 409, so no fresh-device form (OAS 3965-3973).
 */
export const SYSTEM_DEFRAG_CHECK: OperationSpec = {
  name: 'system.defragCheck',
  group: 'system',
  method: 'GET',
  path: '/api/system/defrag/check',
  scope: 'system:config',
  tlsOnly: false,
  required: REPORT_FIELDS,
};

/**
 * `GET /api/system/defrag/start`: 202 with the report and a restart about
 * 2 s later, 200 with the report and no restart, 409 with the report when
 * records fail their check (OAS 4016-4114). The reply is parsed by the
 * call itself, since 200 and 202 differ and the body may be missing.
 */
export const SYSTEM_DEFRAG_START: OperationSpec = {
  name: 'system.defragStart',
  group: 'system',
  method: 'GET',
  path: '/api/system/defrag/start',
  scope: 'system:config',
  tlsOnly: false,
  required: [],
  emptyResponse: true,
  restarts: true,
};

export const DEFRAG_OPERATIONS: readonly OperationSpec[] = [SYSTEM_DEFRAG_CHECK, SYSTEM_DEFRAG_START];

/** A reclaim report from a parsed JSON object; a missing field or one of the wrong type raises `HemProtocolError` naming it. */
// implements: REQ-SYS-038, REQ-API-006
export function readDefragReport(spec: OperationSpec, r: ResponseObject): DefragReport {
  for (const field of REPORT_FIELDS) {
    if (r[field] === undefined || r[field] === null) throw new HemProtocolError(`${spec.name}: response field "${field}" is missing`, { operation: spec.name, body: r });
  }
  return {
    used: readInteger(spec, r, 'used'),
    keys: readInteger(spec, r, 'keys'),
    deleted: readInteger(spec, r, 'deleted'),
    deletedSize: readInteger(spec, r, 'deleted_size'),
    invalid: readInteger(spec, r, 'invalid'),
    duplicates: readInteger(spec, r, 'duplicates'),
    reclaimable: readBoolean(spec, r, 'reclaimable'),
    reclaimableSize: readInteger(spec, r, 'reclaimable_size'),
    broken: readInteger(spec, r, 'broken'),
    brokenSize: readInteger(spec, r, 'broken_size'),
    reserved: readString(spec, r, 'reserved'),
  };
}

/** The 503 of both defrag routes has two readings (OAS 357, 4008-4014, 4116-4120): the error names both. */
const RAM_503 = 'not enough free RAM for the reclaim check now (about 144 KB) — retry later; or the device is remotely locked (soft brick, OAS 357)';
const CHECK_409 = 'a software install or disk format is in progress, the device is not initialised, or the key storage is not ready';
const START_409 = `the device is in a self-test failure state (FLS), ${CHECK_409}; or records fail their check and the device could not allocate the report (OAS 4061-4062)`;

/** The device's error with the meaning of its status for this route. */
function withMeaning(error: unknown, meaning409: string): unknown {
  if (error instanceof HemRemoteLockError && error.status === 503) return copyError(error, {}, `${error.message}: ${RAM_503}`);
  if (error instanceof HemDeviceStateError && error.status === 409) return copyError(error, {}, `${error.message}: ${meaning409}`);
  return error;
}

// implements: REQ-SYS-038 — read-only; nothing in it starts a reclaim (REQ-API-012).
export async function defragCheck(context: BindingContext, options?: CallOptions): Promise<DefragReport> {
  const spec = SYSTEM_DEFRAG_CHECK;
  let r: ResponseObject;
  try {
    r = await invoke(context, spec, {}, options);
  } catch (error) {
    throw withMeaning(error, CHECK_409);
  }
  return readDefragReport(spec, r);
}

/** The report of a 200 or 202, `undefined` when the device sent no body (it could not allocate the report, OAS 4060-4062). */
function optionalReport(spec: OperationSpec, response: TransportResponse): DefragReport | undefined {
  const r = parseResponse(spec, response);
  return Object.keys(r).length === 0 ? undefined : readDefragReport(spec, r);
}

/** A 409 that carries a report (`invalid` > 0, OAS 4099-4108) becomes {@link HemDefragRefusedError}; any other error keeps its class. */
function startError(spec: OperationSpec, error: unknown): unknown {
  if (!(error instanceof HemDeviceStateError) || error.status !== 409 || typeof error.body !== 'object' || error.body === null || Array.isArray(error.body)) {
    return withMeaning(error, START_409);
  }
  let report: DefragReport;
  try {
    report = readDefragReport(spec, error.body as ResponseObject);
  } catch {
    // A JSON body that is not a report: the 409 stays as the device sent it.
    return withMeaning(error, START_409);
  }
  return new HemDefragRefusedError(`${error.message}: the reclaim is refused, ${report.invalid} record(s) fail the record check (invalid)`, {
    status: 409,
    operation: spec.name,
    body: error.body,
    ...(error.bodyText === undefined ? {} : { bodyText: error.bodyText }),
    report,
  });
}

// implements: REQ-SYS-039, REQ-API-012, REQ-API-013
export async function defragStart(context: BindingContext, options?: CallOptions): Promise<DefragStartResult> {
  const spec = SYSTEM_DEFRAG_START;
  let response: TransportResponse;
  try {
    response = await invokeRaw(context, spec, {}, options);
  } catch (error) {
    // implements: REQ-API-013 — the start request itself went out and the connection dropped; a drop
    // of the login or of a check-in before it is an error, since no reclaim was requested.
    if (error instanceof HemUnreachableError && error.requestSent !== false && error.operation === spec.name) {
      // A 200 whose body was cut off: nothing to reclaim, no restart (OAS 4068-4072), the tokens stay.
      if (error.status === 200) return { started: false, acknowledged: true };
      // A 202 whose body was cut off, or no status at all: 200 cannot be told from 202, so it counts as a restart.
      context.tokens.forgetAll();
      return { started: true, acknowledged: error.status !== undefined };
    }
    throw startError(spec, error);
  }
  if (response.status === 200) return defined({ started: false, acknowledged: true, report: optionalReport(spec, response) });
  // A 202 restarts the device about 2 s later and every token dies with it (OAS 216-221, 4074-4076); another
  // success status is not in the reference, and the tokens are dropped for it too.
  context.tokens.forgetAll();
  if (response.status !== 202) {
    throw new HemProtocolError(`${spec.name}: unexpected status ${response.status}; the reference has 200 and 202`, { operation: spec.name, status: response.status });
  }
  return defined({ started: true, acknowledged: true, report: optionalReport(spec, response) });
}

/** The result without an absent `report`. */
function defined(result: { started: boolean; acknowledged: boolean; report: DefragReport | undefined }): DefragStartResult {
  return result.report === undefined ? { started: result.started, acknowledged: result.acknowledged } : (result as DefragStartResult);
}
