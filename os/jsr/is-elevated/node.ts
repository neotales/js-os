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

import type { ElevationApi, ElevationResolver } from "./core.ts";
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
