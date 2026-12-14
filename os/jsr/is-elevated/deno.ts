/**
 * Elevation detection pre-bound to the Deno (`Deno.dlopen` on Windows, `Deno.euid`/`uid` on Unix) backend.
 *
 * Imports only the pure core and the Deno backend; no other runtime's FFI glue is loaded.
 *
 * @module @neotales/is-elevated/deno
 */

import { evalIsProcessElevated as evalDeno } from "./ffi_deno.ts";
import { elevationError } from "./errors.ts";
import type { ElevationApi, ElevationResolver } from "./core.ts";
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
export const isAvailable: ElevationApi["isAvailable"] = api.isAvailable;

/** @deprecated Use {@linkcode isAvailable}. */
export const isElevatedAvailable: ElevationApi["isElevatedAvailable"] = api.isElevatedAvailable;

/**
 * Reports whether the current process is running with elevated privileges.
 *
 * @param options Either `{ cache }` or the legacy positional boolean.
 * @returns Whether the process has elevated privileges.
 */
export const isElevated: ElevationApi["isElevated"] = api.isElevated;

/**
 * Asynchronously reports whether the current process is elevated.
 *
 * @param options See {@linkcode isElevated}.
 * @returns Promise resolving to whether the process is elevated.
 */
export const isElevatedAsync: ElevationApi["isElevatedAsync"] = api.isElevatedAsync;

export { ElevationError } from "./errors.ts";
export type { IsElevatedOptions } from "./core.ts";
