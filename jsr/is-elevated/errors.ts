/**
 * Coded errors for elevation detection.
 *
 * @module @neotales/is-elevated
 * @internal
 */

/**
 * Error thrown by elevation detection operations, with a machine-readable `code`.
 *
 * @example
 * ```ts
 * import { ElevationError } from "@neotales/is-elevated";
 *
 * const error = new ElevationError("VAEL_EXAMPLE", "example failure");
 * console.log(error.code);
 * ```
 */
export class ElevationError extends Error {
  /** Machine-readable `VAEL_*` error code. */
  readonly code: string;
/**
 * Creates a {@linkcode ElevationError}.
 *
 * @param code Machine-readable error code, e.g. `"VAEL_*"`.
 * @param message Human-readable error message.
 * @param options Standard `ErrorOptions`, such as `cause`.
 * @example
 * ```ts
 * import { ElevationError } from "@neotales/is-elevated";
 *
 * const error = new ElevationError("VAEL_EXAMPLE", "example failure", { cause: new Error("root cause") });
 * console.log(error.message);
 * ```
 */
  constructor(code: string, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "ElevationError";
    this.code = code;
  }
}

/** Creates an {@linkcode ElevationError}. @internal */
export function elevationError(code: string, message: string, cause?: unknown): ElevationError {
  return new ElevationError(code, message, cause === undefined ? undefined : { cause });
}
