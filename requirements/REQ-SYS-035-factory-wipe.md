---
id: REQ-SYS-035
title: Factory wipe on explicit request
status: verified
priority: must
revision: 3
source: user decision 2026-11-29 (standing approval; every non-DIAG operation bound; disposable virtual HEM policy); ref/api/hem-api-1.3.1.yaml (OAS 46 HTTPS listener, 2318-2328 `wipeout`, 10547-10558 `wipeout` field); https://github.com/KajtomatO/encedo-hem-c-api (its factory wipe, 2.0.0)
depends_on: ["REQ-SYS-016", "REQ-API-012"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings"]
---

# Factory wipe on explicit request

The wipe call SHALL send `{wipeout: "factory"}` only when the caller names
the factory form explicitly.

**Rationale:** Firmware 1.3.1 has a second wipe form: `"factory"` does what
the classic wipe does and, on PPA, formats the internal disk as well, so the
web UI must be uploaded again and no TLS boot file remains; on EPA it is the
same as `true` [OAS] 2318-2328, 10547-10558. A PPA then serves only plain
HTTP until it gets TLS material again (REQ-SYS-014 bootstrap or REQ-SYS-032
recovery) [OAS] 46. The form is the right one for a change of owner with
another domain [OAS] 2324-2325. Because it removes more than the classic
wipe, it must never be reached by default or by a typo: the form is an
explicit argument of the one wipe call (REQ-API-012), checked before
sending. The [C-SDK] binds the same two forms. The local virtual HEM keeps
serving HTTPS through its proxy after a factory wipe
(https://github.com/encedo/hem-playground), so the plain-HTTP state is
printed, not asserted. Introduced in M4.

**Acceptance criteria:**
- [x] Unit: the call without a form sends `{wipeout: true}`; with the factory
      form `{wipeout: "factory"}`; any other form value raises
      `HemValidationError` and nothing is sent. — STEP-M4A-220 (2026-11-29): `wipe({ mode })`;
      `tests/unit/wipe-passphrase.test.ts`.
- [x] The TSDoc states what the factory form removes on PPA, that it equals
      the classic wipe on EPA, and that a PPA afterwards needs TLS material
      again. — STEP-M4A-220 (2026-11-29): `SystemApi.wipe`; `tests/unit/tls-wipe-attestation-docs.node.test.ts`.
- [ ] Live on a disposable local virtual-HEM module: a factory wipe succeeds
      and the module comes back reporting not initialised; the `https`
      member of the plain-HTTP status is recorded, not asserted. — STEP-M4A-220 (2026-11-29), run 20261129T181412Z, hem-playground f475f49, both policy legs:
      `tests/disposable/12-factory-wipe.test.ts` — done: acknowledged in
      about 150 ms, not initialised within 0.2 s, re-provisioned afterwards.
      Open: the plain-HTTP status was not read. The harness publishes HTTPS
      only (D-15); the status read through the proxy's HTTPS carries no
      `https` member. Whether to publish a loopback plain-HTTP port is a
      harness decision for the user (STEP-M4A-290 review list).
- [ ] (M4B) not run on the physical unit unless the user decides to (it
      removes the web UI); if run, the plain-HTTP status afterwards is
      recorded. — STEP-M4B-010: not run; not chosen, so carried by the user
      decision of 2026-12-05 (no wipe, no provisioning); 1.0.0 is not
      blocked.
