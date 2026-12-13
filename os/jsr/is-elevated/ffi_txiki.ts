/**
 * Windows elevation through txiki.js `tjs:ffi`.
 *
 * This module is only imported (dynamically, from an async call) under
 * txiki.js; its top-level loader runs at that point, never at package import
 * time in other runtimes.
 *
 * @module @neotales/is-elevated/ffi_txiki
 * @internal
 */

import { elevationError } from "./errors.ts";

interface TxikiLibrary {
  symbols: Record<string, (...args: unknown[]) => unknown>;
  close(): void;
}

interface TxikiFfi {
  dlopen(
    name: string,
    symbols: Record<string, { args?: string[]; returns?: string }>,
  ): TxikiLibrary;
  createPointer?(value: bigint): unknown;
}

const specifier = "tjs:ffi";
let ffiCache: TxikiFfi | undefined;
let ffiLoading: Promise<TxikiFfi> | undefined;

/**
 * Loads `tjs:ffi` exactly once. Zero top-level await: this module is inert
 * until called from an async context.
 */
export async function loadTxikiFfiAsync(): Promise<TxikiFfi> {
  ffiLoading ??= (async () => {
    try {
      ffiCache = await import(/* @vite-ignore */ specifier) as TxikiFfi;
      return ffiCache;
    } catch (cause) {
      throw elevationError(
        "VAEL_UNSUPPORTED_RUNTIME",
        "Unable to load tjs:ffi. See https://github.com/neotales/js-os/blob/dev/os/jsr/is-elevated/README.md#runtime-support",
        cause,
      );
    }
  })();
  return await ffiLoading;
}

function requireFfi(): TxikiFfi {
  if (ffiCache === undefined) {
    throw elevationError(
      "VAEL_UNSUPPORTED_RUNTIME",
      "txiki FFI is not loaded; use isElevatedAsync() so tjs:ffi can be imported asynchronously.",
    );
  }
  return ffiCache;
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

  const ffi = requireFfi();
  const advapi32 = ffi.dlopen("Advapi32.dll", {
    OpenProcessToken: { args: ["ptr", "u32", "buffer"], returns: "bool_u32" },
    GetTokenInformation: { args: ["ptr", "u32", "buffer", "u32", "buffer"], returns: "bool_u32" },
  });
  const kernel32 = ffi.dlopen("Kernel32.dll", {
    GetCurrentProcess: { args: [], returns: "ptr" },
    CloseHandle: { args: ["ptr"], returns: "bool_u32" },
    GetLastError: { args: [], returns: "u32" },
  });

  try {
    const TOKEN_QUERY = 0x0008;
    const TOKEN_ELEVATION = 20;
    const tokenHandle = new Uint8Array(8);
    const opened = advapi32.symbols.OpenProcessToken(
      kernel32.symbols.GetCurrentProcess(),
      TOKEN_QUERY,
      tokenHandle,
    );
    if (!opened) {
      throw elevationError(
        "VAEL_WIN32_SYSTEM",
        `Failed to open process token (${kernel32.symbols.GetLastError()})`,
      );
    }

    // OpenProcessToken wrote the 64-bit HANDLE into `tokenHandle`. The
    // scalar handle value (not the buffer) must be passed onward.
    const handleValue = new DataView(tokenHandle.buffer, tokenHandle.byteOffset, 8)
      .getBigUint64(0, true);
    const handleArg = typeof ffi.createPointer === "function" ? ffi.createPointer(handleValue) : handleValue;

    try {
      const tokenInfo = new Uint8Array(4);
      const returnLength = new Uint8Array(4);
      const result = advapi32.symbols.GetTokenInformation(
        handleArg,
        TOKEN_ELEVATION,
        tokenInfo,
        4,
        returnLength,
      );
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
      kernel32.symbols.CloseHandle(handleArg);
    }
  } finally {
    advapi32.close();
    kernel32.close();
  }
}
