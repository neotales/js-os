/**
 * Windows Registry helpers pre-bound to the guarded `vael:win32/registry`
 * native module. The root entrypoint already prefers the Vael module under
 * VaelJS; this subpath makes the backend choice explicit.
 *
 * @module @neotales/win-registry/vael
 */
import "./_dnt.polyfills.js";
export * from "./mod.js";
