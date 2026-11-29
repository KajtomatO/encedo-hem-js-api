// Minimal X.509 v3 certificates for local TLS servers in the Node unit tests:
// a CA and a leaf it signs, with validity periods of the test's choosing (an
// expired leaf under a valid, trusted CA, REQ-NET-006). ECDSA P-256 with
// SHA-256, DER built by hand so the tests need no openssl binary. Node only.
// supports: REQ-NET-006
import { type KeyObject, X509Certificate, createPublicKey, generateKeyPairSync, randomBytes, sign } from 'node:crypto';

const tlv = (tag: number, ...parts: Uint8Array[]): Buffer => {
  const body = Buffer.concat(parts);
  const n = body.length;
  const length = n < 0x80 ? Buffer.from([n]) : n < 0x100 ? Buffer.from([0x81, n]) : Buffer.from([0x82, n >> 8, n & 0xff]);
  return Buffer.concat([Buffer.from([tag]), length, body]);
};
const seq = (...parts: Uint8Array[]): Buffer => tlv(0x30, ...parts);
const set = (...parts: Uint8Array[]): Buffer => tlv(0x31, ...parts);
const explicit = (n: number, ...parts: Uint8Array[]): Buffer => tlv(0xa0 + n, ...parts);
const octets = (data: Uint8Array): Buffer => tlv(0x04, data);
const bits = (data: Uint8Array): Buffer => tlv(0x03, Buffer.from([0]), data);
const bool = (value: boolean): Buffer => tlv(0x01, Buffer.from([value ? 0xff : 0]));

function integer(data: Uint8Array): Buffer {
  let bytes = Buffer.from(data);
  while (bytes.length > 1 && bytes[0] === 0 && ((bytes[1] as number) & 0x80) === 0) bytes = bytes.subarray(1);
  if (((bytes[0] as number) & 0x80) !== 0) bytes = Buffer.concat([Buffer.from([0]), bytes]);
  return tlv(0x02, bytes);
}

function oid(dotted: string): Buffer {
  const [a, b, ...rest] = dotted.split('.').map(Number) as [number, number, ...number[]];
  const out = [40 * a + b];
  for (const value of rest) {
    const chunk: number[] = [value & 0x7f];
    for (let v = value >>> 7; v > 0; v >>>= 7) chunk.unshift((v & 0x7f) | 0x80);
    out.push(...chunk);
  }
  return tlv(0x06, Buffer.from(out));
}

/** UTCTime `YYMMDDHHMMSSZ` (years 1950-2049). */
function utcTime(date: Date): Buffer {
  const two = (n: number): string => String(n).padStart(2, '0');
  const text = `${two(date.getUTCFullYear() % 100)}${two(date.getUTCMonth() + 1)}${two(date.getUTCDate())}${two(date.getUTCHours())}${two(date.getUTCMinutes())}${two(date.getUTCSeconds())}Z`;
  return tlv(0x17, Buffer.from(text, 'ascii'));
}

const name = (commonName: string): Buffer => seq(set(seq(oid('2.5.4.3'), tlv(0x0c, Buffer.from(commonName, 'utf8')))));
const ECDSA_SHA256 = seq(oid('1.2.840.10045.4.3.2'));
const extension = (id: string, critical: boolean, value: Uint8Array): Buffer => seq(oid(id), ...(critical ? [bool(true)] : []), octets(value));

export interface Issued {
  /** The certificate in PEM. */
  readonly cert: string;
  /** The private key in PEM (PKCS#8). */
  readonly key: string;
  readonly keyObject: KeyObject;
  readonly x509: X509Certificate;
}

export interface CertificateOptions {
  readonly commonName: string;
  readonly notBefore: Date;
  readonly notAfter: Date;
  /** A CA certificate (basic constraints CA, key usage certificate signing); else a TLS server leaf. */
  readonly ca?: boolean;
  /** For a leaf: the IP addresses and DNS names of its subject alternative names. */
  readonly ips?: readonly string[];
  readonly dnsNames?: readonly string[];
  /** The CA that signs it; omitted: self-signed. */
  readonly issuer?: Issued;
}

function ipBytes(ip: string): Buffer {
  return Buffer.from(ip.split('.').map(Number));
}

/** A certificate signed by `options.issuer` (or self-signed), with a fresh P-256 key. */
export function issueCertificate(options: CertificateOptions): Issued {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const spki = createPublicKey(privateKey).export({ type: 'spki', format: 'der' });
  const extensions = options.ca
    ? [extension('2.5.29.19', true, seq(bool(true))), extension('2.5.29.15', true, bits(Buffer.from([0x06])))]
    : [
        extension('2.5.29.19', true, seq()),
        extension('2.5.29.15', true, bits(Buffer.from([0x80]))),
        extension('2.5.29.37', false, seq(oid('1.3.6.1.5.5.7.3.1'))),
        extension('2.5.29.17', false, seq(...(options.dnsNames ?? []).map((dns) => tlv(0x82, Buffer.from(dns, 'ascii'))), ...(options.ips ?? []).map((ip) => tlv(0x87, ipBytes(ip))))),
      ];
  const tbs = seq(
    explicit(0, integer(Buffer.from([2]))),
    integer(randomBytes(16)),
    ECDSA_SHA256,
    options.issuer === undefined ? name(options.commonName) : name(options.issuer.x509.subject.replace(/^CN=/, '')),
    seq(utcTime(options.notBefore), utcTime(options.notAfter)),
    name(options.commonName),
    spki,
    explicit(3, seq(...extensions)),
  );
  const signer = options.issuer?.keyObject ?? privateKey;
  const der = seq(tbs, ECDSA_SHA256, bits(sign('sha256', tbs, signer)));
  const cert = `-----BEGIN CERTIFICATE-----\n${der.toString('base64').replace(/.{1,64}/g, '$&\n')}-----END CERTIFICATE-----\n`;
  return { cert, key: privateKey.export({ type: 'pkcs8', format: 'pem' }) as string, keyObject: privateKey, x509: new X509Certificate(cert) };
}
