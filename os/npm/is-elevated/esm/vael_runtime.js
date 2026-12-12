/** @internal Selects only verified elevation APIs exposed by Vael's accessor. */
export function vaelElevationMethod(getBuiltInModule) {
    const nativeOsUser = getBuiltInModule("vael:os/user");
    if (typeof nativeOsUser?.isElevated === "function")
        return () => nativeOsUser.isElevated.call(nativeOsUser);
    const nativeOs = getBuiltInModule("vael:os");
    if (nativeOs?.platform === "windows")
        return undefined;
    const nodeProcess = getBuiltInModule("node:process");
    if (typeof nodeProcess?.geteuid === "function")
        return () => nodeProcess.geteuid.call(nodeProcess) === 0;
    return undefined;
}
