---
id: REQ-API-021
title: The installed package's own version is readable by a consumer
status: approved
priority: should
revision: 2
source: user decision 2026-12-08 (STEP-M4B-040, the obligation recorded as a new requirement; approved as drafted, priority should, user decision 2026-12-08); reported by the first consumer during STEP-M4B-010
depends_on: ["REQ-BUILD-001", "REQ-API-010"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#4-public-api--conventions"]
---

# The installed package's own version is readable by a consumer

The installed package SHALL let a consumer read the package's own version
through a documented import.

**Rationale:** A consumer that logs which SDK it runs had no supported way
to read the package version: `@kajtomato/encedo-hem-sdk/package.json` is in
the archive, but the `exports` map of `package.json` names only `"."`, so
Node refuses the subpath (`ERR_PACKAGE_PATH_NOT_EXPORTED`). The first
consumer reached for `HEM_API_VERSION` instead, which is the version of the
device API contract (REQ-API-010), not of the package. Exporting
`./package.json` is the usual Node mechanism and keeps one source for the
version; an exported version constant would need a second copy kept equal
by a test at every release. The addition does not change any 1.0.0 export
(REQ-API-015). Introduced in M4B.

**Acceptance criteria:**
- [ ] The `exports` map of `package.json` maps `./package.json` to the
      package's `package.json`, beside `"."`, whose entries are unchanged.
- [ ] A plain ESM file in a project that installs the packed archive
      imports `<package>/package.json` with `{ type: 'json' }` and reads a
      `version` equal to the packed `package.json` `version`.
- [ ] The README and the TSDoc of `HEM_API_VERSION` say that it is the
      version of the device API contract, not of the package, and show the
      import that reads the package version.
