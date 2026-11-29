// An authorization request captured from the virtual HEM on 2026-11-29 (run of
// STEP-M4A-200, policy leg none) by tests/disposable/40-ext-authenticator.test.ts:
// POST /api/auth/ext/request for the set ["keymgmt:list","keymgmt:gen"] with a ctx
// and a note, on a module paired with the simulated authenticator. The private
// keys are test keys (the app key of the pairing and the relay key of the
// request) of a disposable module that was torn down after the run; with them
// the request is verified and decrypted offline
// (tests/unit/sim-authenticator-fixture.test.ts).
// supports: REQ-TEST-013
export const AUTHREQ_FIXTURE = {
  "source": "hem-playground f475f49f0d85c915977a7e0544720f994b75ea17, POST /api/auth/ext/request",
  "eid": "ssb6zBypWRaBzrKkENXWbeTdNRhcOx4fo0XOgMFwGzc=",
  "pid": "J74iA2aGN/XVbGAEHBc7wTxvvg1v5M+zOxAfSuJD2/0=",
  "appPrivateKey": "yAvk7Pxh9/lN2+pOEVb28lYlqw4toN4aDGvtiRzP3U0=",
  "relayPrivateKey": "WKGjpJBa+GFcCsuSFOoe/FKO4n9zeQgvzL+d3ZloTUg=",
  "epk": "JD97HYHeePY377FmxDaDIUxE1QB9xc93bt0zW3eJ3gM=",
  "authreq": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCIsImVjZGgiOiJ4MjU1MTkifQ.eyJpc3MiOiJzc2I2ekJ5cFdSYUJ6cktrRU5YV2JlVGROUmhjT3g0Zm8wWE9nTUZ3R3pjPSIsImF1ZCI6IkpEOTdIWUhlZVBZMzc3Rm14RGFESVV4RTFRQjl4YzkzYnQwelczZUozZ009IiwiaWF0IjoxNzk1OTY4MzM3LCJleHAiOjE3OTU5NzE5MzcsImp0aSI6ImF3eE5VWGJDTWEvR2QybnpLZUdzakZySk9rSWRISW9kbUViUUJTejhrRzQ9Iiwic2NvcGUiOnsiSjc0aUEyYUdOL1hWYkdBRUhCYzd3VHh2dmcxdjVNK3pPeEFmU3VKRDIvMD0iOiJBTmRhQ1BuMFl3Y2ZFYW1JUU1ESlpSc1IzMmZNb0pnMG1ZSEFpWEIvVXNzWFE0bStuUXFwVUJRUXI2YUFXZzBhNURTaFh3QUJ5RWhlNS9HS21MRVJ0TVE9PSJ9LCJjdHgiOiJFSEVNVEVTVCBmaXh0dXJlIGN0eCIsIm5vdGUiOiJFSEVNVEVTVCBmaXh0dXJlIG5vdGUifQ.uhyUM1ojAR_NCj2pTjMS8Uf22NdA1cADmpRayiwA4XU",
  "scope": "keymgmt:list keymgmt:gen",
  "ctx": "EHEMTEST fixture ctx",
  "note": "EHEMTEST fixture note"
} as const;
