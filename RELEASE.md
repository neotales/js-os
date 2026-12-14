# Releasing

Publishing runs from `.github/workflows/release.yml`. It is driven by a bare
annotated SemVer tag and authenticates to npm and JSR with short-lived OIDC
tokens. There are no long-lived publish tokens in this repository — no
`NODE_AUTH_TOKEN`, no npm token, no JSR token in GitHub secrets. See
`CHANGELOG.md` for what changed in each release and `docs/benchmarks.md` for
the measured runtime baseline.

## The version rule

The tag is `v` plus the version in every manifest. Tag `v0.1.0-alpha.1`
publishes only if all 5 public packages agree:

| Package | JSR manifest | npm twin |
| --- | --- | --- |
| `@neotales/darwin-keychain` | `os/jsr/darwin-keychain/deno.json` | `os/npm/darwin-keychain/package.json` |
| `@neotales/is-elevated` | `os/jsr/is-elevated/deno.json` | `os/npm/is-elevated/package.json` |
| `@neotales/linux-libsecret` | `os/jsr/linux-libsecret/deno.json` | `os/npm/linux-libsecret/package.json` |
| `@neotales/win-cred` | `os/jsr/win-cred/deno.json` | `os/npm/win-cred/package.json` |
| `@neotales/win-registry` | `os/jsr/win-registry/deno.json` | `os/npm/win-registry/package.json` |

Each family release is lockstep: every `deno.json` `version`, its synced
`ende.json` copy, and its generated npm `package.json` must be byte-for-byte
identical to the tag with the `v` stripped. The private harness packages
`@neotales/assert` and `@neotales/test` (`os/jsr/{assert,test}`) stay
unversioned with `"publish": false` and are never published.

To bump:

```sh
# edit os/jsr/<pkg>/deno.json version fields (all 5 public packages)
vjs sync:ende      # regenerate ende.json copies
vjs transpile      # regenerate os/npm/* twins
vjs check:ende && vjs check:packages
```

Never edit `ende.json` or `os/npm/*` by hand; regenerate them.

## Pre-tag local gate

Run these exact commands locally **before tagging**. All must pass, on a clean
tree, from a commit that will be tagged:

```sh
vjs check
vjs release:preflight
vjs release:notes
```

- `vjs check` — Ende/manifest drift (`check:ende`, `check:packages`,
  `check:pins`, `check:libsecret-abi`, `check:readmes`), typecheck, and the
  Bun/Node/Deno/VaelJS runtime lanes (compat, native, Lite, Lite-native).
- `vjs release:preflight` — live preflight against npm and JSR. The task
  passes `--allow-missing-tag`, so no git tag needs to exist yet: manifest
  alignment is validated against the lockstep manifest version shared by all
  5 packages (JSR `deno.json`/`ende.json` and npm twins must agree), export
  graphs are audited, `deno publish --dry-run` runs per JSR package, `pnpm
  pack` runs per npm package with the `workspace:` guard (no `workspace:`
  specifier may survive into a packed tarball), and registry status is
  reported per package (see “Partial-release retry” below). Whenever a tag
  *is* present — an explicit `--tag`/`RELEASE_TAG`, or a bare SemVer
  `GITHUB_REF_NAME` on a tag/`workflow_dispatch` run — strict verification
  applies instead: the tag must be annotated and point at `HEAD`/`GITHUB_SHA`,
  and `--publish` always requires such a tag.
- `vjs release:notes` — preview the release notes generated from git history
  since the previous bare SemVer tag. It does not create a GitHub Release.

After creating the annotated tag (below), re-run the gate against the tagged
commit so the strict tag checks pass on the exact tagged tree:

```sh
RELEASE_TAG=v0.1.0-alpha.1 vjs release:preflight
```

For a fully offline local dry-run without touching the registries (the
committed tree must still be clean because `deno publish --dry-run` refuses a
dirty package):

```sh
vjs eng/release-preflight.vts --preflight --allow-missing-tag --skip-registry
```

That variant still runs the manifest audit, `deno publish --dry-run`, and
`pnpm pack` / `workspace:` guard, but reports every package as `publish`
without querying npm/JSR. It is a local convenience, not a substitute for the
live `vjs release:preflight` gate.

