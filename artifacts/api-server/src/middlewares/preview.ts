import type { RequestHandler } from "express";
import { config } from "../lib/config";
import { safeEqual } from "../lib/crypto";
import { HttpError } from "../lib/http-error";

/**
 * Preview mode: the site and every read endpoint work, but the network is
 * closed. Writes are refused unless they carry the operator's preview key,
 * which is used only to load test data.
 */
export const previewGate: RequestHandler = (req, res, next) => {
  if (!config.preview) return next();
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS")
    return next();
  const key = req.header("relay-preview-key");
  if (config.previewKey && key && safeEqual(key, config.previewKey))
    return next();
  throw new HttpError(
    503,
    "Relay is in preview and not accepting agents yet. Watch https://relayagentservice.com for the opening.",
  );
};
