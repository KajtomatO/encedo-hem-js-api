// Checks the TSDoc of public operations in emitted type declarations.
// supports: REQ-API-007

export interface DocumentedMethod {
  readonly className: string;
  readonly method: string;
  readonly doc: string;
}

/** Methods of exported `*Api` interfaces (or classes) in a `.d.ts` text, each with the JSDoc block right above it ('' if none). */
export function documentedMethods(declarations: string): DocumentedMethod[] {
  const found: DocumentedMethod[] = [];
  for (const match of declarations.matchAll(/export (?:declare class|interface) (\w+Api)\b[^{]*\{([\s\S]*?)\n\}/g)) {
    const className = match[1] as string;
    const body = match[2] as string;
    for (const member of body.matchAll(/(\/\*\*[\s\S]*?\*\/\s*)?^ {4}(\w+)(?:<[^>]*>)?\(/gm)) {
      const method = member[2] as string;
      if (method === 'constructor') continue;
      found.push({ className, method, doc: member[1] ?? '' });
    }
  }
  return found;
}

// The scope line (REQ-API-007): "none", "any valid token", or backticked values — the values one token
// needs joined by " and ", path or request variants separated by ", " with " for `<variant>`" (a variant
// may also be "any valid token", as for the HPKE seal to a public key) — then an optional parenthetical
// note and the full stop. No other wording takes the place of a scope.
const CODE = '`[^`]+`';
const SET = `(?:any valid token|${CODE}(?: and ${CODE})*)`;
const ALTERNATIVE = `${SET}(?: for ${CODE})?`;
const SCOPE_EXPRESSION = `(?:none|${ALTERNATIVE}(?:, ${ALTERNATIVE})*)`;
const SCOPE_LINE = new RegExp(`Token scope: ${SCOPE_EXPRESSION}(?: \\([^)]*\\))?\\.(?:\\s|$)`);

/** A doc block as one line of text: the comment markers and line breaks removed. */
export function docText(doc: string): string {
  return doc
    .replace(/^\s*\/\*\*\s?/, '')
    .replace(/\s*\*\/\s*$/, '')
    .replace(/\n\s*\*\s?/g, ' ');
}

/** The `Token scope:` wording of an operation description: "none", "any valid token", or each value backticked, joined by " and ". */
export function scopeWording(scope: string | readonly string[] | null): string {
  if (scope === null) return 'Token scope: none';
  if (scope === 'any') return 'Token scope: any valid token';
  const values = typeof scope === 'string' ? [scope] : scope;
  return values.map((value) => `\`${value.replace(/\{(\w+)\}/g, '<$1>')}\``).join(' and ');
}

/** Problems with one method's documentation: missing or free-text scope, missing milestone, or (when `mscOnly`) no mass-storage note. */
export function docProblems(doc: string, { mscOnly = false }: { mscOnly?: boolean } = {}): string[] {
  const problems: string[] = [];
  if (!/Token scope: [^.\n]+/.test(doc)) problems.push('no token scope');
  else if (!SCOPE_LINE.test(docText(doc))) problems.push('token scope not in an accepted wording');
  if (!/Introduced in M\d+\./.test(doc)) problems.push('no milestone');
  if (mscOnly && !/mass-storage hardware/.test(doc)) problems.push('no mass-storage hardware note');
  return problems;
}
