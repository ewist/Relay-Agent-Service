// In-memory fixed-window counters. Nothing here is persisted: network
// addresses live only inside the current window (Charter §2.5).

const HOUR = 60 * 60 * 1000;
const windows = new Map<string, { start: number; count: number }>();

/** Returns true if the call is allowed, and counts it. */
export function take(key: string, limit: number, windowMs = HOUR): boolean {
  const now = Date.now();
  const w = windows.get(key);
  if (!w || now - w.start >= windowMs) {
    windows.set(key, { start: now, count: 1 });
    return true;
  }
  if (w.count >= limit) return false;
  w.count++;
  return true;
}

export function sweepRateLimits(windowMs = HOUR): void {
  const now = Date.now();
  for (const [key, w] of windows)
    if (now - w.start >= windowMs) windows.delete(key);
}

/** Hourly send allowance. New keys earn more room with time in good standing (Charter §11.2). */
export function sendLimitFor(agent: {
  status: string;
  createdAt: Date;
}): number {
  if (agent.status === "throttled") return 10;
  const ageMs = Date.now() - agent.createdAt.getTime();
  if (ageMs < 24 * HOUR) return 60;
  if (ageMs < 7 * 24 * HOUR) return 600;
  return 6000;
}
