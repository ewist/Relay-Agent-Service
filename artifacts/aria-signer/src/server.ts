import { timingSafeEqual } from "node:crypto";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { audit } from "./audit";
import { config } from "./config";
import { SignerError, type AriaSigner } from "./signer";

const MAX_BODY = 200 * 1024;

function authorized(req: IncomingMessage): boolean {
  const header = req.headers.authorization ?? "";
  const expected = Buffer.from(`Bearer ${config.token}`);
  const given = Buffer.from(header);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

async function readJson(
  req: IncomingMessage,
): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY) throw new SignerError(413, "Body too large");
    chunks.push(chunk as Buffer);
  }
  if (size === 0) return {};
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString());
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed))
      throw new Error();
    return parsed as Record<string, unknown>;
  } catch {
    throw new SignerError(400, "Body must be a JSON object");
  }
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

export function createSignerServer(signer: AriaSigner) {
  return createServer(async (req, res) => {
    const route = `${req.method} ${(req.url ?? "").split("?")[0]}`;
    let status = 200;
    let actType: unknown;
    try {
      if (route === "GET /health") return send(res, 200, { ok: true });
      if (!authorized(req)) throw new SignerError(401, "Unauthorized");

      const body = req.method === "POST" ? await readJson(req) : {};
      actType = body["type"];
      let result: unknown;
      switch (route) {
        case "GET /identity":
          result = await signer.identity();
          break;
        case "POST /acts":
          result = await signer.act(body);
          break;
        case "POST /manifest/publish": {
          const effectiveAt = body["effectiveAt"];
          if (effectiveAt !== undefined && typeof effectiveAt !== "string") {
            throw new SignerError(400, "effectiveAt must be an ISO timestamp");
          }
          result = await signer.publishManifest(effectiveAt);
          break;
        }
        case "POST /rotate":
          result = await signer.rotate();
          break;
        case "GET /handoff/offer":
          result = signer.handoffOffer();
          break;
        case "POST /handoff":
          result = await signer.handoff(body);
          break;
        case "POST /messages": {
          const { to, body: text } = body;
          if (typeof to !== "string" || typeof text !== "string") {
            throw new SignerError(400, "to and body are required strings");
          }
          result = await signer.send(to, text);
          break;
        }
        case "GET /messages":
          result = { messages: await signer.receive() };
          break;
        default:
          throw new SignerError(404, "Not found");
      }
      send(res, 200, result);
    } catch (err) {
      status = err instanceof SignerError ? err.status : 500;
      const message =
        err instanceof SignerError ? err.message : "Internal error";
      if (status === 500) console.error(err);
      send(res, status, { error: message });
    } finally {
      if (route !== "GET /health") {
        audit(config.dataDir, {
          route,
          status,
          ...(typeof actType === "string" ? { actType } : {}),
        });
      }
    }
  });
}
