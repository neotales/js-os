/**
 * Native Windows Credential Manager API. Internal: not a public entrypoint.
 *
 * @module
 * @internal
 */

import type { RawCredential, WinCredentials } from "./types.ts";
import { WINDOWS } from "./types.ts";
import { backend as bunBackend } from "./ffi_bun.ts";
import { backend as denoBackend } from "./ffi_deno.ts";
import { backend as nodeBackend } from "./ffi_node.ts";
import { WinCredError } from "./errors.ts";

export { WinCredError } from "./errors.ts";

let unavailableReason = WINDOWS
  ? "Windows Credential API backend is unavailable in this runtime."
  : "Windows Credential API is only available on Windows for the Node.js, Deno, Bun, and txiki.js runtimes.";

function unavailable(): never {
  throw new WinCredError(
    WINDOWS ? "VAEL_WIN32_SYSTEM" : "VAEL_UNSUPPORTED_PLATFORM",
    unavailableReason,
  );
}

const unavailableWinCred: WinCredentials = {
  write(): void {
    unavailable();
  },
  read(): RawCredential | null {
    return unavailable();
  },
  delete(): boolean {
    return unavailable();
  },
  enumerate(): RawCredential[] {
    return unavailable();
  },
};

let WinCred: WinCredentials = unavailableWinCred;
let backendLoaded = false;
let backendPromise: Promise<WinCredentials> | undefined;

function vaelGetter(): ((specifier: string) => unknown) | undefined {
  const vael = (globalThis as { Vael?: { getBuiltInModule?: (s: string) => unknown } }).Vael;
  return typeof vael?.getBuiltInModule === "function"
    ? (specifier) => vael.getBuiltInModule!(specifier)
    : undefined;
}

function hasNodeFfiHost(): boolean {
  if (vaelGetter() !== undefined) return false;
  if (typeof (globalThis as { WebSocketPair?: unknown }).WebSocketPair === "function") return false;
  const proc = (globalThis as {
    process?: { getBuiltinModule?: (name: string) => { createRequire?: unknown } | undefined };
  }).process;
  if (typeof proc?.getBuiltinModule !== "function") return false;
  try {
    return typeof proc.getBuiltinModule("node:module")?.createRequire === "function";
  } catch {
    return false;
  }
}

/**
 * Loads (once) and returns the synchronous Credential Manager backend.
 *
 * @throws {WinCredError} When no synchronous backend is available. Under
 *   VaelJS the vault uses the guarded `vael:win32/cred` module instead and
 *   `process.getBuiltinModule` is never consulted.
 * @internal
 */
export function getWinCredBackendSync(): WinCredentials {
  if (backendLoaded) return WinCred;
  if (vaelGetter() !== undefined) {
    throw new WinCredError(
      "VAEL_UNSUPPORTED_RUNTIME",
      "Under VaelJS use the guarded vael:win32/cred module (vault layer); FFI backends are not loaded.",
    );
  }
  if (!WINDOWS) unavailable();
  try {
    if ("Deno" in globalThis) WinCred = denoBackend;
    else if ("Bun" in globalThis) WinCred = bunBackend;
    else if ("tjs" in globalThis) {
      throw new WinCredError(
        "VAEL_UNSUPPORTED_RUNTIME",
        "txiki.js FFI is async-only: use the async vault API instead of the *Sync methods.",
      );
    } else if (hasNodeFfiHost()) WinCred = nodeBackend;
    else {
      throw new WinCredError(
        "VAEL_UNSUPPORTED_RUNTIME",
        "No Credential Manager FFI backend for this runtime. Use Deno with --allow-ffi, Bun, or Node.js >= 26 with --experimental-ffi.",
      );
    }
    backendLoaded = true;
    return WinCred;
  } catch (error) {
    if (error instanceof WinCredError) throw error;
    unavailableReason = error instanceof Error ? error.message : String(error);
    throw new WinCredError("VAEL_WIN32_SYSTEM", unavailableReason, { cause: error });
  }
}

/**
 * Loads (once) and returns the Credential Manager backend, importing the
 * txiki.js backend dynamically under txiki.js.
 *
 * @internal
 */
export async function getWinCredBackendAsync(): Promise<WinCredentials> {
  if (backendLoaded) return WinCred;
  backendPromise ??= (async () => {
    if ("tjs" in globalThis && vaelGetter() === undefined && WINDOWS) {
      const ffi = await import("./ffi_txiki.ts");
      await ffi.loadTxikiBackendAsync();
      ffi.open();
      WinCred = ffi.backend;
      backendLoaded = true;
      return WinCred;
    }
    return getWinCredBackendSync();
  })();
  try {
    return await backendPromise;
  } catch (error) {
    backendPromise = undefined;
    throw error;
  }
}

/**
 * Reports whether the native backend loaded successfully.
 *
 * Probing is lazy (first call) and performs one read-only probe lookup.
 */
export function isWinCredAvailable(): boolean {
  try {
    const resolved = getWinCredBackendSync();
    resolved.read("__neotales_probe__", 1);
    return true;
  } catch {
    return false;
  }
}

/**
 * Returns the reason a Credential Manager backend could not load.
 *
 * @returns An error carrying the load or platform reason.
 */
export function winCredUnavailableError(): WinCredError {
  return new WinCredError(WINDOWS ? "VAEL_WIN32_SYSTEM" : "VAEL_UNSUPPORTED_PLATFORM", unavailableReason);
}

/** Raw Windows Credential Manager operations that throw when unavailable. */
export { WinCred };
export {
  type Credential,
  CredEnumerateFlags,
  CredPersist,
  CredType,
  CredWriteFlags,
  type RawCredential,
  type WinCredentials as CredentialBackend,
} from "./types.ts";
