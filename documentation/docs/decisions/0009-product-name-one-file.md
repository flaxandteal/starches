# 0009. The product name lives in one brand file

**Status:** Accepted (contract C12)

## Context
The product name may change, so it cannot be written into code, element names or docs.

## Decision
- One brand file sets the name, slug, element, CSS and event prefixes, project folder, manifest file name, config element id and CLI name.
- Code reads the brand file instead of spelling the name. Docs use a product macro fed from the same file.
- A CI check fails if the literal name appears outside the brand file and a short allowlist.
- Names that cannot be variables (npm names, repo names, the Hugo module path) are changed by one rename script.
- On a rename, old element names and the old folder stay recognised for one major version.

## Consequences
- A rename is: edit the brand file, run the script, publish.
- New code must not hard-code the name, and the check enforces it.
