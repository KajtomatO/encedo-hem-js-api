# Requirements & Work Management (AI-Assisted)

How requirements and implementation work are managed for **encedo-hem-js-api**.
This document has two audiences: **engineers** and **Claude Code**. Sections
labeled **PROCEDURE** are step-by-step instructions meant to be executed
literally by either. What is being built is defined in
[ARCHITECTURE.md](ARCHITECTURE.md); this document defines how the building is
tracked.

## 1. Operating model

Division of labor — Claude produces, humans decide:

| Activity | Claude | Human |
|---|---|---|
| Draft / refine requirement text | does | reviews |
| Approve a requirement (draft → approved) | never | decides |
| Decompose a milestone into steps | proposes | approves before steps enter `todo/` |
| Implement a step, move it through folders | does, with evidence | may override |
| Mark a REQ implemented / verified | does, only during trace regeneration, from evidence | may override |
| Reject / supersede a requirement | never | decides |
| Impact analysis on a change | produces the report, then stops | approves the consequences |

Two design rules govern all metadata in this process:

1. **Declare only what cannot be discovered; discover everything else.**
   Requirement files declare their architecture anchors (a judgment call).
   Links to code, tests, and steps are *discovered* by scanning tags
   (§4.2) — they are never hand-listed, so they cannot go stale.
2. **Ground truth beats generated files.** `requirements/TRACE.md` is a
   report, not a database. If it disagrees with a fresh scan, it is stale —
   regenerate it.

Claims about external systems must cite the ground-truth sources listed in
§8 or a test against the real system — never memory or plausibility.

## 2. Repository layout

```
requirements/
  TEMPLATE.md                    requirement template (copy to start a new REQ)
  REQ-<AREA>-<NNN>-<slug>.md     one file per requirement; never renamed, never deleted
  TRACE.md                       GENERATED traceability matrix — do not hand-edit
  start_point/                   input material (user brief, high-level requirements);
                                 a citable source (§8), not requirements themselves
workplan/
  TEMPLATE.md                    step template
  todo/                          approved steps, not started (freely editable here)
  doing/                         steps in progress (WIP limit: 2)
  done/                          completed steps (require evidence to enter)
```

## 3. Requirements

### 3.1 File naming and format

`requirements/REQ-<AREA>-<NNN>-<slug>.md`

<!-- Area codes are permanent once used; adding a new area later is fine,
     renaming an existing one is not. -->

| Area | Covers |
|---|---|
| `API` | public TypeScript surface: client lifecycle, typed errors, binary/encoding conventions, package exports, semver |
| `AUTH` | auth & session engine: login challenge/proof, KDF, token & scope caches, mobile-app approval |
| `KEY` | key-management bindings: list/search/get/create/delete/import/update/derive, KID/LABEL/DESCR handling |
| `OPS` | cryptographic operation bindings: HMAC, cipher/wrap, ExDSA, ECDH, ML-KEM/ML-DSA |
| `SYS` | system/logger/storage bindings, incl. disruptive operations (reboot, wipe, firmware) |
| `NET` | transport layer: injectable `fetch`, HTTPS enforcement, TLS trust, timeouts & cancellation |
| `TEST` | testing policy & infrastructure: suite gating, device policy, fixtures |
| `BUILD` | build, packaging & publishing, CI |

`NNN` is three digits, sequential within an area, and **never reused** — not
even for rejected or superseded requirements. The filename never changes after
creation. Frontmatter fields are defined by
[requirements/TEMPLATE.md](requirements/TEMPLATE.md); the body is: normative
statement first, then **Rationale**, then **Acceptance criteria** (each
criterion independently checkable).

### 3.2 Statuses and transitions

`draft → approved → implemented → verified`, plus `needs-reverify`,
`superseded`, `rejected`.

| Transition | Who | Precondition |
|---|---|---|
| draft → approved | human only | — |
| approved → implemented | Claude, during §4.3 only | ≥ 1 `implements:` tag in the code root **and** every step whose `implements` lists this REQ is in `done/` |
| implemented → verified | Claude, during §4.3 only | ≥ 1 `verifies:` tagged test exists and the test suite passes |
| any → needs-reverify | Claude, during §6.2 only | impact-analysis report presented |
| needs-reverify → implemented/verified | Claude, during §4.3 | rework complete, evidence present again |
| any → superseded / rejected | human only | successor REQ referenced via `superseded_by` (for superseded) |

