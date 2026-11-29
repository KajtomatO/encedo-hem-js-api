/**
 * Storage bindings (M3; reworked M4 for firmware 1.3.1): hide a disk of the
 * device from the USB host, or expose it read-only or read-write. The device
 * reads the disk — and for the plain unlock the access mode — from the
 * token's scope, never from the URL (OAS 248-251, 7808-7810), so each call
 * obtains the token whose scope names them.
 *
 * @packageDocumentation
 */
import { HemValidationError } from '../errors.js';
import type { CallOptions } from '../transport/transport.js';
import { explainStatus } from './auth.js';
import { type BindingContext, type OperationSpec, invoke } from './core.js';

/** A storage slot (disk) of the device: 0 or 1 (OAS 287, 7821; disk 2 exists only in DEBUG builds). */
export type StorageSlot = 0 | 1;

/** How a storage slot is exposed to the USB host. */
export type StorageAccess = 'ro' | 'rw';

/** Options of {@link StorageApi.unlock}. */
export interface UnlockOptions extends CallOptions {
  /**
   * Send the plain `GET /api/storage/unlock`, where the device takes the mode
   * from the token scope (`storage:disk<slot>` read-only,
   * `storage:disk<slot>:rw` writable; OAS 7870-7873), instead of the path
   * that names the mode (`/unlock/ro`, `/unlock/rw`). The scope and the
   * outcome are the same. Default `false`.
   */
  plainPath?: boolean | undefined;
}

export const STORAGE_LOCK: OperationSpec = {
  name: 'storage.lock',
  group: 'storage',
  method: 'GET',
  path: '/api/storage/lock',
  scope: 'storage:disk{slot}',
  tlsOnly: false,
  required: [],
  emptyResponse: true,
  mscOnly: true,
};

export const STORAGE_UNLOCK_RO: OperationSpec = {
  name: 'storage.unlock',
  group: 'storage',
  method: 'GET',
  path: '/api/storage/unlock/ro',
  scope: 'storage:disk{slot}',
  tlsOnly: false,
  required: [],
  emptyResponse: true,
  mscOnly: true,
};

export const STORAGE_UNLOCK_RW: OperationSpec = {
  ...STORAGE_UNLOCK_RO,
  path: '/api/storage/unlock/rw',
  scope: 'storage:disk{slot}:rw',
};

/** The plain unlock, read-only: the scope names no mode (OAS 7866-7873). */
export const STORAGE_UNLOCK_PLAIN_RO: OperationSpec = { ...STORAGE_UNLOCK_RO, path: '/api/storage/unlock', variant: 'ro' };

/** The plain unlock, writable: the scope ends in `:rw` (OAS 7866-7873). */
export const STORAGE_UNLOCK_PLAIN_RW: OperationSpec = { ...STORAGE_UNLOCK_RW, path: '/api/storage/unlock', variant: 'rw' };

/** Operations of this module: the lock and the three unlock paths, the plain one in both modes. */
export const STORAGE_OPERATIONS: readonly OperationSpec[] = [STORAGE_LOCK, STORAGE_UNLOCK_RO, STORAGE_UNLOCK_RW, STORAGE_UNLOCK_PLAIN_RO, STORAGE_UNLOCK_PLAIN_RW];

/** The scope refusals of both routes (OAS 7849-7856, 7905-7909, 7941-7945, 7974). */
const SCOPE_REFUSED = "the token's scope names no disk of this build, or the token has the master role";

// implements: REQ-SYS-030
const LOCK_MEANINGS: Readonly<Partial<Record<number, string>>> = {
  403: SCOPE_REFUSED,
  409: 'the device is not initialised, or a software install or disk format is in progress (a self-test failure state does not block a lock; OAS 7814-7816, 7858)',
};

// implements: REQ-SYS-031
const UNLOCK_MEANINGS: Readonly<Partial<Record<number, string>>> = {
  403: `${SCOPE_REFUSED}; or a read-write unlock without a :rw scope`,
  409: 'the device is in a self-test failure (FLS) state, is not initialised, or a software install or disk format is in progress (OAS 7880-7883, 7911)',
};

// implements: REQ-SYS-030, REQ-SYS-031
function validateSlot(slot: unknown): string {
  if (slot !== 0 && slot !== 1) throw new HemValidationError('Invalid slot: must be 0 or 1', { parameter: 'slot' });
  return String(slot);
}

