/**
 * Pure shared elevation-detection logic.
 *
 * This module has zero FFI or runtime-adapter imports: each runtime
 * subpath (`./vael`, `./bun`, `./deno`, `./node`, `./txiki`) and the
 * universal entrypoint supply a lazy {@linkcode ElevationResolver} to
 * {@linkcode createElevationApi}. The evaluator function is bound once;
 * the boolean verdict is only cached when the caller passes
 * `{ cache: true }`.
 *
 * @module @neotales/is-elevated
 * @internal
 */

export { ElevationError } from "./errors.ts";

/**
 * Options for `isElevated` and `isElevatedAsync`.
 *
 * @example
 * ```ts
 * import { isElevated } from "@neotales/is-elevated";
 *
 * console.log(isElevated({ cache: false }));
 * ```
 */
export interface IsElevatedOptions {
  /**
   * Reuse the result from the first evaluation instead of re-checking.
   * Defaults to `false` so privilege changes (`seteuid`/`setuid`) are never
   * hidden behind a stale cached result.
   */
  cache?: boolean;
}

/** Normalizes the legacy boolean / options-object forms. @internal */
export function normalizeOptions(options?: boolean | IsElevatedOptions): { cache: boolean } {
  if (typeof options === "boolean") return { cache: options };
  if (options === undefined) return { cache: false };
  if (typeof options !== "object" || options === null) {
    throw new TypeError("isElevated options must be a boolean or an options object");
  }
  return { cache: options.cache === true };
}

/** Lazy evaluator supplied by a runtime subpath or the universal entrypoint. */
export interface ElevationResolver {
  /** Reports whether this resolver can evaluate elevation on this host. */
  isAvailable(): boolean;
  /** Evaluates elevation synchronously (throws when sync is unsupported). */
  evaluate(): boolean;
  /** Evaluates elevation, loading async-only backends when needed. */
  evaluateAsync(): Promise<boolean>;
}

/** Public elevation API returned by {@linkcode createElevationApi}. */
export interface ElevationApi {
  /** Reports whether elevation detection is available in the current runtime. */
  isAvailable(): boolean;
  /** Alias of {@linkcode ElevationApi.isAvailable}. */
  isElevatedAvailable(): boolean;
  /**
   * Reports whether the current process is running with elevated privileges.
   *
   * @param options Either `{ cache }` or the legacy positional boolean.
   * @returns Whether the process has elevated privileges.
   */
  isElevated(options?: boolean | IsElevatedOptions): boolean;
  /**
   * Asynchronously reports whether the current process is elevated.
   *
   * @param options See {@linkcode ElevationApi.isElevated}.
   * @returns Promise resolving to whether the process is elevated.
   */
  isElevatedAsync(options?: boolean | IsElevatedOptions): Promise<boolean>;
}

/**
 * Creates the elevation API bound to `resolver` (bind-once dispatch).
 *
 * The resolver's evaluator is invoked through a single bound reference;
 * repeated uncached calls never re-run the resolver's runtime-detection
 * chain (the resolver itself caches its bound evaluator). Only the
 * availability probe and explicit `{ cache: true }` verdicts are cached.
 *
 * @internal
 */
export function createElevationApi(resolver: ElevationResolver): ElevationApi {
  let cachedResult: boolean | undefined;
  let probedAvailable: boolean | undefined;

  function isAvailable(): boolean {
    if (probedAvailable !== undefined) return probedAvailable;
    probedAvailable = resolver.isAvailable();
    return probedAvailable;
  }

  function isElevated(options?: boolean | IsElevatedOptions): boolean {
    const { cache } = normalizeOptions(options);
    if (cache && cachedResult !== undefined) return cachedResult;
    const result: boolean = resolver.evaluate();
    if (cache) cachedResult = result;
    return result;
  }

  async function isElevatedAsync(options?: boolean | IsElevatedOptions): Promise<boolean> {
    const { cache } = normalizeOptions(options);
    if (cache && cachedResult !== undefined) return cachedResult;
    const result: boolean = await resolver.evaluateAsync();
    if (cache) cachedResult = result;
    return result;
  }

  return { isAvailable, isElevatedAvailable: isAvailable, isElevated, isElevatedAsync };
}

