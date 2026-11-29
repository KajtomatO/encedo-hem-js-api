---
id: REQ-API-012
title: Destructive actions reachable only through dedicated calls
status: needs-reverify
priority: must
revision: 7
source: start_point M3.2; user decision 2026-11-29 (standing approval); ref/api/hem-api-1.3.1.yaml (OAS 2318-2325 and 10545-10558 wipeout, 2235 factory mode PPA only, 4016-4040 defrag/start)
depends_on: []
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#4-public-api--conventions"]
---

# Destructive actions reachable only through dedicated calls

Wipe, provisioning, attestation-certificate write, firmware install,
shutdown and key-storage reclaim SHALL each be reachable only through a call
dedicated to that one action.

**Rationale:** On the wire, a wipe is just one more field of the
configuration write: `wipeout: true`, or since 1.3.1 `wipeout: "factory"`,
which on PPA also formats the internal disk (the web UI has to be uploaded
again) [OAS] 2318-2325, 2235, 10545-10558. If the library mirrored that, a
stray option could erase a device. A separately named call makes the intent
visible in code review. The key-storage reclaim (`GET
/api/system/defrag/start`) is new in 1.3.x: it rewrites the whole key
storage at the next boot, restarts the device, and with broken ranges the
keys in them are lost for good [OAS] 4016-4040 — destructive in the same
sense, so it joins the list. The read-only reclaim check (`defrag/check`) is
not destructive. Introduced in M3; revised in M4 for firmware 1.3.1 —
re-approved: user decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] The general configuration-write call has no way to send `wipeout`: the
      field is absent from its input type, and an untyped object carrying it
      is rejected with `HemValidationError`.
- [x] Each of the six actions is its own named method. — STEP-M4A-240 (2026-11-29): `system.wipe`, `auth.provision`,
      `system.writeAttestationCertificate`, `system.installFirmware`, `system.shutdown`,
      `system.defragStart`; `tests/unit/destructive-calls.node.test.ts`.
- [x] No other method has an option that turns it into one of these actions.
- [x] The factory mode is chosen only by an explicit argument of the wipe
      call; the call without it sends `wipeout: true` and nothing else, and
      its documentation states that the factory mode formats the internal
      disk on PPA ([OAS] 2318-2320). — STEP-M4A-220 (2026-11-29): `system.wipe({ mode: 'factory' })`
      (`WipeOptions`, `WIPE_MODES`); `tests/unit/wipe-passphrase.test.ts`,
      `tests/unit/tls-wipe-attestation-docs.node.test.ts`.
- [x] The reclaim check and the reclaim start are separate methods; no
      option of the check starts a reclaim. — STEP-M4A-240 (2026-11-29): `system.defragCheck(options?: CallOptions)`
      and `system.defragStart`; `tests/unit/destructive-calls.node.test.ts`, `tests/unit/defrag.test.ts`
      ("never starts a reclaim"); no input type names `defrag` or `reclaim`.
