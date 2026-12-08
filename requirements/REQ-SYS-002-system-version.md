---
id: REQ-SYS-002
title: Hardware and firmware version
status: verified
priority: must
revision: 7
source: start_point §3; start_point G19; user decision 2026-11-29 (standing approval); ref/api/hem-api-1.3.1.yaml (OAS 1622-1698 operation, 1632-1637 access and token effect, 1644-1647 bootloader fields and release CIDs, 10137-10190 `SystemVersionReply`, 10149-10151 `fwk`, 10156-10162 `fwc`, 10174-10177 `blc`)
depends_on: ["REQ-API-006", "REQ-API-004"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Hardware and firmware version

The library SHALL provide a call for `GET /api/system/version` that returns
the device's hardware and firmware identity.

**Rationale:** A caller checks compatibility by comparing the firmware
version with the API version the library targets (REQ-API-010, REQ-SYS-033).
The hardware version also tells which build it is talking to: `PPA rev
2.2`, `EPA rev 1.0 @<slot>` or `devboard` [OAS] 10140-10144. Firmware 1.3.1
adds the optional release CIDs `fwc` and `blc` (CIDv1, base32, release
builds only) [OAS] 1644-1647, 10156-10162, 10174-10177, and defines `fwk`
as the X25519 application key of the firmware footer — the check-in `aud` —
not the Ed25519 publisher key that `blk` shows [OAS] 10149-10151. A valid
token would add `sd_csd` / `sd_cid` on an initialised PPA [OAS] 1635-1637;
the library sends none on this public endpoint (REQ-AUTH-012), so they
appear only on an uninitialised PPA. Introduced in M1; revised in M4 for
firmware 1.3.1 — re-approved: user decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] No `Authorization` header is sent.
- [x] The result contains `hwv` and `fwv` as strings and `fwk` and `fws` as
      bytes; `blv`, `blk`, `bls`, `sd_csd`, `sd_cid`, `uis` and the release
      CIDs `fwc` and `blc` (as strings) are included when the device sends
      them. — STEP-M4A-080 (2026-11-29): `SystemVersion.fwc` / `blc`; `tests/unit/system.test.ts` (OAS PPA and EPA examples).
- [x] The TSDoc states the 1.3.1 meaning of `fwk` ([OAS] 10149-10151), that
      `fwc` / `blc` exist only on release builds, and that `sd_csd` /
      `sd_cid` are not returned on an initialised PPA because the call sends
      no token. — STEP-M4A-080 (2026-11-29): `SystemVersion`, `SystemApi.version`.
- [x] (M1B) the live values of the test device are recorded — firmware
      1.2.2 record, kept as history. 2026-10-07: `hwv` "PPA rev 2.2", `fwv`
      "Encedo nGINE FW v1.2.2-DIAG", `fwk` 32 bytes, `fws` 64 bytes, `blv`
      "Encedo Secure Bootloader v2.0.1", `blk` 32 bytes, `bls` 64 bytes,
      `uis` 32 bytes; no `sd_csd`/`sd_cid`.
- [x] Live on the local virtual HEM: the version reply parses and `fwv`
      names a 1.3.x firmware; the values are recorded, and whether `fwk`
      equals the check-in `aud` is recorded in `docs/FW-1.3.1-DIFFERENCES.md`
      without being asserted. — STEP-M4A-080 (2026-11-29): run 20261129T064916Z, pin f475f49f0d85c915977a7e0544720f994b75ea17, both legs: `fwv` `Encedo nGINE FW v1.3.1-sim`, bootloader group and `uis`, no CIDs; `fwk` equals `blk`, not the check-in `aud` (D-16).
- [x] (M4B) the version of the physical unit after its upgrade is recorded,
      including whether it carries `fwc` / `blc`. — STEP-M4B-010, integration
      run 2026-12-05 (`tests/integration/system.test.ts`, `reach.test.ts`):
      `hwv` `PPA rev 2.2`, `fwv` `Encedo nGINE FW v1.3.1-DIAG-DEBUG`, `blv`
      `Encedo Secure Bootloader v2.0.2`, `fwk` 32 and `fws` 64 bytes; `fwc`
      and `blc` present; `fwk` equals the check-in `aud`.
