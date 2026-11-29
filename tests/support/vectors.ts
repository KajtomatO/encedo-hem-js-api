// Login vector of REQ-AUTH-002 (from https://github.com/KajtomatO/encedo-hem-c-api,
// recomputed independently on 2026-10-02). Shared by the eJWT and login tests.
// supports: REQ-AUTH-002, REQ-AUTH-003
export const loginVector = {
  passphrase: 'correct horse battery staple',
  eid: 'd4ad81b06b1d493ab2b6f9b1a3e2c7f0',
  spk: 'AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=',
  jti: '0123456789abcdef',
  scope: 'keymgmt:gen',
  iat: 1700000000,
  exp: 1700003600,
  iss: 'CdLq53eX780FeZR4/hOee5rTtcl7ajJdYwVwcjL5cxY=',
  header: 'eyJlY2RoIjoieDI1NTE5IiwiYWxnIjoiSFMyNTYiLCJ0eXAiOiJKV1QifQ',
  claims:
    'eyJqdGkiOiIwMTIzNDU2Nzg5YWJjZGVmIiwiYXVkIjoiQVFFQkFRRUJBUUVCQVFFQkFRRUJBUUVCQVFFQkFRRUJBUUVCQVFFQkFRRT0iLCJleHAiOjE3MDAwMDM2MDAsImlhdCI6MTcwMDAwMDAwMCwiaXNzIjoiQ2RMcTUzZVg3ODBGZVpSNC9oT2VlNXJUdGNsN2FqSmRZd1Z3Y2pMNWN4WT0iLCJzY29wZSI6ImtleW1nbXQ6Z2VuIn0',
  tag: 'oPm7pWzqB9VImg5OpTllCqbQAO-xkdgoRfdzyLj09qE',
} as const;

// Passphrase-change vector (REQ-SYS-013). The master-role proof was computed on
// 2026-11-03 with Web Crypto alone, following Encedo Manager's steps (PBKDF2
// salted with eid → X25519 key pair; key = X25519(new private key, spk);
// userkey_hmac = HMAC-SHA256 keyed with it over the decoded nonce) — the 1.2.2
// form, kept by firmware 1.3.1 for a master token. The user-role proof (key =
// X25519(new, spk) || X25519(current, spk), 64 bytes, OAS 2247-2255, 10619-10627;
// current = the login vector's passphrase) was computed on 2026-11-29 with
// node:crypto alone (pbkdf2Sync, diffieHellman, createHmac), not the library.
// spk is the login vector's.
// supports: REQ-SYS-013
export const passphraseChangeVector = {
  passphrase: 'new horse battery staple',
  eid: 'd4ad81b06b1d493ab2b6f9b1a3e2c7f0',
  spk: 'AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=',
  nonce: 'AgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgI=',
  userkey: 'P4bS1R7wLTTpsAcPEso7q+9KmoI21p0BganVBHQ05kQ=',
  /** Master role: keyed with X25519(new, spk), 32 bytes. */
  userkeyHmacMaster: 'QvsVXp4y9N6Axp+FFN2rwf15gZFMS/zBTeT2tZW9mkA=',
  /** User role: keyed with X25519(new, spk) || X25519(current, spk), 64 bytes. */
  userkeyHmacUser: '5prgLyTOwVL/B/cb/2LeFf2Ebt5d+3Vu6ukbCiMLTCw=',
} as const;
