/**
 * Detects whether the current process is running with elevated privileges.
 *
 * Zero top-level await: importing this module never loads FFI, opens native
 * libraries, or stalls on any runtime. Backends resolve lazily on first call
 * through synchronous host primitives (`Vael.getBuiltInModule`,
 * `process.getBuiltinModule`, `Deno.dlopen`). txiki.js `tjs:ffi` is
 * async-only, so use {@linkcode isElevatedAsync} there.
 *
 * Bind-once dispatch: the active evaluator function is resolved and cached
 * on first use, so repeated uncached calls do not re-run the
 * `windows()`/`vaelGetter()`/`unixUid()` detection chains. The boolean
 * verdict itself is never cached unless `{ cache: true }` is passed.
 *
 * @module @neotales/is-elevated
 */

import { evalIsProcessElevated as evalBun } from "./ffi_bun.ts";
import { evalIsProcessElevated as evalDeno } from "./ffi_deno.ts";
import { evalIsProcessElevated as evalKoffi } from "./ffi_koffi.ts";
import { evalIsProcessElevated as evalNode } from "./ffi_node.ts";
import { ElevationError, elevationError } from "./errors.ts";
import { createElevationApi, type ElevationApi, type ElevationResolver, type IsElevatedOptions } from "./core.ts";
import { vaelElevationMethod } from "./vael_runtime.ts";

export { ElevationError } from "./errors.ts";
export type { IsElevatedOptions } from "./core.ts";

type VaelHost = {
  Vael?: { getBuiltInModule?: (specifier: string) => unknown };
};

let cachedGetter: ((specifier: string) => unknown) | undefined;
let getterProbed = false;

function vaelGetter(): ((specifier: string) => unknown) | undefined {
  if (!getterProbed) {
    getterProbed = true;
    const vael = (globalThis as VaelHost).Vael;
    cachedGetter = typeof vael?.getBuiltInModule === "function"
      ? (specifier) => vael.getBuiltInModule!(specifier)
      : undefined;
  }
  return cachedGetter;
}

function windows(): boolean {
  const getter = vaelGetter();
  if (getter !== undefined) {
    const nativeOs = getter("vael:os") as { platform?: string } | undefined;
    if (typeof nativeOs?.platform === "string") return nativeOs.platform === "windows";
    // Vael present but `vael:os` denied/unavailable: fall through to the
    // navigator hint only; never consult the global process host.
  } else if ("process" in globalThis && typeof process.platform === "string") {
    return process.platform === "win32";
  }
  const nav = globalThis as { navigator?: { userAgentData?: { platform?: string } } };
  return nav.navigator?.userAgentData?.platform === "Windows";
}

type UidSource = () => number;

function bindUnixUidSource(): UidSource | undefined {
  const globals = globalThis as {
    process?: { geteuid?: () => number; getuid?: () => number };
    Deno?: { euid?: () => number; uid?: () => number };
    tjs?: { geteuid?: () => number; getuid?: () => number };
  };
  if (typeof globals.process?.geteuid === "function") { const f = globals.process.geteuid; return () => f.call(globals.process); }
  if (typeof globals.process?.getuid === "function") { const f = globals.process.getuid; return () => f.call(globals.process); }
  if (typeof globals.Deno?.euid === "function") { const f = globals.Deno.euid; return () => f.call(globals.Deno); }
  if (typeof globals.Deno?.uid === "function") { const f = globals.Deno.uid; return () => f.call(globals.Deno); }
  if (typeof globals.tjs?.geteuid === "function") { const f = globals.tjs.geteuid; return () => f.call(globals.tjs); }
  if (typeof globals.tjs?.getuid === "function") { const f = globals.tjs.getuid; return () => f.call(globals.tjs); }
  return undefined;
}

function unixUid(): number | null {
  const source = bindUnixUidSource();
  return source === undefined ? null : source();
}

function isTxiki(): boolean {
  return "tjs" in globalThis;
}

