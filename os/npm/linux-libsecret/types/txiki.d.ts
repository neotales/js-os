/** Linux libsecret vault pre-bound to the `txiki` backend. @module @neotales/linux-libsecret/txiki */
import "./_dnt.polyfills.js";
export declare const getSecret: (service: string, account: string) => Promise<Uint8Array | null>;
export declare const getSecretSync: (service: string, account: string) => Uint8Array | null;
export declare const getSecretString: (service: string, account: string) => Promise<string | null>;
export declare const getSecretStringSync: (service: string, account: string) => string | null;
export declare const saveSecret: (service: string, account: string, secret: string | Uint8Array, options?: import("./types.js").LibsecretOptions) => Promise<void>;
export declare const saveSecretSync: (service: string, account: string, secret: string | Uint8Array, options?: import("./types.js").LibsecretOptions) => void;
export declare const removeSecret: (service: string, account: string) => Promise<boolean>;
export declare const removeSecretSync: (service: string, account: string) => boolean;
export declare const listSecrets: (service?: string) => Promise<import("./types.js").LibsecretEntry[]>;
export declare const listSecretsSync: (service?: string) => import("./types.js").LibsecretEntry[];
export declare const listAccounts: (service: string) => Promise<string[]>;
export declare const listAccountsSync: (service: string) => string[];
export declare const isAvailable: () => boolean;
export { LibsecretError } from "./vault.js";
export type { LibsecretEntry, LibsecretOptions } from "./vault.js";
