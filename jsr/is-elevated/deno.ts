/**
 * Elevation detection pre-bound to the Deno (`Deno.dlopen` on Windows, `Deno.euid`/`uid` on Unix) backend.
 *
 * Imports only the pure core and the Deno backend; no other runtime's FFI glue is loaded.
 *
 * @module @neotales/is-elevated/deno
 */

import { evalIsProcessElevated as evalDeno } from "./ffi_deno.ts";
import { elevationError } from "./errors.ts";
import type { ElevationApi, ElevationResolver, IsElevatedOptions } from "./core.ts";
import { createElevationApi } from "./core.ts";

const resolver: ElevationResolver = {
  isAvailable: (): boolean => {
    if (typeof Deno === "undefined") return false;
    try { evalDeno(false); return true; } catch { return false; }
  },
  evaluate: (): boolean => {
    if (typeof Deno === "undefined") {
      throw elevationError(
        "VAEL_UNSUPPORTED_RUNTIME",
        "The Deno elevation backend requires the Deno runtime.",
      );
    }
    return evalDeno(false);
  },
  evaluateAsync: async (): Promise<boolean> => resolver.evaluate(),
};
const api: ElevationApi = createElevationApi(resolver);

/** Reports whether elevation detection is available via this backend. */
/**
 * Reports whether elevation detection is available in the current runtime.
 *
 * Probing is lazy: nothing loads at import time. On Windows the probe opens the native backend once and caches only the availability verdict.
 *
 * @returns `true` when {@linkcode isElevated} can evaluate the current process.
 * @example
 * ```ts
 * import { isAvailable } from "@neotales/is-elevated/deno";
 *
 * if (isAvailable()) {
 *   console.log("Elevation detection is available.");
 * }
 * ```
 */
export const isAvailable: () => boolean = api.isAvailable;


/**
 * Reports whether elevation detection is available in the current runtime.
 *
 * @deprecated Use {@linkcode isAvailable}.
 *
 * @returns `true` when elevation detection is available.
 * @example
 * ```ts
 * import { isElevatedAvailable } from "@neotales/is-elevated/deno";
 *
 * console.log(isElevatedAvailable());
 * ```
 */
export const isElevatedAvailable: () => boolean = api.isElevatedAvailable;

/**
 * Reports whether the current process is running with elevated privileges.
 *
 * @param options Either `{ cache }` or the legacy positional boolean (`isElevated(false)`). Caching defaults to `false` so privilege changes are never masked.
 * @returns Whether the process has elevated privileges.
 * @throws {TypeError} When `options` is neither a boolean nor an options object.
 * @throws {ElevationError} With `.code` `"VAEL_UNSUPPORTED_PLATFORM"`, `"VAEL_UNSUPPORTED_RUNTIME"`, or `"VAEL_WIN32_SYSTEM"` when elevation cannot be determined.
 * @example
 * ```ts
 * import { isElevated } from "@neotales/is-elevated/deno";
 *
 * if (isElevated()) {
 *   console.log("The process is elevated.");
 * }
 * ```
 */
export const isElevated: (options?: boolean | IsElevatedOptions) => boolean = api.isElevated;

/**
 * Asynchronously reports whether the current process is elevated.
 *
 * Identical to {@linkcode isElevated} except under txiki.js, where `tjs:ffi` can only be loaded asynchronously.
 *
 * @param options Either `{ cache }` or the legacy positional boolean.
 * @returns Promise resolving to whether the process is elevated.
 * @throws {TypeError} When `options` is neither a boolean nor an options object.
 * @throws {ElevationError} With `.code` `"VAEL_UNSUPPORTED_PLATFORM"`, `"VAEL_UNSUPPORTED_RUNTIME"`, or `"VAEL_WIN32_SYSTEM"` when elevation cannot be determined.
 * @example
 * ```ts
 * import { isElevatedAsync } from "@neotales/is-elevated/deno";
 *
 * if (await isElevatedAsync()) {
 *   console.log("The process is elevated.");
 * }
 * ```
 */
export const isElevatedAsync: (options?: boolean | IsElevatedOptions) => Promise<boolean> = api.isElevatedAsync;


export { ElevationError } from "./errors.ts";
export type { IsElevatedOptions } from "./core.ts";
