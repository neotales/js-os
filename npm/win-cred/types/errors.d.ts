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
export declare class WinCredError extends Error {
    /** Machine-readable `VAEL_WIN32_*` error code. */
    readonly code: string;
    /** Windows status code that produced this error, when applicable. */
    readonly status: number | undefined;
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
    constructor(code: string, message: string, options?: ErrorOptions & {
        status?: number;
    });
}
/** Creates a {@linkcode WinCredError}. @internal */
export declare function winCredError(code: string, message: string, options?: ErrorOptions & {
    status?: number;
}): WinCredError;
/** Attaches a `VAEL_WIN32_*` code to an existing error object. @internal */
export declare function withCode<T extends Error>(error: T, code: string): T;
