---
id: STEP-M3B-050
title: Pairing live: identity proof, pairing request, a real phone through the broker
milestone: M3B
implements: []
traces:
  architecture: ["ARCHITECTURE.md#53-mobile-approval"]
depends_on: ["STEP-M3B-020"]
evidence:
  commits: []
  tests: []
  notes: null
reopened: []
cancelled: "Superseded by the firmware 1.3.1 milestone M4 (user decision 2026-11-29): 1.2.2 hardware verification abandoned; pairing and approval run unattended with a simulated authenticator in STEP-M4A-200; the real phone through the broker is carried to STEP-M4B-010"
---

**Goal:** The pairing device calls and the pairing operation are run on the device; a real phone is paired through the Encedo broker and then removed.

**Notes:**
- Integration: `auth.identityProof` verified against a locally generated
  key pair; `auth.pairingRequest` returns a request (the registration is
  left to expire broker-side, as the C client did). Attended: `auth.pair`
  with the QR payload shown to the user (the script draws it or prints the
  payload for an external QR tool), the phone scans it, the pairing
  appears in the key list, the phone then approves one request, and the
  pairing key is deleted (`keys.delete`). The user confirms each push.
  Settles REQ-AUTH-023 to 026.

**Definition of done**
- [ ] Identity proof verified; pairing request obtained; a phone paired, approved a request and was removed; findings next to the `(M3B)` boxes.
