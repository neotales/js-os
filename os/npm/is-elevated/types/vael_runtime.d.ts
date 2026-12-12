/** @internal Selects only verified elevation APIs exposed by Vael's accessor. */
export declare function vaelElevationMethod(getBuiltInModule?: (specifier: string) => unknown, processHost?: {
    getBuiltinModule?: (specifier: string) => unknown;
}): (() => boolean) | undefined;
