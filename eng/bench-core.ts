/**
 * Portable, zero-dependency benchmark core for the five OS packages.
 *
 * Runs unchanged on vjs, vjs-lite, bun, node, and deno. It imports the
 * transpiled twins under `os/npm/<pkg>/esm/` (never the JSR TypeScript
 * sources and never registry names), so every runtime benchmarks the exact
 * same generated code with no loader, bundler, or transpile step.
 *
 * Mode is selected by environment (VaelJS does not reliably forward
 * trailing CLI args, see issue 0001):
 * - `BENCH_MODE=hot` (default): safe, non-mutating micro-benchmarks.
 *   Each case is warmed up, batch-calibrated, measured over K batches
 *   (median ops/sec headline), then latency-sampled individually for
 *   p50/p95. Every result is folded into a sink checksum so no engine can
 *   dead-code-eliminate the work. Heap/RSS deltas are reported only where
 *   the runtime genuinely exposes them, otherwise `null`.
 * - `BENCH_MODE=cold` + `BENCH_PKG=<pkg>`: fresh-process import latency
 *   for one package barrel. The orchestrator (`eng/bench.vts`) spawns one
 *   fresh child per (runtime, package, rep); this process times exactly
 *   one dynamic `import()` of that package's `esm/mod.js`.
 *
 * Tier via `BENCH_TIER=fast|full` (fast: 50 ms calibration, 5 batches;
 * full: 100 ms calibration, 7 batches).
 *
 * Output is a single stdout line prefixed `BENCH_JSON:` (hot) or
 * `BENCH_COLD_JSON:` (cold) so stray runtime warnings cannot corrupt it.
 * No case touches a live keychain, credential store, or registry: every
 * benchmark is a pure encode/decode/validate/probe over in-memory data
 * (darwin input-validation exercises the reject path, which throws before
 * any backend resolution).
 */

type AnyRecord = Record<string, unknown>;
interface CaseDef {
  pkg: string;
  name: string;
  /** Payload bytes moved per op, or null when not a byte/codec case. */
  bytes: number | null;
  run: () => unknown;
}
interface CaseResult {
  package: string;
  case: string;
  status: string;
  opsPerSec: number | null;
  p50Us: number | null;
  p95Us: number | null;
  mibPerSec: number | null;
  heapDeltaBytes: number | null;
  rssDeltaBytes: number | null;
  sink: number;
  bytesPerOp: number | null;
  error: string | null;
}

const PACKAGES = ["darwin-keychain", "is-elevated", "linux-libsecret", "win-cred", "win-registry"] as const;
const PKG_MOD: Record<string, string> = {
  "darwin-keychain": "../os/npm/darwin-keychain/esm/mod.js",
  "is-elevated": "../os/npm/is-elevated/esm/mod.js",
  "linux-libsecret": "../os/npm/linux-libsecret/esm/mod.js",
  "win-cred": "../os/npm/win-cred/esm/mod.js",
  "win-registry": "../os/npm/win-registry/esm/mod.js",
};

/**
 * Reads an env var across every supported runtime: `process.env`
 * (node/bun, and vjs compat profiles that expose it), else
 * `Vael.getBuiltInModule('vael:env')?.get(...)` (vjs and vjs-lite, where
 * `process.env` is absent — without this, `BENCH_MODE=cold` silently falls
 * back to hot mode there), else `Deno.env.get(...)` (deno).
 */
let vaelEnvGet: ((k: string) => string | undefined) | undefined | null = null;
function envGet(key: string): string | undefined {
  const g = globalThis as AnyRecord & {
    deno?: { env?: { get?: (k: string) => string | undefined } };
    process?: { env?: Record<string, string | undefined> };
    Vael?: { getBuiltInModule?: (specifier: string) => unknown };
  };
  try {
    const fromProcess = g.process?.env?.[key];
    if (fromProcess !== undefined) return fromProcess;
  } catch { /* fall through to the next source */ }
  try {
    if (vaelEnvGet === null) {
      const mod = g.Vael?.getBuiltInModule?.("vael:env") as
        | { get?: (k: string) => string | undefined }
        | undefined;
      vaelEnvGet = typeof mod?.get === "function" ? mod.get.bind(mod) : undefined;
    }
    const fromVael = vaelEnvGet?.(key);
    if (fromVael !== undefined) return fromVael;
  } catch { /* vael:env unavailable or denied: fall through */ }
  try {
    return g.deno?.env?.get?.(key);
  } catch { /* permission denied: no further source */ }
  return undefined;
}

