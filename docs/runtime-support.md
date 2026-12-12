# VaelJS Lite runtime coverage

The CI lane installs `vjs-lite` v0.0.0-alpha.15 from the VaelJS release and
verifies the archive against that release's `SHA256SUMS.txt` before extraction.
It tests compatibility and native profiles. Local matrix execution writes the
same report to `.build/vael-matrix.json` and `.build/test-matrix.json`.

Measured on Linux x86_64 with staged vjs and vjs-lite alpha.15 executables,
using a 60-second per-package/lane timeout:

| Package | vjs compatibility | vjs native | vjs-lite compatibility | vjs-lite native |
| --- | --- | --- | --- | --- |
| darwin-keychain | passed with skips | passed with skips | passed with skips | passed with skips |
| is-elevated | passed with skips | passed with skips | passed with skips | passed with skips |
| linux-libsecret | passed with skips | passed with skips | passed with skips | passed with skips |
| win-cred | passed with skips | passed with skips | passed with skips | passed with skips |
| win-registry | failed | passed with skips | failed | passed with skips |

Both compatibility executables fail the independent `high surrogate plus odd
byte` TextDecoder fixture in `os/win-registry` (43 passed, 1 failed, 4
skipped). This is an observed runtime limitation, not an unavailable lane;
no live registry access was enabled. Native profiles passed with skips.
Reproduce with
`TEST_LANES=vaeljs,vaeljs-native,vaeljs-lite,vaeljs-lite-native bun run test:matrix`.
