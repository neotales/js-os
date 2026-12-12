# @neotales/js-os

Standalone extraction of the operating-system libraries from `neotales/js-lib`. It contains five JSR packages and their generated npm twins: Darwin Keychain, Linux libsecret, elevation detection, Windows Credential Manager, and Windows Registry.

The package names, package IDs, and versions are preserved from the source tree. The npm twins are generated output; edit the JSR package sources and regenerate them with `bun run transpile`.

## Tests

```sh
bun run test -- os/is-elevated
bun run test:node -- os/is-elevated
bun run test:deno -- os/is-elevated
bun run sync:ende
```

Only run tests which are safe on the current host. In particular, tests involving real credential stores or registry writes must not run as part of a portable check.

## Provenance

Package source history is preserved from the `os/` subtree of `neotales/js-lib`. Shared private test harness material is vendored from that repository and remains unpublished.
