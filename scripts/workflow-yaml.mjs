// A strict reader for the YAML subset this repository's workflow files use, so
// that the unit tests and the local replay (scripts/live-replay.mjs) read
// `.github/workflows/live.yml` the way GitHub does without a YAML dependency
// (the package has none, REQ-BUILD-002). It throws on anything outside the
// subset instead of guessing: tags (`!x`, which also catches an unquoted
// `if: !cancelled()`), anchors, aliases, flow mappings, multi-document files,
// complex keys and tabs in indentation.
//
// The subset: block mappings and block sequences by indentation; plain,
// single- and double-quoted scalars; flow sequences of scalars (`[a, 'b']`);
// literal block scalars (`|`, `|-`); comments. Plain scalars `true` / `false`,
// `null` / `~` and decimal integers become boolean, null and number, as in YAML
// 1.2's core schema; everything else is a string.
// implements: REQ-BUILD-008 — the workflow is read structurally by its tests and its local replay.

/** One line: its indentation, its text without the indentation, its 1-based number. */
function linesOf(text) {
  return text.split('\n').map((raw, i) => {
    const line = raw.replace(/\r$/, '');
    const indent = line.length - line.trimStart().length;
    if (/^\s*\t/.test(line)) throw new SyntaxError(`line ${i + 1}: a tab in the indentation`);
    return { indent, body: line.slice(indent), raw: line, n: i + 1 };
  });
}

/** True when the line carries nothing (blank, or only a comment). */
const isBlank = (line) => line.body === '' || line.body.startsWith('#');

/** The text before a comment that starts outside quotes (`#` at the start or after whitespace). */
function stripComment(text, n) {
  let quote = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote === "'") {
      if (c === "'") quote = text[i + 1] === "'" ? (i++, "'") : '';
    } else if (quote === '"') {
      if (c === '\\') i++;
      else if (c === '"') quote = '';
    } else if (c === "'" || c === '"') {
      // A quote opens a quoted scalar only at the start of a value.
      const before = text.slice(0, i).trimEnd();
      if (before === '' || before.endsWith(':') || before.endsWith('-') || before.endsWith('[') || before.endsWith(',')) quote = c;
    } else if (c === '#' && (i === 0 || /\s/.test(text[i - 1]))) {
      return text.slice(0, i).trimEnd();
    }
  }
  if (quote !== '') throw new SyntaxError(`line ${n}: an unterminated quoted scalar`);
  return text.trimEnd();
}

