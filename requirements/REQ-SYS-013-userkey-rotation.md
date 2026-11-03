---
id: REQ-SYS-013
title: User passphrase change
status: approved
priority: must
revision: 4
source: start_point §5; ref/api/hem-api-1.2.2.yaml; https://github.com/KajtomatO/encedo-hem-api-doc; https://github.com/encedo/encedo-manager
depends_on: ["REQ-SYS-008", "REQ-AUTH-003", "REQ-AUTH-011"]
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#6-protocol-bindings", "ARCHITECTURE.md#11-risks--open-questions"]
---

# User passphrase change

The library SHALL provide a call that changes the user passphrase by
rotating the device's user key through `POST /api/system/config`.

The request carries `userkey`, `userkey_hmac` and `userkey_nonce` together
[YAML]. The new key is derived from the new passphrase as in REQ-AUTH-003;
the nonce is the one returned by the configuration read.

**Rationale:** The reference lists user-key rotation among the uses of this
endpoint. It says the three fields go together and that the nonce is echoed
from the configuration read, but not how `userkey_hmac` is computed. [DOC]
states the computation, and Encedo Manager's passphrase-change flow performs
it the same way [MGR]; no device has confirmed it yet (M3B). Reworded from
an open criterion on 2026-11-03 (user decision). Introduced in M3.

**Acceptance criteria:**
- [x] The three fields are sent together and never individually.
- [x] After success the session's credential is the new one and the token
      cache is empty.
- [x] A 406 (wrong role) raises `HemOperationFailedError`.
- [x] `userkey_hmac` is HMAC-SHA256 keyed with X25519(new private key, `spk`
      from the configuration read) over the decoded `nonce` from the same
      read, as the API doc repo states and Encedo Manager computes [DOC],
      [MGR]; `userkey_nonce` is that nonce unchanged; a unit test reproduces
      a fixed vector.
- [ ] (M3B) attended: the passphrase of the test device is changed and
      changed back.
