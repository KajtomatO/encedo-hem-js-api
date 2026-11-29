// The test-only RFC 9180 reference (tests/support/hpke-ref.ts) is proven on the
// published vector before the live tests trust it: RFC 9180 Appendix A.1,
// DHKEM(X25519, HKDF-SHA256), HKDF-SHA256, AES-128-GCM, Base mode, the
// encryption at sequence number 0 (A.1.1).
import { describe, expect, it } from 'vitest';
import { exportX25519, importX25519Private, openX25519, sealX25519 } from '../support/hpke-ref.js';

const hex = (s: string): Uint8Array => Uint8Array.from(s.match(/../g) ?? [], (b) => Number.parseInt(b, 16));

// RFC 9180 A.1 (Base) and A.1.1 sequence number 0; A.1.2 the exported values.
const A1 = {
  info: hex('4f6465206f6e2061204772656369616e2055726e'),
  pkEm: hex('37fda3567bdbd628e88668c3c8d7e97d1d1253b6d4ea6d44c150f741f1bf4431'),
  skEm: hex('52c4a758a802cd8b936eceea314432798d5baf2d7e9235dc084ab1b9cfa2f736'),
  pkRm: hex('3948cfe0ad1ddb695d780e59077195da6c56506b027329794ab02bca80815c4d'),
  skRm: hex('4612c550263fc8ad58375df3f557aac531d26850903e55a9f23f21d8534e8ac8'),
  enc: hex('37fda3567bdbd628e88668c3c8d7e97d1d1253b6d4ea6d44c150f741f1bf4431'),
  sharedSecret: hex('fe0e18c9f024ce43799ae393c7e8fe8fce9d218875e8227b0187c04e7d2ea1fc'),
  pt: hex('4265617574792069732074727574682c20747275746820626561757479'),
  aad: hex('436f756e742d30'),
  ct: hex('f938558b5d72f1a23810b4be2ab4f84331acc02fc97babc53a52ae8218a355a96d8770ac83d07bea87e13c512a'),
};

describe('RFC 9180 reference (test support)', () => {
  // verifies: REQ-OPS-023
  it('seals the A.1.1 sequence-0 message to the A.1 recipient exactly as the RFC', async () => {
    const ephemeral = { privateKey: await importX25519Private(A1.skEm, A1.pkEm), publicKey: A1.pkEm };
    const sealed = await sealX25519(A1.pkRm, A1.pt, { info: A1.info, aad: A1.aad }, ephemeral);
    expect(sealed.enc).toEqual(A1.enc);
    expect(sealed.sharedSecret).toEqual(A1.sharedSecret);
    expect(sealed.ct).toEqual(A1.ct);
  });

  // verifies: REQ-OPS-024
  it('opens the A.1.1 ciphertext with the A.1 recipient key and refuses a changed one', async () => {
    const skR = await importX25519Private(A1.skRm, A1.pkRm);
    expect(await openX25519(skR, A1.pkRm, A1.enc, A1.ct, { info: A1.info, aad: A1.aad })).toEqual(A1.pt);
    const changed = Uint8Array.from(A1.ct);
    changed[0] = (changed[0] as number) ^ 1;
    await expect(openX25519(skR, A1.pkRm, A1.enc, changed, { info: A1.info, aad: A1.aad })).rejects.toThrow();
    await expect(openX25519(skR, A1.pkRm, A1.enc, A1.ct, { info: A1.info })).rejects.toThrow();
  });

  // verifies: REQ-OPS-023, REQ-OPS-024
  it('round-trips with a fresh key in every KDF and AES-GCM suite it knows', async () => {
    const skR = await importX25519Private(A1.skRm, A1.pkRm);
    for (const kdf of ['HKDF-SHA256', 'HKDF-SHA384', 'HKDF-SHA512'] as const) {
      for (const aead of ['AES128-GCM', 'AES256-GCM'] as const) {
        const { enc, ct } = await sealX25519(A1.pkRm, A1.pt, { kdf, aead });
        expect(ct).toHaveLength(A1.pt.length + 16);
        expect(await openX25519(skR, A1.pkRm, enc, ct, { kdf, aead })).toEqual(A1.pt);
      }
    }
  });

  // verifies: REQ-SYS-037
  it('exports the A.1.2 values from the A.1 context (the HPKE proof of possession of the attestation token)', async () => {
    const ephemeral = { privateKey: await importX25519Private(A1.skEm, A1.pkEm), publicKey: A1.pkEm };
    const vectors: [string, string][] = [
      ['', '3853fe2b4035195a573ffc53856e77058e15d9ea064de3e59f4961d0095250ee'],
      ['00', '2e8f0b54673c7029649d4eb9d5e33bf1872cf76d623ff164ac185da9e88c21a5'],
      ['54657374436f6e74657874', 'e9e43065102c3836401bed8c3c3c75ae46be1639869391d62c61f1ec7af54931'],
    ];
    for (const [context, exported] of vectors) {
      const result = await exportX25519(A1.pkRm, A1.info, hex(context), 32, { aeadId: 1, ephemeral });
      expect(result.enc).toEqual(A1.enc);
      expect(result.exported, context).toEqual(hex(exported));
    }
  });
});
