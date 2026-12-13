/**
 * Coded errors for the macOS Keychain vault API.
 *
 * @module @neotales/darwin-keychain
 * @internal
 */
/** Error thrown by Keychain operations, with a machine-readable `code`. */
export declare class KeychainError extends Error {
    readonly code: string;
    constructor(code: string, message: string, options?: ErrorOptions);
}
/** Creates a {@linkcode KeychainError}. @internal */
export declare function keychainError(code: string, message: string, cause?: unknown): KeychainError;
/** Attaches a `VAEL_DARWIN_*` code to an existing error object. @internal */
export declare function withCode<T extends Error>(error: T, code: string): T;
