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
import { createRegistryApi, type RegistryCoreApi, type RegistryDriverProvider } from "./registry_core.ts";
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

const api: RegistryCoreApi = createRegistryApi(provider);

export const createKey: typeof api.createKey = api.createKey;
export const createKeySync: typeof api.createKeySync = api.createKeySync;
export const deleteKey: typeof api.deleteKey = api.deleteKey;
export const deleteKeySync: typeof api.deleteKeySync = api.deleteKeySync;
export const deleteTree: typeof api.deleteTree = api.deleteTree;
export const deleteTreeSync: typeof api.deleteTreeSync = api.deleteTreeSync;
export const deleteValue: typeof api.deleteValue = api.deleteValue;
export const deleteValueSync: typeof api.deleteValueSync = api.deleteValueSync;
export const getValue: typeof api.getValue = api.getValue;
export const getValueSync: typeof api.getValueSync = api.getValueSync;
export const isAvailable: typeof api.isAvailable = api.isAvailable;
export const isRegistryAvailable: typeof api.isRegistryAvailable = api.isRegistryAvailable;
export const listKeys: typeof api.listKeys = api.listKeys;
export const listKeysSync: typeof api.listKeysSync = api.listKeysSync;
export const listValues: typeof api.listValues = api.listValues;
export const listValuesSync: typeof api.listValuesSync = api.listValuesSync;
export const openKey: typeof api.openKey = api.openKey;
export const openKeySync: typeof api.openKeySync = api.openKeySync;
export const Registry: typeof api.Registry = api.Registry;
export const RegistryKey: typeof api.RegistryKey = api.RegistryKey;
export const setValue: typeof api.setValue = api.setValue;
export const setValueSync: typeof api.setValueSync = api.setValueSync;
export const statKey: typeof api.statKey = api.statKey;
export const statKeySync: typeof api.statKeySync = api.statKeySync;
export type { CreateKeyResult, OpenKeyOptions, RegistryOptions } from "./registry_core.ts";
