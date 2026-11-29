import { describe, expect, it } from 'vitest';
import {
  MAX_DESCRIPTION_BYTES,
  MAX_JSON_DEPTH,
  MAX_JSON_TOKENS,
  MAX_LABEL_LENGTH,
  validateBase64,
  validateBodySize,
  validateDescription,
  validateKeyDescription,
  validateKid,
  validateLabel,
  validateMessage,
  validateOptionalBytes,
  validateSearchPattern,
  validateText,
} from '../../src/codec/validate.js';
import { HemValidationError } from '../../src/errors.js';

function validationError(run: () => unknown): HemValidationError {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(HemValidationError);
    return error as HemValidationError;
  }
  throw new Error('expected a HemValidationError');
}

const bytes = (length: number): Uint8Array => new Uint8Array(length).fill(0x41);

describe('key id', () => {
  // verifies: REQ-API-005
  it('accepts exactly 32 hex characters and normalises upper case to lower case', () => {
    expect(validateKid('0123456789abcdef0123456789abcdef')).toBe('0123456789abcdef0123456789abcdef');
    expect(validateKid('0123456789ABCDEF0123456789AbCdEf')).toBe('0123456789abcdef0123456789abcdef');
  });

  // verifies: REQ-API-005
  it.each(['', '0123456789abcdef0123456789abcde', '0123456789abcdef0123456789abcdef0', '0123456789abcdef0123456789abcdeg', ' 0123456789abcdef0123456789abcde', 42, undefined])(
    'rejects %j naming the parameter',
    (kid) => {
      const error = validationError(() => validateKid(kid));
      expect(error.parameter).toBe('kid');
      expect(error.message).toContain('kid');
    },
  );

  it('names a custom parameter', () => {
    expect(validationError(() => validateKid('x', 'sourceKid')).parameter).toBe('sourceKid');
  });
});

describe('label', () => {
  // verifies: REQ-API-005
  it('accepts 1 to 64 printable ASCII characters, unchanged (OAS 11397-11404)', () => {
    expect(MAX_LABEL_LENGTH).toBe(64);
    expect(validateLabel('a')).toBe('a');
    const printable = Array.from({ length: 0x7f - 0x20 }, (_, i) => String.fromCharCode(0x20 + i)).join('');
    const longest = printable.slice(0, 64);
    expect(longest).toHaveLength(64);
    expect(validateLabel(longest)).toBe(longest);
    expect(validateLabel(printable.slice(31))).toBe(printable.slice(31));
    expect(validateLabel('~ root key ~')).toBe('~ root key ~');
  });

  // verifies: REQ-API-005
  it.each(['', 'x'.repeat(65), 'tab\there', 'line\nbreak', 'zażółć', 'del\x7f', 7])('rejects %j naming the parameter', (label) => {
    const error = validationError(() => validateLabel(label));
    expect(error.parameter).toBe('label');
  });
});

