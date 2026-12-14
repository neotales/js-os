/**
 * Coded errors for elevation detection.
 *
 * @module @neotales/is-elevated
 * @internal
 */
/**
 * Error thrown by elevation detection operations, with a machine-readable `code`.
 *
 * @example
 * ```ts
 * import { ElevationError } from "@neotales/is-elevated";
 *
 * const error = new ElevationError("VAEL_EXAMPLE", "example failure");
 * console.log(error.code);
 * ```
 */
export class ElevationError extends Error {
    /**
     * Creates a {@linkcode ElevationError}.
     *
     * @param code Machine-readable error code, e.g. `"VAEL_*"`.
     * @param message Human-readable error message.
     * @param options Standard `ErrorOptions`, such as `cause`.
     * @example
     * ```ts
     * import { ElevationError } from "@neotales/is-elevated";
     *
     * const error = new ElevationError("VAEL_EXAMPLE", "example failure", { cause: new Error("root cause") });
     * console.log(error.message);
     * ```
     */
    constructor(code, message, options) {
        super(message, options);
        /** Machine-readable `VAEL_*` error code. */
        Object.defineProperty(this, "code", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: void 0
        });
        this.name = "ElevationError";
        this.code = code;
    }
}
/** Creates an {@linkcode ElevationError}. @internal */
export function elevationError(code, message, cause) {
    return new ElevationError(code, message, cause === undefined ? undefined : { cause });
}
