/**
 * Coded errors for the libsecret vault API.
 *
 * @module @neotales/linux-libsecret
 * @internal
 */
/** Error thrown by libsecret operations, with a machine-readable `code`. */
export declare class LibsecretError extends Error {
    readonly code: string;
    constructor(code: string, message: string, options?: ErrorOptions);
}
/** Creates a {@linkcode LibsecretError}. @internal */
export declare function libsecretError(code: string, message: string, cause?: unknown): LibsecretError;
/** Attaches a `VAEL_LINUX_*` code to an existing error object. @internal */
export declare function withCode<T extends Error>(error: T, code: string): T;
