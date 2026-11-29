# Known issues

Device, firmware and library defects found while building this library.
Issues already recorded by the C SDK
(https://github.com/KajtomatO/encedo-hem-c-api, fw 1.2.2) are cited from that
repo, not copied; add an entry here only when it affects this library
differently or is newly found.

From M4 the live suites run on a virtual HEM (hem-playground). Where it
answers differently from the firmware 1.3.1 reference, or cannot show a
reference behaviour, the difference is recorded in
[docs/FW-1.3.1-DIFFERENCES.md](docs/FW-1.3.1-DIFFERENCES.md), not here; an
entry moves here when the physical device confirms a defect.

<!-- Entry format (newest OPEN entries first, RESOLVED at the bottom):

## OPEN — <short title> (fw <version>)

**Status:** <open / mitigated / resolved> · **Affected:** <REQ IDs, endpoints, environments>

### Symptom
<what is observed, with reproduction and date>

### What it is NOT
<hypotheses ruled out, with evidence>

### Root cause
<if known; cite §8 sources (REQUIREMENTS-MANAGEMENT.md)>

### Mitigation (client-side)
<what the library does about it; REQ IDs>

### Upstream (firmware) fixes to file
<concrete asks for the vendor>

### Update (YYYY-MM-DD)
<appended findings; never rewrite earlier text>

-->