/** A scalar written inline (after `key: ` or `- `), comment already removed. */
function scalar(text, n) {
  if (text === '') return null;
  if (text.startsWith("'")) {
    if (!text.endsWith("'") || text.length < 2) throw new SyntaxError(`line ${n}: bad single-quoted scalar`);
    return text.slice(1, -1).replace(/''/g, "'");
  }
  if (text.startsWith('"')) {
    if (!text.endsWith('"') || text.length < 2) throw new SyntaxError(`line ${n}: bad double-quoted scalar`);
    return JSON.parse(text);
  }
  if (/^[!&*{%@`]/.test(text) || text.startsWith('? ') || text === '?') {
    throw new SyntaxError(`line ${n}: "${text}" starts with "${text[0]}", which this reader does not accept (YAML tag, anchor, alias, flow mapping or reserved; quote the value)`);
  }
  if (text.startsWith('[')) {
    if (!text.endsWith(']')) throw new SyntaxError(`line ${n}: a flow sequence must close on its line`);
    const inner = text.slice(1, -1).trim();
    if (inner === '') return [];
    return splitFlow(inner, n).map((item) => {
      const value = scalar(item.trim(), n);
      if (typeof value === 'object' && value !== null) throw new SyntaxError(`line ${n}: nested collections in a flow sequence`);
      return value;
    });
  }
  if (text === '|' || text === '|-' || text === '>' || text === '>-') throw new SyntaxError(`line ${n}: internal: block scalar handled by the caller`);
  if (/: |:$/.test(text)) throw new SyntaxError(`line ${n}: ": " inside a plain scalar (quote it)`);
  if (text === 'true') return true;
  if (text === 'false') return false;
  if (text === 'null' || text === '~') return null;
  if (/^-?(0|[1-9][0-9]*)$/.test(text)) return Number(text);
  return text;
}

/** The items of a flow sequence body, split at commas outside quotes. */
function splitFlow(inner, n) {
  const items = [];
  let quote = '';
  let start = 0;
  for (let i = 0; i < inner.length; i++) {
    const c = inner[i];
    if (quote !== '') {
      if (c === quote) quote = '';
    } else if (c === "'" || c === '"') quote = c;
    else if (c === '[' || c === '{') throw new SyntaxError(`line ${n}: nested flow collections`);
    else if (c === ',') {
      items.push(inner.slice(start, i));
      start = i + 1;
    }
  }
  items.push(inner.slice(start));
  return items;
}

/** `key: rest` split at the first `: ` (or a trailing `:`) outside quotes; undefined when the text is no mapping entry. */
function splitKey(text) {
  if (text.startsWith("'") || text.startsWith('"')) return undefined;
  const match = /^([^\s:#'"][^:#]*?):(?: (.*)|$)/.exec(text);
  if (match === null) return undefined;
  return { key: match[1], rest: (match[2] ?? '').trim() };
}

/** Parse `text` (one document) into plain objects, arrays and scalars. */
export function parseWorkflowYaml(text) {
  const lines = linesOf(text);
  for (const line of lines) if (/^(---|\.\.\.)(\s|$)/.test(line.raw)) throw new SyntaxError(`line ${line.n}: multi-document files and directives are not accepted`);
  let i = 0;
  const skipBlank = () => {
    while (i < lines.length && isBlank(lines[i])) i++;
  };

  /** A literal block scalar whose lines are indented more than `parentIndent`. */
  function blockScalar(parentIndent, chomp) {
    const out = [];
    let indent = -1;
    while (i < lines.length) {
      const line = lines[i];
      if (line.body === '') {
        out.push('');
        i++;
        continue;
      }
      if (line.indent <= parentIndent) break;
      if (indent < 0) indent = line.indent;
      if (line.indent < indent) throw new SyntaxError(`line ${line.n}: a block scalar line indented less than its first line`);
      out.push(line.raw.slice(indent));
      i++;
    }
    while (out.length > 0 && out[out.length - 1] === '') out.pop();
    const body = out.join('\n');
    return chomp === '-' || body === '' ? body : `${body}\n`;
  }

  /** The value after `key:` or `- ` on line `line`: inline, a block scalar, or a nested block. */
  function valueAfter(rest, line, ownIndent) {
    if (rest === '|' || rest === '|-') return blockScalar(ownIndent, rest === '|-' ? '-' : '');
    if (rest.startsWith('|') || rest.startsWith('>')) throw new SyntaxError(`line ${line.n}: only the literal block scalars "|" and "|-" are accepted`);
    if (rest !== '') return scalar(rest, line.n);
    skipBlank();
    if (i >= lines.length || lines[i].indent < ownIndent) return null;
    const next = lines[i];
    // A sequence may sit at the same indentation as its key (GitHub style `steps:\n  - …` uses deeper).
    if (next.indent === ownIndent && next.body.startsWith('- ')) return block(ownIndent);
    if (next.indent <= ownIndent) return null;
    return block(next.indent);
  }

  /** The block (mapping or sequence) whose entries start at exactly `indent`. */
  function block(indent) {
    skipBlank();
    const first = lines[i];
    if (first.body === '-' || first.body.startsWith('- ')) return sequence(indent);
    return mapping(indent);
  }

  function sequence(indent) {
    const out = [];
    for (skipBlank(); i < lines.length && lines[i].indent === indent && (lines[i].body === '-' || lines[i].body.startsWith('- ')); skipBlank()) {
      const line = lines[i];
      const rest = stripComment(line.body.slice(1).trimStart(), line.n);
      const itemIndent = indent + (line.body.length - line.body.slice(1).trimStart().length);
      const entry = splitKey(rest);
      if (entry !== undefined) {
        // `- key: value` opens a mapping whose further keys sit at the item's indentation.
        lines[i] = { ...line, indent: itemIndent, body: line.body.slice(itemIndent - indent) };
        out.push(mapping(itemIndent));
      } else {
        i++;
        out.push(valueAfter(rest, line, indent));
      }
    }
    if (i < lines.length && lines[i].indent > indent) throw new SyntaxError(`line ${lines[i].n}: unexpected indentation`);
    return out;
  }

  function mapping(indent) {
    const out = {};
    for (skipBlank(); i < lines.length && lines[i].indent === indent; skipBlank()) {
      const line = lines[i];
      if (line.body.startsWith('- ')) break;
      const text = stripComment(line.body, line.n);
      const entry = splitKey(text);
      if (entry === undefined) throw new SyntaxError(`line ${line.n}: expected "key: value", got "${line.body}"`);
      if (Object.hasOwn(out, entry.key)) throw new SyntaxError(`line ${line.n}: duplicate key "${entry.key}"`);
      i++;
      out[entry.key] = valueAfter(entry.rest, line, indent);
    }
    if (i < lines.length && lines[i].indent > indent) throw new SyntaxError(`line ${lines[i].n}: unexpected indentation`);
    return out;
  }

  skipBlank();
  if (i >= lines.length) return null;
  if (lines[i].indent !== 0) throw new SyntaxError(`line ${lines[i].n}: the document must start at column 0`);
  const doc = block(0);
  skipBlank();
  if (i < lines.length) throw new SyntaxError(`line ${lines[i].n}: unexpected text after the document`);
  return doc;
}
