---
id: REQ-NET-002
title: Configurable device address
status: verified
priority: must
revision: 5
source: start_point G5; ref/api/hem-api-1.3.1.yaml (OAS 42 addresses and host names); https://github.com/encedo/hem-playground (the local virtual HEM is addressed by host name, `https://test.localhost`)
depends_on: []
supersedes: null
superseded_by: null
traces:
  architecture: ["ARCHITECTURE.md#7-transport"]
---

# Configurable device address

The client SHALL accept the device address as a URL whose host is a hostname
or an IP address.

**Rationale:** The device may sit on a USB virtual network link, where the
PPA build's factory defaults are `192.168.7.1` and `my.ence.do` and an EPA
module's slot answers on `192.168.<100+slot>.1` under the host name its
bootstrap or configuration sets [OAS] 42, or be reachable across a network
under another name. The local virtual HEM of the M4 test runs is a host
name on loopback (`https://test.localhost`, chosen by the TLS server name;
https://github.com/encedo/hem-playground). Revision 5 refreshes the
citations to the firmware 1.3.1 contract; the statement and the criteria
are unchanged. Introduced in M1.

**Acceptance criteria:**
- [x] Requests for `https://my.ence.do`, `https://192.168.7.1`,
      `http://192.168.7.1`, a URL with a port and an IPv6 literal all go to
      `<origin>/api/…`.
- [x] A trailing slash on the URL makes no difference.
- [x] A path prefix on the URL is kept in front of `/api/…`.
- [x] A URL carrying a username or password is rejected with
      `HemValidationError`.
- [x] (M1B) the device is reached by hostname and by IP address — 2026-10-07:
      `https://my.ence.do` with the default transport and
      `https://192.168.7.1` with `createNodeFetch({ servername: 'my.ence.do' })`
      both answered `system.status()` (tests/integration/reach.test.ts).
