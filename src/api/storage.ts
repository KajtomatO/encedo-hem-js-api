/**
 * Storage bindings (M3): hide a storage slot from the USB host, or expose it
 * read-only or read-write. The device reads the slot — and for unlock the
 * access mode — from the token's scope, never from the URL, so each call
 * obtains the token whose scope names them.
 *
 * @packageDocumentation
 */
import { HemValidationError } from '../errors.js';
import type { CallOptions } from '../transport/transport.js';
import { type BindingContext, type OperationSpec, invoke } from './core.js';

/** A storage slot of the device: 0 or 1. */
export type StorageSlot = 0 | 1;

/** How a storage slot is exposed to the USB host. */
export type StorageAccess = 'ro' | 'rw';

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

/**
 * Operations of this module. The plain `GET /api/storage/unlock`, where the
 * mode follows from the scope alone, is covered by {@link StorageApi.unlock}
 * through the two suffixed paths and is not bound separately.
 */
export const STORAGE_OPERATIONS: readonly OperationSpec[] = [STORAGE_LOCK, STORAGE_UNLOCK_RO, STORAGE_UNLOCK_RW];

// implements: REQ-SYS-030, REQ-SYS-031
function validateSlot(slot: unknown): string {
  if (slot !== 0 && slot !== 1) throw new HemValidationError('Invalid slot: must be 0 or 1', { parameter: 'slot' });
  return String(slot);
}

/** `client.storage`: the SD-card slots of mass-storage hardware. */
export interface StorageApi {
  /**
   * Hide a storage slot from the USB host: it is ejected from USB mass
   * storage and forced read-only. The slot is named by the token's scope.
   * Exists only on mass-storage hardware (`HemUnsupportedError` elsewhere).
   * The firmware's storage handlers read an uninitialised value
   * (https://github.com/KajtomatO/encedo-hem-c-api), so their behaviour is
   * not fully predictable; what the device does is recorded at M3B.
   *
   * Device call: `GET /api/storage/lock`.
   *
   * @throws HemOperationFailedError (406) when the device rejects the slot in the scope.
   * @remarks Token scope: `storage:disk<slot>`. Introduced in M3.
   */
  lock(slot: StorageSlot, options?: CallOptions): Promise<void>;

  /**
   * Expose a storage slot to the USB host, read-only (`ro`) or read-write
   * (`rw`). Slot and mode are carried by the token's scope: `ro` obtains
   * `storage:disk<slot>` and calls `GET /api/storage/unlock/ro`; `rw`
   * obtains `storage:disk<slot>:rw` and calls `GET /api/storage/unlock/rw`.
   * The plain `GET /api/storage/unlock` of the reference is not called:
   * sources differ on which paths the firmware's clients use, and the
   * handlers read an uninitialised value
   * (https://github.com/KajtomatO/encedo-hem-c-api); which variants the
   * device accepts is recorded at M3B. Exists only on mass-storage hardware
   * (`HemUnsupportedError` elsewhere).
   *
   * @throws HemOperationFailedError (406) when the scope lacks the mode the path needs, or the slot is invalid.
   * @remarks Token scope: `storage:disk<slot>` for `ro`, `storage:disk<slot>:rw` for `rw`. Introduced in M3.
   */
  unlock(slot: StorageSlot, access: StorageAccess, options?: CallOptions): Promise<void>;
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
    await invoke(this.#context, STORAGE_LOCK, { params: { slot: validateSlot(slot) } }, options);
  }

  // implements: REQ-SYS-031
  async unlock(slot: StorageSlot, access: StorageAccess, options?: CallOptions): Promise<void> {
    const params = { slot: validateSlot(slot) };
    if (access !== 'ro' && access !== 'rw') throw new HemValidationError('Invalid access: must be ro or rw', { parameter: 'access' });
    await invoke(this.#context, access === 'rw' ? STORAGE_UNLOCK_RW : STORAGE_UNLOCK_RO, { params }, options);
  }
}
