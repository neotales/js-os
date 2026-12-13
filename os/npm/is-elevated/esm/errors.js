/**
 * Coded errors for elevation detection.
 *
 * @module @neotales/is-elevated
 * @internal
 */
/** Error thrown when elevation cannot be determined, with a machine-readable `code`. */
export class ElevationError extends Error {
    constructor(code, message, options) {
        super(message, options);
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
