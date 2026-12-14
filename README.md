# @neotales/js-os

Standalone extraction of the operating-system libraries from `neotales/js-lib`. It contains five JSR packages and their generated npm twins: Darwin Keychain, Linux libsecret, elevation detection, Windows Credential Manager, and Windows Registry.

The package names, package IDs, and versions are preserved from the source tree. The npm twins are generated output; edit the JSR package sources and regenerate them with `vjs transpile`.

> **Pre-1.0 stability notice:** all five packages are at `0.1.0-alpha.1`. This is pre-1.0 software, so APIs may change between prereleases. See [`CHANGELOG.md`](./CHANGELOG.md) for the breaking-change and migration guide, [`RELEASE.md`](./RELEASE.md) for the release process, and [`docs/benchmarks.md`](./docs/benchmarks.md) for the measured runtime baseline.

## Quickstart

Install VaelJS from the official [VaelJS releases](https://github.com/neotales/vaeljs/releases).
Choose the `vjs` archive matching your operating system and architecture, download the matching
`SHA256SUMS.txt`, and verify the archive against that checksum file before extracting it. For
example, on Linux x86-64:

```sh
version=v0.0.0-alpha.16
archive="vjs-${version}-linux-amd64.tar.gz"
base="https://github.com/neotales/vaeljs/releases/download/${version}"
curl --fail --location --show-error "${base}/${archive}" -o "$archive"
curl --fail --location --show-error "${base}/SHA256SUMS.txt" -o SHA256SUMS.txt
grep "  ${archive}$" SHA256SUMS.txt | sha256sum --check --strict
tar -xzf "$archive"
```

Put the extracted `vjs` executable on `PATH`, then list and run the repository tasks:

```sh
vjs --version
vjs tasks           # list tasks from vael.jsonc
vjs check           # main gate: manifests, typecheck, runtime lanes
vjs check:packages  # verify package identity metadata
vjs check:ende      # verify ende.json matches deno.json
vjs sync:packages   # repair package identity metadata, if needed
vjs sync:ende       # regenerate Ende manifests from Deno manifests
```

For the live pre-tag release dry run and the benchmark baseline:

```sh
vjs release:preflight   # live npm + JSR preflight (no tag required)
vjs bench:fast          # write .build/bench.json and docs/benchmarks.md
```

For library use, install `@neotales/is-elevated` from JSR or npm and import its `isElevated`
function. The platform-specific storage packages are listed in the package READMEs; they require
their native OS dependencies and are not substitutes for a portable mock.

Every package ships decoupled single-runtime subpaths (`./vael`, `./bun`, `./deno`, `./node`,
`./txiki`) that import only the pure shared core plus their own backend, a universal root
entrypoint with bind-once dispatch (the backend is resolved lazily on first use and cached),
and npm conditional `exports` that route `vael`/`bun`/`deno`/`node` to the matching subpath
before falling back to the universal entrypoint.

## Tests

```sh
vjs test:bun -- os/is-elevated
vjs test:node -- os/is-elevated
vjs test:deno -- os/is-elevated
```

Only run tests which are safe on the current host. In particular, tests involving real credential stores or registry writes must not run as part of a portable check.

`vjs test:vaeljs` runs the same generated suites under VaelJS alpha.16 with
Node compatibility and Node globals enabled; `vjs test:vaeljs-native` disables both.
The `vaeljs-lite` and `vaeljs-lite-native` lanes run the Lite executable with
matching profiles. The launcher rewrites workspace imports to local relative paths before execution.
These runs exercise actual host runtime behavior, not a mock. A test skipped by
its platform/capability guard is reported by the suite as skipped; a missing
runtime is a lane failure, not a pass. Native mode does not promise Node APIs:
the OS adapters' unsupported-platform behavior is tested where their own tests
cover it. No credential-store or registry mutation tests should be enabled.

`vjs test:matrix` attempts the legacy Bun, async, Node, Deno, Ende, workerd,
QuickJS-ng, txiki.js, JerryScript and browser lanes, followed by
both VaelJS configurations. Each lane has its own launcher timeout; unavailable
tools remain failures and the matrix exits non-zero rather than treating them
as passed.

The recorded historical full-runtime baseline covers every production package and all 15 lanes
(75 package/lane results). `TEST_LANES` and `TEST_PACKAGES` accept comma-separated
subsets, for example:

```sh
TEST_LANES=vaeljs,vaeljs-native TEST_PACKAGES=is-elevated vjs test:matrix
```

`TEST_TIMEOUT_MS` controls each package/lane child command (default 60000 ms).
Every child must emit its normal suite completion marker; zero-test/all-skipped
runs, missing markers, errors, timeouts and unavailable runtimes do not pass.
The reporter prints a package-by-lane status table and writes captured child
output, status, selected lanes/packages and timeout to
`.build/test-matrix.json`. The JSON is local, ignored build output, not committed.

Matrix results, Linux x86-64 (P = passed with capability/platform skips;
F = failed; U = unavailable):

| Package | Bun | Async | Node | Deno | Ende | QuickJS | workerd | txiki | JerryScript | Chromium | Firefox | WebKit | VaelJS compat | VaelJS native |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| darwin-keychain | P | P | P | P | P | P | P | P | P | P | P | U | P | P |
| is-elevated | P | P | P | P | P | P | P | P | P | P | P | U | P | P |
| linux-libsecret | P | P | P | P | P | P | P | P | P | P | P | U | F | P |
| win-cred | P | P | P | P | P | P | P | P | P | P | P | U | P | P |
| win-registry | P | P | P | P | P | P | P | P | P | P | P | U | F | P |

Historical full-runtime aggregate: 69 passed with skips, 5 unavailable, 1 failed. All five
unavailable results are WebKit for missing host libraries. The remaining
failure is VaelJS compatibility for win-registry (43 passed, 1 failed, 4
skipped); the independent UTF-16 fixture mismatch is described below.
Per-package/per-lane pass and skip counts and full output are in
`.build/test-matrix.json`.

`U` for WebKit is specifically `not run webkit: host browser libraries are
missing`; Playwright reports missing `libicu74` and `libxml2`. The lane exits
nonzero and the matrix records it as unavailable, not a pass. Other lanes
completed through their actual runtime; workerd and browser suite
completion markers and counts are included in the JSON.

The runtimes used were Bun 1.4.5, Node 26.15.0, Deno 2.9.9, Ende 2026.11.06,
QuickJS-ng 0.18.0, workerd 1.20261109.1, txiki.js v26.11.0, Playwright 1.65.0
(system Chromium 159.0.8154.58; Playwright Firefox 159.0, build 1572;
WebKit build 2388), JerryScript 3.0.0,
and the historical VaelJS alpha.15 run. WebKit used
the cached Playwright build but could not launch without the host libraries.

The historical runtime lanes are real runtimes, not mocks. Their test contents are mixed:
the binding/lifecycle tests use safe fake native calls; platform-specific
availability probes use the real host; and actual credential-store/keyring
mutations and registry writes are intentionally disabled. The alpha.15
VaelJS compatibility failure was an actual registry UTF-16 mismatch for the
“high surrogate plus odd byte” fixture. Compatibility-mode libsecret now stays
unavailable instead of entering the unsupported `createRequire()` shim.

## Historical VaelJS results (alpha.15, Linux x86-64)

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

## Current VaelJS runtime matrix (alpha.16, Linux x86-64)

The four profiles (compatibility and native for both `vjs` and `vjs-lite`) were
run across all five OS packages: 20 package/lane results, all passed with
capability/platform skips. In each `win-registry` profile, the independent
TextDecoder fixture including “high surrogate plus odd byte” passed (44 passed,
0 failed, 4 skipped). No registry or credential-store operations were enabled.
The scoped command is
`TEST_LANES=vaeljs,vaeljs-native,vaeljs-lite,vaeljs-lite-native vjs test:matrix`.
Alpha.15 historical and alpha.16 current reports are preserved respectively in
`.build/vael-alpha15.json` and `.build/vael-alpha16.json` (ignored local build
artifacts).

## Benchmarks

`vjs bench:fast` (or `vjs bench` for the full tier) measures hot micro-benchmarks
and fresh-process cold-import latency across `vjs`, `vjs-lite`, `bun`, `node`,
and `deno`, writing `.build/bench.json` and the committed
[`docs/benchmarks.md`](./docs/benchmarks.md). Cold-import medians are flat
across packages, which is the observed zero-top-level-await contract. No case
touches a live keychain, credential store, or registry.

## Documentation

- [`CHANGELOG.md`](./CHANGELOG.md) — release history and the pre-1.0
  breaking-change/migration guide.
- [`RELEASE.md`](./RELEASE.md) — version rule, pre-tag gate, OIDC publishing,
  and partial-release retries.
- [`docs/benchmarks.md`](./docs/benchmarks.md) — measured runtime baseline.
- [`docs/runtime-support.md`](./docs/runtime-support.md) — runtime compatibility.

## Provenance

Package source history is preserved from the `os/` subtree of `neotales/js-lib`. Shared private test harness material is vendored from that repository and remains unpublished.
