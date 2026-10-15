import { createHash } from "node:crypto";

// Merkle tree over ledger entry hashes, with domain separation:
//   leaf = sha256(0x00 || entryHash)
//   node = sha256(0x01 || left || right)
// An odd node at the end of a level is promoted unchanged.

export interface ProofStep {
  side: "left" | "right";
  hash: string;
}

const hash = (prefix: number, ...parts: Buffer[]) =>
  createHash("sha256")
    .update(Buffer.from([prefix]))
    .update(Buffer.concat(parts))
    .digest();

const leafOf = (entryHash: string) => hash(0x00, Buffer.from(entryHash, "hex"));

function levels(entryHashes: string[]): Buffer[][] {
  if (entryHashes.length === 0)
    throw new Error("Cannot build a Merkle tree with no leaves");
  const out: Buffer[][] = [entryHashes.map(leafOf)];
  while (out[out.length - 1]!.length > 1) {
    const level = out[out.length - 1]!;
    const next: Buffer[] = [];
    for (let i = 0; i < level.length; i += 2) {
      const right = level[i + 1];
      next.push(right ? hash(0x01, level[i]!, right) : level[i]!);
    }
    out.push(next);
  }
  return out;
}

export function merkleRoot(entryHashes: string[]): string {
  const all = levels(entryHashes);
  return all[all.length - 1]![0]!.toString("hex");
}

export function merkleProof(entryHashes: string[], index: number): ProofStep[] {
  const all = levels(entryHashes);
  const proof: ProofStep[] = [];
  for (const level of all.slice(0, -1)) {
    const sibling = index % 2 === 0 ? level[index + 1] : level[index - 1];
    if (sibling) {
      proof.push({
        side: index % 2 === 0 ? "right" : "left",
        hash: sibling.toString("hex"),
      });
    }
    index = Math.floor(index / 2);
  }
  return proof;
}

export function verifyMerkleProof(
  entryHash: string,
  proof: ProofStep[],
  root: string,
): boolean {
  let acc = leafOf(entryHash);
  for (const step of proof) {
    const sibling = Buffer.from(step.hash, "hex");
    acc =
      step.side === "right"
        ? hash(0x01, acc, sibling)
        : hash(0x01, sibling, acc);
  }
  return acc.toString("hex") === root;
}
