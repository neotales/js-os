/**
 * Elevation detection pre-bound to the guarded `vael:os/user` native module.
 *
 * @module @neotales/is-elevated/vael
 */

import { ElevationError } from "./errors.ts";
import { vaelElevationMethod } from "./vael_runtime.ts";

export { ElevationError } from "./errors.ts";
export type { IsElevatedOptions } from "./mod.ts";

function vaelGetter(): ((specifier: string) => unknown) | undefined {
  const vael = (globalThis as { Vael?: { getBuiltInModule?: (s: string) => unknown } }).Vael;
  return typeof vael?.getBuiltInModule === "function"
    ? (specifier) => vael.getBuiltInModule!(specifier)
    : undefined;
}

function method(): () => boolean {
  const found = vaelElevationMethod(vaelGetter());
  if (found === undefined) {
    throw new ElevationError(
      "VAEL_UNSUPPORTED_RUNTIME",
      "vael:os/user is unavailable or was denied by the VaelJS capability accessor.",
    );
  }
  return found;
}

/** Reports whether `vael:os/user` elevation detection is available. */
export function isAvailable(): boolean {
  return vaelElevationMethod(vaelGetter()) !== undefined;
}

/** Reports whether the current process is elevated, via `vael:os/user` only. */
export function isElevated(): boolean {
  return method()();
}

/** Asynchronously reports elevation (identical under the Vael backend). */
export async function isElevatedAsync(): Promise<boolean> {
  return isElevated();
}