If a scan shows evidence has *disappeared* (a tag was deleted, a test
removed), Claude does not silently downgrade: it sets `needs-reverify` and
flags the item loudly in the coverage report.

### 3.3 Writing rules

- **Atomic**: one testable behavior per REQ. If "and" joins two obligations,
  split it.
- **RFC 2119**: SHALL / SHALL NOT / SHOULD / MAY, uppercase, exactly one
  SHALL-family keyword in the normative statement.
- **Cited**: `source` names where the requirement came from — a user decision
  with date, an `ARCHITECTURE.md` section, or an external source per §8.
- **Non-duplicative**: a REQ never restates another; use `depends_on`.
- **Device criteria**: an acceptance criterion that can only be settled on
  hardware starts with the B part that settles it, e.g. `- [ ] (M1B) …`
  (§5.5). It stays unchecked through the A part.
- **Edits**: any edit bumps `revision`; git history is the changelog. An edit
  that changes the *meaning* of an approved REQ resets `status` to `draft`
  (human must re-approve) and triggers the §6.2 procedure first. Typo and
  rationale-only edits just bump `revision`.
- **Supersede / split**: create the new REQ(s), set the old one to
  `superseded` with `superseded_by` filled. History is never rewritten.

## 4. Traceability

### 4.1 Link model

```
ARCHITECTURE.md anchors ←declared— REQ —discovered→ code tags (code root)
                                    │ —discovered→ test tags (test root)
                                    │ —discovered→ steps (frontmatter `implements`)
                                    └─ declared → depends_on (other REQs)
STEP —discovered→ commits (subject prefix "[STEP-…]")
```

### 4.2 Tag conventions

<!-- SETUP: the code root defaults to `src/` and the test root to `tests/`;
     adjust here and in §4.3 if this project lays out code differently. -->

| Where | Tag | Example |
|---|---|---|
| Code (`src/`) | `implements: REQ-<ID>` in a comment at the primary implementation point(s) | `// implements: REQ-AUTH-001` |
| Tests (`tests/`) | `verifies: REQ-<ID>` in a comment adjacent to the test case | `// verifies: REQ-AUTH-001` |
| Test support (`tests/`) | `supports: REQ-<ID>` in fakes, fixtures, helpers that tests for the REQ rely on | `// supports: REQ-TEST-001` |
| Commits | subject starts with `[STEP-<ID>]` | `[STEP-M1-010] add build skeleton` |

Multiple REQ IDs may appear comma-separated in one tag. Tag the few load-bearing
points, not every touched line. The greppable ground-truth patterns are
`implements: REQ-`, `verifies: REQ-` and `supports: REQ-`. A `supports:` tag
is reported in the trace matrix but never counts as verification evidence.
Build/CI REQs, test-infrastructure REQs (`TEST`) and REQs whose normative
statement is about the README may be realized outside `src/` (e.g.
`package.json`, `tsconfig.json`, `vitest.config.ts`, `.github/workflows/`,
the test setup under `tests/`, `README.md`, and from M4 the virtual-HEM
tooling under `scripts/`); scan those locations too and say so in TRACE.md
(user decision 2026-10-05; `scripts/` added with M4, user decision
2026-11-29).

### 4.3 PROCEDURE: regenerate the trace matrix

1. Enumerate `requirements/REQ-*.md`; parse frontmatter.
2. Enumerate `workplan/{todo,doing,done}/STEP-*.md`; parse `id`,
   `implements`, `cancelled`, and note which folder each is in.
3. Grep the code root (`src/`) for `implements: REQ-` and the test root
   (`tests/`) for `verifies: REQ-` and `supports: REQ-`; collect `file:line` per REQ. (Both
   directories absent → empty sets, not an error.)
4. Check every declared architecture anchor resolves to a heading in
   `ARCHITECTURE.md`.
5. Apply status transitions per §3.2 (only the ones marked "during §4.3");
   edit the affected REQ files.
