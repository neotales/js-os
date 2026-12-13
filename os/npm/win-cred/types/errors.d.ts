/**
 * Coded errors for the Windows Credential Manager vault API.
 *
 * @module @neotales/win-cred
 * @internal
 */
/** Error thrown by Credential Manager operations, with a machine-readable `code`. */
export declare class WinCredError extends Error {
    readonly code: string;
    readonly status: number | undefined;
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
