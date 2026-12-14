/**
 * Vael native backend adapter for `@neotales/win-cred`.
 *
 * Resolves the guarded `vael:win32/cred` module once via
 * `Vael.getBuiltInModule` (never a static `vael:*` import) and binds it to
 * the pure vault backend contract from `vault_core.ts`. Capability denial
 * is final (H-9): when the accessor exists but returns `undefined`, no
 * `process.getBuiltinModule` fallback is ever consulted.
 *
 * @module @neotales/win-cred/vael
 * @internal
 */
import { WinCredError } from "./errors.js";
import { WINDOWS } from "./types.js";
const MAX_LIST_ENTRIES = 4096;
let cachedGetter;
let getterProbed = false;
function getVaelGetter() {
    if (!getterProbed) {
        getterProbed = true;
        const vael = globalThis.Vael;
        cachedGetter = typeof vael?.getBuiltInModule === "function"
            ? (specifier) => vael.getBuiltInModule(specifier)
            : undefined;
    }
    return cachedGetter;
}
/** Reports whether the Vael capability accessor is present in this host. */
export function hasVaelAccessor() {
    return getVaelGetter() !== undefined;
}
let cachedModule;
function vaelModule() {
    if (cachedModule !== undefined)
        return cachedModule;
    const getter = getVaelGetter();
    if (getter === undefined) {
        throw new WinCredError("VAEL_UNSUPPORTED_RUNTIME", "vael:win32/cred requires the VaelJS runtime (Vael.getBuiltInModule is unavailable).");
    }
    const mod = getter("vael:win32/cred");
    if (mod && typeof mod.getSecretSync === "function") {
        cachedModule = mod;
        return mod;
    }
    throw new WinCredError("VAEL_UNSUPPORTED_RUNTIME", "vael:win32/cred was denied by the VaelJS capability accessor.");
}
function wrapVaelError(error) {
    if (error instanceof WinCredError)
        return error;
    const code = error?.code;
    if (code === "VAEL_UNSUPPORTED_PLATFORM")
        return new WinCredError(WINDOWS ? "VAEL_WIN32_SYSTEM" : "VAEL_UNSUPPORTED_PLATFORM", "Windows Credential Manager is unavailable in this runtime.");
    const message = error instanceof Error ? error.message : String(error);
    return new WinCredError(typeof code === "string" ? code : "VAEL_WIN32_SYSTEM", message, {
        cause: error,
    });
}
function vaelBackend(mod) {
    return {
        read(target) {
            let result;
            try {
                result = mod.getSecretSync({
                    targetName: target.targetName,
                    service: target.service,
                    account: target.account,
                });
            }
            catch (error) {
                throw wrapVaelError(error);
            }
            return result === null ? null : { ...result, secret: result.secret.slice() };
        },
        write(options, secret) {
            try {
                mod.saveSecretSync({
                    targetName: options.targetName,
                    service: options.service,
                    account: options.account,
                    userName: options.userName,
                    comment: options.comment,
                    persistence: options.persistence,
                }, secret);
            }
            catch (error) {
                throw wrapVaelError(error);
            }
        },
        remove(target) {
            try {
                return mod.removeSecretSync({
                    targetName: target.targetName,
                    service: target.service,
                    account: target.account,
                });
            }
            catch (error) {
                throw wrapVaelError(error);
            }
        },
        list(service) {
            let entries;
            try {
                entries = mod.listSecretsSync(service);
            }
            catch (error) {
                throw wrapVaelError(error);
            }
            if (entries.length > MAX_LIST_ENTRIES) {
                throw new WinCredError("VAEL_WIN32_LIMIT_EXCEEDED", `Credential listing exceeds ${MAX_LIST_ENTRIES} entries.`);
            }
            return [...entries].map((e) => ({
                targetName: e.targetName,
                service: e.service ?? null,
                account: e.account ?? null,
                userName: e.userName ?? null,
                comment: e.comment ?? null,
                persistence: e.persistence,
                lastWrittenUnixMs: e.lastWrittenUnixMs ?? null,
            }));
        },
    };
}
let cachedBackend;
/** Returns the Vael-backed vault backend, resolving the module once. */
export function createVaelBackend() {
    cachedBackend ??= vaelBackend(vaelModule());
    return cachedBackend;
}
/**
 * Returns the Vael-backed vault backend when the accessor is present,
 * otherwise `undefined` (the caller may select an FFI backend instead).
 */
export function tryVaelBackend() {
    if (getVaelGetter() === undefined)
        return undefined;
    return createVaelBackend();
}
/** Reports whether the guarded Vael module is present and available. */
export function isVaelBackendAvailable() {
    if (getVaelGetter() === undefined)
        return false;
    try {
        const mod = vaelModule();
        return mod.isAvailable?.() ?? true;
    }
    catch {
        return false;
    }
}
