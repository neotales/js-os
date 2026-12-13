/**
 * Coded errors for the macOS Keychain vault API.
 *
 * @module @neotales/darwin-keychain
 * @internal
 */

/** Error thrown by Keychain operations, with a machine-readable `code`. */
export class KeychainError extends Error {
  readonly code: string;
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
