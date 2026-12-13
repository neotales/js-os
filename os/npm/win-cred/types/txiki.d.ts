/** Windows Credential Manager vault pre-bound to the `txiki` backend. @module @neotales/win-cred/txiki */
import "./_dnt.polyfills.js";
export declare const getSecret: (target: import("./types.js").CredTarget | string, account?: string) => Promise<import("./types.js").CredSecret | null>;
export declare const getSecretSync: (target: import("./types.js").CredTarget | string, account?: string) => import("./types.js").CredSecret | null;
export declare const getSecretString: (target: import("./types.js").CredTarget | string, account?: string) => Promise<string | null>;
export declare const getSecretStringSync: (target: import("./types.js").CredTarget | string, account?: string) => string | null;
export declare const saveSecret: {
    (options: import("./types.js").SaveSecretOptions, secret: string | Uint8Array): Promise<void>;
    (service: string, account: string, secret: string | Uint8Array, options?: import("./types.js").SaveSecretOptions): Promise<void>;
};
export declare const saveSecretSync: {
    (options: import("./types.js").SaveSecretOptions, secret: string | Uint8Array): void;
    (service: string, account: string, secret: string | Uint8Array, options?: import("./types.js").SaveSecretOptions): void;
};
export declare const removeSecret: (target: import("./types.js").CredTarget | string, account?: string) => Promise<boolean>;
export declare const removeSecretSync: (target: import("./types.js").CredTarget | string, account?: string) => boolean;
export declare const listSecrets: (service?: string) => Promise<import("./types.js").CredEntry[]>;
export declare const listSecretsSync: (service?: string) => import("./types.js").CredEntry[];
export declare const listAccounts: (service: string) => Promise<string[]>;
export declare const listAccountsSync: (service: string) => string[];
export declare const isAvailable: () => boolean;
export { WinCredError, MAX_CREDENTIAL_BLOB_BYTES, parseCredTargetName, targetNameFor } from "./vault.js";
export type { CredEntry, CredPersistence, CredSecret, CredTarget, SaveSecretOptions } from "./vault.js";