6. Overwrite `requirements/TRACE.md`: generation stamp, the matrix
   (REQ | title | status | priority | architecture | steps | code | tests),
   then the coverage report:
   - approved REQs with no code tag (unimplemented)
   - implemented REQs with no passing tagged test (unverified)
   - orphan tags (tags naming a nonexistent REQ)
   - steps in `done/` with empty `evidence` (rule violation)
   - broken architecture anchors
   - REQs in `needs-reverify`
7. Report the summary in chat.

**Read-only variant** ("coverage check"): steps 1–4 + report only; no files
written, no status changes.

## 5. Implementation work (workplan)

### 5.1 Step files

`STEP-<Mx>-<NNN>-<slug>.md` — one file per step, living in exactly one of
`todo/`, `doing/`, `done/`. `Mx` is a milestone part from the **Milestones**
section of `ARCHITECTURE.md` — `M1A`, `M1B`, `M2A`, … (§5.5), e.g.
`STEP-M1A-010-package-skeleton.md`. `NNN` is numbered in gaps of ten (010, 020, …)
so insertions fit; IDs are never reused; the *filename* never changes — only
its folder does.

Frontmatter is defined by [workplan/TEMPLATE.md](workplan/TEMPLATE.md):
`id`, `title`, `milestone`, `implements` (REQ IDs), `traces.architecture`,
`depends_on` (step IDs), `evidence` (commits / tests / notes), `reopened`
(history), optional `cancelled`. Body: **Goal**, **Notes**, and a
**Definition of done** checklist.

Sizing: a step is at most ~one focused day and independently verifiable.
Steps SHOULD implement at least one approved REQ; pure chores (CI wiring,
formatting setup) MAY carry `implements: []` with a one-line justification in
Notes.

### 5.2 Status = folder location

- **`todo/`** — approved, not started. Files here may be freely edited or
  renumbered as understanding improves.
- **`doing/`** — in progress. WIP limit: at most **2** steps in `doing/`.
- **`done/`** — complete. A step may enter `done/` only when every
  Definition-of-done box is checked, `evidence.commits` is non-empty, and
  `evidence.tests` lists passing tags (or `evidence.notes` states why the
  step is untestable). Moves are `git mv`; the move commit is the audit
  record.
- **Reopen**: `done/ → todo/` via `git mv`, appending
  `{date, reason}` to `reopened`. Prior evidence stays in the file.
- **Cancel**: a step that will never be done stays in `todo/` with
  `cancelled: <reason>` set; cancelled steps are excluded from coverage.
  Step files are never deleted.

### 5.3 PROCEDURE: decompose a milestone (rolling wave)

Trigger: a human asks ("decompose milestone M2"), typically as the previous
milestone approaches done. Only one milestone is decomposed in detail at a
time.

1. Read the milestone's entry in the **Milestones** section of
   `ARCHITECTURE.md` and every architecture section it references.
2. Read all approved REQs; identify which this milestone realizes. If the
   milestone needs work that no approved REQ covers, draft the missing REQs
   first (§7) and get them approved — steps implement requirements, not
   improvisation (chore steps per §5.1 excepted).
3. Propose the step list as a table (id, title, implements, depends_on,
   rough size) in chat. **Stop.**
4. On human approval: create the step files in `todo/` from the template,
   one commit (`[Mx] decomposition`).
5. On the *first* decomposition also create one coarse placeholder step per
   remaining future milestone (`STEP-<My>-000-<slug>.md` in `todo/`). When a
   milestone's turn comes, its placeholder is cancelled (§5.2) and replaced
   by the detailed steps.
6. Regenerate the trace matrix (§4.3).

### 5.4 PROCEDURE: implement a step

1. Preconditions: the step is in `todo/`, everything in its `depends_on` is
   in `done/`, WIP limit not exceeded, not `cancelled`.
2. `git mv` the file to `doing/`; commit `[STEP-<ID>] start`.
3. Implement. Tag code `implements:` for each REQ in the step's
   `implements`; prefix every commit subject with `[STEP-<ID>]`.
4. Add or update tests tagged `verifies:` for those REQs; run them.
5. Fill `evidence`: commit SHAs, test tags, notes.
6. Check every Definition-of-done box (edit the file).
7. `git mv` to `done/`; commit `[STEP-<ID>] done`.
8. Regenerate the trace matrix (§4.3) and report.

