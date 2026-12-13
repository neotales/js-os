/**
 * Coded errors for elevation detection.
 *
 * @module @neotales/is-elevated
 * @internal
 */

/** Error thrown when elevation cannot be determined, with a machine-readable `code`. */
export class ElevationError extends Error {
  readonly code: string;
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
