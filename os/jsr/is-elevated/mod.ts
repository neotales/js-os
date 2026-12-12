/**
 * Detects whether the current process is running with elevated privileges.
 *
 * @module @neotales/is-elevated
 */

type ElevationEvaluator = (cache?: boolean) => boolean;
let elevated: boolean | undefined;

type VaelHost = {
  Vael?: { getBuiltInModule?: (specifier: string) => unknown };
};

function vaelBuiltIn(specifier: string): unknown {
  const getBuiltInModule = (globalThis as VaelHost).Vael?.getBuiltInModule;
  return typeof getBuiltInModule === "function"
    ? getBuiltInModule.call((globalThis as VaelHost).Vael, specifier)
    : undefined;
}

function vaelElevation(): boolean | undefined {
  if (typeof (globalThis as VaelHost).Vael?.getBuiltInModule !== "function")
    return undefined;
  const nativeOsUser = vaelBuiltIn("vael:os/user") as { isElevated?: () => boolean } | undefined;
  if (typeof nativeOsUser?.isElevated !== "function")
    return undefined;
  // Keep the native module as receiver; Vael methods may depend on `this`.
  return nativeOsUser.isElevated.call(nativeOsUser);
}

function evalUnixElevation(cache = true): boolean {
  if (cache && elevated !== undefined)
    return elevated;

  const nativeElevation = vaelElevation();
  if (nativeElevation !== undefined) {
    elevated = nativeElevation;
    return nativeElevation;
  }

  let uid: number | null = null;
  if ("process" in globalThis && process.geteuid)
    uid = process.geteuid();
  if (uid === null && "process" in globalThis && process.getuid)
    uid = process.getuid();
  // Ende has no process. Deno is a permanent alias there, so this is the Ende path too.
  const globals = globalThis as { Deno?: { euid?: () => number; uid?: () => number } };
  if (uid === null && globals.Deno?.euid)
    uid = globals.Deno.euid();
  if (uid === null && globals.Deno?.uid)
    uid = globals.Deno.uid();

  elevated = uid === 0;
  return elevated;
}

function unsupportedNodeFfi(): never {
  throw new Error(
    "Unable to determine Windows process elevation because neither node:ffi nor koffi is available. Run Node.js >= 26 with --experimental-ffi, or install koffi. See https://github.com/neotales/js-os/blob/dev/os/jsr/is-elevated/README.md#nodejs-ffi",
  );
}

function unsupportedRuntimeFfi(): never {
  throw new Error(
    `Unable to determine Windows process elevation because the runtime FFI backend is unavailable.${"Deno" in globalThis ? " Run Deno with --allow-ffi." : ""} See https://github.com/neotales/js-os/blob/dev/os/jsr/is-elevated/README.md#runtime-support`,
  );
}

function windows(): boolean {
  const nativeOs = vaelBuiltIn("vael:os") as { platform?: string } | undefined;
  if (typeof nativeOs?.platform === "string")
    return nativeOs.platform === "windows";
  if ("process" in globalThis && process.platform === "win32") return true;
  const nav = globalThis as { navigator?: { userAgentData?: { platform?: string } } };
  return nav.navigator?.userAgentData?.platform === "Windows";
}

let impl: ElevationEvaluator = evalUnixElevation;
let isSupported = "process" in globalThis || "Deno" in globalThis || "Bun" in globalThis || "tjs" in globalThis;

// #region is-elevated-runtime-backend
if (isSupported && typeof (globalThis as VaelHost).Vael?.getBuiltInModule === "function") {
  const nativeOsUser = vaelBuiltIn("vael:os/user") as { isElevated?: () => boolean } | undefined;
  if (typeof nativeOsUser?.isElevated === "function") {
    impl = () => nativeOsUser.isElevated!.call(nativeOsUser);
    isSupported = true;
  } else {
    isSupported = false;
    impl = unsupportedRuntimeFfi;
  }
} else if (isSupported && windows()) {
  let isNode = false;
  try {
    if ("Deno" in globalThis) {
      impl = (await import("./ffi_deno.ts")).evalIsProcessElevated;
    } else if ("Bun" in globalThis) {
      impl = (await import("./ffi_bun.ts")).evalIsProcessElevated;
    } else if ("tjs" in globalThis) {
      impl = (await import("./ffi_txiki.ts")).evalIsProcessElevated;
    } else {
      isNode = true;
      try {
        impl = (await import("./ffi_node.ts")).evalIsProcessElevated;
      } catch {
        impl = (await import("./ffi_koffi.ts")).evalIsProcessElevated;
      }
    }

    // Loading a backend alone does not prove FFI permissions and native
    // libraries are usable, so evaluate once before advertising support.
    impl();
    isSupported = true;
  } catch (error) {
    const debug = "process" in globalThis && process.env.DEBUG === "true";
    if (debug)
      console.debug(error);

    isSupported = false;
    impl = isNode ? unsupportedNodeFfi : unsupportedRuntimeFfi;
  }
}
// #endregion is-elevated-runtime-backend

/**
 * Returns whether elevation detection is available in the current runtime.
 *
 * @returns `true` when {@linkcode isElevated} can evaluate the current process.
 */
export function isElevatedAvailable(): boolean {
  return isSupported;
}

/**
 * Reports whether the current process is running with elevated privileges.
 *
 * @param cache - Whether to reuse the result from the first evaluation.
 * @returns Whether the process has elevated privileges.
 * @throws {Error} On Windows when the runtime has no usable FFI backend.
 * @example
 * import { isElevated } from "jsr:@neotales/is-elevated";
 *
 * if (isElevated()) {
 *   console.log("The process is elevated.");
 * }
 */
export function isElevated(cache = true): boolean {
  if (!isSupported) {
    if (impl !== evalUnixElevation) impl();
    unsupportedRuntimeFfi();
  }
  return impl(cache);
}
