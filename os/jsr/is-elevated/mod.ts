/**
 * Detects whether the current process is running with elevated privileges.
 *
 * Zero top-level await: importing this module never loads FFI, opens native
 * libraries, or stalls on any runtime. Backends resolve lazily on first call
 * through synchronous host primitives (`Vael.getBuiltInModule`,
 * `process.getBuiltinModule`, `Deno.dlopen`). txiki.js `tjs:ffi` is
 * async-only, so use {@linkcode isElevatedAsync} there.
 *
 * @module @neotales/is-elevated
 */

import { evalIsProcessElevated as evalBun } from "./ffi_bun.ts";
import { evalIsProcessElevated as evalDeno } from "./ffi_deno.ts";
import { evalIsProcessElevated as evalKoffi } from "./ffi_koffi.ts";
import { evalIsProcessElevated as evalNode } from "./ffi_node.ts";
import { ElevationError, elevationError } from "./errors.ts";
import { vaelElevationMethod } from "./vael_runtime.ts";

export { ElevationError } from "./errors.ts";

/**
 * Options for {@linkcode isElevated} and {@linkcode isElevatedAsync}.
 *
 * @example
 * ```ts
 * import { isElevated } from "@neotales/is-elevated";
 *
 * console.log(isElevated({ cache: false }));
 * ```
 */
export interface IsElevatedOptions {
  /**
   * Reuse the result from the first evaluation instead of re-checking.
   * Defaults to `false` so privilege changes (`seteuid`/`setuid`) are never
   * hidden behind a stale cached result.
   */
  cache?: boolean;
}

type VaelHost = {
  Vael?: { getBuiltInModule?: (specifier: string) => unknown };
};

function vaelGetter(): ((specifier: string) => unknown) | undefined {
  const vael = (globalThis as VaelHost).Vael;
  return typeof vael?.getBuiltInModule === "function"
    ? (specifier) => vael.getBuiltInModule!(specifier)
    : undefined;
}

function hasVaelAccessor(): boolean {
  return vaelGetter() !== undefined;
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

function unixUid(): number | null {
  const globals = globalThis as {
    process?: { geteuid?: () => number; getuid?: () => number };
    Deno?: { euid?: () => number; uid?: () => number };
    tjs?: { geteuid?: () => number; getuid?: () => number };
  };
  if (typeof globals.process?.geteuid === "function") return globals.process.geteuid();
  if (typeof globals.process?.getuid === "function") return globals.process.getuid();
  if (typeof globals.Deno?.euid === "function") return globals.Deno.euid();
  if (typeof globals.Deno?.uid === "function") return globals.Deno.uid();
  if (typeof globals.tjs?.geteuid === "function") return globals.tjs.geteuid();
  if (typeof globals.tjs?.getuid === "function") return globals.tjs.getuid();
  return null;
}

function isTxiki(): boolean {
  return "tjs" in globalThis;
}

let cachedResult: boolean | undefined;
let probedAvailable: boolean | undefined;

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

/**
 * Returns whether elevation detection is available in the current runtime.
 *
 * Probing is lazy: nothing loads at import time. On Windows the probe opens
 * the native backend once and caches only the availability verdict.
 *
 * @returns `true` when {@linkcode isElevated} can evaluate the current process.
 */
export function isAvailable(): boolean {
  if (probedAvailable !== undefined) return probedAvailable;
  probedAvailable = computeAvailable();
  return probedAvailable;
}

function computeAvailable(): boolean {
  if (windows()) {
    if (isTxiki() && vaelGetter() === undefined) return false; // sync unavailable; async works
    const evaluator = windowsEvaluator();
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
}

/** @deprecated Use {@linkcode isAvailable}. */
export function isElevatedAvailable(): boolean {
  return isAvailable();
}

function normalizeOptions(options?: boolean | IsElevatedOptions): { cache: boolean } {
  if (typeof options === "boolean") return { cache: options };
  if (options === undefined) return { cache: false };
  if (typeof options !== "object" || options === null) {
    throw new TypeError("isElevated options must be a boolean or an options object");
  }
  return { cache: options.cache === true };
}

/**
 * Reports whether the current process is running with elevated privileges.
 *
 * @param options Either `{ cache }` or the legacy positional boolean
 *   (`isElevated(false)`). Caching defaults to `false` so privilege changes
 *   are never masked by a stale result.
 * @returns Whether the process has elevated privileges.
 * @throws {ElevationError} With `.code` `"VAEL_UNSUPPORTED_PLATFORM"`,
 *   `"VAEL_UNSUPPORTED_RUNTIME"`, or `"VAEL_WIN32_SYSTEM"` when elevation
 *   cannot be determined (including txiki.js Windows, where
 *   {@linkcode isElevatedAsync} must be used instead).
 * @example
 * import { isElevated } from "@neotales/is-elevated";
 *
 * if (isElevated()) {
 *   console.log("The process is elevated.");
 * }
 */
export function isElevated(options?: boolean | IsElevatedOptions): boolean {
  const { cache } = normalizeOptions(options);
  if (cache && cachedResult !== undefined) return cachedResult;

  let result: boolean;
  if (windows()) {
    if (isTxiki() && vaelGetter() === undefined) {
      throw elevationError(
        "VAEL_UNSUPPORTED_RUNTIME",
        "txiki.js FFI is async-only: use isElevatedAsync() instead of isElevated() on Windows under txiki.js.",
      );
    }
    const evaluator = windowsEvaluator();
    if (evaluator === undefined) {
      throw elevationError(
        "VAEL_UNSUPPORTED_RUNTIME",
        "Unable to determine Windows process elevation because no usable FFI backend is available. Run Node.js >= 26 with --experimental-ffi (or install koffi), Bun, Deno with --allow-ffi, or VaelJS with vael:os/user granted.",
      );
    }
    result = evaluator();
  } else if (vaelGetter() !== undefined && vaelElevationMethod(vaelGetter()) !== undefined) {
    result = vaelElevationMethod(vaelGetter())!();
  } else {
    const uid = unixUid();
    if (uid === null) {
      throw elevationError(
        "VAEL_UNSUPPORTED_PLATFORM",
        "Unable to determine elevation: this runtime exposes no effective-UID source.",
      );
    }
    result = uid === 0;
  }
  if (cache) cachedResult = result;
  return result;
}

/**
 * Asynchronously reports whether the current process is elevated.
 *
 * Identical to {@linkcode isElevated} except under txiki.js, where `tjs:ffi`
 * can only be loaded asynchronously.
 *
 * @param options See {@linkcode isElevated}.
 * @returns Promise resolving to whether the process is elevated.
 */
export async function isElevatedAsync(options?: boolean | IsElevatedOptions): Promise<boolean> {
  const { cache } = normalizeOptions(options);
  if (cache && cachedResult !== undefined) return cachedResult;
  if (windows() && vaelGetter() === undefined && isTxiki()) {
    const specifier = "./ffi_txiki.ts";
    const mod = await import(/* @vite-ignore */ specifier) as {
      evalIsProcessElevated: (cache?: boolean) => boolean;
      loadTxikiFfiAsync: () => Promise<unknown>;
    };
    await mod.loadTxikiFfiAsync();
    const result = mod.evalIsProcessElevated(false);
    if (cache) cachedResult = result;
    return result;
  }
  return isElevated(options);
}