function windowsEvaluator(): (() => boolean) | undefined {
  const getter = vaelGetter();
  if (getter !== undefined) {
    // Under VaelJS the native module is the only backend. An explicit denial
    // (undefined) must never fall back to process.getBuiltinModule.
    const method = vaelElevationMethod(getter);
    return method;
  }
  if ("Deno" in globalThis) return () => evalDeno(false);
  if ("Bun" in globalThis) return () => evalBun(false);
  if (isTxiki()) return undefined; // async-only; use isElevatedAsync()
  const proc = (globalThis as { process?: { getBuiltinModule?: unknown } }).process;
  if (typeof proc?.getBuiltinModule === "function") {
    return () => {
      try {
        return evalNode(false);
      } catch (nodeError) {
        if (nodeError instanceof ElevationError && nodeError.code === "VAEL_UNSUPPORTED_RUNTIME") {
          return evalKoffi(false);
        }
        throw nodeError;
      }
    };
  }
  return undefined;
}

// --- Bind-once evaluator resolution (first call only) ---

let boundEvaluator: (() => boolean) | undefined;
let evaluatorBound = false;

function bindEvaluator(): (() => boolean) | undefined {
  if (evaluatorBound) return boundEvaluator;
  evaluatorBound = true;
  if (windows()) {
    if (isTxiki() && vaelGetter() === undefined) {
      boundEvaluator = () => {
        throw elevationError(
          "VAEL_UNSUPPORTED_RUNTIME",
          "txiki.js FFI is async-only: use isElevatedAsync() instead of isElevated() on Windows under txiki.js.",
        );
      };
      return boundEvaluator;
    }
    boundEvaluator = windowsEvaluator();
    return boundEvaluator;
  }
  const getter = vaelGetter();
  if (getter !== undefined) {
    const method = vaelElevationMethod(getter);
    if (method !== undefined) {
      boundEvaluator = method;
      return boundEvaluator;
    }
  }
  const uidSource = bindUnixUidSource();
  boundEvaluator = uidSource === undefined ? undefined : () => uidSource() === 0;
  return boundEvaluator;
}

let txikiModulePromise: Promise<{ evalIsProcessElevated: (cache?: boolean) => boolean }> | undefined;

const resolver: ElevationResolver = {
  isAvailable(): boolean {
    if (windows()) {
      if (isTxiki() && vaelGetter() === undefined) return false; // sync unavailable; async works
      const evaluator = bindEvaluator();
      if (evaluator === undefined) return false;
      try {
        evaluator();
        return true;
      } catch {
        return false;
      }
    }
    // Unix: supported only when a UID source actually exists. txiki.js Unix
    // without a UID API must not claim support while returning false. Under
    // VaelJS the guarded vael:os/user method is the UID source.
    if (vaelGetter() !== undefined) return vaelElevationMethod(vaelGetter()) !== undefined;
    return unixUid() !== null;
  },
  evaluate(): boolean {
    const evaluator = bindEvaluator();
    if (evaluator !== undefined) return evaluator();
    if (windows()) {
      throw elevationError(
        "VAEL_UNSUPPORTED_RUNTIME",
        "Unable to determine Windows process elevation because no usable FFI backend is available. Run Node.js >= 26 with --experimental-ffi (or install koffi), Bun, Deno with --allow-ffi, or VaelJS with vael:os/user granted.",
      );
    }
    throw elevationError(
      "VAEL_UNSUPPORTED_PLATFORM",
      "Unable to determine elevation: this runtime exposes no effective-UID source.",
    );
  },
  async evaluateAsync(): Promise<boolean> {
    if (windows() && vaelGetter() === undefined && isTxiki()) {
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
    }
    return resolver.evaluate();
  },
};

const api: ElevationApi = createElevationApi(resolver);
/**
 * Reports whether elevation detection is available in the current runtime.
 *
 * Probing is lazy: nothing loads at import time. On Windows the probe opens the native backend once and caches only the availability verdict.
 *
 * @returns `true` when {@linkcode isElevated} can evaluate the current process.
 * @example
 * ```ts
 * import { isAvailable } from "@neotales/is-elevated";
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
 * import { isElevatedAvailable } from "@neotales/is-elevated";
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
 * import { isElevated } from "@neotales/is-elevated";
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
 * import { isElevatedAsync } from "@neotales/is-elevated";
 *
 * if (await isElevatedAsync()) {
 *   console.log("The process is elevated.");
 * }
 * ```
 */
export const isElevatedAsync: (options?: boolean | IsElevatedOptions) => Promise<boolean> = api.isElevatedAsync;


