/**
 * Registry key implementation and facade (universal bind-once entrypoint).
 *
 * The active driver is selected lazily on first use and cached: guarded
 * `vael:win32/registry` first under VaelJS (denial is final, H-9), then
 * the host Deno/Bun/Node FFI backend. txiki.js `tjs:ffi` is async-only;
 * async helpers load it on demand.
 *
 * @module
 */

import type { RegistryBackend } from "./types.ts";
import { RegistryError } from "./registry_error.ts";
import { backend as bunBackend, open as bunOpen } from "./bun_ffi.ts";
import { backend as denoBackend, open as denoOpen } from "./ffi_deno.ts";
import { backend as nodeBackend, open as nodeOpen } from "./ffi_node.ts";
import { bindRegistryDriverProvider, type RegistryDriverProvider } from "./registry_core.ts";
import { createVaelRegistryDriver, hasVaelAccessor, isVaelRegistryAvailable } from "./vael_driver.ts";

export { RegistryError } from "./registry_error.ts";

/** Extra runtime globals used to detect the host JavaScript runtime. */
interface RuntimeGlobal {
  /** Defined when running under Deno or Ende. */
  Deno?: { build?: { os?: string } };
  /** Defined when running under Bun. */
  Bun?: unknown;
  /** Defined when running under txiki.js. */
  tjs?: unknown;
  /** Node.js-compatible process global, present under Node, Bun, and Deno. */
  process?: { platform?: string };
  /** Navigator data used by txiki.js to report the host platform. */
  navigator?: { userAgentData?: { platform?: string } };
}

const globalRuntime = globalThis as typeof globalThis & RuntimeGlobal;

function detectRuntime(): "deno" | "bun" | "tjs" | "node" | null {
  if (typeof globalRuntime.Deno !== "undefined") return "deno";
  if (typeof globalRuntime.Bun !== "undefined") return "bun";
  if (typeof globalRuntime.tjs !== "undefined") return "tjs";
  if (typeof globalRuntime.process !== "undefined") return "node";
  return null;
}

function isWindowsPlatform(): boolean {
  const runtime = detectRuntime();
  return (runtime === "deno" && globalRuntime.Deno?.build?.os === "windows") ||
    (runtime === "tjs" && globalRuntime.navigator?.userAgentData?.platform === "Windows") ||
    ((runtime === "bun" || runtime === "node") && globalRuntime.process?.platform === "win32") ||
    hasVaelAccessor();
}

function syncDriver(): RegistryBackend {
  if (hasVaelAccessor()) return createVaelRegistryDriver();
  if (!isWindowsPlatform()) RegistryError.throwUnsupported();
  const runtime = detectRuntime();
  if (runtime === "deno") { denoOpen(); return denoBackend; }
  if (runtime === "bun") { bunOpen(); return bunBackend; }
  if (runtime === "node") { nodeOpen(); return nodeBackend; }
  throw new RegistryError(
    "txiki.js FFI is async-only: use the async registry helpers instead of the *Sync operations.",
    { code: "VAEL_UNSUPPORTED_RUNTIME" },
  );
}

const provider: RegistryDriverProvider = {
  isAvailable(): boolean {
    if (hasVaelAccessor()) return isVaelRegistryAvailable();
    if (!isWindowsPlatform()) return false;
    try {
      syncDriver();
      return true;
    } catch {
      return false;
    }
  },
  getDriverSync(): RegistryBackend {
    return syncDriver();
  },
  async getDriverAsync(): Promise<RegistryBackend> {
    if (provider.isAvailable()) return syncDriver();
    if (detectRuntime() === "tjs") {
      const mod = await import("./ffi_txiki.ts") as {
        backend: RegistryBackend;
        open(): void;
        loadTxikiBackendAsync(): Promise<unknown>;
      };
      await mod.loadTxikiBackendAsync();
      mod.open();
      return mod.backend;
    }
    return syncDriver();
  },
};

bindRegistryDriverProvider(provider);

export {
  createKey,
  createKeySync,
  deleteKey,
  deleteKeySync,
  deleteTree,
  deleteTreeSync,
  deleteValue,
  deleteValueSync,
  getValue,
  getValueSync,
  isAvailable,
  isRegistryAvailable,
  listKeys,
  listKeysSync,
  listValues,
  listValuesSync,
  openKey,
  openKeySync,
  Registry,
  RegistryKey,
  setValue,
  setValueSync,
  statKey,
  statKeySync,
  type CreateKeyResult,
  type OpenKeyOptions,
  type RegistryOptions,
} from "./registry_core.ts";
