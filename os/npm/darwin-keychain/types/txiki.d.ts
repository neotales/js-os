/** macOS Keychain vault pre-bound to the `txiki` backend. @module @neotales/darwin-keychain/txiki */
import "./_dnt.polyfills.js";
export declare const getSecret: (service: string, account: string, options?: import("./types.js").KeychainOptions) => Promise<Uint8Array | null>;
export declare const getSecretSync: (service: string, account: string, options?: import("./types.js").KeychainOptions) => Uint8Array | null;
export declare const getSecretString: (service: string, account: string, options?: import("./types.js").KeychainOptions) => Promise<string | null>;
export declare const getSecretStringSync: (service: string, account: string, options?: import("./types.js").KeychainOptions) => string | null;
export declare const saveSecret: (service: string, account: string, secret: string | Uint8Array, options?: import("./types.js").KeychainOptions) => Promise<void>;
export declare const saveSecretSync: (service: string, account: string, secret: string | Uint8Array, options?: import("./types.js").KeychainOptions) => void;
export declare const removeSecret: (service: string, account: string, options?: import("./types.js").KeychainOptions) => Promise<boolean>;
export declare const removeSecretSync: (service: string, account: string, options?: import("./types.js").KeychainOptions) => boolean;
export declare const listSecrets: (service?: string, options?: import("./types.js").KeychainOptions) => Promise<import("./types.js").KeychainItem[]>;
export declare const listSecretsSync: (service?: string, options?: import("./types.js").KeychainOptions) => import("./types.js").KeychainItem[];
export declare const listAccounts: (service: string, options?: import("./types.js").KeychainOptions) => Promise<string[]>;
export declare const listAccountsSync: (service: string, options?: import("./types.js").KeychainOptions) => string[];
export declare const isAvailable: () => boolean;
export { KeychainError } from "./vault.js";
export type { KeychainItem, KeychainOptions } from "./vault.js";
