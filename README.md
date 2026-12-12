# @neotales/js-os

Standalone extraction of the operating-system libraries from `neotales/js-lib`. It contains five JSR packages and their generated npm twins: Darwin Keychain, Linux libsecret, elevation detection, Windows Credential Manager, and Windows Registry.

The package names, package IDs, and versions are preserved from the source tree. The npm twins are generated output; edit the JSR package sources and regenerate them with `bun run transpile`.

## Quickstart

Install VaelJS from the official [VaelJS releases](https://github.com/neotales/vaeljs/releases).
Choose the `vjs` archive matching your operating system and architecture, download the matching
`SHA256SUMS.txt`, and verify the archive against that checksum file before extracting it. For
example, on Linux x86-64:

```sh
version=v0.0.0-alpha.15
archive="vjs-${version}-linux-amd64.tar.gz"
base="https://github.com/neotales/vaeljs/releases/download/${version}"
curl --fail --location --show-error "${base}/${archive}" -o "$archive"
curl --fail --location --show-error "${base}/SHA256SUMS.txt" -o SHA256SUMS.txt
grep "  ${archive}$" SHA256SUMS.txt | sha256sum --check --strict
tar -xzf "$archive"
```

Put the extracted `vjs` executable on `PATH`, then run the repository checks:

```sh
vjs --version
bun run check:packages
bun run check:ende
bun run sync:packages # repair package identity metadata, if needed
bun run sync:ende     # regenerate Ende manifests from Deno manifests
```

For library use, install `@neotales/is-elevated` from JSR or npm and import its `isElevated`
function. The platform-specific storage packages are listed in the package READMEs; they require
their native OS dependencies and are not substitutes for a portable mock.

## Tests

```sh
bun run test -- os/is-elevated
bun run test:node -- os/is-elevated
bun run test:deno -- os/is-elevated
```

Only run tests which are safe on the current host. In particular, tests involving real credential stores or registry writes must not run as part of a portable check.

`bun run test:vaeljs` runs the same generated suites under VaelJS alpha.15 with
Node compatibility and Node globals enabled; `test:vaeljs-native` disables both.
The launcher rewrites workspace imports to local relative paths before execution.
These runs exercise actual host runtime behavior, not a mock. A test skipped by
its platform/capability guard is reported by the suite as skipped; a missing
runtime is a lane failure, not a pass. Native mode does not promise Node APIs:
the OS adapters' unsupported-platform behavior is tested where their own tests
cover it. No credential-store or registry mutation tests should be enabled.

`bun run test:matrix` attempts the legacy Bun, async, Node, Deno, Ende, workerd,
QuickJS-ng, txiki.js, ClearScript, JerryScript and browser lanes, followed by
both VaelJS configurations. Each lane has its own launcher timeout; unavailable
tools remain failures and the matrix exits non-zero rather than treating them
as passed.

## VaelJS results (alpha.15, Linux x86-64)

The lanes execute transpiled local graphs from `transpileModules`, which rewrites
workspace specifiers to local `.js` siblings and erases TS-only syntax. This is
the actual VaelJS runtime, not a polyfilled substitute. Both profiles pass
`vael:env` loading; compatibility mode additionally verifies `node:assert` and
the `process`/`Buffer` globals. Native mode verifies those globals are absent
and that a `node:assert` import fails specifically because node compatibility
is disabled.

Full-suite run: compatibility mode produced 109 passed, 16 skipped, and 2
failures; native mode produced 90 passed, 37 skipped, and 0 failures. The
compatibility failures are not suppressed: the libsecret unsupported-root
fallback hits VaelJS's unsupported `createRequire()` for user scripts, and the
registry independent UTF-16 fixture differs on “high surrogate plus odd byte”.
These are real behavior mismatches, not unavailable host capabilities. Some
other tests intentionally skip on this Linux host or when a capability (for
example, forced GC) is absent; those skips do not establish native support.
Neither suite accesses credential stores or writes the registry.

## Provenance

Package source history is preserved from the `os/` subtree of `neotales/js-lib`. Shared private test harness material is vendored from that repository and remains unpublished.
