/**
 * Coded errors for the Windows Credential Manager vault API.
 *
 * @module @neotales/win-cred
 * @internal
 */
/** Error thrown by Credential Manager operations, with a machine-readable `code`. */
export class WinCredError extends Error {
    constructor(code, message, options) {
        super(message, options);
        Object.defineProperty(this, "code", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: void 0
        });
        Object.defineProperty(this, "status", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: void 0
        });
        this.name = "WinCredError";
        this.code = code;
        this.status = options?.status;
    }
}
/** Creates a {@linkcode WinCredError}. @internal */
export function winCredError(code, message, options) {
    return new WinCredError(code, message, options);
}
/** Attaches a `VAEL_WIN32_*` code to an existing error object. @internal */
export function withCode(error, code) {
    Object.defineProperty(error, "code", { value: code, enumerable: true, configurable: true });
    return error;
}