describe('description', () => {
  // verifies: REQ-API-005
  it('accepts up to 128 bytes, unchanged, and rejects 129 (OAS 11406-11415)', () => {
    expect(MAX_DESCRIPTION_BYTES).toBe(128);
    const exact = bytes(128);
    expect(validateDescription(exact)).toBe(exact);
    // Empty is the key update's removal (OAS 478-480); optional descriptions use validateOptionalBytes.
    expect(validateDescription(new Uint8Array())).toEqual(new Uint8Array());
    expect(validationError(() => validateDescription(bytes(129))).parameter).toBe('descr');
  });

  // verifies: REQ-API-005
  it('rejects a value that is not a Uint8Array', () => {
    expect(validationError(() => validateDescription('text')).parameter).toBe('descr');
  });

  // verifies: REQ-KEY-014
  it('refuses the reserved EXTAID prefix in a key description, and only the prefix (OAS 478-483, 11406-11415)', () => {
    const text = (value: string): Uint8Array => new TextEncoder().encode(value);
    for (const validate of [validateDescription, validateKeyDescription]) {
      const error = validationError(() => validate(text('EXTAID0123456789')));
      expect(error.parameter).toBe('descr');
      expect(error.message).toMatch(/EXTAID/);
      expect(validationError(() => validate(text('EXTAID'))).parameter).toBe('descr');
      for (const ordinary of ['EXTAI', 'xEXTAID', 'extaid', 'EXTA ID']) expect(validate(text(ordinary)), ordinary).toEqual(text(ordinary));
    }
    expect(validationError(() => validateKeyDescription(text('EXTAIDx'), 'config.descr')).parameter).toBe('config.descr');
  });

  // verifies: REQ-API-005, REQ-API-019
  it('takes an optional key description of 1 to 128 bytes; absent stays absent, empty is refused', () => {
    expect(validateKeyDescription(undefined)).toBeUndefined();
    expect(validateKeyDescription(bytes(1))).toEqual(bytes(1));
    expect(validateKeyDescription(bytes(128))).toEqual(bytes(128));
    expect(validationError(() => validateKeyDescription(bytes(0))).parameter).toBe('descr');
    expect(validationError(() => validateKeyDescription(bytes(129))).parameter).toBe('descr');
    expect(validationError(() => validateKeyDescription('text')).parameter).toBe('descr');
  });
});

describe('search pattern', () => {
  // verifies: REQ-KEY-003, REQ-API-005, REQ-KEY-014
  it('is 1 to 128 bytes and may start with EXTAID (OAS 4424, 4472-4475)', () => {
    expect(validateSearchPattern(bytes(1))).toEqual(bytes(1));
    expect(validateSearchPattern(bytes(128))).toEqual(bytes(128));
    const extaid = new TextEncoder().encode('EXTAID');
    expect(validateSearchPattern(extaid)).toBe(extaid);
    expect(validationError(() => validateSearchPattern(bytes(0))).parameter).toBe('descr');
    expect(validationError(() => validateSearchPattern(bytes(129))).parameter).toBe('descr');
    expect(validationError(() => validateSearchPattern('AQ==')).parameter).toBe('descr');
  });
});

describe('message', () => {
  // verifies: REQ-API-005
  it('accepts up to 2048 bytes, unchanged, and rejects 2049', () => {
    const exact = bytes(2048);
    expect(validateMessage(exact)).toBe(exact);
    expect(validationError(() => validateMessage(bytes(2049))).parameter).toBe('msg');
  });

  // verifies: REQ-API-005
  it('rejects an empty message where one is required, and allows it where the operation permits', () => {
    expect(validationError(() => validateMessage(new Uint8Array())).message).toMatch(/msg.*empty/);
    expect(validateMessage(new Uint8Array(), 'msg', { allowEmpty: true })).toEqual(new Uint8Array());
  });

  it('rejects a value that is not a Uint8Array', () => {
    expect(validationError(() => validateMessage([1, 2, 3], 'data')).parameter).toBe('data');
  });
});

