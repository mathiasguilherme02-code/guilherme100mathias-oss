type RateBucket = { count: number; resetAt: number };

const rateLimitStores = new Map<string, Map<string, RateBucket>>();

let cleanupScheduled = false;

function ensureCleanupTimer() {
  if (cleanupScheduled) return;
  cleanupScheduled = true;
  setInterval(() => {
    const now = Date.now();
    for (const store of rateLimitStores.values()) {
      for (const [key, bucket] of store.entries()) {
        if (bucket.resetAt <= now) store.delete(key);
      }
    }
  }, 5 * 60 * 1000).unref();
}

export const getClientIpKey = (req: any): string => {
  const xff = req.headers?.["x-forwarded-for"];
  if (typeof xff === "string" && xff.trim()) {
    return xff.split(",")[0].trim().slice(0, 80);
  }
  return String(req.ip || req.socket?.remoteAddress || "unknown").slice(0, 80);
};

export const createRateLimiter = (opts: {
  keyPrefix: string;
  windowMs: number;
  maxRequests: number;
  message: string;
  skip?: (req: any) => boolean;
}) => {
  ensureCleanupTimer();
  const store = new Map<string, RateBucket>();
  rateLimitStores.set(opts.keyPrefix, store);

  return (req: any, res: any, next: any) => {
    if (opts.skip && opts.skip(req)) return next();
    const now = Date.now();
    const ip = getClientIpKey(req);
    const existing = store.get(ip);
    if (!existing || existing.resetAt <= now) {
      store.set(ip, { count: 1, resetAt: now + opts.windowMs });
      return next();
    }
    existing.count += 1;
    if (existing.count > opts.maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader("Retry-After", String(retryAfterSec));
      return res.status(429).json({
        error: opts.message,
        code: "RATE_LIMIT_EXCEEDED",
        retryAfterSec,
      });
    }
    return next();
  };
};
