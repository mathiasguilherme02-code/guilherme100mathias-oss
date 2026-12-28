import crypto from "crypto";
import dns from "dns/promises";
import net from "net";

export const safeEqualStrings = (a: string, b: string): boolean => {
  const digestA = crypto.createHash("sha256").update(String(a || "")).digest();
  const digestB = crypto.createHash("sha256").update(String(b || "")).digest();
  return crypto.timingSafeEqual(digestA, digestB);
};

export const extractBearerToken = (req: any): string => {
  const authHeader = req.headers?.authorization || req.headers?.Authorization;
  if (typeof authHeader !== "string") return "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : "";
};

export const escapeHtml = (value: unknown): string => {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
};

export const isPrivateOrLocalIPv4 = (ip: string): boolean => {
  const parts = ip.split(".").map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a >= 224) return true; // multicast / reserved
  return false;
};

export const isDisallowedIpAddress = (ipRaw: string): boolean => {
  const ip = String(ipRaw || "").trim().toLowerCase();
  if (!ip) return true;
  if (net.isIPv4(ip)) {
    return isPrivateOrLocalIPv4(ip);
  }
  if (net.isIPv6(ip)) {
    const cleanIp = ip.split("%")[0];
    if (cleanIp === "::" || cleanIp === "::1") return true;
    if (cleanIp.startsWith("::ffff:")) {
      const mappedV4 = cleanIp.slice(7);
      if (net.isIPv4(mappedV4)) return isPrivateOrLocalIPv4(mappedV4);
    }
    if (/^(fc|fd)[0-9a-f]{2}:/i.test(cleanIp)) return true; // ULA fc00::/7
    if (/^fe[89ab][0-9a-f]:/i.test(cleanIp)) return true; // Link-local fe80::/10
    if (/^ff[0-9a-f]{2}:/i.test(cleanIp)) return true; // Multicast ff00::/8
    return false;
  }
  return true;
};

export const validateExternalWebhookUrl = async (
  rawUrl: string,
): Promise<{ ok: boolean; parsedUrl?: URL; error?: string }> => {
  if (!rawUrl || typeof rawUrl !== "string") {
    return { ok: false, error: "URL do Webhook/API inválida ou não configurada." };
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, error: "Formato de URL inválido para o Webhook." };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, error: "O Webhook deve utilizar protocolo HTTP ou HTTPS." };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: "A URL do Webhook não pode conter credenciais embutidas." };
  }
  const hostname = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (
    !hostname ||
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname === "metadata.google.internal"
  ) {
    return { ok: false, error: "Endereços locais ou internos não são permitidos como Webhook." };
  }
  if (net.isIP(hostname)) {
    if (isDisallowedIpAddress(hostname)) {
      return { ok: false, error: "Endereços IP privados, locais ou reservados não são permitidos." };
    }
    return { ok: true, parsedUrl: parsed };
  }
  try {
    const records = await dns.lookup(hostname, { all: true });
    if (!records || records.length === 0) {
      return { ok: false, error: "Não foi possível resolver o domínio do Webhook." };
    }
    if (records.some((r) => isDisallowedIpAddress(r.address))) {
      return { ok: false, error: "O domínio do Webhook resolve para um endereço interno não permitido." };
    }
  } catch {
    return { ok: false, error: "Domínio do Webhook inacessível ou inválido." };
  }
  return { ok: true, parsedUrl: parsed };
};

export function sanitizeForFirestore(obj: any): any {
  if (obj === undefined) return null;
  if (typeof obj !== "object" || obj === null) return obj;
  if (Array.isArray(obj)) return obj.map(sanitizeForFirestore);
  const result: any = {};
  for (const key of Object.keys(obj)) {
    if (obj[key] !== undefined) {
      result[key] = sanitizeForFirestore(obj[key]);
    }
  }
  return result;
}
