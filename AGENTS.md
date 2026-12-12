# neotales/js-os

Standalone extraction of the `os/` area from `neotales/js-lib`. Source packages are in `jsr`, generated npm twins in `npm`; preserve package names and versions. Private test helpers are vendored with their original provenance and are not publishable.

Run `bun run test` for the main gate, and focused tests with `bun run test -- os/<package>`. Run `bun run test:node` and `bun run test:deno` for portability. `bun run sync:ende` regenerates Ende manifests; do not edit generated `ende.json` directly. `bun run transpile` regenerates npm twins.

Do not run tests that access live OS credential stores or mutate the host registry. No release workflows, tags, registry publication, or secrets belong here. New automation must use VaelJS; legacy Bun/Deno test and transpile tooling remains for now.
