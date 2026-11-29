// Disposable: the TLS configuration writes on the run's own initialised module —
// a certificate-only TLS import of the certificate the module serves, TLS
// recovery through the Encedo provisioning cloud, and the provisioning-certificate
// write that an initialised device refuses. On the local virtual HEM the TLS is
// terminated by the playground's proxy and the module refuses a TLS import, so the
// import and the recovery cannot be shown there and skip (docs/FW-1.3.1-DIFFERENCES.md
// D-25, D-27); the refusal of the provisioning write is the reference's 409 (D-26).
// Findings go to the run log (prefix `[tls]`).
import { connect } from 'node:tls';
import { expect, it } from 'vitest';
import { HemDeviceStateError } from '../../src/index.js';
import { describeDisposable, deviceClient, requireDevice } from '../support/disposable-env.js';
import { skipOnSimulator } from '../support/simulator.js';

function log(label: string, value: unknown): void {
  process.stderr.write(`[tls] ${label}: ${JSON.stringify(value)}\n`);
}

/** The DER of the certificate the device serves (read only; verification is the transport's job elsewhere). */
function servedCertificate(url: URL): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const port = url.port === '' ? 443 : Number(url.port);
    const socket = connect({ host: url.hostname, port, servername: url.hostname, rejectUnauthorized: false }, () => {
      const raw = socket.getPeerCertificate().raw;
      socket.end();
      resolve(Uint8Array.from(raw));
    });
    socket.on('error', reject);
  });
}

describeDisposable('TLS import, TLS recovery and the provisioning write on the run’s own initialised module', () => {
  const env = requireDevice();

  // verifies: REQ-SYS-014
  it('imports the certificate the device serves, certificate only: identical material counts as imported and needs a reboot', async (context) => {
    await skipOnSimulator(context, 'D-25', 'the proxy serves its own certificate and the module refuses every TLS import of an initialised module');
    const crt = await servedCertificate(new URL(env.url));
    const result = await deviceClient().system.importTls({ crt });
    log('certificate-only import', { crtBytes: crt.length, ...result });
    expect(result).toEqual({ rebootRequired: true });
  });

  // verifies: REQ-SYS-032
  it('recovers the TLS material through the provisioning cloud with the raw r || s genuine token', async (context) => {
    await skipOnSimulator(context, 'D-27', 'the proxy terminates TLS, the module refuses a TLS import, and the cloud would be asked for a bundle for a test key');
    const result = await deviceClient().system.recoverTls();
    log('recovery', result);
    expect(result.rebootRequired).toBe(true);
  });

  // verifies: REQ-SYS-019
  it('refuses the provisioning-certificate write on the initialised module with HemDeviceStateError (409)', async () => {
    const client = deviceClient();
    const { genuine, crt } = await client.system.attestation();
    const outcome = await deviceClient({ passphrase: undefined }).system.writeAttestationCertificate({ genuine, crt: crt ?? new Uint8Array([0x30, 0]) }).catch((e: unknown) => e);
    log('provisioning-certificate write, initialised', outcome instanceof Error ? { name: outcome.name, status: (outcome as { status?: number }).status } : outcome);
    expect(outcome).toBeInstanceOf(HemDeviceStateError);
    expect((outcome as HemDeviceStateError).status).toBe(409);
  });
});
