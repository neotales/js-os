# neotales/js-os

Standalone extraction of the `os/` area from `neotales/js-lib`. Source packages are in `jsr`, generated npm twins in `npm`; preserve package names and versions. Private test helpers are vendored with their original provenance and are not publishable.

Run `vjs check` for the main gate (see `vael.jsonc`: `vjs tasks` lists tasks), or `bun run test` for the legacy Bun lane, and focused tests with `bun run test -- os/<package>` / `vjs test:bun -- os/<package>`. Run `vjs test:node` and `vjs test:deno` for portability. `vjs sync:ende` regenerates Ende manifests; do not edit generated `ende.json` directly. `vjs transpile` (Deno/dnt) regenerates npm twins.

Do not run tests that access live OS credential stores or mutate the host registry. Release plumbing lives in `eng/release-preflight.vts`, `eng/release-notes.vts`, and `.github/workflows/release.yml` (tag-only OIDC publishing to the `production` environment); do not push tags, publish, or touch registry credentials without a separate task. New automation must use VaelJS; legacy Bun/Deno test and transpile tooling remains for now.
