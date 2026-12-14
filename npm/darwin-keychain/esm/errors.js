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
    constructor(code, message, options) {
        super(message, options);
        /** Machine-readable `VAEL_DARWIN_*` error code. */
        Object.defineProperty(this, "code", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: void 0
        });
        this.name = "KeychainError";
        this.code = code;
    }
}
/** Creates a {@linkcode KeychainError}. @internal */
export function keychainError(code, message, cause) {
    return new KeychainError(code, message, cause === undefined ? undefined : { cause });
}
/** Attaches a `VAEL_DARWIN_*` code to an existing error object. @internal */
export function withCode(error, code) {
    Object.defineProperty(error, "code", { value: code, enumerable: true, configurable: true });
    return error;
}