## Tagging and pushing

Bump, commit, then tag that exact commit with a bare annotated SemVer tag:

```sh
git tag -a v0.1.0-alpha.1 -m 'v0.1.0-alpha.1'
# re-run the gate against the tagged commit:
vjs check
RELEASE_TAG=v0.1.0-alpha.1 vjs release:preflight
vjs release:notes
git push origin dev
git push origin v0.1.0-alpha.1
```

Rules:

- **Bare annotated SemVer only.** `-a` is required; lightweight tags fail
  `--check-ref`. The tag must match
  `^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(alpha|beta|rc)\.(0|[1-9]\d*))?$`.
  Historical CalVer tags (`v2026.*`) and `archive/*` tags in this repo’s
  history never match and never trigger publishing.
- **Never publish from a branch or a dirty tree.** `release.yml` publishes
  only on `refs/tags/v*` (`if: startsWith(github.ref, 'refs/tags/v')` on the
  `publish` job). A `workflow_dispatch` run executes checks and preflight only
  (`--preflight --allow-missing-tag`, so a branch ref validates against the
  manifest version); it never publishes, whatever ref it starts from.
  Dispatching from a tag ref still gets strict annotated-tag verification, but
  publishing remains tag-push-only.
- **Never re-tag a published version.** Registries reject republishing. If
  anything about a published `0.1.0-alpha.1` is wrong, bump to the next
  version (e.g. `0.1.0-alpha.2`) and release that instead.

## OIDC rules

`release.yml` is the publish identity. Do not move publishing into a reusable
workflow (`workflow_call`): npm trusted publishing validates the calling
workflow filename (`release.yml`) and the environment name.

- **`environment: production` on the `publish` job only.** The `test` and
  `preflight` jobs carry no environment and only `contents: read`, so they
  cannot mint an OIDC token. The `publish` job sets
  `environment: production`, `permissions: { contents: read, id-token: write }`,
  and `CI: "true"` (required for `pnpm publish` on a detached tag checkout
  where `pnpm-workspace.yaml` sets `publishBranch: dev`).
- **No tokens.** Long-lived npm/JSR tokens must not be added to secrets, the
  workflow, or `vael.jsonc`. The job exchanges the OIDC token at publish time
  and nothing else.
- **No `pull_request_target` / `workflow_run` anywhere.** Both can run
  untrusted code with publishing credentials in scope.
- Tests run on `[ubuntu-24.04, macos-latest, windows-latest]`; the `preflight`
  pack/dry-run gate runs on `ubuntu-24.04` only.

## One-time admin actions before the first family release

These live outside git and need an authenticated human/admin session. Do them
immediately before pushing `v0.1.0-alpha.1` — see the 2-day rule below.

### npm Trusted Publisher re-binding (5 packages)

All 5 `@neotales/{darwin-keychain,is-elevated,linux-libsecret,win-cred,win-registry}`
packages were previously published from `neotales/js-lib` (`js-cd.yml`). Per
package, on npmjs.com → Package → Settings → Trusted publishing:

1. **Delete** the existing `neotales/js-lib` connection. npm cannot edit a
   trusted publisher in place.
2. **Create** a new one:
   - Organization/user: `neotales`
   - Repository: `js-os`
   - Workflow filename: `release.yml`
   - Environment name: `production`
   - Allowed actions: `npm publish`
3. Set Publishing access to “Require two-factor authentication and disallow
   tokens” once the OIDC publish below has succeeded.

> **2-day expiry rule:** npm deletes unvalidated trusted-publisher connections
> if no publish succeeds within 2 days of creation. Create these connections
> right before pushing `v0.1.0-alpha.1`. If a connection expires unvalidated,
> delete and recreate it, then re-push a new version.

### JSR repository re-link (5 packages)

On jsr.io → Package → Settings → GitHub repository, re-link each of the 5
packages from `neotales/js-lib` to `neotales/js-os`. Confirm the `@neotales`
scope setting “Require scope member” matches the GitHub user pushing the
release tag.

### GitHub environment

Ensure `neotales/js-os` has a `production` environment (optionally with a
tag-only policy `v*`) so the OIDC token carries `environment: production`,
matching every npm trusted publisher above.

