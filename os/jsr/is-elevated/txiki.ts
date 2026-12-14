/**
 * Elevation detection pre-bound to the txiki.js backend.
 *
 * `tjs:ffi` is async-only, so the Windows backend loads lazily inside `isElevatedAsync` (zero top-level await); Unix uses `tjs.geteuid`/`getuid` when present.
 *
 * @module @neotales/is-elevated/txiki
 */

import { elevationError } from "./errors.ts";
type TjsHost = { geteuid?: () => number; getuid?: () => number };

function tjsHost(): TjsHost | undefined {
  return (globalThis as { tjs?: TjsHost }).tjs;
}

function isWindowsHost(): boolean {
  const g = globalThis as {
    process?: { platform?: string };
    navigator?: { userAgentData?: { platform?: string } };
  };
  if (g.process?.platform === "win32") return true;
  return g.navigator?.userAgentData?.platform === "Windows";
}

let boundUnixEvaluator: (() => boolean) | undefined;
let unixBound = false;

function bindUnix(): (() => boolean) | undefined {
  if (unixBound) return boundUnixEvaluator;
  unixBound = true;
  const tjs = tjsHost();
  if (typeof tjs?.geteuid === "function") {
    const f = tjs.geteuid;
    boundUnixEvaluator = () => f.call(tjs) === 0;
  } else if (typeof tjs?.getuid === "function") {
    const f = tjs.getuid;
    boundUnixEvaluator = () => f.call(tjs) === 0;
  }
  // Unix also answers through the process host when txiki exposes one.
  if (boundUnixEvaluator === undefined) {
    const proc = (globalThis as { process?: { geteuid?: () => number; getuid?: () => number } }).process;
    if (typeof proc?.geteuid === "function") {
      const f = proc.geteuid;
      boundUnixEvaluator = () => f.call(proc) === 0;
    } else if (typeof proc?.getuid === "function") {
      const f = proc.getuid;
      boundUnixEvaluator = () => f.call(proc) === 0;
    }
  }
  return boundUnixEvaluator;
}

let txikiModulePromise: Promise<{ evalIsProcessElevated: (cache?: boolean) => boolean }> | undefined;

import type { ElevationApi, ElevationResolver, IsElevatedOptions } from "./core.ts";
import { createElevationApi } from "./core.ts";

const resolver: ElevationResolver = {
  isAvailable: (): boolean => {
    if (isWindowsHost()) return false; // sync unavailable; async works
    return bindUnix() !== undefined;
  },
  evaluate: (): boolean => {
    if (isWindowsHost()) {
      throw elevationError(
        "VAEL_UNSUPPORTED_RUNTIME",
        "txiki.js FFI is async-only: use isElevatedAsync() instead of isElevated() on Windows under txiki.js.",
      );
    }
    const evaluator = bindUnix();
    if (evaluator === undefined) {
      throw elevationError(
        "VAEL_UNSUPPORTED_PLATFORM",
        "Unable to determine elevation: txiki.js exposes no effective-UID source on this host.",
      );
    }
    return evaluator();
  },
  evaluateAsync: async (): Promise<boolean> => {
    if (!isWindowsHost()) return resolver.evaluate();
    txikiModulePromise ??= (async () => {
      const mod = await import("./ffi_txiki.ts") as {
        evalIsProcessElevated: (cache?: boolean) => boolean;
        loadTxikiFfiAsync: () => Promise<unknown>;
      };
      await mod.loadTxikiFfiAsync();
      return mod;
    })();
    const mod = await txikiModulePromise;
    return mod.evalIsProcessElevated(false);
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
 * import { isAvailable } from "@neotales/is-elevated/txiki";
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
 * import { isElevatedAvailable } from "@neotales/is-elevated/txiki";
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
 * import { isElevated } from "@neotales/is-elevated/txiki";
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
 * import { isElevatedAsync } from "@neotales/is-elevated/txiki";
 *
 * if (await isElevatedAsync()) {
 *   console.log("The process is elevated.");
 * }
 * ```
 */
export const isElevatedAsync: (options?: boolean | IsElevatedOptions) => Promise<boolean> = api.isElevatedAsync;


export { ElevationError } from "./errors.ts";
export type { IsElevatedOptions } from "./core.ts";
