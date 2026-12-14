/**
 * Elevation detection pre-bound to the Node.js (`node:ffi` with `koffi` fallback on Windows, `process.geteuid`/`getuid` on Unix) backend.
 *
 * Imports only the pure core and the Node.js backends; no other runtime's FFI glue is loaded.
 *
 * @module @neotales/is-elevated/node
 */

import { evalIsProcessElevated as evalKoffi } from "./ffi_koffi.ts";
import { evalIsProcessElevated as evalNode } from "./ffi_node.ts";
import { ElevationError, elevationError } from "./errors.ts";
type Proc = { platform?: string; geteuid?: () => number; getuid?: () => number; getBuiltinModule?: unknown };

let boundEvaluator: (() => boolean) | undefined;
let evaluatorBound = false;

function bindEvaluator(): (() => boolean) | undefined {
  if (evaluatorBound) return boundEvaluator;
  evaluatorBound = true;
  const proc = (globalThis as { process?: Proc }).process;
  if (proc?.platform === "win32") {
    boundEvaluator = () => {
      try {
        return evalNode(false);
      } catch (nodeError) {
        if (nodeError instanceof ElevationError && nodeError.code === "VAEL_UNSUPPORTED_RUNTIME") {
          return evalKoffi(false);
        }
        throw nodeError;
      }
    };
  } else if (typeof proc?.geteuid === "function") {
    const f = proc.geteuid;
    boundEvaluator = () => f.call(proc) === 0;
  } else if (typeof proc?.getuid === "function") {
    const f = proc.getuid;
    boundEvaluator = () => f.call(proc) === 0;
  }
  return boundEvaluator;
}

function isWindowsHost(): boolean {
  return (globalThis as { process?: Proc }).process?.platform === "win32";
}

import type { ElevationApi, ElevationResolver, IsElevatedOptions } from "./core.ts";
import { createElevationApi } from "./core.ts";

const resolver: ElevationResolver = {
  isAvailable: (): boolean => {
    if (isWindowsHost()) {
      try { bindEvaluator()?.(); return bindEvaluator() !== undefined; } catch { return false; }
    }
    return bindEvaluator() !== undefined;
  },
  evaluate: (): boolean => {
    const evaluator = bindEvaluator();
    if (evaluator === undefined) {
      throw elevationError(
        isWindowsHost() ? "VAEL_UNSUPPORTED_RUNTIME" : "VAEL_UNSUPPORTED_PLATFORM",
        "Unable to determine elevation via the Node.js backend on this host.",
      );
    }
    return evaluator();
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
 * import { isAvailable } from "@neotales/is-elevated/node";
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
 * import { isElevatedAvailable } from "@neotales/is-elevated/node";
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
 * import { isElevated } from "@neotales/is-elevated/node";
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
 * import { isElevatedAsync } from "@neotales/is-elevated/node";
 *
 * if (await isElevatedAsync()) {
 *   console.log("The process is elevated.");
 * }
 * ```
 */
export const isElevatedAsync: (options?: boolean | IsElevatedOptions) => Promise<boolean> = api.isElevatedAsync;


export { ElevationError } from "./errors.ts";
export type { IsElevatedOptions } from "./core.ts";
