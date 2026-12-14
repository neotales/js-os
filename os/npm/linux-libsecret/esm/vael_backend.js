/**
 * Vael native backend adapter for `@neotales/linux-libsecret`.
 *
 * Resolves the guarded `vael:linux/libsecret` module once via
 * `Vael.getBuiltInModule` (never a static `vael:*` import) and binds it to
 * the pure vault backend contract from `vault_core.ts`. Capability denial
 * is final (H-9): when the accessor exists but returns `undefined`, no
 * `process.getBuiltinModule` fallback is ever consulted.
 *
 * @module @neotales/linux-libsecret/vael
 * @internal
 */
import { LibsecretError } from "./errors.js";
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
        throw new LibsecretError("VAEL_UNSUPPORTED_RUNTIME", "vael:linux/libsecret requires the VaelJS runtime (Vael.getBuiltInModule is unavailable).");
    }
    const mod = getter("vael:linux/libsecret");
    if (mod && typeof mod.getSecretSync === "function") {
        cachedModule = mod;
        return mod;
    }
    throw new LibsecretError("VAEL_UNSUPPORTED_RUNTIME", "vael:linux/libsecret was denied by the VaelJS capability accessor.");
}
function wrapVaelError(error) {
    if (error instanceof LibsecretError)
        return error;
    const code = error?.code;
    if (code === "VAEL_UNSUPPORTED_PLATFORM")
        return new LibsecretError("VAEL_LINUX_UNAVAILABLE", "Linux libsecret is unavailable in this runtime.");
    const message = error instanceof Error ? error.message : String(error);
    return new LibsecretError(typeof code === "string" ? code : "VAEL_LINUX_SYSTEM", message, { cause: error });
}
function vaelBackend(mod) {
    return {
        getSecret(service, account) {
            try {
                return mod.getSecretSync(service, account);
            }
            catch (error) {
                throw wrapVaelError(error);
            }
        },
        saveSecret(service, account, secret, options) {
            try {
                mod.saveSecretSync(service, account, secret, options);
            }
            catch (error) {
                throw wrapVaelError(error);
            }
        },
        removeSecret(service, account) {
            try {
                return mod.removeSecretSync(service, account);
            }
            catch (error) {
                throw wrapVaelError(error);
            }
        },
        listEntries(service) {
            let entries;
            try {
                entries = mod.listSecretsSync(service);
            }
            catch (error) {
                throw wrapVaelError(error);
            }
            if (entries.length > MAX_LIST_ENTRIES) {
                throw new LibsecretError("VAEL_LINUX_LIMIT_EXCEEDED", `libsecret listing exceeds ${MAX_LIST_ENTRIES} entries.`);
            }
            return [...entries].map((e) => ({
                service: e.service,
                account: e.account,
                label: e.label ?? null,
                created: e.created ?? null,
                modified: e.modified ?? null,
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
