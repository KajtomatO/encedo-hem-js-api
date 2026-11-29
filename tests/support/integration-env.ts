// What a device test imports: the environment helpers of device-env.ts plus the
// `describe` that skips the whole block when no device is configured.
// implements: REQ-TEST-003 — without EHEM_TEST_URL the device describes are skipped, not failed.
import { type TestContext, describe, it } from 'vitest';
import { deviceEnv } from './device-env.js';

export { DEFAULT_PACE_MS, type DeviceEnv, type DeviceTls, deviceClient, deviceEnv, deviceFetch, deviceTransport, readDeviceEnv, requireDevice } from './device-env.js';

/** `describe` for tests that need the device: skipped, not failed, without `EHEM_TEST_URL`. */
export const describeDevice = describe.skipIf(deviceEnv === undefined);

/**
 * A live test of behaviour that a later M4A step implements for firmware 1.3.1:
 * reported as `todo` with the step's id, never run; the body stays in the source
 * so that step turns it back into `it` (the list is in the STEP-M4A-060
 * evidence and must be empty by STEP-M4A-290).
 */
export function itLater(step: `STEP-M4A-${number}`, name: string, _body?: (context: TestContext) => unknown, _timeout?: number): void {
  it.todo(`${name} — todo: ${step}`);
}