## Partial-release retry

Preflight is fail-closed and idempotent. Per package it records one of:

| Action | Meaning |
| --- | --- |
| `publish` | Version absent from the registry; this run will publish it. |
| `verified-skip` (npm) | Version exists **and** its registry `dist.integrity` equals the locally packed tarball’s sha512. Nothing to do. |
| `skip-existing` (JSR) | Version exists on JSR. JSR exposes no content hash to compare, so this is trusted as-is (unverified-content caveat). |
| *(fail)* | Version exists on npm with a **different** integrity, or a registry/network response is malformed or 5xx. Preflight aborts; nothing publishes. |

Publishing is topological. The five OS packages have no cross-package
dependencies, so the order is alphabetical (`darwin-keychain`, `is-elevated`,
`linux-libsecret`, `win-cred`, `win-registry`), JSR first per package, then
npm with dist-tag `alpha` for prereleases (`latest` for stable).

The publish job re-runs the preflight and compares the fresh plan against the
one approved in the `preflight` job. Tag, version, package order, names,
directories, and packed sha512 integrity must all match. The only tolerated
drift is a package moving `publish -> verified-skip` / `skip-existing`
because it appeared between the two jobs; publishing then acts on the fresh
plan, so it is skipped, never republished.

If a run dies halfway — say JSR published but npm failed — do not bump the
version and do not delete anything. Fix the cause, then push a fresh
`workflow_dispatch` preflight / re-run the same tag’s release: packages
already published come back `verified-skip` / `skip-existing` and only the
missing ones publish. **Only** bump the version when npm already holds that
version with different content (the fail-closed integrity case): that content
can never be replaced, so the next version is the fix.

## Failure modes

| Symptom | Cause / fix |
| --- | --- |
| `preflight`: tag is not a bare SemVer tag | Tag does not match `^vX.Y.Z[-(alpha\|beta\|rc).N]$` (CalVer `v2026.*`, area-prefixed, lightweight). Delete it, re-tag annotated and bare. |
| `preflight`: `refs/tags/<tag>` is a commit, not a tag | Lightweight tag. `git tag -d <tag>`, re-create with `git tag -a <tag> -m '<tag>'`. |
| `preflight`: manifest version ≠ tag | A `deno.json` / `ende.json` / `package.json` version differs from the tag. Bump all 5, `vjs sync:ende`, `vjs transpile`, commit, re-tag. |
| `preflight`: `deno publish --dry-run` aborts on uncommitted changes | The tree is dirty. Commit or stash, then re-run on a clean checkout. |
| `preflight`: `workspace:` remains in packed tarball | A hand-edited or stale npm twin. Regenerate with `vjs transpile`; never publish `os/npm/*` from a hand edit. |
| `preflight`: `deno publish --dry-run` lists a test/`ende.json`/`deno.lock` file | `publish.exclude` in that `deno.json` is incomplete. Fix the manifest, `vjs sync:ende`, re-check. |
| `preflight`: already exists on npm with different content | That version was published with different bytes. It cannot be overwritten — bump the version and release again. |
| `preflight`: registry/network error (fail closed) | Malformed or 5xx response from npm/JSR. Nothing published; retry when the registry answers cleanly. |
| `--expect-plan` mismatch | The tag tree changed between the preflight and publish jobs, or an action moved `skip-* -> publish`. Nothing published; re-run the release from a tag that matches the approved plan. |
| Publish job: OIDC token exchange fails | Trusted publisher mismatch: wrong repo (`js-lib` vs `js-os`), wrong workflow filename (must be `release.yml`), or environment mismatch (job and npm config must both say `production`). Fix the npm settings above; mind the 2-day expiry. |
| Publish job: version already uploaded | Usually a prior partial run succeeded for that package. Re-run the same tag — preflight turns it into `verified-skip`/`skip-existing` — unless the npm integrity differs, in which case bump. |
| `vjs check` / `actionlint` fails in CI but passed locally | Toolchain drift. CI pins VaelJS `v0.0.0-alpha.16`, Bun, Node, and Deno; reproduce with `vjs tasks` at those pins before pushing. |
