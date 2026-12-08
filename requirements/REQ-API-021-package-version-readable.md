---
id: REQ-API-021
title: The installed package's own version is readable by a consumer
status: verified
priority: should
revision: 3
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
- [x] The `exports` map of `package.json` maps `./package.json` to the
      package's `package.json`, beside `"."`, whose entries are unchanged. — STEP-M4B-040 (2026-12-08): `package.json` `exports` has `"./package.json": "./package.json"` beside `"."` (types `./dist/index.d.ts`, default `./dist/index.js`, unchanged); `tests/unit/package.node.test.ts` ("exports ./package.json beside an unchanged \".\"", the whole map by `toEqual`).
- [x] A plain ESM file in a project that installs the packed archive
      imports `<package>/package.json` with `{ type: 'json' }` and reads a
      `version` equal to the packed `package.json` `version`. — STEP-M4B-040 (2026-12-08): `tests/unit/pack-install.node.test.ts` ("lets a plain ESM file read the packed version through the package.json subpath"): `npm pack`, offline install into an empty `type: module` project (one pack and install in a `beforeAll`, shared with the REQ-BUILD-006 case), `node version.mjs` prints `1.0.0-rc.1`, equal to the packed version; with the `exports` entry removed the same case fails with `ERR_PACKAGE_PATH_NOT_EXPORTED` (Node 24).
- [x] The README and the TSDoc of `HEM_API_VERSION` say that it is the
      version of the device API contract, not of the package, and show the
      import that reads the package version. — STEP-M4B-040 (2026-12-08): README section "Checking compatibility with the device firmware" and the TSDoc in `src/index.ts` (kept in `dist/index.d.ts`) name the contract (`ref/api/hem-api-1.3.1.yaml`, `info.version`; OAS 11 is `version: "1.3.1"`) and show `import pkg from '@kajtomato/encedo-hem-sdk/package.json' with { type: 'json' }`; `tests/unit/readme.node.test.ts` (README and TSDoc cases). The public-surface snapshot is unchanged.