/** `client.storage`: the disks of mass-storage hardware (a PPA build). */
export interface StorageApi {
  /**
   * Hide a storage slot (disk) from the USB host: it then reports no medium
   * and is set read-only (OAS 7822-7829). The slot is named by the token's
   * scope. A self-test failure state or a USB bus reset (re-plug, host
   * change, wake-up of the host) also locks disk 1 by itself and puts disk 0
   * back to its power-up mode (OAS 7830-7834). Exists only on
   * mass-storage hardware (a PPA build; `HemUnsupportedError` elsewhere).
   *
   * Device call: `GET /api/storage/lock`.
   *
   * @throws HemValidationError when `slot` is not 0 or 1; nothing is sent.
   * @throws HemForbiddenError (403) when the scope names no disk of this build, or the token has the master role (was 406 on firmware 1.2.2).
   * @throws HemDeviceStateError (409) when the device is not initialised, or a software install or disk format is in progress; a self-test failure state does not block a lock.
   * @remarks Token scope: `storage:disk<slot>`. Introduced in M3.
   */
  lock(slot: StorageSlot, options?: CallOptions): Promise<void>;

  /**
   * Expose a storage slot (disk) to the USB host, read-only (`ro`) or
   * read-write (`rw`). Slot and mode are carried by the token's scope: `ro`
   * obtains `storage:disk<slot>` and calls `GET /api/storage/unlock/ro`;
   * `rw` obtains `storage:disk<slot>:rw` and calls
   * `GET /api/storage/unlock/rw`. With `plainPath` the call sends the plain
   * `GET /api/storage/unlock` instead, with the same scope, and the device
   * takes the mode from it (OAS 7866-7873). An unlock is not lasting: a
   * self-test failure state or a USB bus reset (re-plug, host change,
   * wake-up of the host) locks disk 1 again and puts disk 0 back to its
   * power-up mode, so unlock again after it (OAS 7889-7891). Exists only on
   * mass-storage hardware (a PPA build; `HemUnsupportedError` elsewhere).
   *
   * Device calls: `GET /api/storage/unlock/ro`, `/unlock/rw` or (with
   * `plainPath`) `/unlock`, chosen from the parameters.
   *
   * @throws HemValidationError when `slot` is not 0 or 1, or `access` not `ro` or `rw`; nothing is sent.
   * @throws HemForbiddenError (403) when the scope names no disk of this build, the token has the master role, or a read-write unlock lacks the `:rw` scope (was 406 on firmware 1.2.2).
   * @throws HemDeviceStateError (409) when the device is in a self-test failure state, is not initialised, or a software install or disk format is in progress.
   * @remarks Token scope: `storage:disk<slot>` for `ro`, `storage:disk<slot>:rw` for `rw`. Introduced in M3.
   */
  unlock(slot: StorageSlot, access: StorageAccess, options?: UnlockOptions): Promise<void>;
}

/** @internal Implementation of {@link StorageApi}. */
export class StorageApiImpl implements StorageApi {
  readonly #context: BindingContext;

  /** @internal */
  constructor(context: BindingContext) {
    this.#context = context;
  }

  // implements: REQ-SYS-030
  async lock(slot: StorageSlot, options?: CallOptions): Promise<void> {
    const params = { slot: validateSlot(slot) };
    try {
      await invoke(this.#context, STORAGE_LOCK, { params }, options);
    } catch (error) {
      throw explainStatus(STORAGE_LOCK.name, error, LOCK_MEANINGS);
    }
  }

  // implements: REQ-SYS-031
  async unlock(slot: StorageSlot, access: StorageAccess, options?: UnlockOptions): Promise<void> {
    const params = { slot: validateSlot(slot) };
    if (access !== 'ro' && access !== 'rw') throw new HemValidationError('Invalid access: must be ro or rw', { parameter: 'access' });
    const plain = options?.plainPath;
    if (plain !== undefined && typeof plain !== 'boolean') throw new HemValidationError('Invalid plainPath: must be a boolean', { parameter: 'plainPath' });
    const spec = plain === true ? (access === 'rw' ? STORAGE_UNLOCK_PLAIN_RW : STORAGE_UNLOCK_PLAIN_RO) : access === 'rw' ? STORAGE_UNLOCK_RW : STORAGE_UNLOCK_RO;
    try {
      await invoke(this.#context, spec, { params }, options);
    } catch (error) {
      throw explainStatus(spec.name, error, UNLOCK_MEANINGS);
    }
  }
}
