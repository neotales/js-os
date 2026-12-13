/**
 * The error type thrown by all Windows Registry operations.
 *
 * @example Usage
 * ```ts
 * import { Registry, RegistryError } from "@neotales/win-registry";
 *
 * try {
 *   using key = Registry.openKey("HKCU\\Software\\Missing");
 * } catch (error) {
 *   if (error instanceof RegistryError) {
 *     console.error(error.code, error.message);
 *   }
 * }
 * ```
 *
 * @module
 */
/** Options accepted by {@linkcode RegistryError}. */
export interface RegistryErrorOptions extends ErrorOptions {
    /** Machine-readable error code, aligned with `vael:win32/registry` codes. */
    code?: string;
    /** Windows status code that produced this error, when applicable. */
    status?: number;
}
/**
 * Error type thrown by all Windows Registry operations, including key and
 * value manipulation, unsupported runtimes, and FFI backend failures.
 *
 * Carries an enumerable {@linkcode code} (`"VAEL_UNSUPPORTED_PLATFORM"`,
 * `"VAEL_WIN32_NOT_FOUND"`, `"VAEL_WIN32_ACCESS_DENIED"`,
 * `"VAEL_WIN32_INVALID_ARGUMENT"`, `"VAEL_WIN32_LIMIT_EXCEEDED"`, or
 * `"VAEL_WIN32_SYSTEM"`) plus an optional `cause`.
 */
export declare class RegistryError extends Error {
    readonly code: string;
    readonly status: number | undefined;
    /**
     * Creates a new {@linkcode RegistryError}.
     *
     * @param message The error message.
     * @param options Optional error options, such as `cause` and `code`.
     */
    constructor(message: string, options?: RegistryErrorOptions);
    /**
     * Throws a {@linkcode RegistryError} indicating that registry operations are
     * unsupported on the current platform or runtime.
     *
     * @throws {RegistryError} Always throws.
     *
     * @internal
     */
    static throwUnsupported(): never;
    /**
     * Maps a Win32 status code to a {@linkcode RegistryError} with the aligned
     * `VAEL_WIN32_*` code.
     *
     * @param operation Native operation name.
     * @param status Win32 status code.
     * @returns A coded error.
     *
     * @internal
     */
    static fromStatus(operation: string, status: number): RegistryError;
}
