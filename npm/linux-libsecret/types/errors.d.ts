/**
 * Coded errors for the libsecret vault API.
 *
 * @module @neotales/linux-libsecret
 * @internal
 */
/**
 * Error thrown by libsecret vault API operations, with a machine-readable `code`.
 *
 * @example
 * ```ts
 * import { LibsecretError } from "@neotales/linux-libsecret";
 *
 * const error = new LibsecretError("VAEL_EXAMPLE", "example failure");
 * console.log(error.code);
 * ```
 */
export declare class LibsecretError extends Error {
    /** Machine-readable `VAEL_LINUX_*` error code. */
    readonly code: string;
    /**
     * Creates a {@linkcode LibsecretError}.
     *
     * @param code Machine-readable error code, e.g. `"VAEL_*"`.
     * @param message Human-readable error message.
     * @param options Standard `ErrorOptions`, such as `cause`.
     * @example
     * ```ts
     * import { LibsecretError } from "@neotales/linux-libsecret";
     *
     * const error = new LibsecretError("VAEL_EXAMPLE", "example failure", { cause: new Error("root cause") });
     * console.log(error.message);
     * ```
     */
    constructor(code: string, message: string, options?: ErrorOptions);
}
/** Creates a {@linkcode LibsecretError}. @internal */
export declare function libsecretError(code: string, message: string, cause?: unknown): LibsecretError;
/** Attaches a `VAEL_LINUX_*` code to an existing error object. @internal */
export declare function withCode<T extends Error>(error: T, code: string): T;
