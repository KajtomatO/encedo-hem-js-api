// The release workflow stages on npm from CI on a version tag, after the A-gate checks, through npm trusted
// publishing, and publishes the GitHub Release with the annotated tag's message; the user approves the staged version.
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const workflow = readFileSync(join(root, '.github/workflows/release.yml'), 'utf8');
const ci = readFileSync(join(root, '.github/workflows/ci.yml'), 'utf8');
// The workflow without its comments, for checks of what it actually does.
const commands = workflow.replace(/^\s*#.*$/gm, '');
const runs = [...workflow.matchAll(/^\s*(?:- )?run: (.+)$/gm)].map((match) => match[1] as string);
const lineOf = (needle: string | RegExp): number => commands.split('\n').findIndex((line) => (typeof needle === 'string' ? line.includes(needle) : needle.test(line)));

describe('release workflow', () => {
  // verifies: REQ-BUILD-007
  it('runs on pushed v* tags and on a manual dispatch only', () => {
    expect(commands).toMatch(/^on:\n {2}push:\n {4}tags:\n {6}- 'v\*'\n {2}workflow_dispatch:\n/m);
    expect(commands).not.toMatch(/pull_request|branches:/);
  });

  // verifies: REQ-BUILD-007
  it('runs the same install and A-gate steps as ci.yml before any staging step', () => {
    const ciSteps = [...ci.matchAll(/^\s*- run: (.+)$/gm)].map((match) => match[1]);
    expect(runs.slice(0, 3)).toEqual(ciSteps);
    expect(runs.slice(0, 3)).toEqual(['npm ci', 'npx playwright install --with-deps chromium', 'npm run check']);
    expect(lineOf('npm run check')).toBeLessThan(lineOf(/run: npm stage publish --tag/));
    expect(lineOf('npm run check')).toBeLessThan(lineOf('npm stage publish --dry-run'));
  });

  // verifies: REQ-BUILD-007
  it('fails unless the tag is v + the package.json version, before staging', () => {
    expect(commands).toContain(`test "$GITHUB_REF_NAME" = "v$(node -p "require('./package.json').version")"`);
    expect(lineOf('$GITHUB_REF_NAME" = "v$(node')).toBeLessThan(lineOf(/run: npm stage publish --tag/));
  });

  // verifies: REQ-BUILD-007
  it('stages through OIDC: id-token write, no registry token, and requires npm 11.15.0 or later', () => {
    expect(commands).toMatch(/^permissions:\n(?: {2}\w[\w-]*: \w+\n)*? {2}id-token: write\n/m);
    expect(commands).not.toMatch(/NODE_AUTH_TOKEN|NPM_TOKEN|secrets\./);
    expect(commands).toMatch(/11\.15\.0/);
    expect(commands).not.toMatch(/run: npm publish/);
    expect(commands).toMatch(/registry-url: https:\/\/registry\.npmjs\.org/);
  });

  // verifies: REQ-BUILD-007
  it('stages only for a pushed tag; a manual run stops at a dry run', () => {
    const steps = commands.split(/\n(?= {6}- )/);
    const publish = steps.find((step) => /run: npm stage publish --tag \$\{\{ steps\.kind\.outputs\.dist_tag \}\}$/m.test(step)) as string;
    const dryRun = steps.find((step) => step.includes('npm stage publish --dry-run --tag ${{ steps.kind.outputs.dist_tag }}')) as string;
    const release = steps.find((step) => step.includes('gh release create')) as string;
    expect(publish).toContain("if: github.event_name == 'push'");
    expect(release).toContain("if: github.event_name == 'push'");
    expect(dryRun).toContain("if: github.event_name != 'push'");
  });

  // verifies: REQ-BUILD-007
  it('publishes the GitHub Release named after the tag from the annotated tag message plus an install block, using the workflow token', () => {
    expect(commands).toMatch(/^permissions:\n(?: {2}\w[\w-]*: \w+\n)*? {2}contents: write\n/m);
    expect(commands).toContain('GH_TOKEN: ${{ github.token }}');
    expect(commands).toMatch(/gh release create "\$GITHUB_REF_NAME" \$\{\{ steps\.kind\.outputs\.prerelease \}\} --title "\$GITHUB_REF_NAME" --notes-file release-notes\.md/);
    expect(commands).not.toMatch(/--draft|CHANGELOG/);
    // The text comes from the tag object through the GitHub API, as in encedo-hem-c-api's release workflow.
    expect(commands).toContain('gh api "repos/$GITHUB_REPOSITORY/git/ref/tags/$GITHUB_REF_NAME" --jq .object.type');
    expect(commands).toContain('gh api "repos/$GITHUB_REPOSITORY/git/tags/$sha" --jq .message');
    // The annotation is checked before anything is staged.
    expect(lineOf('git/ref/tags/$GITHUB_REF_NAME')).toBeLessThan(lineOf(/run: npm stage publish --tag/));
    // The install block: package, version, dist-tag and the tarball integrity of this build.
    expect(commands).toContain("npm install %s@%s");
    expect(commands).toContain('npm pack --dry-run --json --ignore-scripts');
    expect(commands).toContain('${{ steps.kind.outputs.dist_tag }}');
    expect(commands).toContain('npm audit signatures');
  });

  // verifies: REQ-BUILD-007
  describe('release text step (run against a stubbed gh)', () => {
    const script = (workflow.match(/Release text from the annotated tag[^\n]*\n(?:[^\n]*\n)*?\s*run: \|\n((?:[^\n]*\n)*?)(?= {6}- name:)/) as RegExpMatchArray)[1] as string;
    const message = '1.2.3 - summary (M9)\n\n## New\n\n- a thing\n';
    const signature = '-----BEGIN PGP SIGNATURE-----\nabc\n-----END PGP SIGNATURE-----\n';
    const run = (type: string, tagMessage: string): { status: number; output: string; notes: string | undefined } => {
      const dir = mkdtempSync(join(tmpdir(), 'hem-release-notes-'));
      try {
        const stub = join(dir, 'gh');
        writeFileSync(stub, [
          '#!/usr/bin/env bash',
          'case "$* " in',
          '  *"repos/o/r/git/ref/tags/v1.2.3 --jq .object.type "*) echo "$STUB_TYPE" ;;',
          '  *"repos/o/r/git/ref/tags/v1.2.3 --jq .object.sha "*) echo "deadbeef" ;;',
          '  *"repos/o/r/git/tags/deadbeef --jq .message "*) printf "%s" "$STUB_MESSAGE" ;;',
          '  *) echo "unexpected gh $*" >&2; exit 2 ;;',
          'esac',
          '',
        ].join('\n'));
        chmodSync(stub, 0o755);
        const env = { ...process.env, PATH: `${dir}:${process.env['PATH'] ?? ''}`, GITHUB_REPOSITORY: 'o/r', GITHUB_REF_NAME: 'v1.2.3', GH_TOKEN: 'x', STUB_TYPE: type, STUB_MESSAGE: tagMessage };
        let status = 0;
        let output = '';
        try {
          execFileSync('bash', ['-e', '-c', script], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] });
        } catch (error) {
          const failure = error as { status: number; stdout: Buffer; stderr: Buffer };
          status = failure.status;
          output = String(failure.stdout) + String(failure.stderr);
        }
        const notesPath = join(dir, 'release-notes.md');
        return { status, output, notes: existsSync(notesPath) ? readFileSync(notesPath, 'utf8') : undefined };
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    };

    it('writes the annotated tag message as the release text, without a signature block', () => {
      expect(run('tag', message)).toEqual({ status: 0, output: '', notes: message });
      expect(run('tag', message + signature)).toEqual({ status: 0, output: '', notes: message });
    });

    it('fails on a lightweight tag before writing anything', () => {
      const result = run('commit', message);
      expect(result.status).not.toBe(0);
      expect(result.output).toContain('::error::v1.2.3 is a lightweight tag');
      expect(result.notes).toBeUndefined();
    });

    it('fails on an empty tag message', () => {
      expect(run('tag', ' \n\n').status).not.toBe(0);
    });
  });

  // verifies: REQ-BUILD-007
  it.each([
    ['0.2.1-rc.1', { dist_tag: 'rc', prerelease: '--prerelease' }],
    ['0.2.1', { dist_tag: 'latest', prerelease: '' }],
    ['1.0.0-rc.3', { dist_tag: 'rc', prerelease: '--prerelease' }],
  ])('derives the release kind of version %s from package.json: %j', (version, expected) => {
    const script = (workflow.match(/id: kind\n\s*run: \|\n((?:[^\n]*\n)*?)(?= {6}- name:)/) as RegExpMatchArray)[1] as string;
    const dir = mkdtempSync(join(tmpdir(), 'hem-release-kind-'));
    try {
      writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'x', version }));
      const output = join(dir, 'output');
      writeFileSync(output, '');
      execFileSync('bash', ['-e', '-c', script], { cwd: dir, env: { ...process.env, PATH: `${dirname(process.execPath)}:${process.env['PATH'] ?? ''}`, GITHUB_OUTPUT: output } });
      const outputs = Object.fromEntries(readFileSync(output, 'utf8').trim().split('\n').map((line) => line.split('=') as [string, string]));
      expect(outputs).toEqual(expected);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    expect(lineOf('id: kind')).toBeLessThan(lineOf(/run: npm stage publish --tag/));
  });

  // verifies: REQ-BUILD-007
  it('runs no integration or attended test and holds no device credentials', () => {
    expect(commands).not.toMatch(/integration|attended/i);
    expect(commands).not.toMatch(/HEM_|EHEM_/);
  });
});
