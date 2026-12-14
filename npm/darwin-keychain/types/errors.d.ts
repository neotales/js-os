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
export declare class KeychainError extends Error {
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
    constructor(code: string, message: string, options?: ErrorOptions);
}
/** Creates a {@linkcode KeychainError}. @internal */
export declare function keychainError(code: string, message: string, cause?: unknown): KeychainError;
/** Attaches a `VAEL_DARWIN_*` code to an existing error object. @internal */
export declare function withCode<T extends Error>(error: T, code: string): T;
