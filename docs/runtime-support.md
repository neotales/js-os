# VaelJS runtime coverage

CI installs `vjs` and `vjs-lite` v0.0.0-alpha.16 from the VaelJS release and
verifies each archive against that release's `SHA256SUMS.txt` before
extraction. It tests compatibility and native profiles. Local matrix execution
writes the same report to `.build/vael-matrix.json` and `.build/test-matrix.json`.

Measured on Linux x86_64 with verified staged vjs and vjs-lite alpha.16
executables, using a 60-second per-package/lane timeout:

| Package | vjs compatibility | vjs native | vjs-lite compatibility | vjs-lite native |
| --- | --- | --- | --- | --- |
| darwin-keychain | passed with skips | passed with skips | passed with skips | passed with skips |
| is-elevated | passed with skips | passed with skips | passed with skips | passed with skips |
| linux-libsecret | passed with skips | passed with skips | passed with skips | passed with skips |
| win-cred | passed with skips | passed with skips | passed with skips | passed with skips |
| win-registry | passed with skips | passed with skips | passed with skips | passed with skips |

All four profiles pass the independent TextDecoder UTF-16 fixture in
`os/win-registry` (44 passed, 0 failed, 4 skipped per profile). The four skips
are capability/platform guarded; no live registry access was enabled. The
earlier alpha.15 failure is retained in `.build/vael-alpha15.json` for
comparison; the current alpha.16 run is `.build/vael-alpha16.json`.
Reproduce with
`TEST_LANES=vaeljs,vaeljs-native,vaeljs-lite,vaeljs-lite-native bun run test:matrix`.
