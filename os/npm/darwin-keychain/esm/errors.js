/**
 * Coded errors for the macOS Keychain vault API.
 *
 * @module @neotales/darwin-keychain
 * @internal
 */
/** Error thrown by Keychain operations, with a machine-readable `code`. */
export class KeychainError extends Error {
    constructor(code, message, options) {
        super(message, options);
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
