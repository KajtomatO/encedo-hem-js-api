// Attestation-token fixtures for unit tests: a compact JWS shaped like the
// reply of POST /api/system/config/attestation (OAS 10821-11131), unsigned
// (the library verifies nothing), and the decoded result the library returns.
// supports: REQ-SYS-037, REQ-TEST-001

const b64 = (data: Uint8Array): string => btoa(String.fromCharCode(...data));
const b64url = (data: Uint8Array): string => b64(data).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const jsonSegment = (value: unknown): string => b64url(new TextEncoder().encode(JSON.stringify(value)));

/** A 32-byte verifier nonce of 0xfb bytes, whose base64 forms differ between the alphabets. */
export const ATT_NONCE = new Uint8Array(32).fill(0xfb);
/** Its padded standard base64, as the request body and the `nonce` claim carry it. */
export const ATT_NONCE_B64 = b64(ATT_NONCE);
/** A compressed P-256 public key, a 64-byte signature proof and a description. */
export const ATT_PUBKEY = Uint8Array.from([2, ...new Uint8Array(32).fill(7)]);
export const ATT_POP_SIGNATURE = new Uint8Array(64).fill(9);
export const ATT_DESCR = Uint8Array.from([0xff, 0xfe]);
/** The raw `r || s` signature segment of the fixture token. */
export const ATT_SIGNATURE = new Uint8Array(64).fill(0x5a);

/** The decoded header of the example of OAS 10869-10877. */
export const ATT_HEADER = {
  alg: 'ES256',
  typ: 'encedo-attest+jwt',
  kid: '16019ba7c75d920e498f12a5b77ea950d1ca2904',
  jwk: { kty: 'EC', crv: 'P-256', x: 'nC5nH5eFaR_NLJ5YNtpyHyyO-5V0L4R6frdJlt2N1-I', y: 'av6YNjpKUsTnevSa6how-5Wp5NjWLFO_4ehXGpAif88' },
};

/** A device-only payload (the example of OAS 10916-10948 without key and pop), claims in wire order. */
export const ATT_DEVICE_PAYLOAD: Record<string, unknown> = {
  iss: 'https://attest.encedo.com',
  aud: 'aud',
  iat: 1794576183,
  exp: 1794576483,
  nonce: ATT_NONCE_B64,
  jti: 'c5e747b6-822e-4515-8d1f-6cc2f1b1c0f0',
  device: { hwv: 'PPA rev 2.2', fwv: 'Encedo nGINE FW v1.3.1', blv: 'Encedo Secure Bootloader v2.0.2', assurance: 'hard', cc_mode: 0, policy: ['raw_ecdh_enabled'] },
  auth: { v: 1, iat: 1794576182, age: 1, mth: 'pwd', tts: true },
};

/** A payload with a key block (metadata included) and a signature proof (as in the example of OAS 10916-10948). */
export const ATT_KEY_PAYLOAD: Record<string, unknown> = {
  ...ATT_DEVICE_PAYLOAD,
  key: {
    type: 'SECP256R1',
    pubkey: { primary: b64(ATT_PUBKEY) },
    modes: ['ExDSA'],
    properties: { privatekey: true, derived: false },
    created: 1794576182,
    updated: 1794576182,
    label: 'k',
    descr: b64(ATT_DESCR),
    kid: '0123456789abcdef0123456789abcdef',
  },
  pop: { signature: b64(ATT_POP_SIGNATURE) },
};

/** A compact JWS of the given parts; each part may be replaced by raw segment text. */
export function attestationJws(payload: unknown = ATT_DEVICE_PAYLOAD, header: unknown = ATT_HEADER, signature: Uint8Array = ATT_SIGNATURE): string {
  return `${typeof header === 'string' ? header : jsonSegment(header)}.${typeof payload === 'string' ? payload : jsonSegment(payload)}.${b64url(signature)}`;
}

/** What `system.attestationToken` returns for {@link ATT_DEVICE_PAYLOAD}, without `token`. */
export const ATT_DEVICE_RESULT = {
  header: ATT_HEADER,
  payload: {
    iss: 'https://attest.encedo.com',
    aud: 'aud',
    iat: 1794576183,
    exp: 1794576483,
    nonce: ATT_NONCE,
    jti: 'c5e747b6-822e-4515-8d1f-6cc2f1b1c0f0',
    device: { hwv: 'PPA rev 2.2', fwv: 'Encedo nGINE FW v1.3.1', blv: 'Encedo Secure Bootloader v2.0.2', assurance: 'hard', ccMode: 0, policy: ['raw_ecdh_enabled'] },
    auth: { v: 1, iat: 1794576182, age: 1, mth: 'pwd', tts: true },
  },
  signature: ATT_SIGNATURE,
};

/** What `system.attestationToken` returns for {@link ATT_KEY_PAYLOAD}, without `token`. */
export const ATT_KEY_RESULT = {
  header: ATT_HEADER,
  payload: {
    ...ATT_DEVICE_RESULT.payload,
    key: {
      kid: '0123456789abcdef0123456789abcdef',
      type: 'SECP256R1',
      pubkey: { primary: ATT_PUBKEY },
      modes: ['ExDSA'],
      properties: { privatekey: true, derived: false },
      created: 1794576182,
      updated: 1794576182,
      label: 'k',
      descr: ATT_DESCR,
    },
    pop: { signature: ATT_POP_SIGNATURE },
  },
  signature: ATT_SIGNATURE,
};
