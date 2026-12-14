/**
 * Coded errors for the macOS Keychain vault API.
 *
 * @module @neotales/darwin-keychain
 * @internal
 */

/**
 * Error thrown by macOS Keychain vault API operations, with a machine-readable `code`.
 *
 * @example
 * ```ts
 * import { KeychainError } from "@neotales/darwin-keychain";
 *
 * const error = new KeychainError("VAEL_EXAMPLE", "example failure");
 * console.log(error.code);
 * ```
 */
export class KeychainError extends Error {
  /** Machine-readable `VAEL_DARWIN_*` error code. */
  readonly code: string;
/**
 * Creates a {@linkcode KeychainError}.
 *
 * @param code Machine-readable error code, e.g. `"VAEL_*"`.
 * @param message Human-readable error message.
 * @param options Standard `ErrorOptions`, such as `cause`.
 * @example
 * ```ts
 * import { KeychainError } from "@neotales/darwin-keychain";
 *
 * const error = new KeychainError("VAEL_EXAMPLE", "example failure", { cause: new Error("root cause") });
 * console.log(error.message);
 * ```
 */
  constructor(code: string, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "KeychainError";
    this.code = code;
  }
}

/** Creates a {@linkcode KeychainError}. @internal */
export function keychainError(code: string, message: string, cause?: unknown): KeychainError {
  return new KeychainError(code, message, cause === undefined ? undefined : { cause });
}

/** Attaches a `VAEL_DARWIN_*` code to an existing error object. @internal */
export function withCode<T extends Error>(error: T, code: string): T {
  Object.defineProperty(error, "code", { value: code, enumerable: true, configurable: true });
  return error;
}
