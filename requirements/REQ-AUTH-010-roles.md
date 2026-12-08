---
id: REQ-AUTH-010
title: User and master roles
status: verified
priority: must
revision: 8
source: start_point G12; user decision 2026-11-29 (firmware 1.3.x only; M3B cancelled; virtual HEM policy); OAS 224-230, 252-257, 707-711, 2048-2049, 2232-2233 (ref/api/hem-api-1.3.1.yaml)
depends_on: ["REQ-AUTH-001"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#52-session-behaviour", "ARCHITECTURE.md#11-risks--open-questions"]
---

# User and master roles

The session SHALL expose the role the device granted — user, master or
paired app — as read from the `sub` claim of the issued token.

**Rationale:** The device decides the role by which registered key the
proof's `iss` matches: the user key gives `U`, the master key gives `M`
(both equal gives `M`); tokens from a paired app carry the base64 of the
app's key id (OAS 229, 707-711). Master tokens are refused by every
key-management and crypto operation that uses a key (`role M denied` in
each operation's access rule, e.g. OAS 4172, 4577, 5358), while reading and
writing the configuration accept any role / `U` or `M` (OAS 2048-2049,
2232-2233) and `crypto/random` accepts `M` (OAS 257). Both roles log in through the same flow, each with
its own passphrase. A remote lock refuses the user key until power-up while
the master key still works (OAS 709-711). Introduced in M1. Revision 6 (M4):
citations to the 1.3.1 contract; the master-role box, carried from M1B to
M3B because the test device has no known master passphrase, is rewritten
for the virtual HEM: a module the run creates is provisioned with a master
passphrase the run knows (user decision 2026-11-29, decisions 3 and 5).
A master-role login on the physical 1.3.1 unit (ARCHITECTURE.md §11, risk
9) was not run — there is no master passphrase for it — and is carried to
a later session or unit by the user decision of 2026-12-08; 1.0.0 is not
blocked.

**Acceptance criteria:**
- [x] A token with `sub` `U` reports the user role, `M` the master role, and
      any other value the app role together with that value.
- [x] A master-role session that calls a key-management or crypto operation
      gets the device's 403 as `HemForbiddenError`.
- [x] (M1B) a login with the user passphrase reports the user role —
      2026-10-09: `auth.role` is `{ kind: 'user' }` after the login; the
      token's `sub` is `U`.
- [x] Live on a disposable local virtual HEM: on a module the run provisioned, a
      login with the master passphrase reports the master role, a
      `system:config` call (configuration read) succeeds with it, and a
      key-management call (key list) is refused with `HemForbiddenError`.
      Rewritten 2026-11-29 from the (M3B) box "a login with the master
      passphrase reports the master role and an administrative scope is
      granted", carried from M1B; the virtual HEM settles it (M3B
      cancelled, user decision 2026-11-29). — STEP-M4A-060 (2026-11-29): `tests/disposable/20-master-role.test.ts` (baseline run 20261129T045940Z, hem-playground f475f49, both policy legs): role master, configuration read, key list HemForbiddenError 403; also the master login after the re-initialisation in `10-wipe-reinit.test.ts`.