### 5.5 Milestone parts A and B

Every milestone is split in two (user decision 2026-10-02):

- **A — implementation and unit tests.** No device, no network. Claude can
  carry an A part from decomposition to gate without the user present.
  From M4 an A part MAY also run live tests, unattended, against a local
  disposable virtual HEM (a hem-playground module the run itself starts on
  loopback; ARCHITECTURE.md §8) — its only network besides
  `api.encedo.com` for check-in (user decision 2026-11-29).
- **B — tests and verification on hardware, with user interaction.**
  Integration runs against the physical device, attended checks (phone
  approval, power cycle), and anything disruptive.

Rules:

- **Strict order:** M1A → M1B → M2A → M2B → M3A → M4A → M4B (M3B was
  cancelled, user decision 2026-11-29). A part is decomposed (§5.3) only
  after the previous part's gate has passed.
- **B steps need the user.** Before starting a B step Claude states what the
  step will do to the device and what the user has to do, then **stops**
  until the user says to go. Disruptive actions are never run automatically,
  inside a B part or anywhere else — with one exception from M4: against a
  disposable loopback virtual-HEM module that the run itself created, behind
  the opt-in `EHEM_TEST_DISPOSABLE=1` and the host guard of ARCHITECTURE.md
  §8 (user decision 2026-11-29). The hosted modules `*.playground.ence.do`
  are never a test target.
- **Device criteria** (`(MnB)` prefix, §3.3) are checked only at their B
  part, with the finding written next to the box. One that cannot be settled
  is carried forward only by an explicit human decision, recorded in the REQ.
  A criterion the local virtual HEM can settle is written without a prefix
  and checked in the A part; the `(MnB)` prefix is kept for what needs the
  physical device.
- **REQ status** still follows §3.2. A REQ can become `verified` in an A
  part on unit-test evidence while its `(MnB)` criteria are still open; the
  B gate is what closes them.
- **Releases** are cut only after a B gate. Exception: a release candidate
  MAY be cut at an A gate when ARCHITECTURE.md says so for that milestone —
  so far only M4A (`1.0.0-rc.1`); the final release still follows the B gate
  (user decision 2026-11-29).

## 6. Change management & impact analysis

### 6.1 What counts as a change

- Editing the normative statement or acceptance criteria of an
  approved/implemented/verified REQ.
- Editing `ARCHITECTURE.md` in a way that alters a decision or a section
  that REQs or steps trace to.
- Superseding or splitting a REQ.

Not a change in this sense: typo/rationale edits, adding a new independent
REQ, editing steps still in `todo/`.

### 6.2 PROCEDURE: impact analysis

Trigger: a human asks for it, **or Claude is about to make a §6.1 change —
in that case it stops and runs this first.**

1. Identify the changed items: REQ IDs and/or `ARCHITECTURE.md` anchors,
   from the edit or its diff.
2. Build the affected set:
   - REQs whose `traces.architecture` hit changed anchors;
   - REQs reachable from changed REQs via `depends_on` (transitively);
   - steps whose `implements` or `traces` hit the set;
   - code and tests tagged with affected REQs (grep);
   - which of those steps are in `done/`.
3. Produce the report: per affected item — what changed, why it is affected,
   proposed action (rework / re-verify / no action, with reason).
4. **Stop.** A human approves the report, possibly trimmed.
5. Apply the approved consequences: set affected REQs to `needs-reverify`
   (bumping `revision`); reopen affected `done/` steps per §5.2 or create
   new steps; make the underlying edit itself.
6. After rework and passing tests, the next §4.3 run restores statuses;
   report closure in chat.

## 7. Drafting requirements (brief)

Claude drafts REQs from three sources: decisions made in conversation (cite
the date), `ARCHITECTURE.md`, and the external sources listed in §8. Drafts
always start at `status: draft` and are presented for approval — never
self-approved. Ambiguities, conflicts between sources, and anything the
architecture marks as *needs verification* are stated in the draft
explicitly (usually as an open acceptance criterion), not smoothed over.
When a user makes a decision in conversation that constrains implementation,
Claude SHOULD propose capturing it as a REQ on the spot.