function nowMs(): number {
  const p = (globalThis as AnyRecord).performance as { now?: () => number } | undefined;
  return typeof p?.now === "function" ? p.now() : Date.now();
}

/** Best-effort runtime label; the orchestrator's BENCH_RUNTIME wins. */
function detectRuntime(): string {
  const g = globalThis as AnyRecord & {
    Bun?: { version?: string };
    Deno?: { version?: { deno?: string } };
    Vael?: unknown;
    process?: { versions?: { node?: string } };
  };
  if (envGet("BENCH_RUNTIME")) return envGet("BENCH_RUNTIME") as string;
  if (g.Bun) return "bun";
  if (g.Deno) return "deno";
  if (g.Vael) return "vjs";
  if (g.process?.versions?.node) return "node";
  return "unknown";
}

function detectVersion(): string | null {
  const g = globalThis as AnyRecord & {
    Bun?: { version?: string };
    Deno?: { version?: { deno?: string } };
    Vael?: { engine?: unknown; version?: unknown };
    process?: { version?: string };
  };
  try {
    if (typeof g.Bun?.version === "string") return `bun ${g.Bun.version}`;
    if (typeof g.Deno?.version?.deno === "string") return `deno ${g.Deno.version.deno}`;
    if (typeof g.Vael?.engine === "string") return g.Vael.engine;
    if (typeof g.Vael?.version === "string") return g.Vael.version;
    if (typeof g.process?.version === "string") return `node ${g.process.version}`;
  } catch { /* unavailable */ }
  return null;
}

/** Heap/RSS snapshot only where a real runtime API answers; null otherwise. */
function memSnapshot(): { heapUsed: number | null; rss: number | null } {
  const g = globalThis as AnyRecord & {
    Deno?: { memoryUsage?: () => AnyRecord };
    Bun?: { gc?: (force?: boolean) => void };
    process?: { memoryUsage?: () => AnyRecord };
    performance?: { memory?: AnyRecord };
    gc?: () => void;
  };
  const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
  try {
    if (typeof g.Deno?.memoryUsage === "function") {
      const m = g.Deno.memoryUsage();
      return { heapUsed: num(m.heapUsed), rss: num(m.rss) };
    }
  } catch { /* fall through */ }
  try {
    if (typeof g.process?.memoryUsage === "function") {
      const m = g.process.memoryUsage();
      return { heapUsed: num(m.heapUsed), rss: num(m.rss) };
    }
  } catch { /* fall through */ }
  try {
    const mem = g.performance?.memory;
    if (mem && typeof mem.usedJSHeapSize === "number") {
      return { heapUsed: num(mem.usedJSHeapSize), rss: null };
    }
  } catch { /* fall through */ }
  return { heapUsed: null, rss: null };
}

function tryGc(): void {
  const g = globalThis as AnyRecord & { gc?: () => void; Bun?: { gc?: (f?: boolean) => void } };
  try { g.gc?.(); } catch { /* not exposed */ }
  try { g.Bun?.gc?.(true); } catch { /* not exposed */ }
}

