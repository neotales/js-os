/** @internal Selects only verified elevation APIs exposed by Vael's accessor. */
export function vaelElevationMethod(getBuiltInModule, processHost) {
    const nativeOsUser = getBuiltInModule?.("vael:os/user");
    if (typeof nativeOsUser?.isElevated === "function")
        return () => nativeOsUser.isElevated.call(nativeOsUser);
    const nativeOs = getBuiltInModule?.("vael:os");
    if (nativeOs?.platform !== "linux" && nativeOs?.platform !== "darwin" &&
        nativeOs?.platform !== "freebsd" && nativeOs?.platform !== "netbsd" &&
        nativeOs?.platform !== "aix" && nativeOs?.platform !== "solaris" &&
        nativeOs?.platform !== "illumos" && nativeOs?.platform !== "android")
        return undefined;
    let nodeProcess = getBuiltInModule?.("node:process");
    if (nodeProcess === undefined && typeof processHost?.getBuiltinModule === "function") {
        nodeProcess = processHost.getBuiltinModule.call(processHost, "node:process");
    }
    if (typeof nodeProcess?.geteuid === "function")
        return () => nodeProcess.geteuid.call(nodeProcess) === 0;
    return undefined;
}
