/**
 * Coded errors for the libsecret vault API.
 *
 * @module @neotales/linux-libsecret
 * @internal
 */
/** Error thrown by libsecret operations, with a machine-readable `code`. */
export class LibsecretError extends Error {
    constructor(code, message, options) {
        super(message, options);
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
