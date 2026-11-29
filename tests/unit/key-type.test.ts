import { describe, expect, it } from 'vitest';
import { KEY_ALGORITHMS, KEY_FLAGS, KEY_TYPES, parseKeyType } from '../../src/api/key-type.js';

describe('key type parsing', () => {
  // verifies: REQ-KEY-005
  it('splits a list-style type into flags and algorithm', () => {
    expect(parseKeyType('PKEY,ECDH,ExDSA,SECP256R1')).toEqual({
      raw: 'PKEY,ECDH,ExDSA,SECP256R1',
      flags: ['PKEY', 'ECDH', 'ExDSA'],
      algorithm: 'SECP256R1',
      unknown: [],
    });
    expect(parseKeyType('ATT,PKEY,CERT,PQC,MLDSA65').flags).toEqual(['ATT', 'PKEY', 'CERT', 'PQC']);
  });

  // verifies: REQ-KEY-005
  it('recognises all eight flags, in the device order, and every algorithm name of the reference incl. SHA1', () => {
    // OAS 11264-11280: ATT, PKEY, ECDH, ECDH_RAW, ExDSA, CERT, PQC, HPKE.
    expect([...KEY_FLAGS]).toEqual(['ATT', 'PKEY', 'ECDH', 'ECDH_RAW', 'ExDSA', 'CERT', 'PQC', 'HPKE']);
    expect(parseKeyType(KEY_FLAGS.join(',') + ',AES256')).toMatchObject({ flags: [...KEY_FLAGS], algorithm: 'AES256', unknown: [] });
    const reference = [
      'GENERIC_DER', 'SECP256R1', 'SECP384R1', 'SECP521R1', 'SECP256K1', 'CURVE25519', 'CURVE448', 'ED25519', 'ED448',
      'MLKEM512', 'MLKEM768', 'MLKEM1024', 'MLDSA44', 'MLDSA65', 'MLDSA87', 'SHA2-256', 'SHA2-384', 'SHA2-512',
      'SHA3-256', 'SHA3-384', 'SHA3-512', 'SHA1', 'AES128', 'AES192', 'AES256', 'DER_PKEY',
    ];
    expect([...KEY_ALGORITHMS].sort()).toEqual([...reference].sort());
    for (const algorithm of reference) {
      expect(parseKeyType(`PKEY,${algorithm}`), algorithm).toMatchObject({ flags: ['PKEY'], algorithm, unknown: [] });
    }
    expect(KEY_TYPES).toHaveLength(24);
  });

  // verifies: REQ-KEY-005
  it.each([
    // The create / import / system columns of the KeyObject table (OAS 11229-11243) and the create flag list (OAS 4742-4761).
    ['ATT,PKEY,SECP256R1', ['ATT', 'PKEY'], 'SECP256R1'],
    ['ATT,PKEY,ECDH,SECP384R1', ['ATT', 'PKEY', 'ECDH'], 'SECP384R1'],
    ['ATT,PKEY,ExDSA,SECP521R1', ['ATT', 'PKEY', 'ExDSA'], 'SECP521R1'],
    ['ATT,PKEY,ECDH,ExDSA,SECP256K1', ['ATT', 'PKEY', 'ECDH', 'ExDSA'], 'SECP256K1'],
    ['ATT,PKEY,ECDH,ECDH_RAW,SECP256R1', ['ATT', 'PKEY', 'ECDH', 'ECDH_RAW'], 'SECP256R1'],
    ['ATT,PKEY,ECDH,ECDH_RAW,ExDSA,SECP256R1', ['ATT', 'PKEY', 'ECDH', 'ECDH_RAW', 'ExDSA'], 'SECP256R1'],
    ['ATT,PKEY,HPKE,SECP256R1', ['ATT', 'PKEY', 'HPKE'], 'SECP256R1'],
    ['ATT,PKEY,ECDH,CURVE25519', ['ATT', 'PKEY', 'ECDH'], 'CURVE25519'],
    ['ATT,PKEY,ECDH,ECDH_RAW,CURVE448', ['ATT', 'PKEY', 'ECDH', 'ECDH_RAW'], 'CURVE448'],
    ['ATT,PKEY,HPKE,CURVE25519', ['ATT', 'PKEY', 'HPKE'], 'CURVE25519'],
    ['ATT,PKEY,ExDSA,ED25519', ['ATT', 'PKEY', 'ExDSA'], 'ED25519'],
    ['ATT,PKEY,ECDH,ECDH_RAW,ExDSA,ED25519', ['ATT', 'PKEY', 'ECDH', 'ECDH_RAW', 'ExDSA'], 'ED25519'],
    ['ATT,PKEY,ExDSA,ED448', ['ATT', 'PKEY', 'ExDSA'], 'ED448'],
    ['ATT,PKEY,PQC,MLKEM768', ['ATT', 'PKEY', 'PQC'], 'MLKEM768'],
    ['ATT,PKEY,PQC,HPKE,MLKEM1024', ['ATT', 'PKEY', 'PQC', 'HPKE'], 'MLKEM1024'],
    ['ATT,PKEY,PQC,MLDSA87', ['ATT', 'PKEY', 'PQC'], 'MLDSA87'],
    ['ATT,SHA2-256', ['ATT'], 'SHA2-256'],
    ['ATT,SHA1', ['ATT'], 'SHA1'],
    ['ATT,AES256', ['ATT'], 'AES256'],
    ['ECDH,ExDSA,SECP256R1', ['ECDH', 'ExDSA'], 'SECP256R1'],
    ['ECDH,CURVE25519', ['ECDH'], 'CURVE25519'],
    ['ECDH,ExDSA,ED25519', ['ECDH', 'ExDSA'], 'ED25519'],
    ['ExDSA,ED448', ['ExDSA'], 'ED448'],
    ['PQC,MLKEM512', ['PQC'], 'MLKEM512'],
    ['SHA2-512', [], 'SHA2-512'],
    ['ATT,PKEY,GENERIC_DER', ['ATT', 'PKEY'], 'GENERIC_DER'],
    ['PKEY,GENERIC_DER', ['PKEY'], 'GENERIC_DER'],
    ['CERT,GENERIC_DER', ['CERT'], 'GENERIC_DER'],
  ])('parses %s to its flags and algorithm with no unknown token', (raw, flags, algorithm) => {
    expect(parseKeyType(raw)).toEqual({ raw, flags, algorithm, unknown: [] });
  });

  // verifies: REQ-KEY-005
  it('parses a type string with an empty name (an unknown subtype, OAS 11278-11279) to its flags and no algorithm', () => {
    expect(parseKeyType('PKEY,')).toEqual({ raw: 'PKEY,', flags: ['PKEY'], algorithm: undefined, unknown: [] });
    expect(parseKeyType('ATT,PKEY,ECDH,')).toEqual({ raw: 'ATT,PKEY,ECDH,', flags: ['ATT', 'PKEY', 'ECDH'], algorithm: undefined, unknown: [] });
  });

  // verifies: REQ-KEY-005
  it.each(['SECP256R1', 'CURVE25519', 'ED25519', 'MLKEM768', 'AES256', 'SHA1'])('parses the bare name %s (a key without flags) with no flags', (name) => {
    expect(parseKeyType(name)).toEqual({ raw: name, flags: [], algorithm: name, unknown: [] });
  });

  // verifies: REQ-KEY-005
  it('keeps unknown tokens without raising, and the raw string', () => {
    const parsed = parseKeyType('PKEY,NEWFLAG,FALCON512');
    expect(parsed).toEqual({ raw: 'PKEY,NEWFLAG,FALCON512', flags: ['PKEY'], algorithm: 'FALCON512', unknown: ['NEWFLAG', 'FALCON512'] });
    expect(parseKeyType('')).toEqual({ raw: '', flags: [], algorithm: undefined, unknown: [] });
    expect(parseKeyType('CERT')).toEqual({ raw: 'CERT', flags: ['CERT'], algorithm: undefined, unknown: [] });
  });
});
