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
export { ElevationError } from "./errors.js";
/** Normalizes the legacy boolean / options-object forms. @internal */
export function normalizeOptions(options) {
    if (typeof options === "boolean")
        return { cache: options };
    if (options === undefined)
        return { cache: false };
    if (typeof options !== "object" || options === null) {
        throw new TypeError("isElevated options must be a boolean or an options object");
    }
    return { cache: options.cache === true };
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
export function createElevationApi(resolver) {
    let cachedResult;
    let probedAvailable;
    function isAvailable() {
        if (probedAvailable !== undefined)
            return probedAvailable;
        probedAvailable = resolver.isAvailable();
        return probedAvailable;
    }
    function isElevated(options) {
        const { cache } = normalizeOptions(options);
        if (cache && cachedResult !== undefined)
            return cachedResult;
        const result = resolver.evaluate();
        if (cache)
            cachedResult = result;
        return result;
    }
    async function isElevatedAsync(options) {
        const { cache } = normalizeOptions(options);
        if (cache && cachedResult !== undefined)
            return cachedResult;
        const result = await resolver.evaluateAsync();
        if (cache)
            cachedResult = result;
        return result;
    }
    return { isAvailable, isElevatedAvailable: isAvailable, isElevated, isElevatedAsync };
}
