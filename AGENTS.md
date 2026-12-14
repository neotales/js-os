# neotales/js-os

Standalone extraction of the `os/` area from `neotales/js-lib`. Source packages
are in `os/jsr`, generated npm twins in `os/npm`; preserve package names and
versions. Private test helpers are vendored with their original provenance and
are not publishable.

> **Pre-1.0 stability notice:** all five packages are at `0.1.0-alpha.1`.
> Everything is pre-1.0, so APIs may change between prereleases. Read
> [`CHANGELOG.md`](./CHANGELOG.md) for the breaking changes and migration guide
> before upgrading, and [`RELEASE.md`](./RELEASE.md) for the release process.

## Tasks (VaelJS `v0.0.0-alpha.16`)

Tasks live in `vael.jsonc`; `vjs tasks` lists them and `vjs <task>` runs one.

- `vjs check` — the main gate: Ende/manifest drift (`check:ende`,
  `check:packages`, `check:pins`, `check:libsecret-abi`, `check:readmes`,
  `check:source-hygiene`), the JSR typecheck (`test:types`), the async lane
  (`test:async`), and the Bun/Node/Deno/VaelJS runtime lanes (compat, native,
  Lite, Lite-native).
- `vjs bench` / `vjs bench:fast` — multi-runtime benchmarks over in-memory data;
  writes `.build/bench.json` and [`docs/benchmarks.md`](./docs/benchmarks.md).
- `vjs release:preflight` — live pre-tag dry run against npm and JSR
  (`--preflight --allow-missing-tag`); `vjs release:notes` previews notes from
  git history.
- `vjs sync:ende` / `vjs transpile` — regenerate Ende manifests and npm twins.
  Never edit `ende.json` or `os/npm/*` by hand.

Focused lanes remain available as `vjs test:<lane> -- os/<package>` and through
`vjs test:matrix`; the legacy `bun run test` lane is kept for compatibility.

Do not run tests that access live OS credential stores or mutate the host
registry. Release plumbing lives in `eng/release-preflight.vts`,
`eng/release-notes.vts`, and `.github/workflows/release.yml` (tag-only OIDC
publishing to the `production` environment); do not push tags, publish, or touch
registry credentials without a separate task. New automation must use VaelJS;
legacy Bun/Deno test and transpile tooling remains for now.

### Formatting and linting

This repository deliberately ships **no** `lint`/`fmt` task. There is no pinned
formatter or linter dependency (the only dev dependency is Playwright), and
adding `oxlint`/`oxfmt` here would mean a new toolchain pin plus a repo-wide
reformat outside the scope of the security/release change that defined
`vjs check`. In place of a style gate, `vjs check` runs `test:types`, the
structural `check:source-hygiene` gate (removed `/ffi` doc subpaths, static
`vael:` imports, top-level `await`), and every runtime lane; formatting is held
by review convention. When a pinned `oxlint`/`oxfmt` toolchain is adopted, wire
`fmt --check` and `lint` into `check` and `.github/workflows/check.yml`, and
delete this exception.

## Documentation

- [`README.md`](./README.md) — package overview and runtime matrix.
- [`CHANGELOG.md`](./CHANGELOG.md) — release history and pre-1.0 migrations.
- [`RELEASE.md`](./RELEASE.md) — version rule, pre-tag gate, OIDC, retries.
- [`docs/benchmarks.md`](./docs/benchmarks.md) — measured benchmark baseline.
- [`docs/runtime-support.md`](./docs/runtime-support.md) — runtime compatibility.
