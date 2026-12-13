/**
 * Coded errors for elevation detection.
 *
 * @module @neotales/is-elevated
 * @internal
 */
/** Error thrown when elevation cannot be determined, with a machine-readable `code`. */
export declare class ElevationError extends Error {
    readonly code: string;
    constructor(code: string, message: string, options?: ErrorOptions);
}
/** Creates an {@linkcode ElevationError}. @internal */
export declare function elevationError(code: string, message: string, cause?: unknown): ElevationError;