## 8. AI limitations & guardrails (brief)

- **Citations for external-system behavior.** Claims about the systems,
  protocols, or APIs this project integrates with must cite one of the
  ground-truth sources below, or a test against the real system — never
  memory or plausibility. When sources conflict, name which source says
  what.

  | Source | Authoritative for |
  |---|---|
  | the real HEM device (the physical unit; from M4 on firmware 1.3.1) | final arbiter for all device behavior; wins over every document |
  | https://github.com/KajtomatO/encedo-hem-c-api | device-verified C client for the same API: auth flow and KDF facts, recorded firmware quirks, endpoint coverage dispositions; covers fw 1.3.1 since its 2.0.0 (verified on the virtual HEM, physical validation pending) |
  | `ref/api/hem-api-1.3.1.yaml` | HEM REST API of fw 1.3.1 — **the contract since M4** (user decision 2026-11-29): endpoints, request/response payloads, scopes, error codes, check orders; vendored unchanged, SHA-256 and provenance in `ref/api/README.md`; cited by line number of this copy |
  | `ref/api/hem-api-1.2.2.yaml` | historical: HEM REST API of fw 1.2.2, the contract of M1–M3 and the 0.x releases |
  | https://github.com/KajtomatO/encedo-hem-api-doc | HEM REST API prose documentation, incl. its record of known doc/implementation divergences |
  | https://github.com/encedo/encedo-manager | Encedo's own web client for the device: how the vendor uses the API in practice (request sequences, which values it passes through untouched) (user decision 2026-10-06) |
  | `requirements/start_point/` (`high-level-requirements.md`) | the user's brief: scope, milestones, consumer needs |

  REQs and `ARCHITECTURE.md` abbreviate the C client, the 1.3.1 OpenAPI
  file, the 1.2.2 yaml, the API doc repo and Encedo Manager as **[C-SDK]**,
  **[OAS]** (cited as `[OAS] <line>` or `OAS <line>`), **[YAML]**,
  **[DOC]** and **[MGR]**, and the brief as **[BRIEF]** or `start_point`
  followed by the item (`G6`, `M1.2`, `§6 Q4`).

  Precedence when sources conflict: device > encedo-hem-c-api > OpenAPI
  1.3.1 (`ref/api/hem-api-1.3.1.yaml`) > API doc repo > Encedo Manager;
  the 1.2.2 yaml is history and decides nothing for firmware 1.3.x. The
  OpenAPI 1.3.1 file states that it was generated from the firmware source
  and that the source decides where the two differ. Conflicts are recorded
  in the affected REQ, not silently resolved. `start_point/` states intent,
  not device behavior.

  **Test vehicle, not a source:** the virtual HEM,
  https://github.com/encedo/hem-playground (a simulator reporting
  `v1.3.1-sim`), is what the M4A live runs use. It is never cited as
  evidence of device or API behavior; where it differs from the OpenAPI
  file the difference is logged in `docs/FW-1.3.1-DIFFERENCES.md` and the
  physical device settles it (user decision 2026-11-29).

- **No references outside this repo.** Files in this repo never reference
  local machine paths or individual files in other repositories. Other
  repos are cited only as a whole, by their GitHub URL (as in the table
  above); summarize what was found there instead of linking the file.

- **No silent state changes.** Every status transition, folder move, or
  generated-file update appears in a commit and/or a chat report.
- **Uncertainty is propagated, not resolved by fiat.** Open questions stay
  visible as open acceptance criteria until actually verified.
- **Generated files are disposable.** `TRACE.md` must always be
  reproducible from a fresh scan; if it can't be, the scan wins.

## Appendix A: standing commands

| Say to Claude | Executes |
|---|---|
| "regenerate the trace matrix" | §4.3 |
| "requirements coverage check" | §4.3 read-only variant |
| "draft a requirement for \<topic\>" | §7 |
| "decompose milestone \<Mx\>" | §5.3 |
| "start step \<STEP-ID\>" | §5.4 steps 1–2 |
| "complete step \<STEP-ID\>" | §5.4 steps 4–8 |
| "impact analysis for \<REQ-ID / section\>" | §6.2 |
