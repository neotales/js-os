/**
 * Implements native Windows elevation detection through Node.js FFI.
 *
 * `node:ffi` is resolved lazily (no static `node:*` import, so browsers and
 * bundlers never fail resolving this module) and native libraries open on
 * first use only.
 *
 * @module @neotales/is-elevated/ffi_node
 * @internal
 */

import { elevationError } from "./errors.ts";

interface NodeFfiModule {
  dlopen(
    name: string,
    symbols: Record<string, { arguments: string[]; return: string }>,
  ): { functions: Record<string, (...args: unknown[]) => unknown> };
}

interface AdvapiLib {
  functions: Record<string, (...args: unknown[]) => unknown>;
}
interface KernelLib {
  functions: Record<string, (...args: unknown[]) => unknown>;
}

let ffiCache: NodeFfiModule | undefined;
let advCache: AdvapiLib | undefined;
let kernCache: KernelLib | undefined;

function nodeFfi(): NodeFfiModule {
  if (ffiCache !== undefined) return ffiCache;
  const proc = (globalThis as { process?: { getBuiltinModule?: (s: string) => unknown } }).process;
  let mod = proc?.getBuiltinModule?.("node:ffi") as NodeFfiModule | undefined;
  if (!mod && typeof proc?.getBuiltinModule === "function") {
    const nodeModule = proc.getBuiltinModule("node:module") as
      | { createRequire?: (url: string) => (id: string) => unknown }
      | undefined;
    try {
      mod = nodeModule?.createRequire?.(import.meta.url)?.("node:ffi") as NodeFfiModule | undefined;
    } catch {
      mod = undefined;
    }
  }
  if (!mod || typeof mod.dlopen !== "function") {
    throw elevationError(
      "VAEL_UNSUPPORTED_RUNTIME",
      "Unable to load node:ffi. Run Node.js >= 26 with --experimental-ffi.",
    );
  }
  ffiCache = mod;
  return mod;
}

function advapi32(): AdvapiLib {
  advCache ??= nodeFfi().dlopen("Advapi32.dll", {
    // Win32 BOOL is a 32-bit int; declaring it "u8" truncates bits 8..31.
    OpenProcessToken: { arguments: ["pointer", "u32", "pointer"], return: "i32" },
    GetTokenInformation: {
      arguments: ["pointer", "u32", "pointer", "u32", "pointer"],
      return: "i32",
    },
  }) as AdvapiLib;
  return advCache;
}

function kernel32(): KernelLib {
  kernCache ??= nodeFfi().dlopen("Kernel32.dll", {
    GetCurrentProcess: { arguments: [], return: "pointer" },
    CloseHandle: { arguments: ["pointer"], return: "i32" },
    GetLastError: { arguments: [], return: "u32" },
  }) as KernelLib;
  return kernCache;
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

  const adv = advapi32().functions;
  const kern = kernel32().functions;
  const TOKEN_QUERY = 0x0008;
  const TOKEN_ELEVATION = 20;
  const processHandle = kern.GetCurrentProcess();
  const tokenHandleBuffer = new Uint8Array(8);
  const opened = adv.OpenProcessToken(processHandle, TOKEN_QUERY, tokenHandleBuffer);
  if (!opened) {
    throw elevationError(
      "VAEL_WIN32_SYSTEM",
      `Failed to open process token (${kern.GetLastError()})`,
    );
  }

  const tokenHandle = new DataView(tokenHandleBuffer.buffer).getBigUint64(0, true);
  try {
    const tokenInfo = new Uint8Array(4);
    const returnLength = new Uint8Array(4);
    const result = adv.GetTokenInformation(
      tokenHandle,
      TOKEN_ELEVATION,
      tokenInfo,
      4,
      returnLength,
    );
    const retained = tokenHandleBuffer.byteLength + tokenInfo.byteLength + returnLength.byteLength;

    if (!result) {
      throw elevationError(
        "VAEL_WIN32_SYSTEM",
        `Failed to get token information (${kern.GetLastError()})`,
      );
    }

    elevated = tokenInfo[0] !== 0 || retained < 0;
    return elevated;
  } finally {
    kern.CloseHandle(tokenHandle);
  }
}