/** FNV-1a style fold of a case result into the sink checksum (anti-DCE). */
function fold(acc: number, value: unknown, depth = 0): number {
  let h = acc >>> 0;
  const mix = (n: number): void => { h = Math.imul(h ^ (n >>> 0), 16777619) >>> 0; };
  const walk = (v: unknown, d: number): void => {
    if (typeof v === "number") { mix(v); mix(v * 2654435761); }
    else if (typeof v === "boolean") mix(v ? 1 : 0);
    else if (typeof v === "bigint") { const s = v.toString(); for (let i = 0; i < s.length; i++) mix(s.charCodeAt(i)); }
    else if (typeof v === "string") {
      mix(v.length);
      for (let i = 0; i < v.length; i++) mix(v.charCodeAt(i));
    } else if (v instanceof Uint8Array) {
      mix(v.length);
      for (let i = 0; i < v.length; i++) mix(v[i] + i);
    } else if (Array.isArray(v)) {
      mix(v.length);
      if (d < 3) for (const item of v) walk(item, d + 1);
    } else if (v !== null && typeof v === "object") {
      if (d < 3) {
        for (const k of Object.keys(v as AnyRecord)) { walk(k, d + 1); walk((v as AnyRecord)[k], d + 1); }
      } else mix(1);
    } else mix(0);
  };
  walk(value, depth);
  return h;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function percentile(sortedAsc: number[], q: number): number {
  if (sortedAsc.length === 0) return 0;
  const idx = Math.min(sortedAsc.length - 1, Math.max(0, Math.ceil(q * sortedAsc.length) - 1));
  return sortedAsc[idx];
}

function errorText(error: unknown): string {
  const raw = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  return raw.replace(/\s+/g, " ").slice(0, 200);
}

function benchCase(def: CaseDef, tier: string): CaseResult {
  const full = tier === "full";
  const calibMs = full ? 100 : 30;
  const warmupMs = full ? 50 : 25;
  const batches = full ? 7 : 5;
  const base: CaseResult = {
    package: def.pkg, case: def.name, status: "ok", opsPerSec: null, p50Us: null,
    p95Us: null, mibPerSec: null, heapDeltaBytes: null, rssDeltaBytes: null,
    sink: 0, bytesPerOp: def.bytes, error: null,
  };
  let sink = 2166136261;
  try {
    // Warmup: at least ~50 ms or 200 iterations, whichever comes first after 10.
    const warmStart = nowMs();
    for (let i = 0; i < 200; i++) {
      sink = fold(sink, def.run());
      if (i >= 9 && nowMs() - warmStart >= warmupMs) break;
    }
    // Calibrate: double batch until one batch takes >= calibMs.
    let batch = 1;
    for (let tries = 0; tries < 26; tries++) {
      const t0 = nowMs();
      for (let i = 0; i < batch; i++) sink = fold(sink, def.run());
      const elapsed = nowMs() - t0;
      if (elapsed >= calibMs || batch >= 1 << 22) break;
      batch *= 2;
    }
    // Measure K batches.
    tryGc();
    const before = memSnapshot();
    const rates: number[] = [];
    let measuredPerOpUs = 0;
    for (let b = 0; b < batches; b++) {
      const t0 = nowMs();
      for (let i = 0; i < batch; i++) sink = fold(sink, def.run());
      const elapsed = nowMs() - t0;
      rates.push(batch / (elapsed / 1000));
      measuredPerOpUs = (elapsed * 1000) / batch;
    }
    tryGc();
    const after = memSnapshot();
    // Latency sample: individual timings (bounded total time).
    const latencyCap = full ? 1000 : 500;
    const latencyN = measuredPerOpUs < 1000 ? latencyCap : Math.max(50, Math.min(500, Math.floor(500_000 / Math.max(measuredPerOpUs, 1))));
    const samples: number[] = [];
    for (let i = 0; i < latencyN; i++) {
      const t0 = nowMs();
      sink = fold(sink, def.run());
      samples.push((nowMs() - t0) * 1000);
    }
    samples.sort((a, b) => a - b);
    const opsPerSec = median(rates);
    base.opsPerSec = Math.round(opsPerSec * 10) / 10;
    base.p50Us = Math.round(percentile(samples, 0.5) * 10) / 10;
    base.p95Us = Math.round(percentile(samples, 0.95) * 10) / 10;
    base.mibPerSec = def.bytes !== null ? Math.round(((opsPerSec * def.bytes) / 1048576) * 100) / 100 : null;
    base.heapDeltaBytes = before.heapUsed !== null && after.heapUsed !== null ? after.heapUsed - before.heapUsed : null;
    base.rssDeltaBytes = before.rss !== null && after.rss !== null ? after.rss - before.rss : null;
    base.sink = sink >>> 0;
    return base;
  } catch (error) {
    base.status = "error";
    base.error = errorText(error);
    base.sink = sink >>> 0;
    return base;
  }
}

/** Deterministic in-memory inputs (no live stores, no files, no network). */
function sampleString(chars: number): string {
  const unit = "NeotalesBench0123456789-encode/decode/";
  let s = "";
  while (s.length < chars) s += unit;
  return s.slice(0, chars);
}

async function importMod(specifier: string): Promise<AnyRecord> {
  return (await import(specifier)) as AnyRecord;
}

async function buildCases(): Promise<CaseDef[]> {
  const cases: CaseDef[] = [];
  const add = (pkg: string, name: string, bytes: number | null, run: () => unknown): void => {
    cases.push({ pkg, name, bytes, run });
  };

  // ---- is-elevated ----
  const ie = await importMod(PKG_MOD["is-elevated"]);
  const isElevated = ie.isElevated as (o?: unknown) => unknown;
  const ieAvailable = ie.isAvailable as () => unknown;
  add("is-elevated", "check-uncached", null, () => isElevated());
  add("is-elevated", "check-cached", null, () => isElevated({ cache: true }));
  add("is-elevated", "is-available", null, () => ieAvailable());

  // ---- win-registry ----
  const wrMod = await importMod(PKG_MOD["win-registry"]);
  const wrBinary = await importMod("../os/npm/win-registry/esm/binary.js");
  const wrTypes = await importMod("../os/npm/win-registry/esm/types.js");
  const wrQuery = await importMod("../os/npm/win-registry/esm/query_value.js");
  const parseRegistryPath = wrMod.parseRegistryPath as (p: string) => unknown;
  const wrStringToWide = wrTypes.stringToWide as (s: string) => Uint8Array;
  const wrWideToString = wrTypes.wideToString as (b: Uint8Array) => string;
  const wrMultiToWide = wrTypes.multiStringToWide as (a: string[]) => Uint8Array;
  const wrWideToMulti = wrTypes.wideToMultiString as (b: Uint8Array) => string[];
  const readU32 = wrBinary.readU32 as (b: Uint8Array, o?: number) => number;
  const writeU32 = wrBinary.writeU32 as (b: Uint8Array, v: number, o?: number) => void;
  const readU64 = wrBinary.readU64 as (b: Uint8Array, o?: number) => bigint;
  const writeU64 = wrBinary.writeU64 as (b: Uint8Array, v: bigint, o?: number) => void;
  const dwordFromBytes = wrBinary.dwordFromBytes as (d: Uint8Array, be?: boolean) => number;
  const qwordFromBytes = wrBinary.qwordFromBytes as (d: Uint8Array) => bigint;
  const readRegistryValue = wrQuery.readRegistryValue as (call: unknown, initial?: number) => unknown;

  const regText = sampleString(512);
  const regWide = wrStringToWide(regText);
  const multiSample = Array.from({ length: 8 }, (_, i) => `BenchValue${i}-0123456789`);
  const multiWide = wrMultiToWide(multiSample);
  const dwordScratch = new Uint8Array(4);
  const qwordScratch = new Uint8Array(8);
  const queryPayload = new Uint8Array(256);
  for (let i = 0; i < queryPayload.length; i++) queryPayload[i] = i % 251;
  const fakeQueryCall = (data: Uint8Array, type: Uint8Array, size: Uint8Array): number => {
    writeU32(type, 1);
    writeU32(size, queryPayload.length);
    data.set(queryPayload.subarray(0, Math.min(data.length, queryPayload.length)));
    return 0;
  };

  add("win-registry", "parse-registry-path", null, () => parseRegistryPath("HKCU\\Software\\Neotales\\Bench\\Deep\\Key"));
  add("win-registry", "utf16le-encode-reg-sz", regWide.length, () => wrStringToWide(regText));
  add("win-registry", "utf16le-decode-reg-sz", regWide.length, () => wrWideToString(regWide));
  add("win-registry", "reg-multi-sz-encode", multiWide.length, () => wrMultiToWide(multiSample));
  add("win-registry", "reg-multi-sz-decode", multiWide.length, () => wrWideToMulti(multiWide));
  add("win-registry", "reg-dword-encode", 4, () => { writeU32(dwordScratch, 0xdeadbeef); return readU32(dwordScratch); });
  add("win-registry", "reg-dword-decode", 4, () => dwordFromBytes(dwordScratch));
  add("win-registry", "reg-qword-encode", 8, () => { writeU64(qwordScratch, 0x0123456789abcdefn); return readU64(qwordScratch); });
  add("win-registry", "reg-qword-decode", 8, () => qwordFromBytes(qwordScratch));
  add("win-registry", "query-value-decode", queryPayload.length, () => readRegistryValue(fakeQueryCall, 256));

  // ---- win-cred (pure formatting/encoding; safe on any host) ----
  const wcMod = await importMod(PKG_MOD["win-cred"]);
  const wcTypes = await importMod("../os/npm/win-cred/esm/types.js");
  const targetNameFor = wcMod.targetNameFor as (s: string, a: string) => string;
  const parseCredTargetName = wcMod.parseCredTargetName as (t: string) => unknown;
  const wcStringToWide = wcTypes.stringToWide as (s: string) => Uint8Array;
  const wcWideToString = wcTypes.wideToString as (b: Uint8Array) => string;
  const credText = sampleString(256);
  const credWide = wcStringToWide(credText);
  const credTarget = targetNameFor("neotales-bench", "service-account-01");
  add("win-cred", "target-format", null, () => targetNameFor("neotales-bench", "service-account-01"));
  add("win-cred", "target-parse", null, () => parseCredTargetName(credTarget));
  add("win-cred", "utf16le-encode", credWide.length, () => wcStringToWide(credText));
  add("win-cred", "utf16le-decode", credWide.length, () => wcWideToString(credWide));

  // ---- linux-libsecret (ABI + UTF-8 helpers; no backend/store access) ----
  const llAbi = await importMod("../os/npm/linux-libsecret/esm/abi.js");
  const llEnc = await importMod("../os/npm/linux-libsecret/esm/encoding.js");
  const requireLibsecretAbi = llAbi.requireLibsecretAbi as (w: number, e: string) => unknown;
  const detectPointerWidth = llAbi.detectPointerWidth as () => unknown;
  const detectEndianness = llAbi.detectEndianness as () => unknown;
  const widthFromArch = llAbi.widthFromArch as (a: string) => unknown;
  const readGSize = llAbi.readGSize as (b: Uint8Array, w: number) => unknown;
  const copyExactBytes = llAbi.copyExactBytes as (n: number, read: (i: number) => number) => Uint8Array;
  const assertText = llEnc.assertText as (label: string, v: string) => void;
  const decodeUtf8 = llEnc.decodeUtf8 as (v: Uint8Array, label?: string) => string;
  const decodeSecretText = llEnc.decodeSecretText as (v: Uint8Array) => string;
  const secretText = sampleString(384);
  const utf8Bytes = new TextEncoder().encode(secretText);
  const gsizeBuf = new Uint8Array(8);
  new DataView(gsizeBuf.buffer).setBigUint64(0, 4096n, true);
  const attrBytes = new Uint8Array(128);
  for (let i = 0; i < attrBytes.length; i++) attrBytes[i] = (i * 7) & 0xff;
  add("linux-libsecret", "abi-guard", null, () => requireLibsecretAbi(64, "little"));
  add("linux-libsecret", "abi-detect", null, () => [detectPointerWidth(), detectEndianness(), widthFromArch("x86_64")]);
  add("linux-libsecret", "utf8-cstring-encode", utf8Bytes.length, () => { assertText("secret", secretText); return new TextEncoder().encode(secretText); });
  add("linux-libsecret", "utf8-decode", utf8Bytes.length, () => decodeUtf8(utf8Bytes, "secret"));
  add("linux-libsecret", "secret-text-decode", utf8Bytes.length, () => decodeSecretText(utf8Bytes));
  add("linux-libsecret", "read-gsize", 8, () => readGSize(gsizeBuf, 64));
  add("linux-libsecret", "copy-exact-bytes", attrBytes.length, () => copyExactBytes(attrBytes.length, (i) => attrBytes[i] as number));

  // ---- darwin-keychain (retain/validate/probe; no store access) ----
  const dkMod = await importMod(PKG_MOD["darwin-keychain"]);
  const dkRetain = await importMod("../os/npm/darwin-keychain/esm/retain.js");
  const dkTypes = await importMod("../os/npm/darwin-keychain/esm/types.js");
  const dkAvailable = dkMod.isAvailable as () => unknown;
  const dkGetSecretSync = dkMod.getSecretSync as (s: string, a: string) => unknown;
  const retainAlive = dkRetain.retainAlive as (owners: unknown[]) => void;
  const retaining = dkRetain.retaining as (owners: unknown[], fn: () => unknown) => unknown;
  const KeychainHandle = dkTypes.KeychainHandle as new (runtime: string, pointer: bigint) => { valueOf(): unknown };
  const ownerA = new Uint8Array(256);
  const ownerB = new Uint8Array(128);
  add("darwin-keychain", "retain-alive", ownerA.length + ownerB.length, () => { retainAlive([ownerA, ownerB]); return ownerA.length + ownerB.length; });
  add("darwin-keychain", "retaining", ownerA.length, () => retaining([ownerA], () => 42));
  add("darwin-keychain", "handle-construct-valueof", null, () => new KeychainHandle("bench", 0n).valueOf());
  add("darwin-keychain", "input-validation-reject", null, () => {
    try { dkGetSecretSync("", "bench-account"); return "no-throw"; }
    catch (error) { return error instanceof Error ? error.name : "threw"; }
  });
  add("darwin-keychain", "is-available", null, () => dkAvailable());

  return cases;
}

async function main(): Promise<void> {
  const mode = envGet("BENCH_MODE") ?? "hot";
  const tier = envGet("BENCH_TIER") === "full" ? "full" : "fast";
  if (mode === "cold") {
    const pkg = envGet("BENCH_PKG") ?? "";
    const specifier = PKG_MOD[pkg];
    if (!specifier || !(PACKAGES as readonly string[]).includes(pkg)) {
      console.log(`BENCH_COLD_JSON:${JSON.stringify({ package: pkg, status: "error", importMs: null, error: "unknown package" })}`);
      return;
    }
    const before = memSnapshot();
    const t0 = nowMs();
    try {
      const mod = await importMod(specifier);
      const importMs = Math.round((nowMs() - t0) * 100) / 100;
      console.log(`BENCH_COLD_JSON:${JSON.stringify({
        package: pkg, status: "ok", importMs, exports: Object.keys(mod).length,
        heapUsedAfter: memSnapshot().heapUsed, heapUsedBefore: before.heapUsed,
      })}`);
    } catch (error) {
      console.log(`BENCH_COLD_JSON:${JSON.stringify({ package: pkg, status: "error", importMs: null, error: errorText(error) })}`);
    }
    return;
  }
  const cases = await buildCases();
  const results: CaseResult[] = [];
  for (const def of cases) results.push(benchCase(def, tier));
  console.log(`BENCH_JSON:${JSON.stringify({
    runtime: detectRuntime(), version: detectVersion(), tier, mode: "hot", results,
  })}`);
}

await main();
