/**
 * Elevation detection pre-bound to the guarded `vael:os/user` backend.
 *
 * Capability denial is final (H-9): `process.getBuiltinModule` is never consulted.
 *
 * @module @neotales/is-elevated/vael
 */

import { ElevationError } from "./errors.ts";
import { vaelElevationMethod } from "./vael_runtime.ts";
import type { ElevationApi, ElevationResolver, IsElevatedOptions } from "./core.ts";
import { createElevationApi } from "./core.ts";

let cachedGetter: ((specifier: string) => unknown) | undefined;
let getterProbed = false;

function vaelGetter(): ((specifier: string) => unknown) | undefined {
  if (!getterProbed) {
    getterProbed = true;
    const vael = (globalThis as { Vael?: { getBuiltInModule?: (s: string) => unknown } }).Vael;
    cachedGetter = typeof vael?.getBuiltInModule === "function"
      ? (specifier) => vael.getBuiltInModule!(specifier)
      : undefined;
  }
  return cachedGetter;
}

let cachedMethod: (() => boolean) | undefined;
let methodProbed = false;

function boundMethod(): (() => boolean) | undefined {
  if (!methodProbed) {
    methodProbed = true;
    cachedMethod = vaelElevationMethod(vaelGetter());
  }
  return cachedMethod;
}

const resolver: ElevationResolver = {
  isAvailable: (): boolean => boundMethod() !== undefined,
  evaluate: (): boolean => {
    const method = boundMethod();
    if (method === undefined) {
      throw new ElevationError(
        "VAEL_UNSUPPORTED_RUNTIME",
        "vael:os/user is unavailable or was denied by the VaelJS capability accessor.",
      );
    }
    return method();
  },
  evaluateAsync: async (): Promise<boolean> => {
    const method = boundMethod();
    if (method === undefined) {
      throw new ElevationError(
        "VAEL_UNSUPPORTED_RUNTIME",
        "vael:os/user is unavailable or was denied by the VaelJS capability accessor.",
      );
    }
    return method();
  },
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
 * import { isAvailable } from "@neotales/is-elevated/vael";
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
 * import { isElevatedAvailable } from "@neotales/is-elevated/vael";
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
 * import { isElevated } from "@neotales/is-elevated/vael";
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
 * import { isElevatedAsync } from "@neotales/is-elevated/vael";
 *
 * if (await isElevatedAsync()) {
 *   console.log("The process is elevated.");
 * }
 * ```
 */
export const isElevatedAsync: (options?: boolean | IsElevatedOptions) => Promise<boolean> = api.isElevatedAsync;


export { ElevationError } from "./errors.ts";
export type { IsElevatedOptions } from "./core.ts";
