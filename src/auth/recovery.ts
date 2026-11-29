/**
 * "Recover once through check-in": when an operation fails because the
 * device clock is unset or has drifted, run one check-in (which sets the
 * clock) and try the operation once more.
 *
 * On firmware 1.3.1 the check-in sets the clock only from an `iat` inside
 * 1 631 050 000 .. 4 102 444 800, after its reply (OAS 1951-1960), so a
 * check-in that answers `OK` can leave the clock unset; the retried
 * operation then fails again and that failure is reported. A check-in whose
 * result is the lock action `L` drops every cached token
 * (`system.postCheckin`); the retry then logs in again, which the locked
 * user account is refused until power-up (OAS 1914-1922).
 *
 * @packageDocumentation
 */
import { copyError, HemError } from '../errors.js';
import type { CallOptions } from '../transport/transport.js';

/** Runs one complete check-in. */
export type CheckinRunner = (options: CallOptions) => Promise<unknown>;

/** Largest tolerated difference between device and local time, in seconds. */
export const DRIFT_TOLERANCE_SECONDS = 60;

/**
 * Below this a challenge `exp` is not a clock reading: with `trusted_ts`
 * off and the RTC not set the device clock is its uptime, so the challenge
 * `exp` is uptime + 60 (OAS 9387-9389); it is also the contract's own lower
 * bound for a login `iat` that sets the clock (OAS 741-742), and the floor
 * https://github.com/KajtomatO/encedo-hem-c-api uses for the same rule.
 */
export const EPOCH_FLOOR_SECONDS = 1_631_050_000;

/**
 * Whether a challenge's `exp` (device time + 60 s) shows that the device
 * clock differs from local time by more than {@link DRIFT_TOLERANCE_SECONDS}.
 * An `exp` below {@link EPOCH_FLOOR_SECONDS} is an uptime value and never
 * evidence: such a device accepts every epoch `exp`, so its 401 is a wrong
 * passphrase.
 */
// implements: REQ-AUTH-009
export function showsDrift(challengeExp: number, localNowMs: number): boolean {
  if (challengeExp < EPOCH_FLOOR_SECONDS) return false;
  const deviceNow = challengeExp - 60;
  return Math.abs(deviceNow - localNowMs / 1000) > DRIFT_TOLERANCE_SECONDS;
}

/** A copy of `error` with `cause` attached. */
function withCause(error: unknown, cause: unknown): unknown {
  return error instanceof HemError ? copyError(error, { cause }) : error;
}

/** Runs an operation with at most one recovery check-in. */
// implements: REQ-AUTH-009
export class ClockRecovery {
  readonly #checkin: CheckinRunner | null;

  /** `checkin` is `null` when recovery is switched off or no check-in relay is configured. */
  constructor(checkin: CheckinRunner | null) {
    this.#checkin = checkin;
  }

  /** Whether a recovery check-in can be run at all. */
  get available(): boolean {
    return this.#checkin !== null;
  }

  /**
   * Run `attempt`. If it fails with an error for which `isClockError` holds,
   * run one check-in and `attempt` once more; a second failure is reported
   * as it is. Without a check-in, or when the check-in fails, the first error
   * is reported (with the check-in failure as its `cause`).
   */
  async once<T>(attempt: () => Promise<T>, isClockError: (error: unknown) => boolean, options: CallOptions): Promise<T> {
    try {
      return await attempt();
    } catch (error) {
      if (!this.#checkin || !isClockError(error)) throw error;
      try {
        await this.#checkin(options);
      } catch (checkinError) {
        throw withCause(error, checkinError);
      }
      return attempt();
    }
  }
}
