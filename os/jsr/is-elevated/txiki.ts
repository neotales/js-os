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

import type { ElevationApi, ElevationResolver } from "./core.ts";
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
