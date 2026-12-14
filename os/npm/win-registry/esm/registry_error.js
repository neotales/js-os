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
/**
 * Error type thrown by all Windows Registry operations, including key and
 * value manipulation, unsupported runtimes, and FFI backend failures.
 *
 * Carries an enumerable {@linkcode code} (`"VAEL_UNSUPPORTED_PLATFORM"`,
 * `"VAEL_WIN32_NOT_FOUND"`, `"VAEL_WIN32_ACCESS_DENIED"`,
 * `"VAEL_WIN32_INVALID_ARGUMENT"`, `"VAEL_WIN32_LIMIT_EXCEEDED"`, or
 * `"VAEL_WIN32_SYSTEM"`) plus an optional `cause`.
 * @example
 * ```ts
 * import { RegistryError } from "@neotales/win-registry";
 *
 * const error = new RegistryError("example failure", { code: "VAEL_WIN32_SYSTEM" });
 * console.log(error.code);
 * ```
 */
export class RegistryError extends Error {
    /**
     * Creates a new {@linkcode RegistryError}.
     *
     * @param message The error message.
     * @param options Optional error options, such as `cause` and `code`.
    * @example
    * ```ts
    * import { RegistryError } from "@neotales/win-registry";
    *
    * const error = new RegistryError("example failure", { code: "VAEL_WIN32_SYSTEM" });
    * console.log(error.message);
    * ```
     */
    constructor(message, options) {
        super(message, options);
        /** Machine-readable error code, aligned with `vael:win32/registry` codes. */
        Object.defineProperty(this, "code", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: void 0
        });
        /** Windows status code that produced this error, when applicable. */
        Object.defineProperty(this, "status", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: void 0
        });
        this.name = "RegistryError";
        this.code = options?.code ?? "VAEL_WIN32_SYSTEM";
        this.status = options?.status;
    }
    /**
     * Throws a {@linkcode RegistryError} indicating that registry operations are
     * unsupported on the current platform or runtime.
     *
     * @throws {RegistryError} Always throws.
     *
     * @internal
    * @example
    * ```ts
    * import { RegistryError } from "@neotales/win-registry";
    *
    * try {
    *   RegistryError.throwUnsupported();
    * } catch (error) {
    *   if (error instanceof RegistryError) console.log(error.code);
    * }
    * ```
     */
    static throwUnsupported() {
        throw new RegistryError([
            "Windows Registry operations are not supported on this platform or runtime.",
            "Remediation:",
            "- Deno: run with --allow-ffi.",
            "- Node.js: use Node >= 26 with --experimental-ffi so the native",
            "  node:ffi backend can load. This source has no koffi fallback.",
            "See https://github.com/neotales/js-os/blob/dev/os/jsr/win-registry/README.md#runtime-support",
        ].join("\n"), { code: "VAEL_UNSUPPORTED_PLATFORM" });
    }
    /**
     * Maps a Win32 status code to a {@linkcode RegistryError} with the aligned
     * `VAEL_WIN32_*` code.
     *
     * @param operation Native operation name.
     * @param status Win32 status code.
     * @returns A coded error.
     *
     * @internal
    * @example
    * ```ts
    * import { RegistryError } from "@neotales/win-registry";
    *
    * const error = RegistryError.fromStatus("RegOpenKeyExW", 2);
    * console.log(error.code); // VAEL_WIN32_NOT_FOUND
    * ```
     */
    static fromStatus(operation, status) {
        const code = status === 2
            ? "VAEL_WIN32_NOT_FOUND"
            : status === 5
                ? "VAEL_WIN32_ACCESS_DENIED"
                : status === 87
                    ? "VAEL_WIN32_INVALID_ARGUMENT"
                    : status === 234
                        ? "VAEL_WIN32_LIMIT_EXCEEDED"
                        : "VAEL_WIN32_SYSTEM";
        return new RegistryError(`${operation} failed with error code ${status}`, { code, status });
    }
}
