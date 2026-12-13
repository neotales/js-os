/**
 * Coded errors for the libsecret vault API.
 *
 * @module @neotales/linux-libsecret
 * @internal
 */

/** Error thrown by libsecret operations, with a machine-readable `code`. */
export class LibsecretError extends Error {
  readonly code: string;
  constructor(code: string, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "LibsecretError";
    this.code = code;
  }
}

/** Creates a {@linkcode LibsecretError}. @internal */
export function libsecretError(code: string, message: string, cause?: unknown): LibsecretError {
  return new LibsecretError(code, message, cause === undefined ? undefined : { cause });
}

/** Attaches a `VAEL_LINUX_*` code to an existing error object. @internal */
export function withCode<T extends Error>(error: T, code: string): T {
  Object.defineProperty(error, "code", { value: code, enumerable: true, configurable: true });
  return error;
}