describe('text limited in bytes', () => {
  // verifies: REQ-API-020
  it('counts UTF-8 bytes, not UTF-16 code units: multi-byte characters at the limit pass, one byte more fails', () => {
    expect(validateText('x'.repeat(64), 'ctx', { min: 1, max: 64 })).toHaveLength(64);
    // Two-, three- and four-byte characters filling exactly 64 bytes.
    for (const text of ['é'.repeat(32), '€'.repeat(21) + 'x', '😀'.repeat(16)]) {
      expect(validateText(text, 'ctx', { min: 1, max: 64 })).toBe(text);
      const error = validationError(() => validateText(`${text}x`, 'ctx', { min: 1, max: 64 }));
      expect(error.parameter).toBe('ctx');
      expect(error.message).toContain('65');
    }
    // 33 UTF-16 code units, 66 bytes: a .length check would let it through.
    expect('😀'.repeat(16).length).toBe(32);
    expect(validationError(() => validateText('é'.repeat(33), 'ctx', { min: 1, max: 64 })).message).toMatch(/bytes/);
  });

  // verifies: REQ-API-020
  it('refuses the empty string and a non-string', () => {
    expect(validationError(() => validateText('', 'note', { min: 1, max: 128 })).parameter).toBe('note');
    expect(validationError(() => validateText(7, 'note', { min: 1, max: 128 })).parameter).toBe('note');
  });

  // verifies: REQ-API-020, REQ-SYS-012
  it('with printable: only 0x20..0x7E, so a byte is a character', () => {
    expect(validateText(' ~', 'user', { min: 1, max: 63, printable: true })).toBe(' ~');
    expect(validateText('x'.repeat(63), 'user', { min: 1, max: 63, printable: true })).toHaveLength(63);
    for (const bad of ['x'.repeat(64), '', 'é', 'a\tb', '\x7f']) {
      expect(validationError(() => validateText(bad, 'user', { min: 1, max: 63, printable: true })).parameter).toBe('user');
    }
  });
});

describe('optional binary', () => {
  // verifies: REQ-API-019
  it('passes undefined through, refuses an empty array naming the parameter, and checks the maximum', () => {
    expect(validateOptionalBytes(undefined, 'aad')).toBeUndefined();
    const one = bytes(1);
    expect(validateOptionalBytes(one, 'aad')).toBe(one);
    const error = validationError(() => validateOptionalBytes(new Uint8Array(), 'aad'));
    expect(error.parameter).toBe('aad');
    expect(error.message).toMatch(/empty.*omit/);
    expect(validateOptionalBytes(bytes(64), 'ctx', 64)).toHaveLength(64);
    expect(validationError(() => validateOptionalBytes(bytes(65), 'ctx', 64)).parameter).toBe('ctx');
    expect(validationError(() => validateOptionalBytes('AQ==', 'ctx')).parameter).toBe('ctx');
    expect(validationError(() => validateOptionalBytes(null, 'ctx')).parameter).toBe('ctx');
  });
});

