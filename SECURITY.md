# Security policy

## Reporting a vulnerability

Please report security vulnerabilities privately through
[GitHub Security Advisories](https://github.com/neotales/js-os/security/advisories/new).
Do not open a public issue or pull request containing an unpatched vulnerability or exploit details.

Include the affected package and version, the impact, and enough reproduction detail for maintainers
to investigate. Avoid sending credentials, private keys, or unrelated personal data. You will receive
follow-up through the advisory. If private vulnerability reporting is unavailable, contact the
repository maintainers through GitHub before sharing details publicly.

## Scope

This repository contains OS integration libraries and generated npm twins. Reports may concern
package code, package metadata, or repository automation. Tests and CI must not access a user's
native credential store, mutate the Windows registry, publish packages, or require secrets.
