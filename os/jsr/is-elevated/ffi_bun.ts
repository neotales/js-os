/**
 * Implements native Windows elevation detection through Bun FFI.
 *
 * `bun:ffi` is resolved synchronously through `process.getBuiltinModule` on
 * first use, so importing this module never blocks or loads native code.
 *
 * @module @neotales/is-elevated/ffi_bun
 * @internal
 */

import { elevationError } from "./errors.ts";

interface BunFfiLibrary {
  symbols: Record<string, (...args: unknown[]) => unknown>;
  close(): void;
}

interface BunFfiModule {
  FFIType: { ptr: unknown; u32: unknown; u64: unknown; bool: unknown; i32: unknown };
  dlopen(
    name: string,
    symbols: Record<string, { args: unknown[]; returns: unknown }>,
  ): BunFfiLibrary;
  ptr(value: ArrayBufferView): unknown;
}

let ffiCache: BunFfiModule | undefined;

function bunFfi(): BunFfiModule {
  if (ffiCache !== undefined) return ffiCache;
  const proc = (globalThis as { process?: { getBuiltinModule?: (s: string) => unknown } }).process;
  const mod = proc?.getBuiltinModule?.("bun:ffi") as BunFfiModule | undefined;
  if (!mod || typeof mod.dlopen !== "function") {
    throw elevationError(
      "VAEL_UNSUPPORTED_RUNTIME",
      "Unable to load bun:ffi. Run this backend in Bun.",
    );
  }
  ffiCache = mod;
  return mod;
}

let elevated: boolean | undefined;

/**
 * Reports whether the current process is running with elevated privileges.
 *
 * @param cache - Whether to reuse the result from the first evaluation.
 * @returns Whether the process has elevated privileges.
 */
export function evalIsProcessElevated(cache = false): boolean {
  if (cache && elevated !== undefined) return elevated;

  const { FFIType, dlopen, ptr } = bunFfi();
  const advapi32 = dlopen("Advapi32.dll", {
    OpenProcessToken: { args: [FFIType.ptr, FFIType.u32, FFIType.ptr], returns: FFIType.bool },
    GetTokenInformation: {
      args: [FFIType.u64, FFIType.u32, FFIType.ptr, FFIType.u32, FFIType.ptr],
      returns: FFIType.bool,
    },
  });
  const kernel32 = dlopen("Kernel32.dll", {
    GetCurrentProcess: { args: [], returns: FFIType.ptr },
    CloseHandle: { args: [FFIType.ptr], returns: FFIType.bool },
    GetLastError: { args: [], returns: FFIType.i32 },
  });

  try {
    const TOKEN_QUERY = 0x0008;
    const TOKEN_ELEVATION = 20;
    const tokenHandle = new BigUint64Array(1);
    const opened = advapi32.symbols.OpenProcessToken(
      kernel32.symbols.GetCurrentProcess(),
      TOKEN_QUERY,
      ptr(tokenHandle),
    );

    if (!opened)
      throw elevationError("VAEL_WIN32_SYSTEM", "Failed to open process token");

    try {
      const tokenInfo = new Uint8Array(4);
      const returnLength = new Uint32Array(1);
      const result = advapi32.symbols.GetTokenInformation(
        tokenHandle[0],
        TOKEN_ELEVATION,
        ptr(tokenInfo),
        4,
        ptr(returnLength),
      );
      // Post-call reads keep every FFI buffer observably alive until the
      // native calls above have returned.
      const retained = tokenHandle.byteLength + tokenInfo.byteLength + returnLength.byteLength;

      if (!result) {
        throw elevationError(
          "VAEL_WIN32_SYSTEM",
          `Failed to get token information (${kernel32.symbols.GetLastError()})`,
        );
      }

      elevated = tokenInfo[0] !== 0 || retained < 0;
      return elevated;
    } finally {
      kernel32.symbols.CloseHandle(tokenHandle[0]);
    }
  } finally {
    advapi32.close();
    kernel32.close();
  }
}
