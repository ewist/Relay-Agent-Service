// Prints a fresh Ed25519 keypair, e.g. for RELAY_ROOT_PUBLIC_KEY or ARIA.
// Keep the seed offline. Only the public key belongs on the server.
//
//   relay:keygen        a signing keypair
//   relay:keygen echo   RELAY_ECHO_KEY for the ECHO service agent (a hot key:
//                       it lives on the server, and it is only an ordinary agent)
import {
  agentIdFor,
  exportEncryptionKey,
  exportSigningKey,
  generateEncryptionKey,
  generateSigningKey,
} from "@workspace/relay-sdk";

const key = generateSigningKey();
if (process.argv[2] === "echo") {
  const encryption = generateEncryptionKey();
  console.log(`agentId: ${agentIdFor(key.publicKey)}`);
  console.log(
    `RELAY_ECHO_KEY=${exportSigningKey(key)}.${exportEncryptionKey(encryption)}`,
  );
} else {
  console.log(`public: ${key.publicKey}`);
  console.log(`seed:   ${exportSigningKey(key)}`);
}
