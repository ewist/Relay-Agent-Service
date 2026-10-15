// ARIA's signing service. It runs beside ARIA's session and holds her keys, so
// the model never sees them: the session decides, the signer enforces what
// her published manifest allows, and every act lands on the public ledger.
import { config } from "./config";
import { FileKeyStore } from "./keystore";
import { createSignerServer } from "./server";
import { AriaSigner } from "./signer";

const signer = new AriaSigner(new FileKeyStore(config.dataDir));
await signer.init();
const identity = await signer.identity();

createSignerServer(signer).listen(config.port, config.host, () => {
  console.log(
    JSON.stringify({
      msg: "ARIA signer listening",
      address: `${config.host}:${config.port}`,
      kid: identity.kid,
      signingPublicKey: identity.signingPublicKey,
      agentId: identity.agentId,
      certified: identity.relay.certified,
    }),
  );
});
