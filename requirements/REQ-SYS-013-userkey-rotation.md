---
id: REQ-SYS-013
title: User passphrase change with proof of the current passphrase
status: verified
priority: must
revision: 8
source: start_point §5; user decision 2026-11-29 (standing approval; M3B cancelled); ref/api/hem-api-1.3.1.yaml (OAS 490-496 change since 1.3.0, 2056-2058 config `nonce`, 2247-2255 user-key change, 2464-2466 the 400 body, 10412-10420 `spk` / `nonce`, 10605-10639 `userkey`, `userkey_hmac`, `userkey_nonce`, 2232-2233 roles); https://github.com/KajtomatO/encedo-hem-api-doc; https://github.com/encedo/encedo-manager
depends_on: ["REQ-SYS-008", "REQ-AUTH-003", "REQ-AUTH-010", "REQ-AUTH-011"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#51-passphrase-login", "ARCHITECTURE.md#11-risks--open-questions"]
---

# User passphrase change with proof of the current passphrase

The library SHALL provide a call that changes the user passphrase by
rotating the device's user key through `POST /api/system/config`, proving
the current user passphrase as well when the session holds the user role.

The request carries `userkey`, `userkey_hmac` and `userkey_nonce` together
[OAS] 10605-10639. The new key is derived from the new passphrase as in
REQ-AUTH-003; `userkey_nonce` is the `nonce` of a configuration read made
for this attempt, unchanged; `userkey_hmac` is HMAC-SHA256 over the decoded
nonce, keyed with [OAS] 2247-2255, 10619-10629:

- **user role** (`sub` `U`): X25519(new private key, `spk`) followed by
  X25519(current private key, `spk`), 64 bytes — the current user key is
  the one the session derived for its login;
- **master role** (`sub` `M`, recovery of a forgotten user passphrase):
  X25519(new private key, `spk`), 32 bytes.

`spk` comes from the same configuration read as the nonce.

**Rationale:** The reference lists user-key rotation among the uses of this
endpoint. Firmware 1.3.1 makes a user token alone insufficient: the proof
must include the current user key, while a master token keeps the 1.2.2
form [OAS] 490-496, 2247-2255. A proof that does not check out (wrong HMAC,
expired, unknown or used nonce, a `userkey` that is not a valid X25519
public key) is a validator failure: 400 `{"updated":false}` when nothing
else changed, the key unchanged [OAS] 2249-2255, 10605-10618 (it was 200
with the key unchanged); the nonce is consumed even then, so a retry needs a
new configuration read [OAS] 10630-10639. An external-authenticator token
is refused with 403 [OAS] 2232-2233. The 1.2.2 computation came from [DOC]
and [MGR]; whether Encedo Manager already uses the 1.3.1 form is not
recorded, so the OAS is the source here. The [C-SDK] does not bind this
change. After success a user-role session continues with the new
credential; a master-role session keeps its own (master) credential.
Offering the master recovery form and this credential rule were chosen by
Claude under the standing approval (user decision 2026-11-29) and are on
the STEP-M4A-290 review list.
Introduced in M3; revised in M4 for firmware 1.3.1 — re-approved: user
decision 2026-11-29 (standing approval).

**Acceptance criteria:**
- [x] The three fields are sent together and never individually.
- [x] After success the user-role session's credential is the new one and
      the token cache is empty; a master-role session's credential is
      unchanged. — STEP-M4A-090 (2026-11-29): `tests/unit/passphrase-change.test.ts` (a fake device checking the proof from its side: next login signs with the new key, cache empty; master role keeps its credential and tokens).
- [x] A 400 (proof refused) raises `HemBadRequestError` and a 403 raises
      `HemForbiddenError`; the call never repeats a request with the same
      nonce (unit test). — STEP-M4A-090 (2026-11-29): `tests/unit/passphrase-change.test.ts` (400 with one write, a retry reads a new nonce, a 401 on the write re-runs the whole attempt once with a new read and nonce and a second 401 is raised — never the same nonce twice, 403, 409).
- [x] Unit: a fixed vector reproduces `userkey_hmac` for the user role (64-byte
      key: new, then current) and for the master role (32-byte key);
      `userkey_nonce` is the read's nonce unchanged; both shared secrets are
      zeroed after use. — STEP-M4A-090 (2026-11-29): `tests/support/vectors.ts` (user-role vector computed with node:crypto alone), `tests/unit/passphrase-change.test.ts`, `tests/unit/wipe-passphrase.test.ts`.
- [x] The TSDoc states both proof forms, the single-use nonce, the 400 and
      403 meanings and the role rule, citing [OAS] 2247-2255. — STEP-M4A-090 (2026-11-29): `AuthApi.changePassphrase`, checked in the emitted declarations by `tests/unit/passphrase-change-docs.node.test.ts`.
- [x] Live on the local virtual HEM, disposable module (rewritten from the
      open M3B box — user decision 2026-11-29: the virtual HEM settles
      it): a user session changes the passphrase, a login with the new one
      succeeds, and it is changed back; a session whose current key is no
      longer the device's gets 400; a master session sets a new user
      passphrase. — STEP-M4A-090 (2026-11-29): run 20261129T075521Z, pin f475f49f0d85c915977a7e0544720f994b75ea17, both legs (`tests/disposable/25-passphrase-change.test.ts`); the simulator's 400 carries no body (difference-log row D-17).
- [x] (M4B) attended: the user passphrase of the physical unit is changed
      and changed back on 1.3.1. — STEP-M4B-010, attended run 2026-12-07
      (`tests/attended/passphrase-storage.test.ts`, check-p): changed to a
      temporary passphrase in 433 ms; the cached `system:config` token was
      dropped and the same client continued with the new credential; a login
      with the new passphrase succeeded, the old one 401
      `HemUnauthenticatedError`; changed back in 1167 ms, the original
      passphrase logged in, the key list unchanged (3 keys). The unit ended
      on its original passphrase. Attended run 2026-12-08
      (`tests/attended/open-items-m4.test.ts`, item-stale; difference-log
      row D-17, settled): another client changed the passphrase to a
      temporary one; a session that had logged in before that tried a change
      and was refused with 400 `HemBadRequestError`, body `{"updated":false}`
      as the reference states ([OAS] 2464-2466, 10612-10618; the virtual HEM
      sends no body); the temporary passphrase still logged in, so the key
      was unchanged; changed back, the original passphrase logs in.
