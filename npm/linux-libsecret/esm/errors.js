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
export class LibsecretError extends Error {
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
    constructor(code, message, options) {
        super(message, options);
        /** Machine-readable `VAEL_LINUX_*` error code. */
        Object.defineProperty(this, "code", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: void 0
        });
        this.name = "LibsecretError";
        this.code = code;
    }
}
/** Creates a {@linkcode LibsecretError}. @internal */
export function libsecretError(code, message, cause) {
    return new LibsecretError(code, message, cause === undefined ? undefined : { cause });
}
/** Attaches a `VAEL_LINUX_*` code to an existing error object. @internal */
export function withCode(error, code) {
    Object.defineProperty(error, "code", { value: code, enumerable: true, configurable: true });
    return error;
}
