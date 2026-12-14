/**
 * Elevation detection pre-bound to the guarded `vael:os/user` backend.
 *
 * Capability denial is final (H-9): `process.getBuiltinModule` is never consulted.
 *
 * @module @neotales/is-elevated/vael
 */

import { ElevationError } from "./errors.ts";
import { vaelElevationMethod } from "./vael_runtime.ts";
import type { ElevationApi, ElevationResolver } from "./core.ts";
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
