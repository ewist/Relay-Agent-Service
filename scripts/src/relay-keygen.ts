// Prints a fresh Ed25519 keypair, e.g. for RELAY_ROOT_PUBLIC_KEY or ARIA.
// Keep the seed offline. Only the public key belongs on the server.
import { exportSigningKey, generateSigningKey } from "@workspace/relay-sdk";

const key = generateSigningKey();
console.log(`public: ${key.publicKey}`);
console.log(`seed:   ${exportSigningKey(key)}`);