describe('base64 forwarded to the device', () => {
  const key = btoa(String.fromCharCode(...new Uint8Array(32).fill(0xfb)));

  // verifies: REQ-API-018
  it('accepts canonical padded standard base64 unchanged, with the decoded length checked when given', () => {
    expect(validateBase64(key, 'epk', { bytes: 32 })).toBe(key);
    expect(validateBase64('Zg==', 'epk')).toBe('Zg==');
    expect(validationError(() => validateBase64('Zg==', 'epk', { bytes: 32 })).message).toContain('32 bytes');
  });

  // verifies: REQ-API-018
  it.each([
    ['URL-safe alphabet', key.replace(/\+/g, '-').replace(/\//g, '_')],
    ['missing padding', key.slice(0, -1)],
    ['misplaced padding', `${key.slice(0, 4)}=${key.slice(5)}`],
    ['non-zero unused bits', `${key.slice(0, -2)}t=`],
    ['a line break', `${key.slice(0, 20)}\n${key.slice(20)}`],
    ['a space', ` ${key.slice(1)}`],
    ['the empty string', ''],
    ['a non-string', 42],
  ])('refuses %s naming the parameter', (_, value) => {
    const error = validationError(() => validateBase64(value, 'epk', { bytes: 32 }));
    expect(error.parameter).toBe('epk');
    expect(error.message).not.toContain(String(value).slice(0, 12) || '\u0000');
  });
});

describe('body size', () => {
  // verifies: REQ-API-005
  it('accepts a 7300-byte body and rejects 7301 bytes, counting UTF-8 bytes', () => {
    const exact = `{"a":"${'x'.repeat(7300 - 8)}"}`;
    expect(exact).toHaveLength(7300);
    expect(validateBodySize(exact)).toBe(exact);
    const over = `{"a":"${'x'.repeat(7300 - 7)}"}`;
    expect(validationError(() => validateBodySize(over)).parameter).toBe('body');
    // 3650 two-byte characters are 7300 bytes; one more ASCII byte is over.
    expect(validateBodySize('é'.repeat(3650))).toHaveLength(3650);
    expect(validationError(() => validateBodySize(`${'é'.repeat(3650)}x`)).message).toContain('7301 bytes');
  });
});

describe('body structure', () => {
  // `{"a":[0,0,...]}` with n - 2 elements: `{`, `:`, `[` and n - 3 commas, n tokens.
  const withTokens = (n: number): string => `{"a":[${new Array(n - 2).fill(0).join(',')}]}`;
  const nested = (levels: number): string => '['.repeat(levels) + ']'.repeat(levels);

  // verifies: REQ-API-005
  it('accepts 128 structural tokens outside strings and refuses 129 (OAS 105)', () => {
    expect(MAX_JSON_TOKENS).toBe(128);
    expect(validateBodySize(withTokens(128))).toBe(withTokens(128));
    const error = validationError(() => validateBodySize(withTokens(129)));
    expect(error.parameter).toBe('body');
    expect(error.message).toContain('129 structural JSON tokens');
  });

  // verifies: REQ-API-005
  it('does not count structural characters inside strings, escaped quotes included', () => {
    const text = JSON.stringify({ a: '{[,:]}'.repeat(200), b: 'say "hi", {x: [1,2]}' });
    expect(validateBodySize(text)).toBe(text);
    // An escaped backslash ends before the closing quote: `{"a":"\\","b":[0,...]}` has `{ : , : [` and N - 1 commas.
    const after = (n: number): string => JSON.stringify({ a: '\\', b: new Array(n).fill(0) });
    expect(validateBodySize(after(124))).toBe(after(124));
    expect(validationError(() => validateBodySize(after(125))).message).toContain('129 structural JSON tokens');
    // Escaped quotes followed by `,` and `:` inside caller text: `{"label":"\", : \", : …","b":[0,...]}` has
    // `{ : , : [` and N - 1 commas; were `\"` taken as the end of the string, the text's commas and colons would count.
    const quoted = (n: number): string => JSON.stringify({ label: '", : '.repeat(40), b: new Array(n).fill(0) });
    expect(validateBodySize(quoted(124))).toBe(quoted(124));
    expect(validationError(() => validateBodySize(quoted(125))).message).toContain('129 structural JSON tokens');
  });

  // verifies: REQ-API-005
  it('accepts 8 levels of nesting and refuses 9 (OAS 106)', () => {
    expect(MAX_JSON_DEPTH).toBe(8);
    expect(validateBodySize(nested(8))).toBe(nested(8));
    expect(validateBodySize(JSON.stringify({ a: { b: { c: { d: { e: { f: { g: [1] } } } } } } }))).toBeTruthy();
    const error = validationError(() => validateBodySize(nested(9)));
    expect(error.parameter).toBe('body');
    expect(error.message).toContain('9 levels');
    expect(validationError(() => validateBodySize(JSON.stringify({ a: { b: { c: { d: { e: { f: { g: { h: [1] } } } } } } } }))).parameter).toBe('body');
  });

  // verifies: REQ-API-005
  it('depth counts the deepest point, not the total of siblings', () => {
    const siblings = `[${new Array(10).fill(nested(7)).join(',')}]`;
    expect(validateBodySize(siblings)).toBe(siblings);
  });
});

describe('validation errors', () => {
  // verifies: REQ-API-005
  it('do not echo the offending value', () => {
    const secret = 'S3CRET-PLAINTEXT';
    const error = validationError(() => validateLabel(`${secret}\n`));
    expect(error.message).not.toContain(secret);
    expect(JSON.stringify(error)).not.toContain(secret);
  });
});
