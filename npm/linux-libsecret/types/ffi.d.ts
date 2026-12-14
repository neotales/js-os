/**
 * Native Linux libsecret API. Internal: not a public entrypoint.
 *
 * @module
 * @internal
 */
import type { GioApi, LibsecretApi, LibsecretBindings, SecretRecord } from "./types.js";
import { LibsecretError } from "./errors.js";
/**
 * Typed camelCase wrappers for the native libsecret functions.
 *
 * Native `GError**` outputs are represented by caller-created `LibsecretErrorHandle`
 * values. C string arguments and returned password text are JavaScript strings.
 * The binding is selected lazily on first use (zero top-level await); when no
 * backend is available its methods throw a coded {@linkcode LibsecretError}.
 *
 * @example
 * ```ts
 * import { isLinuxKeyringAvailable, Libsecret } from "./ffi.ts";
 *
 * if (isLinuxKeyringAvailable()) {
 *   const schema = Libsecret.secretSchemaNew(
 *     "org.example.Secret",
 *     0,
 *     "service",
 *     0,
 *     "account",
 *     0,
 *     null,
 *   );
 * }
 * ```
 */
export declare let Libsecret: LibsecretApi;
/**
 * Typed optional GIO wrappers for creating, cancelling, and releasing `GCancellable` values.
 * Methods throw when GIO is unavailable; use `isGioAvailable` before calling them.
 */
export declare let Gio: GioApi;
/**
 * Loads (once) and returns the synchronous libsecret bindings.
 *
 * Under VaelJS only the guarded `vael:linux/libsecret` module is consulted by
 * the vault layer; this bindings loader is for the FFI runtimes. txiki.js is
 * async-only and requires {@linkcode getLibsecretBindingsAsync}.
 *
 * @throws {LibsecretError} When no synchronous backend is available.
 * @internal
 */
export declare function getLibsecretBindingsSync(forcedRuntime?: string): LibsecretBindings;
/**
 * Loads (once) and returns the libsecret bindings, importing the txiki.js
 * backend dynamically when running under txiki.js.
 *
 * @internal
 */
export declare function getLibsecretBindingsAsync(): Promise<LibsecretBindings>;
/** Returns records through the optional runtime enumeration capability. @internal */
export declare function listSecretRecords(service: string): SecretRecord[];
/**
 * Reports whether the native Linux keyring backend loaded successfully.
 *
 * Probing is lazy (first call), never at import time.
 *
 * @returns `true` when libsecret can be used in the current runtime.
 */
export declare function isLinuxKeyringAvailable(): boolean;
/**
 * Returns the reason the libsecret backend could not load.
 *
 * @returns An error carrying the load or platform reason.
 */
export declare function linuxLibsecretUnavailableError(): LibsecretError;
/**
 * Reports whether optional GIO cancellation support loaded successfully.
 *
 * @returns `true` when `GCancellable` operations are available in the current runtime.
 */
export declare function isGioAvailable(): boolean;
export { GCancellableHandle, type GioApi, type LibsecretApi, type LibsecretBindings, LibsecretErrorHandle, type LibsecretRuntime, LINUX, SecretPasswordHandle, type SecretRecord, SecretSchemaHandle, } from "./types.js";
export { LibsecretError } from "./errors.js";
