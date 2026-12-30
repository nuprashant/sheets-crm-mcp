import { setTimeout as delay } from "node:timers/promises";
import { httpStatus, UserFacingError } from "./errors.js";

export const RETRY_DELAYS_MS: readonly number[] = [1000, 2000, 4000];

const isRetryable = (status: number | undefined): status is number =>
  status === 429 || (status !== undefined && status >= 500 && status <= 599);

/**
 * Calls fn, retrying on HTTP 429 and 5xx after 1s, 2s and 4s. Any other error
 * is rethrown at once. Tests pass their own sleep to avoid real waiting.
 */
export async function withRetry<T>(
  fn: () => Promise<T>,
  sleep: (ms: number) => Promise<unknown> = delay,
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (error) {
      const status = httpStatus(error);
      if (!isRetryable(status)) throw error;

      const wait = RETRY_DELAYS_MS[attempt];
      if (wait === undefined) {
        const reason =
          status === 429
            ? "The Google API rate limit was hit. Wait a minute, then try again."
            : "Google is having a temporary problem. Try again in a few minutes.";
        throw new UserFacingError(
          `Gave up reading the sheet after ${attempt + 1} attempts (HTTP ${status}). ${reason}`,
        );
      }
      await sleep(wait);
    }
  }
}
