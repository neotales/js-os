/**
 * Coded errors for the Windows Credential Manager vault API.
 *
 * @module @neotales/win-cred
 * @internal
 */
/**
 * Error thrown by Credential Manager vault API operations, with a machine-readable `code`.
 *
 * @example
 * ```ts
 * import { WinCredError } from "@neotales/win-cred";
 *
 * const error = new WinCredError("VAEL_EXAMPLE", "example failure");
 * console.log(error.code);
 * ```
 */
export class WinCredError extends Error {
    /**
     * Creates a {@linkcode WinCredError}.
     *
     * @param code Machine-readable error code, e.g. `"VAEL_WIN32_NOT_FOUND"`.
     * @param message Human-readable error message.
     * @param options Standard `ErrorOptions` (such as `cause`) plus an optional Windows `status` code.
     * @example
     * ```ts
     * import { WinCredError } from "@neotales/win-cred";
     *
     * const error = new WinCredError("VAEL_EXAMPLE", "example failure", { cause: new Error("root cause") });
     * console.log(error.message);
     * ```
     */
    constructor(code, message, options) {
        super(message, options);
        /** Machine-readable `VAEL_WIN32_*` error code. */
        Object.defineProperty(this, "code", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: void 0
        });
        /** Windows status code that produced this error, when applicable. */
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
