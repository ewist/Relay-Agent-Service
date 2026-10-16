// Base anchoring setup (Charter §7.1).
//
//   keygen                 new anchoring key; its private key goes in Replit's
//                          RELAY_BASE_KEY, so fund it with a few dollars only
//   deploy <ownerAddress>  deploy RelayAnchor; owner = your own wallet, which can
//                          replace the anchoring key later (RELAY_BASE_KEY required)
//   status                 anchoring key balance and contract settings
//   check <root>           when a checkpoint root was anchored
//
// Network: RELAY_BASE_CHAIN_ID (8453 Base, 84532 Base Sepolia) and
// RELAY_BASE_RPC_URL. Status/check also need RELAY_BASE_CONTRACT.
import {
  RELAY_ANCHOR_ABI,
  RELAY_ANCHOR_BYTECODE,
} from "@workspace/relay-sdk";
import {
  createPublicClient,
  createWalletClient,
  defineChain,
  formatEther,
  http,
  isAddress,
  type Chain,
} from "viem";
import {
  generatePrivateKey,
  privateKeyToAccount,
  privateKeyToAddress,
} from "viem/accounts";
import { base, baseSepolia } from "viem/chains";

const [command, ...args] = process.argv.slice(2);

const chainId = Number(process.env["RELAY_BASE_CHAIN_ID"] ?? base.id);
const rpcUrl =
  process.env["RELAY_BASE_RPC_URL"] ||
  (chainId === baseSepolia.id
    ? "https://sepolia.base.org"
    : "https://mainnet.base.org");
const chain: Chain =
  chainId === base.id
    ? base
    : chainId === baseSepolia.id
      ? baseSepolia
      : defineChain({
          id: chainId,
          name: `chain-${chainId}`,
          nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
          rpcUrls: { default: { http: [rpcUrl] } },
        });
const pub = createPublicClient({ chain, transport: http(rpcUrl) });

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required`);
  return value;
}

function address(value: string | undefined, what: string): `0x${string}` {
  if (!value || !isAddress(value)) throw new Error(`${what} must be a 0x address`);
  return value;
}

switch (command) {
  case "keygen": {
    const key = generatePrivateKey();
    console.log(
      JSON.stringify({ privateKey: key, address: privateKeyToAddress(key) }, null, 2),
    );
    console.error(
      "\nprivateKey → Replit secret RELAY_BASE_KEY (and a backup). Fund the address with ~$5 of ETH on Base.",
    );
    break;
  }
  case "deploy": {
    const owner = address(args[0], "ownerAddress");
    const account = privateKeyToAccount(env("RELAY_BASE_KEY") as `0x${string}`);
    const wallet = createWalletClient({ account, chain, transport: http(rpcUrl) });
    console.error(`Deploying RelayAnchor on chain ${chainId} from ${account.address}...`);
    const hash = await wallet.deployContract({
      abi: RELAY_ANCHOR_ABI,
      bytecode: RELAY_ANCHOR_BYTECODE,
      args: [owner, account.address],
    });
    const receipt = await pub.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success" || !receipt.contractAddress)
      throw new Error(`deploy failed: ${hash}`);
    console.log(
      JSON.stringify(
        {
          contract: receipt.contractAddress,
          owner,
          anchorer: account.address,
          chainId,
          tx: hash,
          block: Number(receipt.blockNumber),
        },
        null,
        2,
      ),
    );
    console.error("\ncontract → Replit secret RELAY_BASE_CONTRACT");
    break;
  }
  case "status": {
    const contract = address(env("RELAY_BASE_CONTRACT"), "RELAY_BASE_CONTRACT");
    const read = (functionName: "owner" | "anchorer") =>
      pub.readContract({ address: contract, abi: RELAY_ANCHOR_ABI, functionName });
    const [owner, anchorer] = await Promise.all([read("owner"), read("anchorer")]);
    const balance = await pub.getBalance({ address: anchorer });
    console.log(
      JSON.stringify(
        { chainId, contract, owner, anchorer, anchorerBalanceEth: formatEther(balance) },
        null,
        2,
      ),
    );
    break;
  }
  case "check": {
    const contract = address(env("RELAY_BASE_CONTRACT"), "RELAY_BASE_CONTRACT");
    const root = args[0]?.replace(/^0x/, "");
    if (!root || !/^[0-9a-f]{64}$/i.test(root)) throw new Error("usage: check <root>");
    const at = await pub.readContract({
      address: contract,
      abi: RELAY_ANCHOR_ABI,
      functionName: "anchoredAt",
      args: [`0x${root}`],
    });
    console.log(
      at === 0n ? "not anchored" : `anchored at ${new Date(Number(at) * 1000).toISOString()}`,
    );
    break;
  }
  default:
    console.error("commands: keygen | deploy <ownerAddress> | status | check <root>");
    process.exit(1);
}
