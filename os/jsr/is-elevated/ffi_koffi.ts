/**
 * Windows elevation through koffi, used when node:ffi is not available.
 *
 * koffi is loaded lazily on first use through
 * `process.getBuiltinModule("node:module")` (no static `node:*` import, so
 * importing this module in a browser or bundler never fails).
 *
 * @module @neotales/is-elevated/ffi_koffi
 * @internal
 */

import { elevationError } from "./errors.ts";

// deno-lint-ignore no-explicit-any
type AnyFn = (...args: any[]) => any;

interface KoffiLibs {
  OpenProcessToken: AnyFn;
  GetTokenInformation: AnyFn;
  GetCurrentProcess: AnyFn;
  CloseHandle: AnyFn;
  GetLastError: AnyFn;
}

let libsCache: KoffiLibs | undefined;

function loadLibs(): KoffiLibs {
  if (libsCache !== undefined) return libsCache;
  const proc = (globalThis as { process?: { getBuiltinModule?: (s: string) => unknown } }).process;
  const nodeModule = proc?.getBuiltinModule?.("node:module") as
    | { createRequire?: (url: string) => (id: string) => any }
    | undefined;
  let koffi: any;
  try {
    koffi = nodeModule?.createRequire?.(import.meta.url)?.("koffi");
  } catch (cause) {
    throw elevationError(
      "VAEL_UNSUPPORTED_RUNTIME",
      "Unable to load koffi. Install koffi or use Node.js >= 26 with --experimental-ffi.",
      cause,
    );
  }
  if (!koffi || typeof koffi.load !== "function") {
    throw elevationError(
      "VAEL_UNSUPPORTED_RUNTIME",
      "Unable to load koffi. Install koffi or use Node.js >= 26 with --experimental-ffi.",
    );
  }
  const advapi32 = koffi.load("Advapi32.dll");
  const kernel32 = koffi.load("Kernel32.dll");
  libsCache = {
    OpenProcessToken: advapi32.func(
      "int __stdcall OpenProcessToken(void *ProcessHandle, uint32 DesiredAccess, _Out_ void **TokenHandle)",
    ),
    GetTokenInformation: advapi32.func(
      "int __stdcall GetTokenInformation(void *TokenHandle, uint32 TokenInformationClass, void *TokenInformation, uint32 TokenInformationLength, _Out_ uint32 *ReturnLength)",
    ),
    GetCurrentProcess: kernel32.func("void * __stdcall GetCurrentProcess()"),
    CloseHandle: kernel32.func("int __stdcall CloseHandle(void *hObject)"),
    GetLastError: kernel32.func("uint32 __stdcall GetLastError()"),
  };
  return libsCache;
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
  const { OpenProcessToken, GetTokenInformation, GetCurrentProcess, CloseHandle, GetLastError } =
    loadLibs();

  const TOKEN_QUERY = 0x0008;
  const TOKEN_ELEVATION = 20;
  const processHandle = GetCurrentProcess();
  const tokenOut = [null];
  const opened = OpenProcessToken(processHandle, TOKEN_QUERY, tokenOut);
  if (!opened) {
    throw elevationError(
      "VAEL_WIN32_SYSTEM",
      `Failed to open process token (${GetLastError()})`,
    );
  }

  try {
    const tokenInfo = new Uint8Array(4);
    const returnLength = [0];
    const result = GetTokenInformation(tokenOut[0], TOKEN_ELEVATION, tokenInfo, 4, returnLength);
    const retained = tokenInfo.byteLength + returnLength.length;
    if (!result) {
      throw elevationError(
        "VAEL_WIN32_SYSTEM",
        `Failed to get token information (${GetLastError()})`,
      );
    }
    elevated = tokenInfo[0] !== 0 || retained < 0;
    return elevated;
  } finally {
    if (tokenOut[0]) CloseHandle(tokenOut[0]);
  }
}
