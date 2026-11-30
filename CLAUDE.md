# CLAUDE.md

JavaScript/TypeScript client for the Encedo HEM REST API. Work is managed by an
AI-assisted requirements and workplan process.

- Before any requirement, step, or traceability work, read
  [REQUIREMENTS-MANAGEMENT.md](REQUIREMENTS-MANAGEMENT.md) (the process; its
  Appendix A lists the standing commands) and [ARCHITECTURE.md](ARCHITECTURE.md)
  (what is being built, milestones).
- Claude produces, humans decide: never approve, reject or supersede a REQ;
  propose milestone decompositions and impact analyses, then **stop** for approval.
- Milestones are split (REQUIREMENTS-MANAGEMENT.md §5.5): `MnA` = implementation
  + unit tests, no device; `MnB` = verification on hardware with the user.
  From M4 an A part may also run live tests, unattended, on a local disposable
  virtual HEM (disruptive ones only as ARCHITECTURE.md D14 allows); the hosted
  `*.playground.ence.do` modules are never a test target.
  Strict order M1A → M1B → M2A → …; before any B step, say what it does to the
  device and **stop** until the user says go.
- Steps move only by `git mv` between `workplan/todo|doing|done`; WIP limit 2;
  every commit subject during a step starts with `[STEP-<ID>]`.
- Git: **never push**. Work on branch `development`; only stable releases are
  merged into `main`, by the user through a GitHub pull request from
  `development` (user decision 2026-10-27). Release candidates are tagged on
  `development` and pushed from there, without touching `main`; the final
  tag goes on `main` after the pull request is merged (user decision
  2026-11-30). Commit only while
  implementing milestone steps or when the user asks directly. Never move,
  re-point or delete a tag; every release is preceded by a release candidate
  `vX.Y.Z-rc.N` through the release workflow (user rules 2026-10-28).
  Release tags are annotated and their message is the release page text:
  draft it into a file at the release step and give the user the
  `git tag -a <tag> -F <file>` command (user decision 2026-11-03). Keep
  commit messages short, and never reference Claude/AI
  in them (no `Co-Authored-By` or "Generated with" lines).
- Tag code `// implements: REQ-…` and tests `// verifies: REQ-…`;
  `requirements/TRACE.md` is generated, never hand-edited.
- Claims about device or API behavior cite a §8 source (device,
  https://github.com/KajtomatO/encedo-hem-c-api, `ref/api/hem-api-1.3.1.yaml`
  (the contract since M4; the 1.2.2 file is kept for history),
  https://github.com/KajtomatO/encedo-hem-api-doc,
  https://github.com/encedo/encedo-manager) — never memory. The virtual HEM
  https://github.com/encedo/hem-playground is the test vehicle, not a source.
  Unresolved questions stay as unchecked acceptance criteria.
- Never reference files outside this repo — no local machine paths and no links
  to individual files in other repos. Other repos may be cited only as a whole,
  by their GitHub URL.
- Never run disruptive tests (reboot, shutdown, wipe, firmware/UI upgrade,
  provisioning) automatically — the only exception is a disposable local
  virtual-HEM module the run itself created, as ARCHITECTURE.md D14 allows
  (user decision 2026-11-29).
- `requirements/start_point/` is input material, not requirements.
