import express from "express";
import compression from "compression";
import path from "path";
import admin from "firebase-admin";
import { ZipArchive } from "archiver";
import fs, { readFileSync, existsSync } from "fs";
import crypto from "crypto";
import dns from "dns/promises";
import net from "net";
import dotenv from 'dotenv';
import * as webpush from "web-push";
import { isCloudSqlConfigured } from './src/db/index.ts';
import { createCloudSqlDbAdapter, makePgIncrement } from './src/db/pgStoreAdapter.ts';
import { requireAuth, AuthRequest } from './src/middleware/auth.ts';
import {
  DEFAULT_WHATSAPP_TEMPLATES,
  DEFAULT_AUTO_SCHEDULE_CONFIG,
  normalizeAutoScheduleConfig,
  normalizeWhatsAppDigitsShared,
  evaluateAutoScheduleNotifications,
  getBrazilTodayISO,
  getBrazilTimeHHMM,
  ScheduledWhatsAppNotification,
  WebhookProviderType,
} from './src/utils/whatsappReminders';
import {
  evaluateFreeze7DaysAdminAlerts,
  formatISOToBR,
} from './src/utils/installmentMath';
import {
  DEFAULT_FERIADOS_CONFIG,
  normalizeFeriadosConfig,
} from './src/utils/holidays';
import {
  DEFAULT_PUSH_CONFIG,
  normalizePushConfig,
  PushNotificationConfig,
  PushAlertTypeKey,
  getEffectiveAlertPreferredTime,
  getBrazilDayOfWeek,
  isWithinPushPreferredSchedule,
  DEFAULT_NEW_CLIENT_ALERT_CONFIG,
  normalizeNewClientAlertConfig,
  DEFAULT_QUIET_HOURS_CONFIG,
  normalizeQuietHoursConfig,
  isTimeInQuietWindow,
} from './src/utils/pushNotifications';
import {
  DEFAULT_DATA_UPDATE_TEMPLATE,
  evaluateClientsDueForDataUpdate,
} from './src/utils/clientDataUpdateReminders';
import {
  DEFAULT_BUSINESS_HOURS_CONFIG,
  normalizeBusinessHoursConfig,
  isWithinBusinessHours,
  shouldBlockByBusinessHours,
} from './src/utils/businessHours';
import {
  DEFAULT_PROMISE_REMINDER_TEMPLATE,
  normalizePaymentPromiseReminders,
} from './src/utils/paymentPromiseReminders';
import {
  normalizeAdminPersonalReminders,
} from './src/utils/adminPersonalReminders';

dotenv.config();


// Load Firebase service account from local file or environment variable (never hardcoded)
const parseServiceAccountInput = (raw: unknown): any => {
  if (!raw) return null;
  if (typeof raw === 'object') return raw;
  let str = String(raw).trim();
  if (!str) return null;
  if ((str.startsWith('"') && str.endsWith('"')) || (str.startsWith("'") && str.endsWith("'"))) {
    try {
      const unwrapped = JSON.parse(str);
      if (typeof unwrapped === 'object' && unwrapped !== null) return unwrapped;
      if (typeof unwrapped === 'string') str = unwrapped.trim();
    } catch {
      str = str.slice(1, -1).trim();
    }
  }
  if (!str.startsWith('{')) {
    try {
      const decoded = Buffer.from(str, 'base64').toString('utf8').trim();
      if (decoded.startsWith('{')) str = decoded;
    } catch {}
  }
  const parsed = JSON.parse(str);
  if (parsed && typeof parsed.private_key === 'string') {
    parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
  }
  return parsed;
};

const serviceAccountPath = path.join(process.cwd(), 'serviceAccountKey.json');
let serviceAccount: any = null;

try {
  if (existsSync(serviceAccountPath)) {
    serviceAccount = parseServiceAccountInput(readFileSync(serviceAccountPath, 'utf8'));
  } else if (process.env.FIREBASE_SERVICE_ACCOUNT_KEY || process.env.FIREBASE_SERVICE_ACCOUNT) {
    const rawEnvSa = process.env.FIREBASE_SERVICE_ACCOUNT_KEY || process.env.FIREBASE_SERVICE_ACCOUNT;
    serviceAccount = parseServiceAccountInput(rawEnvSa);
  } else {
    console.warn("Firebase service account not configured; using local JSON fallback store.");
  }
} catch (e) {
  console.error("Failed to parse Firebase service account credentials; using local JSON fallback store:", e);
  serviceAccount = null;
}

let db: any;
let storage: any;

const dataFilePath = path.join(process.cwd(), 'data.json');
const loadData = () => {
  if (fs.existsSync(dataFilePath)) {
    return JSON.parse(fs.readFileSync(dataFilePath, 'utf8'));
  }
  return {
    mockProdutos: [
      { id: "mock1", nome: "Empréstimo Pessoal", descricao: "Crédito rápido e fácil com taxas competitivas para suas necessidades do dia a dia.", preco: "1000", precoOferta: "950", imagemUrl: "" },
      { id: "mock2", nome: "Empréstimo Consignado", descricao: "A melhor taxa do mercado, com desconto direto na folha de pagamento.", preco: "5000", precoOferta: "4500", imagemUrl: "" },
      { id: "mock3", nome: "Antecipação FGTS", descricao: "Antecipe suas parcelas do saque-aniversário do FGTS de forma rápida e segura.", preco: "2000", imagemUrl: "" },
      { id: "mock4", nome: "Crédito com Garantia de Veículo", descricao: "Use seu carro ou moto como garantia para conseguir taxas menores e valores maiores.", preco: "10000", imagemUrl: "" },
      { id: "mock5", nome: "Crédito com Garantia de Imóvel", descricao: "Use seu imóvel como garantia e consiga as melhores condições do mercado.", preco: "50000", precoOferta: "48000", imagemUrl: "" },
      { id: "mock6", nome: "Financiamento de Veículos", descricao: "Financiamento rápido para você comprar seu carro novo ou seminovo.", preco: "30000", imagemUrl: "" },
      { id: "mock7", nome: "Refinanciamento de Veículo", descricao: "Refinancie seu veículo e consiga dinheiro rápido com as melhores taxas.", preco: "15000", imagemUrl: "" },
      { id: "mock8", nome: "Cartão de Crédito Consignado", descricao: "Cartão de crédito sem anuidade com desconto direto na folha.", preco: "0", imagemUrl: "" },
      { id: "mock9", nome: "Consórcio de Automóveis", descricao: "Planeje a compra do seu carro sem pagar juros através de consórcios parceiros.", preco: "40000", imagemUrl: "" },
      { id: "mock10", nome: "Consórcio de Imóveis", descricao: "A forma mais econômica de planejar a compra da sua casa própria.", preco: "150000", imagemUrl: "" }
    ],
    mockClients: [],
    mockSettings: null,
    mockScheduleLogs: [],
    mockPushSubscriptions: [],
    mockPushSentKeys: [],
    mockVapidKeys: null,
    mockChats: {}
  };
};

const saveData = (data: any) => {
  fs.writeFileSync(dataFilePath, JSON.stringify(data, null, 2));
};

let appData = loadData();
let mockProdutos = appData.mockProdutos || [];
let mockClients = appData.mockClients || [];
let mockSettings: any = appData.mockSettings || null;
let mockScheduleLogs: ScheduledWhatsAppNotification[] = Array.isArray(appData.mockScheduleLogs)
  ? appData.mockScheduleLogs
  : [];
let mockPushSubscriptions: any[] = Array.isArray(appData.mockPushSubscriptions)
  ? appData.mockPushSubscriptions
  : [];
let mockPushSentKeys: Array<{ id: string; dateISO: string; sentAt: string }> = Array.isArray(appData.mockPushSentKeys)
  ? appData.mockPushSentKeys
  : [];
let mockVapidKeys: { publicKey: string; privateKey: string; subject: string } | null =
  appData.mockVapidKeys || null;
let mockChats: Record<string, { summary: any; messages: any[] }> =
  appData.mockChats && typeof appData.mockChats === "object" && !Array.isArray(appData.mockChats)
    ? appData.mockChats
    : {};

const syncData = () => {
  saveData({
    mockProdutos,
    mockClients,
    mockSettings,
    mockScheduleLogs,
    mockPushSubscriptions,
    mockPushSentKeys,
    mockVapidKeys,
    mockChats,
  });
};


const firebaseProjectId =
  (process.env.FIREBASE_PROJECT_ID || "").trim() || "gmemprestimo-69965";
const firebaseStorageBucket =
  (process.env.FIREBASE_STORAGE_BUCKET || "").trim() || `${firebaseProjectId}.firebasestorage.app`;

const initFirebaseAdmin = async (): Promise<void> => {
  const probeStorageBucket = async (appInstance: admin.app.App) => {
    try {
      const candidateBucket = appInstance.storage().bucket();
      const [exists] = await Promise.race([
        candidateBucket.exists(),
        new Promise<[boolean]>((_, reject) =>
          setTimeout(() => reject(new Error("Storage probe timeout")), 2500),
        ),
      ]);
      if (exists) {
        storage = candidateBucket;
      } else {
        storage = null;
        console.info("Firebase Storage bucket not provisioned; using inline compressed attachments.");
      }
    } catch {
      storage = null;
    }
  };

  try {
    if (isCloudSqlConfigured()) {
      db = createCloudSqlDbAdapter();
      storage = null;
      console.log("Cloud SQL (PostgreSQL) adapter configured");
      await ensurePersistentSessionSecret();
      void db.runClientDbMaintenance?.().catch((err: any) => {
        console.warn("Background client DB maintenance skipped:", err?.message || err);
      });
      return;
    }

    if (serviceAccount && !admin.apps.length) {
      const appInstance = admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
        storageBucket: firebaseStorageBucket,
      });
      try {
        const candidateDb = appInstance.firestore();
        await Promise.race([
          candidateDb.collection("produtos").limit(1).get(),
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error("Firestore service account probe timeout")), 2500),
          ),
        ]);
        db = candidateDb;
        await probeStorageBucket(appInstance);
        await ensurePersistentSessionSecret();
        console.log("Firebase Admin initialized successfully");
        return;
      } catch (probeErr: any) {
        console.warn(
          "Firebase Admin service account probe failed (falling back safely):",
          probeErr?.message || probeErr,
        );
        await appInstance.delete().catch(() => {});
      }
    }

    if (!admin.apps.length) {
      const hasAdcHint = Boolean(
        process.env.GOOGLE_APPLICATION_CREDENTIALS ||
          process.env.K_SERVICE ||
          process.env.CLOUD_RUN_JOB ||
          process.env.GCE_METADATA_HOST,
      );
      if (hasAdcHint) {
        const adcApp = admin.initializeApp({
          credential: admin.credential.applicationDefault(),
          projectId: firebaseProjectId,
          storageBucket: firebaseStorageBucket,
        });
        try {
          const candidateDb = adcApp.firestore();
          await Promise.race([
            candidateDb.collection("produtos").limit(1).get(),
            new Promise((_, reject) =>
              setTimeout(() => reject(new Error("Firestore ADC probe timeout")), 1500),
            ),
          ]);
          db = candidateDb;
          await probeStorageBucket(adcApp);
          await ensurePersistentSessionSecret();
          console.log("Firebase Admin initialized via Application Default Credentials");
          return;
        } catch {
          await adcApp.delete().catch(() => {});
        }
      }
    }

    await ensurePersistentSessionSecret();
    console.info("Firebase Admin not initialized; running with local JSON storage.");
  } catch (e) {
    console.error("Firebase Admin initialization error:", e);
  }
};

// --- Firebase Client SDK Mock Wrappers ---
const collection = (db: any, ...pathSegments: string[]) => {
  if (!db) throw new Error("Database not initialized");
  return db.collection(pathSegments.join('/'));
};
const doc = (db: any, ...pathSegments: string[]) => {
  if (!db) throw new Error("Database not initialized");
  return db.doc(pathSegments.join('/'));
};
const setDoc = (ref: any, data: any, options?: any) => options?.merge ? ref.set(data, { merge: true }) : ref.set(data);
const getDoc = async (ref: any) => {
  const snap = await ref.get();
  return { exists: () => snap.exists, data: () => snap.data(), id: snap.id, ref: snap.ref };
};
const getDocs = (query: any) => query.get();
const updateDoc = (ref: any, data: any) => ref.update(data);
const deleteDoc = (ref: any) => ref.delete();
const query = (ref: any, ...constraints: any[]) => {
  let q = ref;
  for (const c of constraints) q = c(q);
  return q;
};
const where = (field: string, op: string, value: any) => (q: any) => q.where(field, op, value);
const orderBy = (field: string, dir: string = 'asc') => (q: any) => q.orderBy(field, dir);
const addDoc = async (ref: any, data: any) => {
  const docRef = await ref.add(data);
  return { id: docRef.id, ...docRef };
};
const increment = (n: number) =>
  db?.isCloudSql ? makePgIncrement(n) : admin.firestore.FieldValue.increment(n);
const writeBatch = (db: any) => {
  if (!db) throw new Error("Database not initialized");
  return db.batch();
};

const ref = (storage: any, path: string) => storage.file(path);
const uploadString = async (fileRef: any, dataString: string, format: string) => {
  const matches = dataString.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
  if (!matches || matches.length !== 3) throw new Error('Invalid input string');
  const buffer = Buffer.from(matches[2], 'base64');
  await fileRef.save(buffer, { metadata: { contentType: matches[1] } });
};
const getDownloadURL = async (fileRef: any) => {
  try { await fileRef.makePublic(); } catch (e) { /* ignore if already public or not allowed */ }
  return `https://storage.googleapis.com/${fileRef.bucket.name}/${fileRef.name}`;
};
// -----------------------------------------

const ENV_ADMIN_PASSWORD = (process.env.ADMIN_PASSWORD || "").trim();
const ENV_ADMIN_TOKEN = (process.env.ADMIN_TOKEN || "").trim();
let activeSessionSigningSecret =
  (process.env.SESSION_SIGNING_SECRET || "").trim() ||
  ENV_ADMIN_TOKEN ||
  crypto.randomBytes(32).toString("hex");
const CLIENT_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const ADMIN_TOKEN_TTL_MS = 14 * 24 * 60 * 60 * 1000;

async function ensurePersistentSessionSecret(): Promise<void> {
  if ((process.env.SESSION_SIGNING_SECRET || "").trim() || ENV_ADMIN_TOKEN) {
    return;
  }
  try {
    if (!db) {
      if (typeof mockSettings?.sessionSecret === "string" && mockSettings.sessionSecret.length >= 32) {
        activeSessionSigningSecret = mockSettings.sessionSecret;
      } else {
        mockSettings = { ...(mockSettings || {}), sessionSecret: activeSessionSigningSecret };
        syncData();
      }
      return;
    }
    const secretRef = doc(db, "admin_settings", "session_secret");
    const snap = await getDoc(secretRef);
    const existingSecret = snap.exists() ? snap.data()?.secret : null;
    if (typeof existingSecret === "string" && existingSecret.length >= 32) {
      activeSessionSigningSecret = existingSecret;
    } else {
      await setDoc(secretRef, {
        secret: activeSessionSigningSecret,
        updatedAt: new Date().toISOString(),
      });
    }
  } catch (err: any) {
    console.warn("Could not persist session secret, using in-memory secret:", err?.message || err);
  }
}

const safeEqualStrings = (a: string, b: string): boolean => {
  const digestA = crypto.createHash("sha256").update(String(a || "")).digest();
  const digestB = crypto.createHash("sha256").update(String(b || "")).digest();
  return crypto.timingSafeEqual(digestA, digestB);
};

const issueAdminSessionToken = (): string => {
  if (ENV_ADMIN_TOKEN) return ENV_ADMIN_TOKEN;
  const payload = Buffer.from(
    JSON.stringify({
      role: "admin",
      iat: Date.now(),
      exp: Date.now() + ADMIN_TOKEN_TTL_MS,
      jti: crypto.randomBytes(8).toString("hex"),
    }),
    "utf8",
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", activeSessionSigningSecret)
    .update(payload)
    .digest("base64url");
  return `adm.${payload}.${sig}`;
};

const verifyAdminSessionToken = (token: string): boolean => {
  if (!token || typeof token !== "string") return false;
  if (ENV_ADMIN_TOKEN && safeEqualStrings(token, ENV_ADMIN_TOKEN)) {
    return true;
  }
  if (!token.startsWith("adm.")) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [, payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return false;
  const expectedSig = crypto
    .createHmac("sha256", activeSessionSigningSecret)
    .update(payloadB64)
    .digest("base64url");
  if (!safeEqualStrings(sigB64, expectedSig)) return false;
  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
    return Boolean(
      parsed?.role === "admin" &&
        typeof parsed?.exp === "number" &&
        parsed.exp > Date.now(),
    );
  } catch {
    return false;
  }
};

const firebaseInitPromise = initFirebaseAdmin();

interface StoredAdminCredential {
  salt: string;
  hash: string;
  createdAt: string;
}

let cachedAdminCredential: StoredAdminCredential | null | undefined = undefined;
let isClaimingAdminSetup = false;

const hashPasswordScrypt = (password: string): StoredAdminCredential => {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return { salt, hash, createdAt: new Date().toISOString() };
};

const verifyPasswordScrypt = (
  password: string,
  stored: Partial<StoredAdminCredential> | null | undefined,
): boolean => {
  if (!stored?.salt || !stored?.hash) return false;
  try {
    const derived = crypto.scryptSync(password, stored.salt, 64);
    const expected = Buffer.from(stored.hash, "hex");
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
};

const loadStoredAdminCredential = async (): Promise<StoredAdminCredential | null> => {
  if (!db) {
    const cred = mockSettings?.adminCredential;
    return cred?.salt && cred?.hash ? cred : null;
  }
  if (cachedAdminCredential !== undefined) {
    return cachedAdminCredential;
  }
  try {
    const docSnap = await getDoc(doc(db, "admin_settings", "1"));
    const cred = docSnap.exists() ? docSnap.data()?.adminCredential : null;
    cachedAdminCredential = cred?.salt && cred?.hash ? cred : null;
    return cachedAdminCredential;
  } catch {
    return cachedAdminCredential ?? null;
  }
};

const saveStoredAdminCredential = async (cred: StoredAdminCredential) => {
  if (!db) {
    mockSettings = { ...(mockSettings || {}), adminCredential: cred };
    syncData();
    cachedAdminCredential = cred;
    return;
  }
  await setDoc(doc(db, "admin_settings", "1"), { adminCredential: cred }, { merge: true });
  cachedAdminCredential = cred;
  invalidateSettingsCache();
};

const createClientSessionToken = (clientId: string, cpfDigits: string): string => {
  const payload = Buffer.from(
    JSON.stringify({
      role: "client",
      clientId: String(clientId),
      cpf: String(cpfDigits),
      exp: Date.now() + CLIENT_TOKEN_TTL_MS,
    }),
    "utf8",
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", activeSessionSigningSecret)
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
};

const verifyClientSessionToken = (token: string): { clientId: string; cpf: string } | null => {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;
  const expectedSig = crypto
    .createHmac("sha256", activeSessionSigningSecret)
    .update(payloadB64)
    .digest("base64url");
  if (!safeEqualStrings(sigB64, expectedSig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
    if (
      parsed?.role !== "client" ||
      typeof parsed?.clientId !== "string" ||
      !parsed.clientId ||
      typeof parsed?.cpf !== "string" ||
      typeof parsed?.exp !== "number" ||
      parsed.exp <= Date.now()
    ) {
      return null;
    }
    return { clientId: parsed.clientId, cpf: parsed.cpf };
  } catch {
    return null;
  }
};

const extractBearerToken = (req: any): string => {
  const authHeader = req.headers?.authorization || req.headers?.Authorization;
  if (typeof authHeader !== "string") return "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : "";
};

const isAdminRequest = (req: any): boolean => {
  const token = extractBearerToken(req);
  if (!token) return false;
  return verifyAdminSessionToken(token);
};

const isAuthorizedClientRequest = (
  req: any,
  expectedClientId?: string,
): { clientId: string; cpf: string } | null => {
  const token = extractBearerToken(req);
  const session = verifyClientSessionToken(token);
  if (!session) return null;
  if (expectedClientId && session.clientId !== expectedClientId) return null;
  return session;
};

const requireAdmin = (req: any, res: any, next: any) => {
  if (isAdminRequest(req)) {
    next();
  } else {
    res.status(403).json({ error: 'Acesso negado', code: 'ADMIN_SESSION_INVALID' });
  }
};

const escapeHtml = (value: unknown): string => {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
};

const isPrivateOrLocalIPv4 = (ip: string): boolean => {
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

const isDisallowedIpAddress = (ipRaw: string): boolean => {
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

const validateExternalWebhookUrl = async (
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


function sanitizeForFirestore(obj: any): any {
  if (obj === undefined) return null;
  if (typeof obj !== 'object' || obj === null) return obj;
  if (Array.isArray(obj)) return obj.map(sanitizeForFirestore);
  const result: any = {};
  for (const key of Object.keys(obj)) {
    if (obj[key] !== undefined) {
      result[key] = sanitizeForFirestore(obj[key]);
    }
  }
  return result;
}

const app = express();
app.set("etag", false);
const PORT = Number(process.env.PORT) || 3000;

// Enable HTTP compression to speed up API responses (skip SSE stream)
app.use(compression({
  filter: (req, res) => {
    if (req.path === '/api/events') return false;
    return compression.filter(req, res);
  },
}));

// Increase payload limit for file uploads (base64)
app.use(express.json({ limit: '100mb' }));
app.use(express.urlencoded({ limit: '100mb', extended: true }));

// --- API ROUTES ---

const applyNoStoreHeaders = (res: any) => {
  res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate, max-age=0");
  res.setHeader("CDN-Cache-Control", "no-store");
  res.setHeader("Cloudflare-CDN-Cache-Control", "no-store");
  res.setHeader("Surrogate-Control", "no-store");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
};

const LEGACY_REGISTER_SW_CLEANUP_JS = `(function () {
  var tasks = [];
  try {
    if ("serviceWorker" in navigator) {
      tasks.push(
        navigator.serviceWorker.getRegistrations().then(function (regs) {
          return Promise.all(regs.map(function (reg) { return reg.unregister().catch(function () {}); }));
        }).catch(function () {})
      );
    }
    if ("caches" in window) {
      tasks.push(
        caches.keys().then(function (keys) {
          return Promise.all(keys.map(function (k) { return caches.delete(k).catch(function () {}); }));
        }).catch(function () {})
      );
    }
  } catch (e) {}
  Promise.all(tasks).finally(function () {
    try {
      var key = "gm_legacy_regsw_reload";
      if (!sessionStorage.getItem(key)) {
        sessionStorage.setItem(key, "1");
        var u = new URL(window.location.href);
        u.searchParams.set("_r", String(Date.now()));
        window.location.replace(u.toString());
      }
    } catch (e) {}
  });
})();`;

const ensureFirebaseInitMiddleware = async (req: any, res: any, next: any) => {
  if (req.path !== '/events' && !req.path.startsWith('/backup')) {
    applyNoStoreHeaders(res);
  }
  await firebaseInitPromise;
  next();
};

app.use('/api', ensureFirebaseInitMiddleware);

app.get("/registerSW.js", (_req, res) => {
  applyNoStoreHeaders(res);
  res.type("application/javascript; charset=UTF-8").send(LEGACY_REGISTER_SW_CLEANUP_JS);
});

//

// --- PRODUTOS API ---

const PRODUTOS_CACHE_TTL_MS = 5 * 60 * 1000;
let cachedProdutosList: any[] | null = null;
let lastKnownProdutosList: any[] | null = null;
let lastProdutosFetchTime = 0;

function invalidateProdutosCache() {
  cachedProdutosList = null;
  lastProdutosFetchTime = 0;
}

const decodeFirestoreRestValue = (val: any): any => {
  if (!val || typeof val !== "object") return undefined;
  if ("stringValue" in val) return val.stringValue;
  if ("integerValue" in val) return Number(val.integerValue);
  if ("doubleValue" in val) return Number(val.doubleValue);
  if ("booleanValue" in val) return Boolean(val.booleanValue);
  if ("nullValue" in val) return null;
  if ("timestampValue" in val) return val.timestampValue;
  if ("arrayValue" in val) {
    return Array.isArray(val.arrayValue?.values)
      ? val.arrayValue.values.map(decodeFirestoreRestValue)
      : [];
  }
  if ("mapValue" in val) {
    const out: Record<string, any> = {};
    const fields = val.mapValue?.fields || {};
    for (const k of Object.keys(fields)) {
      out[k] = decodeFirestoreRestValue(fields[k]);
    }
    return out;
  }
  return undefined;
};

const decodeFirestoreRestDoc = (docObj: any): Record<string, any> | null => {
  if (!docObj || typeof docObj !== "object" || !docObj.name) return null;
  const id = String(docObj.name).split("/").pop() || "";
  const fields = docObj.fields || {};
  const out: Record<string, any> = { id };
  for (const k of Object.keys(fields)) {
    const decoded = decodeFirestoreRestValue(fields[k]);
    if (decoded !== undefined) out[k] = decoded;
  }
  return out;
};

const fetchPublicFirestoreProdutosRest = async (): Promise<any[] | null> => {
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseProjectId)}/databases/(default)/documents/produtos?pageSize=200`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!resp.ok) return null;
    const json: any = await resp.json();
    const docs = Array.isArray(json?.documents) ? json.documents : [];
    return docs.map(decodeFirestoreRestDoc).filter(Boolean);
  } catch {
    return null;
  }
};

const fetchPublicFirestoreSettingsRest = async (): Promise<any | null> => {
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseProjectId)}/databases/(default)/documents/public_settings/1`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!resp.ok) return null;
    const json: any = await resp.json();
    return decodeFirestoreRestDoc(json);
  } catch {
    return null;
  }
};

app.get("/api/produtos", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  try {
    const forceFresh = req.query.fresh === '1' || req.query.fresh === 'true';
    const now = Date.now();
    if (!forceFresh && cachedProdutosList && now - lastProdutosFetchTime < PRODUTOS_CACHE_TTL_MS) {
      return res.json(cachedProdutosList);
    }
    if (!db) {
      const restProdutos = await fetchPublicFirestoreProdutosRest();
      const resultProdutos = restProdutos || mockProdutos;
      cachedProdutosList = resultProdutos;
      lastKnownProdutosList = resultProdutos;
      lastProdutosFetchTime = now;
      return res.json(resultProdutos);
    }
    const querySnapshot = await db.collection("produtos").get();
    let produtos = querySnapshot.docs.map((doc: any) => ({ ...doc.data(), id: doc.id }));
    if (db?.isCloudSql && produtos.length === 0) {
      const restProdutos = await fetchPublicFirestoreProdutosRest();
      if (Array.isArray(restProdutos) && restProdutos.length > 0) {
        const seeded: any[] = [];
        for (const item of restProdutos) {
          const itemId = String(item.id || crypto.randomUUID());
          const payload = {
            nome: String(item.nome || ''),
            descricao: String(item.descricao || ''),
            preco: String(item.preco ?? ''),
            precoOferta: String(item.precoOferta ?? ''),
            imagemUrl: String(item.imagemUrl || ''),
          };
          await setDoc(doc(db, "produtos", itemId), payload).catch(() => {});
          seeded.push({ id: itemId, ...payload });
        }
        if (seeded.length > 0) {
          produtos = seeded;
        }
      }
    }
    cachedProdutosList = produtos;
    lastKnownProdutosList = produtos;
    lastProdutosFetchTime = now;
    res.json(produtos);
  } catch (error) {
    console.error("Error fetching produtos:", error);
    if (lastKnownProdutosList) {
      return res.json(lastKnownProdutosList);
    }
    if (Array.isArray(mockProdutos) && mockProdutos.length > 0) {
      return res.json(mockProdutos);
    }
    res.status(500).json({ error: "Falha ao buscar produtos" });
  }
});

app.post("/api/produtos", requireAdmin, async (req, res) => {
  try {
    const produto = { ...(req.body || {}) };
    
    if (!db) {
      const p = { id: Date.now().toString(), ...produto };
      mockProdutos.push(p);
      syncData();
      invalidateProdutosCache();
      return res.json(p);
    }
    
    if (storage && produto.imagemUrl && produto.imagemUrl.startsWith('data:')) {
      try {
        const fileRef = ref(storage, `produtos/${Date.now()}_imagem`);
        await uploadString(fileRef, produto.imagemUrl, 'data_url');
        produto.imagemUrl = await getDownloadURL(fileRef);
      } catch (e: any) {
        if (e?.code === 404 || String(e?.message || '').includes('does not exist')) {
          storage = null;
        } else {
          console.warn("Storage upload skipped for produto image:", e?.message || e);
        }
      }
    }

    const docRef = await addDoc(collection(db, "produtos"), produto);
    invalidateProdutosCache();
    res.json({ id: docRef.id, ...produto });
  } catch (error) {
    console.error("Error adding produto:", error);
    res.status(500).json({ error: "Falha ao adicionar produto" });
  }
});

app.put("/api/produtos/:id", requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    if (!id || typeof id !== "string" || id.includes("/") || id.length > 128) {
      return res.status(400).json({ error: "ID de produto inválido" });
    }
    const produto = { ...(req.body || {}) };
    
    if (!db) {
      const idx = mockProdutos.findIndex(p => p.id === id);
      if (idx === -1) {
        return res.status(404).json({ error: "Produto não encontrado" });
      }
      mockProdutos[idx] = { ...mockProdutos[idx], ...produto, id };
      syncData();
      invalidateProdutosCache();
      return res.json(mockProdutos[idx]);
    }
    
    if (storage && produto.imagemUrl && produto.imagemUrl.startsWith('data:')) {
      try {
        const fileRef = ref(storage, `produtos/${Date.now()}_imagem`);
        await uploadString(fileRef, produto.imagemUrl, 'data_url');
        produto.imagemUrl = await getDownloadURL(fileRef);
      } catch (e: any) {
        if (e?.code === 404 || String(e?.message || '').includes('does not exist')) {
          storage = null;
        } else {
          console.warn("Storage upload skipped for produto image:", e?.message || e);
        }
      }
    }

    await updateDoc(doc(db, "produtos", id), produto);
    invalidateProdutosCache();
    res.json({ id, ...produto });
  } catch (error) {
    console.error("Error updating produto:", error);
    res.status(500).json({ error: "Falha ao atualizar produto" });
  }
});

app.delete("/api/produtos/:id", requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    if (!id || typeof id !== "string" || id.includes("/") || id.length > 128) {
      return res.status(400).json({ error: "ID de produto inválido" });
    }
    if (!db) {
      mockProdutos = mockProdutos.filter(p => p.id !== id);
      syncData();
      invalidateProdutosCache();
      return res.json({ success: true });
    }
    await db.collection("produtos").doc(id).delete();
    invalidateProdutosCache();
    res.json({ success: true });
  } catch (error) {
    console.error("Error deleting produto:", error);
    res.status(500).json({ error: "Falha ao excluir produto" });
  }
});
// Server-Sent Events for Real-time Updates (scoped by role)
type SseClientEntry = {
  res: express.Response;
  role: "admin" | "client" | "public";
  clientId?: string;
};
const sseClients = new Set<SseClientEntry>();
const sseTickets = new Map<string, { role: "admin" | "client"; clientId?: string; expiresAt: number }>();

app.get("/api/sse-ticket", (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  const now = Date.now();
  for (const [k, v] of sseTickets.entries()) {
    if (v.expiresAt <= now) sseTickets.delete(k);
  }
  if (isAdminRequest(req)) {
    const ticket = crypto.randomBytes(24).toString("hex");
    sseTickets.set(ticket, { role: "admin", expiresAt: now + 5 * 60 * 1000 });
    return res.json({ ticket });
  }
  const clientSession = isAuthorizedClientRequest(req);
  if (clientSession) {
    const ticket = crypto.randomBytes(24).toString("hex");
    sseTickets.set(ticket, {
      role: "client",
      clientId: clientSession.clientId,
      expiresAt: now + 5 * 60 * 1000,
    });
    return res.json({ ticket });
  }
  return res.status(403).json({ error: "Acesso negado" });
});

app.get('/api/events', (req, res) => {
  let role: "admin" | "client" | "public" = "public";
  let clientId: string | undefined;
  const now = Date.now();

  for (const [k, v] of sseTickets.entries()) {
    if (v.expiresAt <= now) sseTickets.delete(k);
  }

  const ticketParam = typeof req.query.ticket === "string" ? req.query.ticket.trim() : "";
  if (ticketParam && sseTickets.has(ticketParam)) {
    const entry = sseTickets.get(ticketParam)!;
    if (entry.expiresAt > now) {
      role = entry.role;
      clientId = entry.clientId;
    } else {
      sseTickets.delete(ticketParam);
    }
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no'); // Prevent proxy buffering
  res.flushHeaders();
  try {
    res.write('retry: 3000\n: connected\n\n');
  } catch {}

  const sseEntry: SseClientEntry = { res, role, clientId };
  sseClients.add(sseEntry);

  const cleanup = () => {
    clearInterval(pingInterval);
    sseClients.delete(sseEntry);
  };

  // Send a ping every 15 seconds to keep the connection alive
  const pingInterval = setInterval(() => {
    if (res.writableEnded || res.destroyed) {
      cleanup();
      return;
    }
    try {
      res.write(': ping\n\n');
    } catch {
      cleanup();
    }
  }, 15000);

  req.on('close', cleanup);
});

function broadcastUpdate(type: string, payload?: any) {
  const adminOnlyEvents = new Set([
    "NEW_CLIENT",
    "NEW_LOAN_REQUEST",
    "CLIENT_DATA_UPDATED",
    "AUTO_SCHEDULE_RUN",
    "AUTO_SCHEDULE_BULK_UPDATE",
  ]);
  const message = `data: ${JSON.stringify({ type, payload })}\n\n`;
  for (const client of Array.from(sseClients)) {
    if (client.res.writableEnded || client.res.destroyed) {
      sseClients.delete(client);
      continue;
    }
    if (adminOnlyEvents.has(type)) {
      if (client.role !== "admin") continue;
    } else if (type === "CHAT_UPDATE" || type === "CHAT_READ") {
      if (
        client.role !== "admin" &&
        !(client.role === "client" && client.clientId && client.clientId === payload?.clientId)
      ) {
        continue;
      }
    } else if (type === "UPDATE_CLIENTS") {
      if (client.role === "public") continue;
      if (
        client.role === "client" &&
        payload?.clientId &&
        client.clientId &&
        client.clientId !== payload.clientId
      ) {
        continue;
      }
    }
    try {
      client.res.write(message);
    } catch {
      sseClients.delete(client);
    }
  }
}

// Admin Auth Status & First-Run Setup
app.get("/api/admin/auth-status", async (_req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  if (ENV_ADMIN_PASSWORD) {
    return res.json({ needsSetup: false, configuredByEnv: true });
  }
  const storedCred = await loadStoredAdminCredential();
  res.json({
    needsSetup: !(storedCred?.salt && storedCred?.hash),
    configuredByEnv: false,
  });
});

app.post("/api/admin/setup", async (req, res) => {
  if (ENV_ADMIN_PASSWORD) {
    return res.status(403).json({
      error: "A senha do administrador já está configurada no ambiente.",
    });
  }
  if (isClaimingAdminSetup) {
    return res.status(409).json({ error: "Configuração em andamento. Tente novamente." });
  }
  isClaimingAdminSetup = true;
  try {
    const existingCred = await loadStoredAdminCredential();
    if (existingCred?.salt && existingCred?.hash) {
      return res.status(403).json({
        error: "A senha do administrador já foi configurada.",
      });
    }
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (password.trim().length < 6) {
      return res.status(400).json({
        error: "Defina uma senha com pelo menos 6 caracteres.",
      });
    }
    const cred = hashPasswordScrypt(password);
    await saveStoredAdminCredential(cred);
    res.status(201).json({ token: issueAdminSessionToken() });
  } catch (error) {
    console.error("Error claiming initial admin password:", error);
    res.status(500).json({ error: "Falha ao configurar a senha inicial do administrador." });
  } finally {
    isClaimingAdminSetup = false;
  }
});

// Admin Login
app.post("/api/admin/login", async (req, res) => {
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  if (!password) {
    return res.status(400).json({ error: "Informe a senha." });
  }
  if (ENV_ADMIN_PASSWORD) {
    if (safeEqualStrings(password, ENV_ADMIN_PASSWORD)) {
      return res.json({ token: issueAdminSessionToken() });
    }
    return res.status(401).json({ error: "Senha incorreta" });
  }
  const storedCred = await loadStoredAdminCredential();
  if (!storedCred?.salt || !storedCred?.hash) {
    return res.status(409).json({
      error: "Configure a senha do administrador antes de entrar.",
      needsSetup: true,
    });
  }
  if (verifyPasswordScrypt(password, storedCred)) {
    return res.json({ token: issueAdminSessionToken() });
  }
  return res.status(401).json({ error: "Senha incorreta" });
});

app.get("/api/admin/session-check", requireAdmin, (_req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  res.json({ ok: true });
});

app.post("/api/auth/sync", requireAuth, async (req: AuthRequest, res) => {
  res.json({
    uid: req.user?.uid || null,
    email: req.user?.email || null,
  });
});

app.post("/api/admin/google-login", requireAuth, async (req: AuthRequest, res) => {
  const email = String(req.user?.email || "").trim().toLowerCase();
  const isVerified = Boolean(req.user?.email_verified);
  if (!isVerified || email !== "gmprestadoradeservicos.10@gmail.com") {
    return res.status(403).json({
      error: "A conta Google selecionada não tem permissão de administrador.",
    });
  }
  return res.json({
    token: issueAdminSessionToken(),
    user: {
      uid: req.user?.uid,
      email: req.user?.email,
    },
  });
});

const isFirestoreQuotaError = (err: any): boolean => {
  const code = Number(err?.code || 0);
  const msg = String(err?.message || err?.details || "");
  return code === 8 || /RESOURCE_EXHAUSTED|Quota exceeded/i.test(msg);
};

const normalizeCpfDigits = (cpf: any): string =>
  typeof cpf === "string" ? cpf.replace(/\D/g, "") : String(cpf || "").replace(/\D/g, "");

const formatCpfMask = (digits: string): string =>
  digits.length === 11
    ? `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`
    : digits;

const mergeClientDocData = (docId: string, data: any) => {
  let clientData: any = {};
  if (typeof data?.dados === "string") {
    try {
      clientData = JSON.parse(data.dados);
    } catch {
      clientData = {};
    }
  } else if (data?.dados && typeof data.dados === "object") {
    clientData = data.dados;
  }
  const merged = { ...(data || {}), ...clientData, id: docId };
  if (!merged.nomeCompleto && merged.nome) {
    merged.nomeCompleto = merged.nome;
  }
  if (!merged.arquivos && data?.arquivos) {
    merged.arquivos = data.arquivos;
  }
  delete merged.dados;
  return merged;
};

const CLIENTS_CACHE_TTL_MS = 25 * 1000; // 25s TTL (kept warm & updated in-place on writes, fast PG read on cross-instance refresh)
const CLIENT_LOGIN_CACHE_TTL_MS = 15 * 1000; // 15s TTL for repeated logins/refreshes
let cachedClientsList: any[] | null = null;
let cachedRawClientsList: any[] | null = null;
let lastKnownClientsList: any[] | null = null;
let lastKnownRawClientsList: any[] | null = null;
let lastClientsFetchTime = 0;
let inFlightClientsRefreshPromise: Promise<any[]> | null = null;
const clientLoginCache = new Map<string, { data: any; ts: number }>();

function invalidateClientsCache() {
  cachedClientsList = null;
  cachedRawClientsList = null;
  lastKnownClientsList = null;
  lastKnownRawClientsList = null;
  lastClientsFetchTime = 0;
  clientLoginCache.clear();
}

function upsertClientInCache(mergedClient: any) {
  if (!mergedClient?.id) return;
  const sanitized = sanitizeClientForList(mergedClient);
  const sortByCadDesc = (arr: any[]) =>
    [...arr].sort(
      (a: any, b: any) =>
        new Date(b.dataCadastro || 0).getTime() - new Date(a.dataCadastro || 0).getTime(),
    );

  const upsertInto = (arr: any[] | null, item: any) => {
    if (!Array.isArray(arr)) return null;
    const idx = arr.findIndex((c) => c.id === item.id);
    const next = [...arr];
    if (idx >= 0) next[idx] = item;
    else next.unshift(item);
    return sortByCadDesc(next);
  };

  cachedClientsList = upsertInto(cachedClientsList, sanitized);
  lastKnownClientsList = upsertInto(lastKnownClientsList, sanitized);

  // Only keep full unstripped records in cachedRawClientsList (never lite records missing attachment URLs)
  const hasStrippedAttachmentMeta =
    Array.isArray(mergedClient.arquivos) &&
    mergedClient.arquivos.some((a: any) => a && typeof a === "object" && a.hasAttachment && !a.url);
  if (hasStrippedAttachmentMeta) {
    if (Array.isArray(cachedRawClientsList)) {
      cachedRawClientsList = cachedRawClientsList.filter((c) => c.id !== mergedClient.id);
    }
    if (Array.isArray(lastKnownRawClientsList)) {
      lastKnownRawClientsList = lastKnownRawClientsList.filter((c) => c.id !== mergedClient.id);
    }
  } else {
    cachedRawClientsList = upsertInto(cachedRawClientsList, mergedClient);
    lastKnownRawClientsList = upsertInto(lastKnownRawClientsList, mergedClient);
  }

  for (const [k, v] of clientLoginCache.entries()) {
    if (v?.data?.id === mergedClient.id) clientLoginCache.delete(k);
  }
  const cpfDigits = normalizeCpfDigits(mergedClient.cpf);
  if (cpfDigits) {
    clientLoginCache.delete(cpfDigits);
  }
}

function removeClientFromCache(clientId: string) {
  if (!clientId) return;
  const filterOut = (arr: any[] | null) =>
    Array.isArray(arr) ? arr.filter((c) => c.id !== clientId) : null;
  cachedClientsList = filterOut(cachedClientsList);
  lastKnownClientsList = filterOut(lastKnownClientsList);
  cachedRawClientsList = filterOut(cachedRawClientsList);
  lastKnownRawClientsList = filterOut(lastKnownRawClientsList);
  for (const [k, v] of clientLoginCache.entries()) {
    if (v?.data?.id === clientId) clientLoginCache.delete(k);
  }
}

const findClientInArrayByCpf = (list: any[] | null | undefined, cpfDigits: string) => {
  if (!Array.isArray(list) || !cpfDigits) return null;
  return (
    list.find((c) => {
      const topDigits = normalizeCpfDigits(c?.cpf);
      if (topDigits === cpfDigits) return true;
      if (c?.dados && typeof c.dados === "object") {
        if (normalizeCpfDigits(c.dados.cpf) === cpfDigits) return true;
      }
      return false;
    }) || null
  );
};

// Client Login (Securely fetch only one client's data)
app.post("/api/clients/login", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  const rawCpf = req.body?.cpf;
  const formattedCpf = normalizeCpfDigits(rawCpf);

  if (formattedCpf.length !== 11) {
    return res.status(400).json({ error: "CPF inválido. Informe os 11 números do CPF." });
  }

  try {
    if (!db) {
      const parsedMock = mockClients.map((c) => mergeClientDocData(c.id, c));
      const found = findClientInArrayByCpf(parsedMock, formattedCpf);
      if (!found) {
        return res.status(404).json({ error: "CPF não encontrado em nossa base de dados." });
      }
      return res.json({
        ...found,
        clientToken: createClientSessionToken(found.id, formattedCpf),
      });
    }

    const now = Date.now();
    const cachedLogin = clientLoginCache.get(formattedCpf);
    if (cachedLogin && now - cachedLogin.ts < CLIENT_LOGIN_CACHE_TTL_MS) {
      return res.json({
        ...cachedLogin.data,
        clientToken: createClientSessionToken(cachedLogin.data.id, formattedCpf),
      });
    }

    if (cachedRawClientsList && now - lastClientsFetchTime < CLIENTS_CACHE_TTL_MS) {
      const foundInRaw = findClientInArrayByCpf(cachedRawClientsList, formattedCpf);
      if (foundInRaw) {
        clientLoginCache.set(formattedCpf, { data: foundInRaw, ts: now });
        return res.json({
          ...foundInRaw,
          clientToken: createClientSessionToken(foundInRaw.id, formattedCpf),
        });
      }
    }

    const q = query(collection(db, "clients"), where("cpf", "==", formattedCpf));
    let querySnapshot = await getDocs(q);

    if (querySnapshot.empty) {
      const maskedCpf = formatCpfMask(formattedCpf);
      if (maskedCpf !== formattedCpf) {
        const qMasked = query(collection(db, "clients"), where("cpf", "==", maskedCpf));
        querySnapshot = await getDocs(qMasked);
      }
    }

    if (!querySnapshot.empty) {
      const docSnap = querySnapshot.docs[0];
      const merged = mergeClientDocData(docSnap.id, docSnap.data());
      clientLoginCache.set(formattedCpf, { data: merged, ts: now });
      return res.json({
        ...merged,
        clientToken: createClientSessionToken(merged.id, formattedCpf),
      });
    }

    // Fallback: locate matching client ID in lightweight list, then fetch full doc with attachments
    const allClients = await loadAllClientsForSchedule();
    const fallbackMatch = findClientInArrayByCpf(allClients, formattedCpf);
    if (fallbackMatch) {
      let fullFallback = fallbackMatch;
      try {
        const fullSnap = await getDoc(doc(db, "clients", fallbackMatch.id));
        if (fullSnap.exists()) {
          fullFallback = mergeClientDocData(fullSnap.id, fullSnap.data());
        }
      } catch {}
      clientLoginCache.set(formattedCpf, { data: fullFallback, ts: now });
      return res.json({
        ...fullFallback,
        clientToken: createClientSessionToken(fullFallback.id, formattedCpf),
      });
    }

    return res.status(404).json({ error: "CPF não encontrado em nossa base de dados." });
  } catch (error: any) {
    console.error("Error logging in client:", error?.message || error);

    const staleLogin = clientLoginCache.get(formattedCpf)?.data;
    if (staleLogin) {
      return res.json({
        ...staleLogin,
        clientToken: createClientSessionToken(staleLogin.id, formattedCpf),
      });
    }
    const staleRaw = findClientInArrayByCpf(lastKnownRawClientsList, formattedCpf);
    if (staleRaw) {
      return res.json({
        ...staleRaw,
        clientToken: createClientSessionToken(staleRaw.id, formattedCpf),
      });
    }

    if (isFirestoreQuotaError(error)) {
      return res.status(503).json({
        error: "O sistema está temporariamente sobrecarregado (limite diário do banco de dados atingido). Tente novamente em alguns instantes ou fale com o administrador.",
        code: "QUOTA_EXCEEDED",
      });
    }
    res.status(500).json({ error: "Erro ao fazer login" });
  }
});

const normalizePixConfig = (raw: any) => {
  const validTypes = new Set(['auto', 'telefone', 'cpf_cnpj', 'email', 'aleatoria']);
  const keyType =
    typeof raw?.keyType === 'string' && validTypes.has(raw.keyType)
      ? raw.keyType
      : 'telefone';
  return {
    pixKey:
      typeof raw?.pixKey === 'string' && raw.pixKey.trim()
        ? raw.pixKey.trim().slice(0, 120)
        : '31972323040',
    keyType,
    merchantName:
      typeof raw?.merchantName === 'string' && raw.merchantName.trim()
        ? raw.merchantName.trim().slice(0, 25)
        : 'SILMARA GM EMPRESTIMO',
    merchantCity:
      typeof raw?.merchantCity === 'string' && raw.merchantCity.trim()
        ? raw.merchantCity.trim().slice(0, 15)
        : 'BELO HORIZONTE',
  };
};

const buildDefaultSettings = () => ({
  taxaJuros: '40',
  taxaAtrasoDia: '8',
  tipoTaxa: 'mensal',
  diasLembreteAntecipado: '3',
  ...DEFAULT_WHATSAPP_TEMPLATES,
  msgLembreteRecadastro: DEFAULT_DATA_UPDATE_TEMPLATE,
  msgLembretePromessaPagamento: DEFAULT_PROMISE_REMINDER_TEMPLATE,
  paymentPromiseReminders: [] as any[],
  adminPersonalReminders: [] as any[],
  msgTelefones: {} as Record<string, string>,
  customWhatsAppTemplates: [] as any[],
  whatsappAppMode: 'business',
  autoScheduleConfig: { ...DEFAULT_AUTO_SCHEDULE_CONFIG },
  feriadosConfig: normalizeFeriadosConfig(DEFAULT_FERIADOS_CONFIG),
  pushConfig: { ...DEFAULT_PUSH_CONFIG },
  newClientAlertConfig: { ...DEFAULT_NEW_CLIENT_ALERT_CONFIG },
  quietHoursConfig: { ...DEFAULT_QUIET_HOURS_CONFIG },
  businessHoursConfig: { ...DEFAULT_BUSINESS_HOURS_CONFIG },
  pixConfig: normalizePixConfig(null),
});

const normalizeLoadedSettings = (raw: any) => {
  const defaultSettings = buildDefaultSettings();
  const data = { ...defaultSettings, ...(raw || {}) };
  delete data.adminCredential;
  const legacyFrozenDefaults = [
    'Olá {cliente}, a GM-Empréstimo informa que {referencia} está com juros congelados para pagamento até {data} no valor de {valor}. Nossa chave Pix para quitação: 31972323040 (Silmara).',
    'Olá {cliente}, a GM-Empréstimo informa que {referencia} está com juros congelados para pagamento até {data} no valor de {valor}.\n\n{abatimentos}\n\nNossa chave Pix para quitação: 31972323040 (Silmara).',
    'Olá {cliente}, a GM-Empréstimo informa que sua dívida está com juros congelados desde {data}.\n{abatimentos}\n\nSeu saldo devedor é de {valor}.',
  ];
  if (
    typeof data.msgLembreteCongelado === 'string' &&
    legacyFrozenDefaults.includes(data.msgLembreteCongelado.trim())
  ) {
    data.msgLembreteCongelado = defaultSettings.msgLembreteCongelado;
  }
  data.diasLembreteAntecipado = String(
    Math.min(
      60,
      Math.max(
        1,
        parseInt(String(data.diasLembreteAntecipado ?? '3'), 10) || 3,
      ),
    ),
  );
  if (!data.msgTelefones || typeof data.msgTelefones !== 'object' || Array.isArray(data.msgTelefones)) {
    data.msgTelefones = {};
  }
  if (!Array.isArray(data.customWhatsAppTemplates)) {
    data.customWhatsAppTemplates = [];
  }
  if (data.whatsappAppMode !== 'business' && data.whatsappAppMode !== 'padrao') {
    data.whatsappAppMode = 'business';
  }
  data.autoScheduleConfig = normalizeAutoScheduleConfig(data.autoScheduleConfig);
  data.feriadosConfig = normalizeFeriadosConfig(data.feriadosConfig);
  data.pushConfig = normalizePushConfig(data.pushConfig);
  data.newClientAlertConfig = normalizeNewClientAlertConfig(data.newClientAlertConfig);
  data.quietHoursConfig = normalizeQuietHoursConfig(data.quietHoursConfig);
  data.businessHoursConfig = normalizeBusinessHoursConfig(data.businessHoursConfig);
  data.pixConfig = normalizePixConfig(data.pixConfig);
  data.msgLembretePromessaPagamento =
    typeof data.msgLembretePromessaPagamento === 'string' &&
    data.msgLembretePromessaPagamento.trim()
      ? data.msgLembretePromessaPagamento
      : DEFAULT_PROMISE_REMINDER_TEMPLATE;
  data.paymentPromiseReminders = normalizePaymentPromiseReminders(
    data.paymentPromiseReminders,
  );
  data.adminPersonalReminders = normalizeAdminPersonalReminders(
    data.adminPersonalReminders,
  );
  return data;
};

const pickPublicSettings = (data: any) => ({
  taxaJuros: data?.taxaJuros ?? '40',
  taxaAtrasoDia: data?.taxaAtrasoDia ?? '8',
  tipoTaxa: data?.tipoTaxa ?? 'mensal',
  diasLembreteAntecipado: data?.diasLembreteAntecipado ?? '3',
  feriadosConfig: normalizeFeriadosConfig(data?.feriadosConfig),
});

const SETTINGS_CACHE_TTL_MS = 25 * 1000;
let cachedServerSettings: any = null;
let lastSettingsFetchTime = 0;

function invalidateSettingsCache() {
  lastSettingsFetchTime = 0;
}

const loadServerSettings = async (forceRefresh = false) => {
  const now = Date.now();
  if (!forceRefresh && cachedServerSettings && now - lastSettingsFetchTime < SETTINGS_CACHE_TTL_MS) {
    return cachedServerSettings;
  }
  if (!db) {
    const restPublic = await fetchPublicFirestoreSettingsRest();
    const normalized = restPublic
      ? normalizeLoadedSettings({ ...(mockSettings || {}), ...restPublic })
      : normalizeLoadedSettings(mockSettings);
    cachedServerSettings = normalized;
    lastSettingsFetchTime = now;
    return normalized;
  }
  try {
    const docRef = doc(db, "admin_settings", "1");
    const docSnap = await getDoc(docRef);
    let rawDoc = docSnap.exists() ? docSnap.data() : null;
    if (db?.isCloudSql && !rawDoc) {
      const restPublic = await fetchPublicFirestoreSettingsRest();
      if (restPublic) {
        const { id: _ignoreId, ...restFields } = restPublic;
        rawDoc = restFields;
        await setDoc(docRef, sanitizeForFirestore(rawDoc), { merge: true }).catch(() => {});
        await setDoc(doc(db, "public_settings", "1"), sanitizeForFirestore(pickPublicSettings(rawDoc)), { merge: true }).catch(() => {});
      }
    }
    if (rawDoc?.adminCredential?.salt && rawDoc?.adminCredential?.hash) {
      cachedAdminCredential = rawDoc.adminCredential;
    } else {
      cachedAdminCredential = null;
    }
    const normalized = !rawDoc
      ? normalizeLoadedSettings(null)
      : normalizeLoadedSettings(rawDoc);
    cachedServerSettings = normalized;
    lastSettingsFetchTime = now;
    return normalized;
  } catch (error) {
    if (cachedServerSettings) {
      return cachedServerSettings;
    }
    throw error;
  }
};

// Get Settings (Public receives simulation/holiday parameters only; Logged-in clients also receive receiving pixConfig; Admin receives full configuration)
app.get("/api/settings", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  try {
    if (req.query.fresh === '1' || req.query.fresh === 'true') {
      invalidateSettingsCache();
    }
    const data = await loadServerSettings();
    if (isAdminRequest(req)) {
      return res.json(data);
    }
    if (isAuthorizedClientRequest(req)) {
      return res.json({
        ...pickPublicSettings(data),
        pixConfig: normalizePixConfig(data?.pixConfig),
      });
    }
    return res.json(pickPublicSettings(data));
  } catch (error) {
    console.error("Error fetching settings (returning defaults):", error);
    const fallback = cachedServerSettings || buildDefaultSettings();
    if (isAdminRequest(req)) {
      return res.json(fallback);
    }
    if (isAuthorizedClientRequest(req)) {
      return res.json({
        ...pickPublicSettings(fallback),
        pixConfig: normalizePixConfig(fallback?.pixConfig),
      });
    }
    return res.json(pickPublicSettings(fallback));
  }
});

let settingsWriteQueue: Promise<any> = Promise.resolve();
const enqueueSettingsWrite = <T>(fn: () => Promise<T>): Promise<T> => {
  const run = settingsWriteQueue.then(fn, fn);
  settingsWriteQueue = run.catch(() => {});
  return run;
};

// Update Admin Settings (Protected)
app.put("/api/settings", requireAdmin, async (req, res) => {
  try {
    const result = await enqueueSettingsWrite(async () => {
    const {
      taxaJuros,
      taxaAtrasoDia,
      tipoTaxa,
      diasLembreteAntecipado,
      msgLembreteAVencer,
      msgLembretePreVencimento,
      msgLembreteVenceHoje,
      msgLembreteCongelado,
      msgLembreteConfirmacao,
      msgLembreteVencido,
      msgLembreteRecadastro,
      msgLembretePromessaPagamento,
      paymentPromiseReminders,
      adminPersonalReminders,
      msgTelefones,
      customWhatsAppTemplates,
      whatsappAppMode,
      autoScheduleConfig,
      feriadosConfig,
      pushConfig,
      newClientAlertConfig,
      quietHoursConfig,
      businessHoursConfig,
      pixConfig,
    } = req.body;

    const currentSettings = await loadServerSettings(true);
    const mergedAutoConfig = autoScheduleConfig
      ? normalizeAutoScheduleConfig({
          ...currentSettings.autoScheduleConfig,
          ...autoScheduleConfig,
          lastRunDate:
            autoScheduleConfig.lastRunDate !== undefined
              ? autoScheduleConfig.lastRunDate
              : currentSettings.autoScheduleConfig?.lastRunDate || "",
          lastRunAt:
            autoScheduleConfig.lastRunAt !== undefined
              ? autoScheduleConfig.lastRunAt
              : currentSettings.autoScheduleConfig?.lastRunAt || "",
        })
      : currentSettings.autoScheduleConfig;

    if (mergedAutoConfig.webhookUrl) {
      const webhookValidation = await validateExternalWebhookUrl(mergedAutoConfig.webhookUrl);
      if (!webhookValidation.ok) {
        return { status: 400, body: { error: webhookValidation.error || "URL do Webhook inválida." } };
      }
    }

    const mergedPushConfig = pushConfig
      ? normalizePushConfig({
          ...currentSettings.pushConfig,
          ...pushConfig,
          lastReminderPushDate:
            pushConfig.lastReminderPushDate !== undefined
              ? pushConfig.lastReminderPushDate
              : currentSettings.pushConfig?.lastReminderPushDate || "",
          lastReminderPushAt:
            pushConfig.lastReminderPushAt !== undefined
              ? pushConfig.lastReminderPushAt
              : currentSettings.pushConfig?.lastReminderPushAt || "",
          lastDataUpdatePushDate:
            pushConfig.lastDataUpdatePushDate !== undefined
              ? pushConfig.lastDataUpdatePushDate
              : currentSettings.pushConfig?.lastDataUpdatePushDate || "",
          lastAlertDispatchDates: {
            ...(currentSettings.pushConfig?.lastAlertDispatchDates || {}),
            ...(pushConfig.lastAlertDispatchDates || {}),
          },
        })
      : currentSettings.pushConfig;

    const normalizedDiasAntecipado = String(
      Math.min(
        60,
        Math.max(
          1,
          parseInt(
            String(
              diasLembreteAntecipado !== undefined && diasLembreteAntecipado !== ""
                ? diasLembreteAntecipado
                : currentSettings.diasLembreteAntecipado || "3",
            ),
            10,
          ) || 3,
        ),
      ),
    );

    const payloadToSave: any = {
      ...(taxaJuros !== undefined ? { taxaJuros: String(taxaJuros) } : {}),
      ...(taxaAtrasoDia !== undefined ? { taxaAtrasoDia: String(taxaAtrasoDia) } : {}),
      ...(tipoTaxa !== undefined ? { tipoTaxa: String(tipoTaxa) } : {}),
      diasLembreteAntecipado: normalizedDiasAntecipado,
      ...(whatsappAppMode === 'business' || whatsappAppMode === 'padrao'
        ? { whatsappAppMode }
        : {}),
      ...(msgLembreteAVencer !== undefined ? { msgLembreteAVencer } : {}),
      ...(msgLembretePreVencimento !== undefined ? { msgLembretePreVencimento } : {}),
      ...(msgLembreteVenceHoje !== undefined ? { msgLembreteVenceHoje } : {}),
      ...(msgLembreteCongelado !== undefined ? { msgLembreteCongelado } : {}),
      ...(msgLembreteConfirmacao !== undefined ? { msgLembreteConfirmacao } : {}),
      ...(msgLembreteVencido !== undefined ? { msgLembreteVencido } : {}),
      ...(msgLembreteRecadastro !== undefined ? { msgLembreteRecadastro } : {}),
      ...(msgLembretePromessaPagamento !== undefined
        ? {
            msgLembretePromessaPagamento:
              typeof msgLembretePromessaPagamento === 'string' &&
              msgLembretePromessaPagamento.trim()
                ? msgLembretePromessaPagamento
                : DEFAULT_PROMISE_REMINDER_TEMPLATE,
          }
        : {}),
      ...(paymentPromiseReminders !== undefined
        ? {
            paymentPromiseReminders: normalizePaymentPromiseReminders(
              paymentPromiseReminders,
            ),
          }
        : {}),
      ...(adminPersonalReminders !== undefined
        ? {
            adminPersonalReminders: normalizeAdminPersonalReminders(
              adminPersonalReminders,
            ),
          }
        : {}),
      ...(msgTelefones && typeof msgTelefones === 'object' && !Array.isArray(msgTelefones)
        ? {
            msgTelefones: Object.fromEntries(
              Object.entries(msgTelefones).map(([k, v]) => [k, String(v || "")]),
            ),
          }
        : {}),
      ...(Array.isArray(customWhatsAppTemplates)
        ? {
            customWhatsAppTemplates: customWhatsAppTemplates.map((t: any) => ({
              id: String(t?.id || ""),
              label: String(t?.label || "Modelo Personalizado"),
              situacao: String(t?.situacao || "personalizado"),
              text: String(t?.text || ""),
              telefone: String(t?.telefone || ""),
            })),
          }
        : {}),
      ...(autoScheduleConfig ? { autoScheduleConfig: mergedAutoConfig } : {}),
      ...(feriadosConfig !== undefined
        ? { feriadosConfig: normalizeFeriadosConfig(feriadosConfig) }
        : {}),
      ...(pushConfig !== undefined ? { pushConfig: mergedPushConfig } : {}),
      ...(newClientAlertConfig !== undefined
        ? { newClientAlertConfig: normalizeNewClientAlertConfig(newClientAlertConfig) }
        : {}),
      ...(quietHoursConfig !== undefined
        ? { quietHoursConfig: normalizeQuietHoursConfig(quietHoursConfig) }
        : {}),
      ...(businessHoursConfig !== undefined
        ? { businessHoursConfig: normalizeBusinessHoursConfig(businessHoursConfig) }
        : {}),
      ...(pixConfig !== undefined
        ? { pixConfig: normalizePixConfig(pixConfig) }
        : {}),
    };

    const mergedSettings = normalizeLoadedSettings({
      ...currentSettings,
      ...payloadToSave,
    });

    const waConfigChanged =
      String(currentSettings.msgLembreteAVencer ?? "") !== String(mergedSettings.msgLembreteAVencer ?? "") ||
      String(currentSettings.msgLembretePreVencimento ?? "") !== String(mergedSettings.msgLembretePreVencimento ?? "") ||
      String(currentSettings.msgLembreteVenceHoje ?? "") !== String(mergedSettings.msgLembreteVenceHoje ?? "") ||
      String(currentSettings.msgLembreteCongelado ?? "") !== String(mergedSettings.msgLembreteCongelado ?? "") ||
      String(currentSettings.msgLembreteConfirmacao ?? "") !== String(mergedSettings.msgLembreteConfirmacao ?? "") ||
      String(currentSettings.msgLembreteVencido ?? "") !== String(mergedSettings.msgLembreteVencido ?? "") ||
      String(currentSettings.diasLembreteAntecipado ?? "3") !== String(mergedSettings.diasLembreteAntecipado ?? "3") ||
      JSON.stringify(currentSettings.msgTelefones || {}) !== JSON.stringify(mergedSettings.msgTelefones || {}) ||
      JSON.stringify(currentSettings.customWhatsAppTemplates || []) !== JSON.stringify(mergedSettings.customWhatsAppTemplates || []);

    if (!db) {
      mockSettings = {
        ...mergedSettings,
        ...(mockSettings?.adminCredential ? { adminCredential: mockSettings.adminCredential } : {}),
      };
      syncData();
    } else {
      await setDoc(doc(db, "admin_settings", "1"), sanitizeForFirestore(payloadToSave), { merge: true });
      await setDoc(
        doc(db, "public_settings", "1"),
        sanitizeForFirestore({
          ...pickPublicSettings(mergedSettings),
          updatedAt: new Date().toISOString(),
        }),
        { merge: true },
      );
      invalidateSettingsCache();
      cachedServerSettings = mergedSettings;
      lastSettingsFetchTime = Date.now();
    }

    let refreshedQueueCount = 0;
    if (waConfigChanged) {
      try {
        const todayISO = getBrazilTodayISO();
        const existingLogs = await loadScheduleLogsFromStore();
        const todayEditableLogs = existingLogs.filter(
          (l) => l.dateISO === todayISO && (l.status === "pendente" || l.status === "erro"),
        );

        if (todayEditableLogs.length > 0) {
          const clients = await loadAllClientsForSchedule();
          const evalSettings = {
            ...mergedSettings,
            autoScheduleConfig: {
              ...normalizeAutoScheduleConfig(mergedSettings.autoScheduleConfig),
              enabled: true,
              enviarPreVencimento: true,
              preVencimentoModo: "janela" as const,
              enviarVenceHoje: true,
              enviarVencido: true,
              frequenciaVencidoDias: "1" as const,
              enviarCongelado: true,
              frequenciaCongeladoDias: "1" as const,
              incluirEmprestimos: true,
              incluirLembretesAbater: true,
            },
          };
          const candidates = evaluateAutoScheduleNotifications(clients, evalSettings, todayISO);
          const candidateById = new Map(candidates.map((c) => [c.id, c]));
          const refreshedItems: ScheduledWhatsAppNotification[] = [];

          for (const existing of todayEditableLogs) {
            const candidate = candidateById.get(existing.id);
            if (!candidate) continue;
            const changed =
              existing.message !== candidate.message ||
              existing.phone !== candidate.phone ||
              existing.phoneDigits !== candidate.phoneDigits ||
              Boolean(existing.hasCustomPhone) !== Boolean(candidate.hasCustomPhone) ||
              existing.valor !== candidate.valor ||
              existing.valorDivida !== candidate.valorDivida ||
              existing.dias !== candidate.dias;
            if (!changed) continue;
            refreshedItems.push({
              ...existing,
              message: candidate.message,
              phone: candidate.phone,
              phoneDigits: candidate.phoneDigits,
              hasCustomPhone: candidate.hasCustomPhone,
              valor: candidate.valor,
              valorDivida: candidate.valorDivida,
              dias: candidate.dias,
            });
          }

          if (refreshedItems.length > 0) {
            await saveScheduleLogsBatchToStore(refreshedItems);
            refreshedQueueCount = refreshedItems.length;
            broadcastUpdate("AUTO_SCHEDULE_BULK_UPDATE", {
              dateISO: todayISO,
              refreshed: refreshedQueueCount,
            });
          }
        }
      } catch (refreshErr) {
        console.warn("Failed to refresh pending WhatsApp queue after settings update:", refreshErr);
      }
    }

    broadcastUpdate('UPDATE_SETTINGS');
    return { status: 200, body: { success: true, refreshedQueueCount, settings: mergedSettings } };
    });
    return res.status(result.status).json(result.body);
  } catch (error) {
    console.error("Error updating settings:", error);
    res.status(500).json({ error: "Falha ao atualizar configurações" });
  }
});

const resolveDistDir = (): string => {
  const candidates = [
    path.join(process.cwd(), "dist"),
    typeof __dirname === "string" ? __dirname : "",
    typeof __dirname === "string" ? path.join(__dirname, "dist") : "",
  ].filter(Boolean);
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, "index.html"))) {
      return dir;
    }
  }
  return path.join(process.cwd(), "dist");
};

const getServerAppVersion = (): { buildId: string; builtAt: string } => {
  try {
    const versionFile = path.join(resolveDistDir(), "version.json");
    if (fs.existsSync(versionFile)) {
      const parsed = JSON.parse(fs.readFileSync(versionFile, "utf8"));
      if (parsed && typeof parsed.buildId === "string" && parsed.buildId.trim()) {
        return {
          buildId: parsed.buildId.trim(),
          builtAt: typeof parsed.builtAt === "string" ? parsed.builtAt : "",
        };
      }
    }
  } catch {
    // ignore version file read errors
  }
  return { buildId: "dev", builtAt: "" };
};

// applyNoStoreHeaders defined above for API and static routes

app.get("/api/app-version", (_req, res) => {
  applyNoStoreHeaders(res);
  res.json(getServerAppVersion());
});

app.get("/api/sysinfo", (_req, res) => {
  applyNoStoreHeaders(res);
  const appVersion = getServerAppVersion();
  const engine = db?.isCloudSql ? "cloudsql" : db ? "firestore" : "local";
  const dbLabel =
    engine === "cloudsql"
      ? "Cloud SQL (Principal)"
      : engine === "firestore"
        ? `Firestore (${firebaseProjectId})`
        : "Armazenamento Local";
  res.json({
    hasDb: !!db,
    engine,
    dbLabel,
    buildId: appVersion.buildId,
    builtAt: appVersion.builtAt,
  });
});

function sanitizeClientForList(c: any) {
  const shallow = { ...c };
  if (Array.isArray(shallow.arquivos)) {
    shallow.arquivos = shallow.arquivos.map((a: any) => {
      if (typeof a === 'string') {
        return a.startsWith('data:') ? { name: 'Comprovante', type: 'image/jpeg' } : a;
      }
      if (a && typeof a === 'object') {
        const { url, preview, ...rest } = a;
        return {
          ...rest,
          url: typeof url === 'string' && url.startsWith('http') ? url : undefined,
          hasAttachment: !!(url || preview)
        };
      }
      return a;
    });
  }
  return shallow;
}

async function refreshClientsListFromStore(): Promise<any[]> {
  if (inFlightClientsRefreshPromise) {
    return inFlightClientsRefreshPromise;
  }
  inFlightClientsRefreshPromise = (async () => {
    const now = Date.now();
    if (db?.readClientsLightweight) {
      const liteRows = await db.readClientsLightweight();
      const rawLite = liteRows
        .map((d: any) => mergeClientDocData(d.id, d.data))
        .sort(
          (a: any, b: any) =>
            new Date(b.dataCadastro || 0).getTime() - new Date(a.dataCadastro || 0).getTime(),
        );
      const parsedClients = rawLite.map(sanitizeClientForList);
      // Do NOT store stripped rawLite into cachedRawClientsList (login/raw cache requires full attachment URLs)
      cachedRawClientsList = null;
      cachedClientsList = parsedClients;
      lastKnownClientsList = parsedClients;
      lastClientsFetchTime = now;
      return parsedClients;
    }

    const querySnapshot = await getDocs(collection(db, "clients"));
    const rawClients = querySnapshot.docs
      .map((doc: any) => mergeClientDocData(doc.id, doc.data()))
      .sort((a: any, b: any) => new Date(b.dataCadastro || 0).getTime() - new Date(a.dataCadastro || 0).getTime());
    const parsedClients = rawClients.map(sanitizeClientForList);

    cachedRawClientsList = rawClients;
    lastKnownRawClientsList = rawClients;
    cachedClientsList = parsedClients;
    lastKnownClientsList = parsedClients;
    lastClientsFetchTime = now;
    return parsedClients;
  })().finally(() => {
    inFlightClientsRefreshPromise = null;
  });
  return inFlightClientsRefreshPromise;
}

// Get All Clients (Protected)
app.get("/api/clients", requireAdmin, async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  try {
    const now = Date.now();
    const forceFresh = req.query.fresh === '1' || req.query.fresh === 'true';
    if (!forceFresh && cachedClientsList && (now - lastClientsFetchTime) < CLIENTS_CACHE_TTL_MS) {
      return res.json(cachedClientsList);
    }

    if (!db) {
      const parsedMock = mockClients.map((c) => sanitizeClientForList(mergeClientDocData(c.id, c)))
        .sort((a, b) => new Date(b.dataCadastro).getTime() - new Date(a.dataCadastro).getTime());

      cachedClientsList = parsedMock;
      lastKnownClientsList = parsedMock;
      lastClientsFetchTime = now;
      return res.json(parsedMock);
    }

    const parsedClients = await refreshClientsListFromStore();
    res.json(parsedClients);
  } catch (error) {
    console.error("Error fetching clients:", error);
    if (lastKnownClientsList) {
      return res.json(lastKnownClientsList);
    }
    if (isFirestoreQuotaError(error)) {
      return res.status(503).json({
        error: "Limite diário de leitura do banco de dados atingido. Aguarde a renovação da cota ou tente novamente em instantes.",
        code: "QUOTA_EXCEEDED",
      });
    }
    res.status(500).json({ error: "Falha ao buscar clientes" });
  }
});

// Get Single Client (Admin or owning client session)
app.get("/api/clients/:id", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  try {
    const { id } = req.params;
    if (!id || typeof id !== "string" || id.includes("/") || id.length > 128) {
      return res.status(400).json({ error: "ID de cliente inválido" });
    }
    const isAdmin = isAdminRequest(req);
    const clientSession = isAdmin ? null : isAuthorizedClientRequest(req, id);
    if (!isAdmin && !clientSession) {
      return res.status(403).json({ error: "Acesso negado" });
    }

    const isLite = req.query.lite === '1' || req.query.lite === 'true';

    if (!db) {
      const client = mockClients.find((c) => c.id === id);
      if (client) {
        const merged = mergeClientDocData(client.id, client);
        if (!isAdmin && normalizeCpfDigits(merged.cpf) !== normalizeCpfDigits(clientSession!.cpf)) {
          return res.status(403).json({ error: "Acesso negado" });
        }
        return res.json(isLite ? sanitizeClientForList(merged) : merged);
      }
      return res.status(404).json({ error: "Cliente não encontrado" });
    }

    if (isLite && db?.readSingleClientLightweight) {
      const liteData = await db.readSingleClientLightweight(id);
      if (!liteData) {
        return res.status(404).json({ error: "Cliente não encontrado" });
      }
      const mergedLite = mergeClientDocData(id, liteData);
      if (!isAdmin && normalizeCpfDigits(mergedLite.cpf) !== normalizeCpfDigits(clientSession!.cpf)) {
        return res.status(403).json({ error: "Acesso negado" });
      }
      return res.json(mergedLite);
    }

    const docRef = doc(db, "clients", id);
    const docSnap = await getDoc(docRef);
    if (!docSnap.exists()) {
      return res.status(404).json({ error: "Cliente não encontrado" });
    }
    const merged = mergeClientDocData(docSnap.id, docSnap.data());

    if (!isAdmin && normalizeCpfDigits(merged.cpf) !== normalizeCpfDigits(clientSession!.cpf)) {
      return res.status(403).json({ error: "Acesso negado" });
    }
    
    res.json(merged);
  } catch (error) {
    console.error("Error fetching client:", error);
    res.status(500).json({ error: "Falha ao buscar cliente" });
  }
});

async function processClientFiles(client: any) {
  const arraysToProcess = [];
  if (client.arquivos && Array.isArray(client.arquivos)) arraysToProcess.push(client.arquivos);
  if (client.dados && client.dados.arquivos && Array.isArray(client.dados.arquivos)) arraysToProcess.push(client.dados.arquivos);
  
  for (const arr of arraysToProcess) {
    for (let i = 0; i < arr.length; i++) {
      const arquivo = arr[i];
      if (arquivo.url && arquivo.url.startsWith('data:')) {
        try {
          if (storage) {
             const safeFileName = String(arquivo.name || 'file').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
             const fileRef = ref(storage, `clients/${client.id}/${Date.now()}_${safeFileName}`);
             await uploadString(fileRef, arquivo.url, 'data_url');
             const downloadURL = await getDownloadURL(fileRef);
             arquivo.url = downloadURL;
          }
        } catch (error: any) {
          if (error?.code === 404 || String(error?.message || '').includes('does not exist')) {
            storage = null;
          } else {
            console.warn("Storage upload skipped for client file:", error?.message || String(error));
          }
        }
      }
    }
  }
  return client;
}

const sanitizePublicSubmittedSimulations = (clientObj: any) => {
  const sanitizeSim = (sim: any) => {
    if (!sim || typeof sim !== "object") return sim;
    const copy = { ...sim, status: "pendente" };
    delete copy.clientAccepted;
    delete copy.observacoesAdmin;
    if (Array.isArray(copy.parcelas)) {
      copy.parcelas = copy.parcelas.map((p: any) => ({ ...p, paga: false, status: "pendente" }));
    }
    return copy;
  };
  if (Array.isArray(clientObj.simulacoes)) {
    clientObj.simulacoes = clientObj.simulacoes.map(sanitizeSim);
  }
  if (clientObj.simulacao && typeof clientObj.simulacao === "object") {
    clientObj.simulacao = sanitizeSim(clientObj.simulacao);
  }
};

// Add New Client (Public, for registration; admin requests may pre-approve)
app.post("/api/clients", async (req, res) => {
  try {
    const isAdmin = isAdminRequest(req);
    const client = { ...(req.body || {}) };
    if (!client || typeof client.cpf !== "string" || !client.cpf.trim()) {
      return res.status(400).json({ error: "CPF é obrigatório" });
    }
    const formattedCpf = normalizeCpfDigits(client.cpf);
    if (formattedCpf.length !== 11) {
      return res.status(400).json({ error: "CPF inválido" });
    }
    const safeId =
      isAdmin && typeof client.id === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(client.id)
        ? client.id
        : crypto.randomUUID();
    client.id = safeId;

    if (!isAdmin) {
      sanitizePublicSubmittedSimulations(client);
    }

    if (!db) {
      if (mockClients.some((c) => c.id === safeId)) {
        return res.status(409).json({ error: "ID de cliente já cadastrado" });
      }
      const duplicate = findClientInArrayByCpf(mockClients, formattedCpf);
      if (duplicate) {
        return res.status(409).json({
          error: "Este CPF já possui cadastro! Entre na área do cliente usando seu CPF.",
          code: "CPF_EXISTS",
        });
      }
      const savedClient = { ...mergeClientDocData(safeId, client), id: safeId, cpf: formattedCpf };
      mockClients.push(savedClient);
      syncData();
      invalidateClientsCache();
      const valorSol =
        savedClient.simulacoes?.[0]?.valorSolicitado ||
        savedClient.simulacao?.valorSolicitado ||
        savedClient.valorSolicitado ||
        null;
      broadcastUpdate('UPDATE_CLIENTS');
      broadcastUpdate('NEW_CLIENT', {
        id: savedClient.id,
        nomeCompleto: savedClient.nomeCompleto,
        cpf: savedClient.cpf,
        telefone: savedClient.telefone,
        valorSolicitado: valorSol,
        dataCadastro: savedClient.dataCadastro || new Date().toISOString(),
        timestamp: new Date().toISOString(),
      });
      void notifyNewClientPush({
        id: savedClient.id,
        nomeCompleto: savedClient.nomeCompleto,
        cpf: savedClient.cpf,
        valorSolicitado: valorSol,
      });
      return res.status(201).json({
        ...savedClient,
        clientToken: createClientSessionToken(savedClient.id, formattedCpf),
      });
    }
    
    // Check if CPF already exists (normalized digits or masked)
    const q = query(collection(db, "clients"), where("cpf", "==", formattedCpf));
    let querySnapshot = await getDocs(q);
    if (querySnapshot.empty) {
      const maskedCpf = formatCpfMask(formattedCpf);
      if (maskedCpf !== formattedCpf) {
        const qMasked = query(collection(db, "clients"), where("cpf", "==", maskedCpf));
        querySnapshot = await getDocs(qMasked);
      }
    }
    if (!querySnapshot.empty) {
      return res.status(409).json({
        error: "Este CPF já possui cadastro! Entre na área do cliente usando seu CPF.",
        code: "CPF_EXISTS",
      });
    }
    
    // Convert DD/MM/YYYY to YYYY-MM-DD for sorting
    let pgDate = new Date().toISOString();
    if (client.dataCadastro) {
      if (client.dataCadastro.includes('/')) {
        const [day, month, year] = client.dataCadastro.split('/');
        if (day && month && year) {
          pgDate = `${year}-${month}-${day}`;
        }
      } else if (client.dataCadastro.includes('-')) {
        pgDate = client.dataCadastro;
      }
    }
    
    // Process files (upload to Firebase Storage)
    const processedClient = await processClientFiles(client);
    const { arquivos: processedArquivos, ...dadosWithoutArquivos } = processedClient;
    const savedDoc = sanitizeForFirestore({
      id: safeId,
      nomeCompleto: client.nomeCompleto,
      cpf: formattedCpf,
      dataCadastro: pgDate,
      arquivos: Array.isArray(processedArquivos) ? processedArquivos : [],
      dados: dadosWithoutArquivos,
    });

    await setDoc(doc(db, "clients", safeId), savedDoc);

    upsertClientInCache(mergeClientDocData(safeId, savedDoc));
    const valorSol =
      client.simulacoes?.[0]?.valorSolicitado ||
      client.simulacao?.valorSolicitado ||
      client.valorSolicitado ||
      null;
    broadcastUpdate('UPDATE_CLIENTS', { clientId: safeId });
    broadcastUpdate('NEW_CLIENT', {
      id: safeId,
      nomeCompleto: client.nomeCompleto,
      cpf: formattedCpf,
      telefone: client.telefone,
      valorSolicitado: valorSol,
      dataCadastro: pgDate,
      timestamp: new Date().toISOString(),
    });
    void notifyNewClientPush({
      id: safeId,
      nomeCompleto: client.nomeCompleto,
      cpf: formattedCpf,
      valorSolicitado: valorSol,
    });
    res.status(201).json({
      success: true,
      id: safeId,
      clientToken: createClientSessionToken(safeId, formattedCpf),
    });
  } catch (error: any) {
    console.error("Error saving client:", error);
    res.status(500).json({ error: "Falha ao salvar cliente", details: error.message || error });
  }
});

const enforceNonAdminClientUpdateBoundaries = (prevClientData: any, nextClientData: any) => {
  const prevSims: any[] = Array.isArray(prevClientData?.simulacoes)
    ? prevClientData.simulacoes
    : prevClientData?.simulacao
      ? [prevClientData.simulacao]
      : [];
  const nextSims: any[] = Array.isArray(nextClientData?.simulacoes) ? nextClientData.simulacoes : [];

  const prevBySignature = new Map<string, any>();
  for (const s of prevSims) {
    const key = `${String(s?.dataCriacao || "")}::${String(s?.valorSolicitado || "")}`;
    prevBySignature.set(key, s);
  }

  for (const sim of nextSims) {
    const key = `${String(sim?.dataCriacao || "")}::${String(sim?.valorSolicitado || "")}`;
    const prevMatch = prevBySignature.get(key);
    // Clients cannot self-approve a simulation or mark unpaid installments as paid
    if (!prevMatch) {
      if (sim?.status === "aprovado") {
        sim.status = "pendente";
        delete sim.clientAccepted;
      }
      if (Array.isArray(sim?.parcelas)) {
        sim.parcelas = sim.parcelas.map((p: any) => ({ ...p, paga: false, status: "pendente" }));
      }
    } else {
      if (prevMatch.status !== "aprovado" && sim.status === "aprovado") {
        sim.status = prevMatch.status || "pendente";
      }
      if (Array.isArray(sim?.parcelas) && Array.isArray(prevMatch?.parcelas)) {
        sim.parcelas = sim.parcelas.map((p: any, idx: number) => {
          const prevP = prevMatch.parcelas[idx];
          if (!prevP?.paga && p?.paga) {
            return { ...p, paga: false, status: prevP?.status || "pendente" };
          }
          return p;
        });
      }
    }
  }
};

const restoreMissingAttachmentUrls = (incomingArquivos: any[], existingArquivos: any[]) => {
  if (!Array.isArray(incomingArquivos) || incomingArquivos.length === 0) {
    return Array.isArray(existingArquivos) ? existingArquivos : [];
  }
  if (!Array.isArray(existingArquivos) || existingArquivos.length === 0) {
    return incomingArquivos;
  }
  return incomingArquivos.map((item: any, idx: number) => {
    if (!item || typeof item !== "object" || item.url) return item;
    const matched =
      existingArquivos.find(
        (ex: any) =>
          ex &&
          typeof ex === "object" &&
          ex.url &&
          ((item.name && ex.name === item.name && (!item.type || ex.type === item.type)) ||
            (item.category && ex.category === item.category && ex.name === item.name)),
      ) ||
      (existingArquivos[idx] && typeof existingArquivos[idx] === "object" && existingArquivos[idx].url
        ? existingArquivos[idx]
        : null);
    if (matched?.url) {
      const { hasAttachment: _ignored, ...restItem } = item;
      return { ...matched, ...restItem, url: matched.url };
    }
    return item;
  });
};

const clientWriteQueues = new Map<string, Promise<any>>();
const enqueueClientWrite = <T>(clientId: string, fn: () => Promise<T>): Promise<T> => {
  const prev = clientWriteQueues.get(clientId) || Promise.resolve();
  const next = prev.then(fn, fn);
  const tail = next.catch(() => {}).finally(() => {
    if (clientWriteQueues.get(clientId) === tail) {
      clientWriteQueues.delete(clientId);
    }
  });
  clientWriteQueues.set(clientId, tail);
  return next;
};

// Update Client (Admin or authenticated owning client session)
app.put("/api/clients/:id", async (req, res) => {
  try {
    const { id } = req.params;
    if (!id || typeof id !== "string" || id.includes("/") || id.length > 128) {
      return res.status(400).json({ error: "ID de cliente inválido" });
    }
    const isAdmin = isAdminRequest(req);
    const clientSession = isAdmin ? null : isAuthorizedClientRequest(req, id);
    if (!isAdmin && !clientSession) {
      return res.status(403).json({ error: "Não autorizado" });
    }

    const result = await enqueueClientWrite(id, async () => {
    if (!db) {
      const idx = mockClients.findIndex(c => c.id === id);
      if (idx === -1) {
        return { status: 404, body: { error: "Cliente não encontrado" } };
      }
      const existing = mergeClientDocData(id, mockClients[idx]);
      let nextBody = { ...(req.body || {}) };
      if (!isAdmin) {
        if (normalizeCpfDigits(existing.cpf) !== normalizeCpfDigits(clientSession!.cpf)) {
          return { status: 403, body: { error: "Não autorizado" } };
        }
        nextBody.cpf = existing.cpf;
        enforceNonAdminClientUpdateBoundaries(existing, nextBody);
      } else if (nextBody.cpf) {
        nextBody.cpf = normalizeCpfDigits(nextBody.cpf);
      }
      nextBody.arquivos = restoreMissingAttachmentUrls(nextBody.arquivos, existing.arquivos || []);
      const mergedUpdated = { ...existing, ...nextBody, id };
      delete mergedUpdated.dados;
      mockClients[idx] = mergedUpdated;
      syncData();
      invalidateClientsCache();
      broadcastUpdate('UPDATE_CLIENTS', { clientId: id });
      if (!isAdmin) {
        broadcastUpdate('CLIENT_DATA_UPDATED', {
          id,
          nomeCompleto: nextBody.nomeCompleto || existing.nomeCompleto || "Cliente",
          cpf: existing.cpf || "",
          dataAtualizacaoDados: nextBody.dataAtualizacaoDados || new Date().toISOString(),
          timestamp: new Date().toISOString(),
        });
      }
      return { status: 200, body: { success: true, id } };
    }

    let client = { ...(req.body || {}) };
    const preserveExistingAttachments = Boolean(client._preserveExistingAttachments);
    const syncArquivos = Boolean(client._syncArquivos);
    delete client._preserveExistingAttachments;
    delete client._syncArquivos;
    if (client.cpf) {
      client.cpf = normalizeCpfDigits(client.cpf);
    }

    const docRef = doc(db, "clients", id);

    // Fast path for Cloud SQL when attachments are untouched (installments, approvals, freeze, notes, etc.)
    if (preserveExistingAttachments && db?.writeClientDocPreserveArquivos && db?.readSingleClientLightweight) {
      const existingLite = await db.readSingleClientLightweight(id);
      if (!isAdmin) {
        if (!existingLite) {
          return { status: 404, body: { error: "Cliente não encontrado" } };
        }
        const existingMerged = mergeClientDocData(id, existingLite);
        if (normalizeCpfDigits(existingMerged.cpf) !== normalizeCpfDigits(clientSession!.cpf)) {
          return { status: 403, body: { error: "Não autorizado" } };
        }
        client.cpf = normalizeCpfDigits(existingMerged.cpf);
        enforceNonAdminClientUpdateBoundaries(existingMerged, client);
      }

      if (existingLite) {
        const prevDadosObj: any =
          existingLite.dados && typeof existingLite.dados === "object" ? existingLite.dados : {};
        const existingUpdateDate =
          prevDadosObj?.dataAtualizacaoDados || existingLite.dataAtualizacaoDados || "";

        const updateData: any = {
          ...client,
          ...(client.dataAtualizacaoDados
            ? { dataAtualizacaoDados: String(client.dataAtualizacaoDados).slice(0, 64) }
            : existingUpdateDate
              ? { dataAtualizacaoDados: String(existingUpdateDate).slice(0, 64) }
              : {}),
        };
        if (updateData.dataCadastro && typeof updateData.dataCadastro === "string" && updateData.dataCadastro.includes('/')) {
          const parts = updateData.dataCadastro.split('/');
          if (parts.length === 3) {
            updateData.dataCadastro = `${parts[2]}-${parts[1]}-${parts[0]}`;
          }
        }
        const sanitized = sanitizeForFirestore(updateData);
        const topLevelFields = ['id', 'nomeCompleto', 'cpf', 'dataCadastro', 'dataAtualizacaoDados', 'fichaVisualizada', 'arquivos'];
        const dados: any = {};
        const finalData: any = {};
        for (const key of Object.keys(sanitized)) {
          if (key === 'arquivos') continue;
          if (topLevelFields.includes(key)) {
            finalData[key] = sanitized[key];
          } else {
            dados[key] = sanitized[key];
          }
        }
        finalData.dados = dados;

        const prevSims = prevDadosObj?.simulacoes || existingLite.simulacoes || [];
        const newSims = dados.simulacoes || finalData.simulacoes || [];
        if (prevSims.length > newSims.length || prevSims.some((ps: any, idx: number) => ps.anotacoes && !newSims[idx]?.anotacoes)) {
          const now = new Date();
          void db.collection("audit_history").add({
            type: "simulation_or_note_modified",
            clientId: id,
            clientName: finalData.nomeCompleto || existingLite.nomeCompleto || "Cliente",
            timestamp: now.toISOString(),
            data: now.toISOString().split("T")[0],
            hora: now.toTimeString().split(" ")[0].slice(0, 5),
            previousSimulacoes: prevSims,
            newSimulacoes: newSims,
          }).catch(() => {});
        }

        const didUpdate = await db.writeClientDocPreserveArquivos(id, finalData);
        if (didUpdate) {
          const mergedCacheObj = mergeClientDocData(id, {
            ...finalData,
            arquivos: existingLite.arquivos || [],
          });
          upsertClientInCache(mergedCacheObj);
          broadcastUpdate('UPDATE_CLIENTS', { clientId: id });
          if (!isAdmin) {
            broadcastUpdate('CLIENT_DATA_UPDATED', {
              id,
              nomeCompleto: finalData.nomeCompleto || existingLite.nomeCompleto || "Cliente",
              cpf: finalData.cpf || existingLite.cpf || "",
              dataAtualizacaoDados: finalData.dataAtualizacaoDados || new Date().toISOString(),
              timestamp: new Date().toISOString(),
            });
          }
          return { status: 200, body: { success: true, id } };
        }
      }
    }

    const docSnap = await getDoc(docRef);
    if (!isAdmin) {
      if (!docSnap.exists()) {
        return { status: 404, body: { error: "Cliente não encontrado" } };
      }
      const existingMerged = mergeClientDocData(docSnap.id, docSnap.data());
      if (normalizeCpfDigits(existingMerged.cpf) !== normalizeCpfDigits(clientSession!.cpf)) {
        return { status: 403, body: { error: "Não autorizado" } };
      }
      client.cpf = normalizeCpfDigits(existingMerged.cpf);
      enforceNonAdminClientUpdateBoundaries(existingMerged, client);
    }
    let existingArquivos = [];
    if (docSnap.exists()) {
        const d = docSnap.data();
        if (d.arquivos) {
           existingArquivos = d.arquivos;
        } else if (d.dados && typeof d.dados === 'string') {
           const p = JSON.parse(d.dados);
           if (p.arquivos) existingArquivos = p.arquivos;
        } else if (d.dados && d.dados.arquivos) {
           existingArquivos = d.dados.arquivos;
        }
    }
    
    if ((client.arquivos && client.arquivos.length > 0) || (client.dados && client.dados.arquivos && client.dados.arquivos.length > 0)) {
       if (Array.isArray(client.arquivos)) {
         client.arquivos = restoreMissingAttachmentUrls(client.arquivos, existingArquivos);
       }
       if (client.dados && Array.isArray(client.dados.arquivos)) {
         client.dados.arquivos = restoreMissingAttachmentUrls(client.dados.arquivos, existingArquivos);
       }
       client = await processClientFiles(client);
    } else if (syncArquivos && Array.isArray(client.arquivos)) {
       client.arquivos = [];
    } else {
       client.arquivos = existingArquivos;
    }
    
    const prevDataSnapshot = docSnap.exists() ? docSnap.data() : null;
    let prevDadosObj: any = {};
    if (prevDataSnapshot?.dados) {
      if (typeof prevDataSnapshot.dados === "string") {
        try {
          prevDadosObj = JSON.parse(prevDataSnapshot.dados);
        } catch {
          prevDadosObj = {};
        }
      } else if (typeof prevDataSnapshot.dados === "object") {
        prevDadosObj = prevDataSnapshot.dados;
      }
    }

    const existingUpdateDate =
      prevDadosObj?.dataAtualizacaoDados || prevDataSnapshot?.dataAtualizacaoDados || "";

    let updateData = {
      ...client,
      ...(client.dataAtualizacaoDados
        ? { dataAtualizacaoDados: String(client.dataAtualizacaoDados).slice(0, 64) }
        : existingUpdateDate
          ? { dataAtualizacaoDados: String(existingUpdateDate).slice(0, 64) }
          : {}),
    };
    
    // Convert date if present
    if (updateData.dataCadastro && updateData.dataCadastro.includes('/')) {
        const parts = updateData.dataCadastro.split('/');
        if (parts.length === 3) {
            updateData.dataCadastro = `${parts[2]}-${parts[1]}-${parts[0]}`;
        }
    }
    
    const sanitized = sanitizeForFirestore(updateData);
    
    // we want to nest everything except top level fields in 'dados' to match the existing schema
    const topLevelFields = ['id', 'nomeCompleto', 'cpf', 'dataCadastro', 'dataAtualizacaoDados', 'fichaVisualizada', 'arquivos'];
    const dados: any = {};
    const finalData: any = {};
    for (const key of Object.keys(sanitized)) {
        if (topLevelFields.includes(key)) {
            finalData[key] = sanitized[key];
        } else {
            dados[key] = sanitized[key];
        }
    }
    delete dados.arquivos;
    finalData.dados = dados;

    if (docSnap.exists()) {
      const prevData = prevDataSnapshot;
      const prevSims = prevDadosObj?.simulacoes || prevData.simulacoes || [];
      const newSims = dados.simulacoes || finalData.simulacoes || [];
      if (prevSims.length > newSims.length || prevSims.some((ps: any, idx: number) => ps.anotacoes && !newSims[idx]?.anotacoes)) {
        const now = new Date();
        void db.collection("audit_history").add({
          type: "simulation_or_note_modified",
          clientId: id,
          clientName: finalData.nomeCompleto || prevData.nomeCompleto || "Cliente",
          timestamp: now.toISOString(),
          data: now.toISOString().split("T")[0],
          hora: now.toTimeString().split(" ")[0].slice(0, 5),
          previousSimulacoes: prevSims,
          newSimulacoes: newSims,
        }).catch(() => {});
      }
    }

    await setDoc(docRef, finalData);
    
    upsertClientInCache(mergeClientDocData(id, finalData));
    broadcastUpdate('UPDATE_CLIENTS', { clientId: id });
    if (!isAdmin) {
      broadcastUpdate('CLIENT_DATA_UPDATED', {
        id,
        nomeCompleto: finalData.nomeCompleto || prevDataSnapshot?.nomeCompleto || "Cliente",
        cpf: finalData.cpf || prevDataSnapshot?.cpf || "",
        dataAtualizacaoDados: finalData.dataAtualizacaoDados || new Date().toISOString(),
        timestamp: new Date().toISOString(),
      });
    }
    return { status: 200, body: { success: true, id } };
    });
    return res.status(result.status).json(result.body);
  } catch (error) {
    console.error("Error updating client:", error);
    res.status(500).json({ error: "Falha ao atualizar cliente" });
  }
});

// Confirm Client Data Update (resets 3-month reminder cycle) (Protected)
app.post("/api/clients/:id/confirm-data-update", requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    if (!id || typeof id !== "string" || id.includes("/")) {
      return res.status(400).json({ error: "ID de cliente inválido" });
    }
    const nowISO = new Date().toISOString();

    if (!db) {
      const idx = mockClients.findIndex((c) => c.id === id);
      if (idx === -1) {
        return res.status(404).json({ error: "Cliente não encontrado" });
      }
      mockClients[idx] = {
        ...mockClients[idx],
        dataAtualizacaoDados: nowISO,
      };
      syncData();
      upsertClientInCache(mergeClientDocData(id, mockClients[idx]));
      broadcastUpdate("UPDATE_CLIENTS", { clientId: id });
      return res.json({ success: true, dataAtualizacaoDados: nowISO });
    }

    const result = await enqueueClientWrite(id, async () => {
      if (db?.fastConfirmClientDataUpdate) {
        const updatedRow = await db.fastConfirmClientDataUpdate(id, nowISO);
        if (!updatedRow) {
          return { status: 404, body: { error: "Cliente não encontrado" } };
        }
        upsertClientInCache(mergeClientDocData(id, updatedRow));
        broadcastUpdate("UPDATE_CLIENTS", { clientId: id });
        return { status: 200, body: { success: true, dataAtualizacaoDados: nowISO } };
      }

      const docRef = doc(db, "clients", id);
      const docSnap = await getDoc(docRef);
      if (!docSnap.exists()) {
        return { status: 404, body: { error: "Cliente não encontrado" } };
      }

      const prevData = docSnap.data();
      let prevDados: any = {};
      if (typeof prevData?.dados === "string") {
        try {
          prevDados = JSON.parse(prevData.dados);
        } catch {
          prevDados = {};
        }
      } else if (prevData?.dados && typeof prevData.dados === "object") {
        prevDados = { ...prevData.dados };
      }

      await setDoc(
        docRef,
        sanitizeForFirestore({
          dataAtualizacaoDados: nowISO,
          dados: {
            ...prevDados,
            dataAtualizacaoDados: nowISO,
          },
        }),
        { merge: true },
      );

      upsertClientInCache(
        mergeClientDocData(id, {
          ...prevData,
          dataAtualizacaoDados: nowISO,
          dados: { ...prevDados, dataAtualizacaoDados: nowISO },
        }),
      );
      broadcastUpdate("UPDATE_CLIENTS", { clientId: id });
      return { status: 200, body: { success: true, dataAtualizacaoDados: nowISO } };
    });
    return res.status(result.status).json(result.body);
  } catch (error) {
    console.error("Error confirming client data update:", error);
    res.status(500).json({ error: "Falha ao confirmar atualização de dados do cliente" });
  }
});

// Mark Client Ficha as Viewed by Admin (Protected)
app.post("/api/clients/:id/view-ficha", requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    if (!id || typeof id !== "string" || id.includes("/") || id.length > 128) {
      return res.status(400).json({ error: "ID de cliente inválido" });
    }
    if (!db) {
      const idx = mockClients.findIndex((c) => c.id === id);
      if (idx !== -1) {
        mockClients[idx].fichaVisualizada = true;
        syncData();
        upsertClientInCache(mergeClientDocData(id, mockClients[idx]));
        broadcastUpdate('UPDATE_CLIENTS', { clientId: id });
      }
      return res.json({ success: true });
    }
    if (db?.fastMarkClientFichaViewed) {
      await db.fastMarkClientFichaViewed(id);
      const existingCached = (cachedClientsList || []).find((c) => c.id === id);
      if (existingCached) {
        upsertClientInCache({ ...existingCached, fichaVisualizada: true });
      }
      broadcastUpdate('UPDATE_CLIENTS', { clientId: id });
      return res.json({ success: true });
    }
    const docRef = doc(db, "clients", id);
    await setDoc(docRef, { fichaVisualizada: true }, { merge: true });
    const existingCached = (cachedClientsList || []).find((c) => c.id === id);
    if (existingCached) {
      upsertClientInCache({ ...existingCached, fichaVisualizada: true });
    }
    broadcastUpdate('UPDATE_CLIENTS', { clientId: id });
    res.json({ success: true });
  } catch (error) {
    console.error("Error marking ficha as viewed:", error);
    res.status(500).json({ error: "Falha ao marcar ficha como visualizada" });
  }
});

// Delete Client (Protected)
app.delete("/api/clients/:id", requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    if (!id || typeof id !== "string" || id.includes("/") || id.length > 128) {
      return res.status(400).json({ error: "ID de cliente inválido" });
    }
    if (!db) {
      const idx = mockClients.findIndex((c) => c.id === id);
      if (idx === -1) {
        return res.status(404).json({ error: "Cliente não encontrado" });
      }
      mockClients = mockClients.filter((c) => c.id !== id);
      syncData();
      removeClientFromCache(id);
      broadcastUpdate('UPDATE_CLIENTS', { clientId: id });
      return res.json({ success: true });
    }

    const clientSnap = await getDoc(doc(db, "clients", id));
    if (clientSnap.exists()) {
      const now = new Date();
      void db.collection("audit_history").add({
        type: "client_deleted",
        clientId: id,
        clientData: clientSnap.data(),
        timestamp: now.toISOString(),
        data: now.toISOString().split("T")[0],
        hora: now.toTimeString().split(" ")[0].slice(0, 5),
      }).catch(() => {});
    }

    await deleteDoc(doc(db, "clients", id));
      
    removeClientFromCache(id);
    broadcastUpdate('UPDATE_CLIENTS', { clientId: id });
    res.json({ success: true });
  } catch (error) {
    console.error("Error deleting client:", error);
    res.status(500).json({ error: "Falha ao excluir cliente" });
  }
});

// Restore Client (Protected)
app.post("/api/clients/:id/restore", requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    if (!id || typeof id !== "string" || id.includes("/") || id.length > 128) {
      return res.status(400).json({ error: "ID de cliente inválido" });
    }
    const clientData = req.body;
    if (!clientData || typeof clientData !== "object") {
      return res.status(400).json({ error: "Dados do cliente inválidos" });
    }
    if (!db) {
      const normalizedClient = mergeClientDocData(id, clientData);
      const idx = mockClients.findIndex((c) => c.id === id);
      if (idx !== -1) {
        mockClients[idx] = normalizedClient;
      } else {
        mockClients.push(normalizedClient);
      }
      syncData();
      upsertClientInCache(normalizedClient);
      broadcastUpdate('UPDATE_CLIENTS', { clientId: id });
      return res.json({ success: true });
    }
    const sanitized = sanitizeForFirestore(clientData);
    await setDoc(doc(db, "clients", id), sanitized);
    upsertClientInCache(mergeClientDocData(id, sanitized));
    broadcastUpdate('UPDATE_CLIENTS', { clientId: id });
    res.json({ success: true });
  } catch (error) {
    console.error("Error restoring client:", error);
    res.status(500).json({ error: "Falha ao restaurar cliente" });
  }
});

// Restore deleted simulations from backup
app.post("/api/admin/restore-deleted-simulations", requireAdmin, async (req, res) => {
  try {
    const { data, horaInicio, horaFim } = req.body || {};
    const { restoreDeletedSimulations } = await import("./restore_deleted_data");
    const result = await restoreDeletedSimulations(false, { data, horaInicio, horaFim });
    if (!db && result.restoredCount > 0) {
      const reloaded = loadData();
      if (Array.isArray(reloaded?.mockClients)) {
        mockClients = reloaded.mockClients;
      }
    }
    invalidateClientsCache();
    broadcastUpdate('UPDATE_CLIENTS');
    res.json({
      success: true,
      message: result.message,
      restoredCount: result.restoredCount,
      details: result.details,
    });
  } catch (error: any) {
    console.error("Error running restore:", error);
    res.status(500).json({ error: error.message || "Falha ao restaurar dados" });
  }
});

// Get Chat Messages (Admin or owning client session)
app.get("/api/chat/:clientId", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  try {
    const { clientId } = req.params;
    if (!clientId || typeof clientId !== "string" || clientId.includes("/") || clientId.length > 128) {
      return res.status(400).json({ error: "ID de cliente inválido" });
    }
    const isAdmin = isAdminRequest(req);
    const clientSession = isAdmin ? null : isAuthorizedClientRequest(req, clientId);
    if (!isAdmin && !clientSession) {
      return res.status(403).json({ error: "Acesso negado" });
    }
    if (!db) {
      const entry = mockChats[clientId];
      const msgs = Array.isArray(entry?.messages) ? [...entry.messages] : [];
      msgs.sort((a, b) => String(a.timestamp || "").localeCompare(String(b.timestamp || "")));
      return res.json(msgs);
    }
    const q = query(collection(db, "chats", clientId, "messages"), orderBy("timestamp", "asc"));
    const querySnapshot = await getDocs(q);
    const messages = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    res.json(messages);
  } catch (error) {
    console.error("Error fetching chat:", error);
    res.status(500).json({ error: "Falha ao buscar mensagens" });
  }
});

// Send Chat Message (Admin or owning client session; sender enforced server-side)
app.post("/api/chat/:clientId", async (req, res) => {
  try {
    const { clientId } = req.params;
    if (!clientId || typeof clientId !== "string" || clientId.includes("/") || clientId.length > 128) {
      return res.status(400).json({ error: "ID de cliente inválido" });
    }
    const isAdmin = isAdminRequest(req);
    const clientSession = isAdmin ? null : isAuthorizedClientRequest(req, clientId);
    if (!isAdmin && !clientSession) {
      return res.status(403).json({ error: "Acesso negado" });
    }
    const rawText = typeof req.body?.text === "string" ? req.body.text.trim() : "";
    if (!rawText || rawText.length > 5000) {
      return res.status(400).json({ error: "Mensagem inválida ou muito longa." });
    }
    const effectiveSender = isAdmin ? "admin" : "client";
    const clientName = typeof req.body?.clientName === "string" ? req.body.clientName.slice(0, 120) : "";

    const message = {
      text: rawText,
      sender: effectiveSender,
      timestamp: new Date().toISOString(),
      read: false
    };

    if (!db) {
      const id = crypto.randomUUID();
      const savedMessage = { id, ...message };
      const existingEntry = mockChats[clientId] || { summary: { id: clientId, clientId }, messages: [] };
      const prevSummary = existingEntry.summary || { id: clientId, clientId };
      const updatedSummary = {
        ...prevSummary,
        id: clientId,
        clientId,
        lastMessage: rawText,
        lastMessageTimestamp: message.timestamp,
        lastSender: effectiveSender,
        unreadAdmin: effectiveSender === "client" ? (Number(prevSummary.unreadAdmin) || 0) + 1 : 0,
        unreadClient: effectiveSender === "admin" ? (Number(prevSummary.unreadClient) || 0) + 1 : 0,
        ...(clientName ? { clientName } : {}),
      };
      mockChats[clientId] = {
        summary: updatedSummary,
        messages: [...(Array.isArray(existingEntry.messages) ? existingEntry.messages : []), savedMessage],
      };
      syncData();
      invalidateChatsCache();
      broadcastUpdate('CHAT_UPDATE', { clientId, newMessage: true, sender: effectiveSender });
      return res.json(savedMessage);
    }
    
    // Add to subcollection
    const docRef = await addDoc(collection(db, "chats", clientId, "messages"), message);
    
    // Also update a summary document for the admin to see unread counts
    const chatDocRef = doc(db, "chats", clientId);
    
    const updateData: any = {
      lastMessage: rawText,
      lastMessageTimestamp: message.timestamp,
      lastSender: effectiveSender,
      unreadAdmin: effectiveSender === 'client' ? increment(1) : 0,
      unreadClient: effectiveSender === 'admin' ? increment(1) : 0,
    };
    
    if (clientName) {
      updateData.clientName = clientName;
    }

    await setDoc(chatDocRef, updateData, { merge: true });
    invalidateChatsCache();

    broadcastUpdate('CHAT_UPDATE', { clientId, newMessage: true, sender: effectiveSender });
    res.json({ id: docRef.id, ...message });
  } catch (error) {
    console.error("Error sending message:", error);
    res.status(500).json({ error: "Falha ao enviar mensagem" });
  }
});

// Mark messages as read (Admin or owning client session; reader enforced server-side)
app.put("/api/chat/:clientId/read", async (req, res) => {
  try {
    const { clientId } = req.params;
    if (!clientId || typeof clientId !== "string" || clientId.includes("/") || clientId.length > 128) {
      return res.status(400).json({ error: "ID de cliente inválido" });
    }
    const isAdmin = isAdminRequest(req);
    const clientSession = isAdmin ? null : isAuthorizedClientRequest(req, clientId);
    if (!isAdmin && !clientSession) {
      return res.status(403).json({ error: "Acesso negado" });
    }
    const effectiveReader = isAdmin ? "admin" : "client";

    if (!db) {
      const entry = mockChats[clientId];
      if (entry) {
        const targetSender = effectiveReader === "admin" ? "client" : "admin";
        entry.messages = (entry.messages || []).map((m) =>
          m.sender === targetSender && !m.read ? { ...m, read: true } : m,
        );
        entry.summary = {
          ...(entry.summary || { id: clientId, clientId }),
          ...(effectiveReader === "admin" ? { unreadAdmin: 0 } : { unreadClient: 0 }),
        };
        syncData();
        invalidateChatsCache();
      }
      broadcastUpdate('CHAT_READ', { clientId, reader: effectiveReader });
      return res.json({ success: true });
    }
    
    // Reset unread count
    const updateData = effectiveReader === 'admin' ? { unreadAdmin: 0 } : { unreadClient: 0 };
    await setDoc(doc(db, "chats", clientId), updateData, { merge: true });
    
    // Update individual messages
    const messagesRef = collection(db, "chats", clientId, "messages");
    const q = query(messagesRef, where("sender", "==", effectiveReader === 'admin' ? 'client' : 'admin'), where("read", "==", false));
    const querySnapshot = await getDocs(q);
    
    if (!querySnapshot.empty) {
      const batch = writeBatch(db);
      querySnapshot.forEach((doc) => {
        batch.update(doc.ref, { read: true });
      });
      await batch.commit();
    }
    invalidateChatsCache();
    
    broadcastUpdate('CHAT_READ', { clientId, reader: effectiveReader });
    res.json({ success: true });
  } catch (error) {
    console.error("Error marking as read:", error);
    res.status(500).json({ error: "Falha ao atualizar status" });
  }
});

const CHATS_CACHE_TTL_MS = 20 * 1000;
let cachedChatsList: any[] | null = null;
let lastKnownChatsList: any[] | null = null;
let lastChatsFetchTime = 0;

function invalidateChatsCache() {
  cachedChatsList = null;
  lastChatsFetchTime = 0;
}

// Get all chats summary for admin
app.get("/api/chats", requireAdmin, async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  try {
    if (!db) {
      const chats = Object.entries(mockChats)
        .map(([id, entry]) => ({ id, clientId: id, ...(entry?.summary || {}) }))
        .sort((a: any, b: any) =>
          String(b.lastMessageTimestamp || "").localeCompare(String(a.lastMessageTimestamp || "")),
        );
      return res.json(chats);
    }
    const forceFresh = req.query.fresh === '1' || req.query.fresh === 'true';
    const now = Date.now();
    if (!forceFresh && cachedChatsList && now - lastChatsFetchTime < CHATS_CACHE_TTL_MS) {
      return res.json(cachedChatsList);
    }
    const querySnapshot = await getDocs(collection(db, "chats"));
    const chats = querySnapshot.docs
      .map((doc: any) => ({ id: doc.id, clientId: doc.id, ...doc.data() }))
      .sort((a: any, b: any) =>
        String(b.lastMessageTimestamp || "").localeCompare(String(a.lastMessageTimestamp || "")),
      );
    cachedChatsList = chats;
    lastKnownChatsList = chats;
    lastChatsFetchTime = now;
    res.json(chats);
  } catch (error) {
    console.error("Error fetching chats:", error);
    if (lastKnownChatsList) {
      return res.json(lastKnownChatsList);
    }
    res.status(500).json({ error: "Falha ao buscar chats" });
  }
});

// Delete Chat Message
app.delete("/api/chat/:clientId/messages/:messageId", requireAdmin, async (req, res) => {
  try {
    const { clientId, messageId } = req.params;
    if (
      !clientId || typeof clientId !== "string" || clientId.includes("/") || clientId.length > 128 ||
      !messageId || typeof messageId !== "string" || messageId.includes("/") || messageId.length > 128
    ) {
      return res.status(400).json({ error: "Identificador inválido" });
    }
    if (!db) {
      const entry = mockChats[clientId];
      if (entry) {
        entry.messages = (entry.messages || []).filter((m) => m.id !== messageId);
        const lastMsg = entry.messages[entry.messages.length - 1];
        if (lastMsg) {
          entry.summary = {
            ...(entry.summary || { id: clientId, clientId }),
            lastMessage: lastMsg.text,
            lastMessageTimestamp: lastMsg.timestamp,
            lastSender: lastMsg.sender,
          };
        } else {
          entry.summary = {
            ...(entry.summary || { id: clientId, clientId }),
            lastMessage: "",
            lastMessageTimestamp: "",
          };
        }
        syncData();
        invalidateChatsCache();
      }
      broadcastUpdate('CHAT_UPDATE', { clientId });
      return res.json({ success: true });
    }
    
    await deleteDoc(doc(db, "chats", clientId, "messages", messageId));
    invalidateChatsCache();
    
    broadcastUpdate('CHAT_UPDATE', { clientId });
    res.json({ success: true });
  } catch (error) {
    console.error("Error deleting message:", error);
    res.status(500).json({ error: "Falha ao apagar mensagem" });
  }
});

// Delete Chat
app.delete("/api/chat/:clientId", requireAdmin, async (req, res) => {
  try {
    const { clientId } = req.params;
    if (!clientId || typeof clientId !== "string" || clientId.includes("/") || clientId.length > 128) {
      return res.status(400).json({ error: "ID de cliente inválido" });
    }
    if (!db) {
      delete mockChats[clientId];
      syncData();
      invalidateChatsCache();
      broadcastUpdate('CHAT_UPDATE', { clientId });
      return res.json({ success: true });
    }
    
    // Delete all messages in the subcollection
    const messagesRef = collection(db, "chats", clientId, "messages");
    const querySnapshot = await getDocs(messagesRef);
    
    if (!querySnapshot.empty) {
      const batch = writeBatch(db);
      querySnapshot.forEach((doc) => {
        batch.delete(doc.ref);
      });
      await batch.commit();
    }
    
    // Delete the chat summary document
    await deleteDoc(doc(db, "chats", clientId));
    invalidateChatsCache();
    
    broadcastUpdate('CHAT_UPDATE', { clientId });
    res.json({ success: true });
  } catch (error) {
    console.error("Error deleting chat:", error);
    res.status(500).json({ error: "Falha ao apagar conversa" });
  }
});

// Restore Chat
app.post("/api/chat/:clientId/restore", requireAdmin, async (req, res) => {
  try {
    const { clientId } = req.params;
    if (!clientId || typeof clientId !== "string" || clientId.includes("/") || clientId.length > 128) {
      return res.status(400).json({ error: "ID de cliente inválido" });
    }
    const { chatData, messages } = req.body || {};
    if (!db) {
      mockChats[clientId] = {
        summary: { id: clientId, clientId, ...(chatData || {}) },
        messages: Array.isArray(messages) ? messages : [],
      };
      syncData();
      invalidateChatsCache();
      broadcastUpdate('CHAT_UPDATE', { clientId });
      return res.json({ success: true });
    }
    
    if (chatData) {
      await setDoc(doc(db, "chats", clientId), chatData);
    }
    
    if (messages && messages.length > 0) {
      const batch = writeBatch(db);
      messages.forEach((msg: any) => {
        const msgRef = doc(db, "chats", clientId, "messages", msg.id);
        batch.set(msgRef, msg);
      });
      await batch.commit();
    }
    
    invalidateChatsCache();
    broadcastUpdate('CHAT_UPDATE', { clientId });
    res.json({ success: true });
  } catch (error) {
    console.error("Error restoring chat:", error);
    res.status(500).json({ error: "Falha ao restaurar conversa" });
  }
});

// Restore Message
app.post("/api/chat/:clientId/messages/:messageId/restore", requireAdmin, async (req, res) => {
  try {
    const { clientId, messageId } = req.params;
    if (
      !clientId || typeof clientId !== "string" || clientId.includes("/") || clientId.length > 128 ||
      !messageId || typeof messageId !== "string" || messageId.includes("/") || messageId.length > 128
    ) {
      return res.status(400).json({ error: "Identificador inválido" });
    }
    const messageData = req.body || {};
    if (!db) {
      const entry = mockChats[clientId] || { summary: { id: clientId, clientId }, messages: [] };
      const msgs = Array.isArray(entry.messages) ? [...entry.messages] : [];
      if (!msgs.some((m) => m.id === messageId)) {
        msgs.push({ ...messageData, id: messageId });
        msgs.sort((a, b) => String(a.timestamp || "").localeCompare(String(b.timestamp || "")));
      }
      entry.messages = msgs;
      entry.summary = {
        ...(entry.summary || { id: clientId, clientId }),
        lastMessage: messageData.text || entry.summary?.lastMessage || "",
        lastMessageTimestamp: messageData.timestamp || entry.summary?.lastMessageTimestamp || new Date().toISOString(),
        clientId,
      };
      mockChats[clientId] = entry;
      syncData();
      invalidateChatsCache();
      broadcastUpdate('CHAT_UPDATE', { clientId });
      return res.json({ success: true });
    }
    await setDoc(doc(db, "chats", clientId, "messages", messageId), messageData);
    
    const chatRef = doc(db, "chats", clientId);
    await setDoc(chatRef, {
      lastMessage: messageData.text,
      lastMessageTimestamp: messageData.timestamp,
      clientId: clientId
    }, { merge: true });

    invalidateChatsCache();
    broadcastUpdate('CHAT_UPDATE', { clientId });
    res.json({ success: true });
  } catch (error) {
    console.error("Error restoring message:", error);
    res.status(500).json({ error: "Falha ao restaurar mensagem" });
  }
});

function generateHtmlReport(dbData: any): string {
  let html = `
  <!DOCTYPE html>
  <html lang="pt-BR">
  <head>
    <meta charset="utf-8">
    <title>Relatório de Backup GM-Empréstimo</title>
    <style>
      body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; margin: 20px; color: #333; background-color: #f9fafb; }
      h1, h2 { color: #1a56db; }
      .container { max-width: 1200px; margin: 0 auto; background: white; padding: 20px; border-radius: 8px; box-shadow: 0 1px 3px rgba(0,0,0,0.1); }
      table { width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 14px; }
      th, td { border: 1px solid #e5e7eb; padding: 10px; text-align: left; }
      th { background-color: #f3f4f6; color: #374151; }
      .client-header { background-color: #e5e7eb; font-weight: bold; font-size: 16px; color: #111827; }
      .client-card { margin-bottom: 30px; border: 1px solid #d1d5db; border-radius: 8px; overflow: hidden; }
      .client-card table { margin-bottom: 0; border: none; }
      .client-card th, .client-card td { border-left: none; border-right: none; }
    </style>
  </head>
  <body>
    <div class="container">
      <h1>Relatório de Backup - GM-Empréstimo</h1>
      <p><strong>Data de geração:</strong> ${new Date().toLocaleString('pt-BR')}</p>
      
      <h2>Clientes e Empréstimos</h2>
  `;

  if (dbData.clients && dbData.clients.length > 0) {
    dbData.clients.forEach((client: any) => {
      if (client.id === 'admin-transactions') return;
      html += `
      <div class="client-card">
        <table>
          <tr class="client-header">
            <td colspan="4">👤 Cliente: ${escapeHtml(client.nomeCompleto || client.nome || 'Sem Nome')} (CPF: ${escapeHtml(client.cpf || '-')})</td>
          </tr>
          <tr>
            <td><strong>Celular:</strong> ${escapeHtml(client.telefone || client.celular || '-')}</td>
            <td><strong>Cidade/UF:</strong> ${escapeHtml(client.cidade || '-')} - ${escapeHtml(client.estado || '-')}</td>
            <td><strong>Banco:</strong> ${escapeHtml(client.banco || '-')}</td>
            <td><strong>Chave PIX:</strong> ${escapeHtml(client.chavePix || '-')}</td>
          </tr>
        </table>
      `;

      const loansList =
        Array.isArray(client.emprestimos) && client.emprestimos.length > 0
          ? client.emprestimos
          : Array.isArray(client.simulacoes) && client.simulacoes.length > 0
            ? client.simulacoes
            : client.simulacao
              ? [client.simulacao]
              : [];

      if (loansList.length > 0) {
        html += `
        <div style="padding: 15px; background-color: #f8fafc; border-top: 1px solid #d1d5db;">
          <h4 style="margin-top: 0; color: #475569;">Empréstimos</h4>
          <table style="background: white; border: 1px solid #e2e8f0;">
            <tr>
              <th>Data</th>
              <th>Valor Solicitado</th>
              <th>Parcelas</th>
              <th>Status</th>
            </tr>
        `;
        loansList.forEach((emp: any) => {
          const rawDate = emp.dataEmprestimo || emp.dataCriacao;
          const dataFmt = rawDate ? new Date(rawDate).toLocaleDateString('pt-BR') : '-';
          const valNum = Number(emp.valorSolicitado || emp.valorEmprestimo || 0);
          html += `
            <tr>
              <td>${escapeHtml(dataFmt)}</td>
              <td>R$ ${valNum.toFixed(2)}</td>
              <td>${emp.parcelas ? Number(emp.parcelas.length) : 0} parcelas</td>
              <td>${escapeHtml(emp.status || '-')}</td>
            </tr>
          `;
        });
        html += `
          </table>
        </div>
        `;
      } else {
        html += `<div style="padding: 10px 15px; color: #6b7280; font-style: italic; border-top: 1px solid #d1d5db;">Sem empréstimos registrados.</div>`;
      }
      
      html += `</div>`;
    });
  } else {
    html += `<p>Nenhum cliente encontrado.</p>`;
  }

  html += `
    </div>
  </body>
  </html>
  `;
  return html;
}

// Backup route for admin
app.get("/api/backup", requireAdmin, async (req, res) => {
  try {
    const isJsonOnly = String(req.query?.format || "").toLowerCase() === "json";
    const dateStamp = new Date().toISOString().slice(0, 10);
    const engine = db?.isCloudSql ? "cloudsql" : db ? "firestore" : "local";

    const dbData: any = {
      backupMeta: {
        generatedAt: new Date().toISOString(),
        engine,
        format: isJsonOnly ? "json" : "zip",
      },
    };

    if (!db) {
      dbData.clients = mockClients.map((c) => mergeClientDocData(c.id, c));
      dbData.produtos = mockProdutos;
      dbData.chats = Object.entries(mockChats).map(([id, entry]) => ({
        id,
        ...(entry?.summary || {}),
        messages: Array.isArray(entry?.messages) ? entry.messages : [],
      }));
      dbData.admin_settings = [normalizeLoadedSettings(mockSettings)];
      dbData.whatsapp_schedule_logs = mockScheduleLogs;
    } else {
      const collectionsToBackup = [
        'clients',
        'admin_transactions',
        'produtos',
        'chats',
        'admin_settings',
        'whatsapp_schedule_logs',
        'audit_history',
      ];
      for (const colName of collectionsToBackup) {
        try {
          const snapshot = await db.collection(colName).get();
          dbData[colName] = [];
          snapshot.forEach((docSnap: any) => {
            let data = docSnap.data();
            if (colName === 'clients') {
              data = mergeClientDocData(docSnap.id, data);
            } else if (colName === 'admin_settings') {
              const {
                adminCredential: _ignoredCred,
                vapidKeys: _ignoredVapid,
                ...rest
              } = data || {};
              data = rest;
            }
            dbData[colName].push({ id: docSnap.id, ...data });
          });

          if (colName === 'chats') {
            for (const chatDoc of snapshot.docs) {
              const msgsSnap = await db.collection('chats').doc(chatDoc.id).collection('messages').get();
              const msgs: any[] = [];
              msgsSnap.forEach((m: any) => msgs.push({ id: m.id, ...m.data() }));
              const idx = dbData['chats'].findIndex((c: any) => c.id === chatDoc.id);
              if (idx !== -1) dbData['chats'][idx].messages = msgs;
            }
          }
        } catch (e) {
          console.error(`Error backing up collection ${colName}:`, e);
          dbData[colName] = dbData[colName] || [];
        }
      }
    }

    dbData.backupMeta.counts = {
      clients: Array.isArray(dbData.clients)
        ? dbData.clients.filter((c: any) => c.id !== 'admin-transactions').length
        : 0,
      produtos: Array.isArray(dbData.produtos) ? dbData.produtos.length : 0,
      chats: Array.isArray(dbData.chats) ? dbData.chats.length : 0,
      whatsapp_schedule_logs: Array.isArray(dbData.whatsapp_schedule_logs)
        ? dbData.whatsapp_schedule_logs.length
        : 0,
      audit_history: Array.isArray(dbData.audit_history) ? dbData.audit_history.length : 0,
    };

    if (isJsonOnly) {
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="backup_gm_${dateStamp}.json"`);
      res.setHeader("Cache-Control", "no-store");
      return res.send(JSON.stringify(dbData, null, 2));
    }

    const archive = new ZipArchive({ zlib: { level: 9 } });
    res.attachment(`backup_gm_${dateStamp}.zip`);
    archive.on('error', (err) => {
      console.error("Archive error:", err);
    });
    archive.pipe(res);

    archive.append(JSON.stringify(dbData, null, 2), { name: 'database_backup.json' });
    archive.append(JSON.stringify(dbData.backupMeta, null, 2), { name: 'backup_manifest.json' });
    const htmlReport = generateHtmlReport(dbData);
    archive.append(htmlReport, { name: 'relatorio_leitura.html' });

    if (storage) {
      try {
        const [files] = await storage.getFiles();
        for (const file of files) {
          const fileStream = file.createReadStream();
          archive.append(fileStream, { name: `storage/${file.name}` });
        }
      } catch (e) {
        console.error("Error backing up files:", e);
        archive.append(JSON.stringify({ error: "Failed to backup files", details: String(e) }), { name: 'storage_errors.txt' });
      }
    }

    await archive.finalize();
  } catch (error: any) {
    console.error("Backup generation failed:", error);
    if (!res.headersSent) {
      res.status(500).json({ error: "Falha ao gerar backup", details: error.message });
    }
  }
});

app.get("/api/admin/db-health", requireAdmin, async (_req, res) => {
  applyNoStoreHeaders(res);
  try {
    const engine = db?.isCloudSql ? "cloudsql" : db ? "firestore" : "local";
    const clientsList = await loadAllClientsForSchedule();
    const realClients = clientsList.filter((c) => c && c.id !== "admin-transactions");

    const cpfBuckets = new Map<string, string[]>();
    let missingCpfCount = 0;
    let activeLoans = 0;
    let pendingRequests = 0;

    for (const c of realClients) {
      const digits = normalizeCpfDigits(c.cpf);
      if (!digits || digits.length !== 11) {
        missingCpfCount++;
      } else {
        const list = cpfBuckets.get(digits) || [];
        list.push(String(c.nomeCompleto || c.id));
        cpfBuckets.set(digits, list);
      }

      const sims = Array.isArray(c.simulacoes)
        ? c.simulacoes
        : c.simulacao
          ? [c.simulacao]
          : [];
      for (const s of sims) {
        if (!s || s.arquivado) continue;
        if (s.status === "pendente") {
          pendingRequests++;
        } else if (
          s.status === "aprovado" &&
          (s.clientAccepted === "sim" || (s.parcelas || []).some((p: any) => p.paga || p.status === "pago"))
        ) {
          activeLoans++;
        }
      }
    }

    const duplicateCpfs: Array<{ cpf: string; names: string[] }> = [];
    cpfBuckets.forEach((names, cpf) => {
      if (names.length > 1) {
        duplicateCpfs.push({ cpf, names });
      }
    });

    let produtosCount = mockProdutos.length;
    let chatsCount = Object.keys(mockChats).length;
    let scheduleLogsCount = mockScheduleLogs.length;
    let settingsReadable = true;

    if (db) {
      try {
        const [prodSnap, chatSnap, schedSnap, settingsSnap] = await Promise.all([
          db.collection("produtos").get(),
          db.collection("chats").get(),
          db.collection("whatsapp_schedule_logs").get(),
          db.collection("admin_settings").doc("1").get(),
        ]);
        produtosCount = prodSnap.size ?? prodSnap.docs?.length ?? 0;
        chatsCount = chatSnap.size ?? chatSnap.docs?.length ?? 0;
        scheduleLogsCount = schedSnap.size ?? schedSnap.docs?.length ?? 0;
        settingsReadable = Boolean(settingsSnap?.exists);
      } catch {
        settingsReadable = false;
      }
    }

    res.json({
      ok: settingsReadable && duplicateCpfs.length === 0 && missingCpfCount === 0,
      engine,
      dbLabel:
        engine === "cloudsql"
          ? "Cloud SQL (Principal)"
          : engine === "firestore"
            ? `Firestore (${firebaseProjectId})`
            : "Armazenamento Local",
      checkedAt: new Date().toISOString(),
      settingsReadable,
      counts: {
        clients: realClients.length,
        activeLoans,
        pendingRequests,
        produtos: produtosCount,
        chats: chatsCount,
        scheduleLogs: scheduleLogsCount,
      },
      integrity: {
        missingCpfCount,
        duplicateCpfCount: duplicateCpfs.length,
        duplicateCpfs: duplicateCpfs.slice(0, 10),
      },
    });
  } catch (error: any) {
    console.error("DB health check failed:", error);
    res.status(500).json({ ok: false, error: error?.message || "Falha ao verificar integridade do banco." });
  }
});

// --- AUTOMATIC WHATSAPP SCHEDULE ENGINE & ROUTES ---

const loadAllClientsForSchedule = async (): Promise<any[]> => {
  if (!db) {
    return mockClients.map((c) => mergeClientDocData(c.id, c));
  }
  const now = Date.now();
  if (cachedClientsList && now - lastClientsFetchTime < CLIENTS_CACHE_TTL_MS) {
    return cachedClientsList;
  }
  try {
    return await refreshClientsListFromStore();
  } catch (err) {
    if (lastKnownClientsList) {
      return lastKnownClientsList;
    }
    throw err;
  }
};

const SCHEDULE_LOGS_CACHE_TTL_MS = 30 * 1000;
let cachedScheduleLogs: ScheduledWhatsAppNotification[] | null = null;
let lastKnownScheduleLogs: ScheduledWhatsAppNotification[] | null = null;
let lastScheduleLogsFetchTime = 0;

function invalidateScheduleLogsCache() {
  cachedScheduleLogs = null;
  lastScheduleLogsFetchTime = 0;
}

const loadScheduleLogsFromStore = async (): Promise<ScheduledWhatsAppNotification[]> => {
  if (!db) {
    return [...mockScheduleLogs].sort((a, b) =>
      (b.dateISO || "").localeCompare(a.dateISO || "") ||
      (b.createdAt || "").localeCompare(a.createdAt || "")
    );
  }
  const now = Date.now();
  if (cachedScheduleLogs && now - lastScheduleLogsFetchTime < SCHEDULE_LOGS_CACHE_TTL_MS) {
    return cachedScheduleLogs;
  }
  try {
    const snap = await db
      .collection("whatsapp_schedule_logs")
      .orderBy("createdAt", "desc")
      .limit(400)
      .get();
    const list = snap.docs.map((d: any) => ({ ...d.data(), id: d.id } as ScheduledWhatsAppNotification));
    cachedScheduleLogs = list;
    lastKnownScheduleLogs = list;
    lastScheduleLogsFetchTime = now;
    return list;
  } catch (err) {
    if (lastKnownScheduleLogs) {
      return lastKnownScheduleLogs;
    }
    throw err;
  }
};

const saveScheduleLogToStore = async (item: ScheduledWhatsAppNotification) => {
  const sanitized = sanitizeForFirestore(item);
  if (!db) {
    const idx = mockScheduleLogs.findIndex((l) => l.id === item.id);
    if (idx >= 0) {
      mockScheduleLogs[idx] = sanitized;
    } else {
      mockScheduleLogs.unshift(sanitized);
      if (mockScheduleLogs.length > 500) {
        mockScheduleLogs = mockScheduleLogs.slice(0, 500);
      }
    }
    syncData();
    return;
  }
  await setDoc(doc(db, "whatsapp_schedule_logs", item.id), sanitized, { merge: true });
  invalidateScheduleLogsCache();
};

const saveScheduleLogsBatchToStore = async (items: ScheduledWhatsAppNotification[]) => {
  if (!Array.isArray(items) || items.length === 0) return;
  const sanitizedItems = items.map((item) => sanitizeForFirestore(item) as ScheduledWhatsAppNotification);
  if (!db) {
    const byId = new Map<string, ScheduledWhatsAppNotification>();
    for (const s of sanitizedItems) byId.set(s.id, s);
    mockScheduleLogs = mockScheduleLogs.map((l) => byId.get(l.id) || l);
    for (const s of sanitizedItems) {
      if (!mockScheduleLogs.some((l) => l.id === s.id)) {
        mockScheduleLogs.unshift(s);
      }
    }
    if (mockScheduleLogs.length > 500) {
      mockScheduleLogs = mockScheduleLogs.slice(0, 500);
    }
    syncData();
    return;
  }

  const CHUNK_SIZE = 400;
  for (let i = 0; i < sanitizedItems.length; i += CHUNK_SIZE) {
    const chunk = sanitizedItems.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const item of chunk) {
      batch.set(doc(db, "whatsapp_schedule_logs", item.id), item, { merge: true });
    }
    await batch.commit();
  }
  invalidateScheduleLogsCache();
};

const sendNotificationViaWebhook = async (
  item: ScheduledWhatsAppNotification,
  webhookUrl: string,
  webhookToken: string,
  webhookProvider: WebhookProviderType = "generico",
): Promise<{ ok: boolean; statusCode?: number; error?: string }> => {
  const webhookValidation = await validateExternalWebhookUrl(webhookUrl);
  if (!webhookValidation.ok || !webhookValidation.parsedUrl) {
    return { ok: false, error: webhookValidation.error || "URL do Webhook/API inválida ou não configurada." };
  }
  if (!item.phoneDigits || item.phoneDigits.length < 10) {
    return { ok: false, error: "Telefone do destinatário inválido ou ausente." };
  }
  try {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    const trimmedToken = String(webhookToken || "").trim();
    let payload: Record<string, any>;

    if (webhookProvider === "evolution_api") {
      if (trimmedToken) {
        headers["apikey"] = trimmedToken.replace(/^Bearer\s+/i, "");
      }
      payload = {
        number: item.phoneDigits,
        text: item.message,
        textMessage: { text: item.message },
        delay: 1200,
      };
    } else if (webhookProvider === "z_api") {
      if (trimmedToken) {
        headers["Client-Token"] = trimmedToken.replace(/^Bearer\s+/i, "");
      }
      payload = {
        phone: item.phoneDigits,
        message: item.message,
      };
    } else {
      if (trimmedToken) {
        headers["Authorization"] = trimmedToken.startsWith("Bearer ")
          ? trimmedToken
          : `Bearer ${trimmedToken}`;
      }
      payload = {
        id: item.id,
        clientId: item.clientId,
        clientName: item.clientName,
        clientCpf: item.clientCpf,
        phone: item.phone,
        phoneDigits: item.phoneDigits,
        number: item.phoneDigits,
        message: item.message,
        text: item.message,
        situacao: item.situacao,
        parcelaNumero: item.parcelaNumero,
        dataVencimento: item.dataVencimento,
        valor: item.valor,
        valorDivida: item.valorDivida,
        dias: item.dias,
        dateISO: item.dateISO,
      };
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    const resp = await fetch(webhookValidation.parsedUrl.toString(), {
      method: "POST",
      headers,
      redirect: "error",
      signal: controller.signal,
      body: JSON.stringify(payload),
    });
    clearTimeout(timeout);
    if (!resp.ok) {
      const txt = await resp.text().catch(() => "");
      return {
        ok: false,
        statusCode: resp.status,
        error: `HTTP ${resp.status}${txt ? `: ${txt.slice(0, 140)}` : ""}`,
      };
    }
    return { ok: true, statusCode: resp.status };
  } catch (err: any) {
    return { ok: false, error: err?.message || "Falha na requisição do Webhook" };
  }
};

let isSchedulerRunning = false;

const runAutoWhatsAppSchedule = async (options: {
  trigger: "automatic" | "manual";
  dateISO?: string;
  bypassBusinessHours?: boolean;
}) => {
  if (isSchedulerRunning) {
    return { alreadyRunning: true, generated: 0, sent: 0, pending: 0, errors: 0, dateISO: options.dateISO || getBrazilTodayISO() };
  }
  isSchedulerRunning = true;
  const targetDateISO = options.dateISO || getBrazilTodayISO();
  try {
    const settings = await loadServerSettings();
    if (!options.bypassBusinessHours) {
      const bhCheck = shouldBlockByBusinessHours(
        normalizeBusinessHoursConfig(settings.businessHoursConfig),
        "reminder",
        getBrazilTimeHHMM(),
        getBrazilDayOfWeek(),
      );
      if (bhCheck.blocked) {
        return {
          alreadyRunning: false,
          blockedByBusinessHours: true,
          businessHoursReason: bhCheck.reason,
          dateISO: targetDateISO,
          totalEvaluated: 0,
          generated: 0,
          sent: 0,
          pending: 0,
          errors: 0,
        };
      }
    }
    const config = normalizeAutoScheduleConfig(settings.autoScheduleConfig);
    const clients = await loadAllClientsForSchedule();
    const existingLogs = await loadScheduleLogsFromStore();
    const existingMap = new Map(existingLogs.map((l) => [l.id, l]));

    const candidates = evaluateAutoScheduleNotifications(clients, settings, targetDateISO);

    let generated = 0;
    let sent = 0;
    let pending = 0;
    let errors = 0;
    const processedItems: ScheduledWhatsAppNotification[] = [];

    for (const candidate of candidates) {
      const existing = existingMap.get(candidate.id);
      if (existing && (existing.status === "enviado" || existing.status === "ignorado")) {
        continue;
      }

      let itemToSave: ScheduledWhatsAppNotification = existing
        ? {
            ...existing,
            phone: candidate.phone,
            phoneDigits: candidate.phoneDigits,
            hasCustomPhone: candidate.hasCustomPhone,
            valor: candidate.valor,
            valorDivida: candidate.valorDivida,
            dias: candidate.dias,
            message: candidate.message,
          }
        : { ...candidate };

      if (!existing) generated++;

      if (config.modoEnvio === "webhook_api") {
        if (config.webhookUrl) {
          const result = await sendNotificationViaWebhook(
            itemToSave,
            config.webhookUrl,
            config.webhookToken,
            config.webhookProvider,
          );
          if (result.ok) {
            itemToSave = {
              ...itemToSave,
              status: "enviado",
              sentAt: new Date().toISOString(),
              deliveryMethod: "webhook_api",
              errorMessage: "",
            };
            sent++;
          } else {
            itemToSave = {
              ...itemToSave,
              status: "erro",
              deliveryMethod: "webhook_api",
              errorMessage: result.error || "Erro ao enviar via Webhook",
            };
            errors++;
          }
          await new Promise((r) => setTimeout(r, 350));
        } else {
          itemToSave = {
            ...itemToSave,
            status: "erro",
            deliveryMethod: "webhook_api",
            errorMessage: "URL do Webhook/API não configurada nas Configurações.",
          };
          errors++;
        }
      } else {
        itemToSave = {
          ...itemToSave,
          status: "pendente",
          deliveryMethod: "whatsapp_business",
          errorMessage: !itemToSave.phoneDigits || itemToSave.phoneDigits.length < 10
            ? "Cliente sem celular válido cadastrado"
            : "",
        };
        pending++;
      }

      await saveScheduleLogToStore(itemToSave);
      processedItems.push(itemToSave);
    }

    const updatedAutoConfig = {
      ...config,
      lastRunDate: targetDateISO,
      lastRunAt: new Date().toISOString(),
    };
    if (!db) {
      mockSettings = { ...(mockSettings || {}), autoScheduleConfig: updatedAutoConfig };
      syncData();
    } else {
      await setDoc(
        doc(db, "admin_settings", "1"),
        sanitizeForFirestore({ autoScheduleConfig: updatedAutoConfig }),
        { merge: true },
      );
      invalidateSettingsCache();
    }

    broadcastUpdate("AUTO_SCHEDULE_RUN", {
      dateISO: targetDateISO,
      trigger: options.trigger,
      totalEvaluated: candidates.length,
      generated,
      sent,
      pending,
      errors,
      modoEnvio: config.modoEnvio,
      timestamp: updatedAutoConfig.lastRunAt,
    });

    if (candidates.length > 0) {
      void runPaymentReminderPushCheck({
        trigger: "schedule",
        dateISO: targetDateISO,
      });
    }

    return {
      alreadyRunning: false,
      dateISO: targetDateISO,
      totalEvaluated: candidates.length,
      generated,
      sent,
      pending,
      errors,
      items: processedItems,
    };
  } finally {
    isSchedulerRunning = false;
  }
};

// --- WEB PUSH NOTIFICATIONS ENGINE (SERVICE WORKERS + VAPID) ---

interface StoredPushSubscription {
  id: string;
  endpoint: string;
  expirationTime?: number | null;
  keys: {
    p256dh: string;
    auth: string;
  };
  deviceLabel: string;
  createdAt: string;
  lastSuccessAt?: string;
}

let cachedVapidKeys: { publicKey: string; privateKey: string; subject: string } | null = null;

const getEndpointHashId = (endpoint: string) =>
  crypto.createHash("sha256").update(String(endpoint || "")).digest("hex").slice(0, 32);

const ensureVapidKeys = async (): Promise<{ publicKey: string; privateKey: string; subject: string }> => {
  if (cachedVapidKeys) {
    return cachedVapidKeys;
  }

  const subject = process.env.VAPID_SUBJECT || "mailto:gmprestadoradeservicos.10@gmail.com";

  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    cachedVapidKeys = {
      publicKey: process.env.VAPID_PUBLIC_KEY.trim(),
      privateKey: process.env.VAPID_PRIVATE_KEY.trim(),
      subject,
    };
    webpush.setVapidDetails(cachedVapidKeys.subject, cachedVapidKeys.publicKey, cachedVapidKeys.privateKey);
    return cachedVapidKeys;
  }

  if (!db) {
    if (mockVapidKeys?.publicKey && mockVapidKeys?.privateKey) {
      cachedVapidKeys = { ...mockVapidKeys, subject: mockVapidKeys.subject || subject };
    } else {
      const generated = webpush.generateVAPIDKeys();
      cachedVapidKeys = {
        publicKey: generated.publicKey,
        privateKey: generated.privateKey,
        subject,
      };
      mockVapidKeys = cachedVapidKeys;
      syncData();
    }
    webpush.setVapidDetails(cachedVapidKeys.subject, cachedVapidKeys.publicKey, cachedVapidKeys.privateKey);
    return cachedVapidKeys;
  }

  const vapidDocRef = doc(db, "admin_settings", "push_vapid");
  const vapidSnap = await getDoc(vapidDocRef);
  if (vapidSnap.exists()) {
    const existing = vapidSnap.data();
    if (existing?.publicKey && existing?.privateKey) {
      cachedVapidKeys = {
        publicKey: String(existing.publicKey),
        privateKey: String(existing.privateKey),
        subject: String(existing.subject || subject),
      };
      webpush.setVapidDetails(cachedVapidKeys.subject, cachedVapidKeys.publicKey, cachedVapidKeys.privateKey);
      return cachedVapidKeys;
    }
  }

  const generated = webpush.generateVAPIDKeys();
  cachedVapidKeys = {
    publicKey: generated.publicKey,
    privateKey: generated.privateKey,
    subject,
  };
  await setDoc(vapidDocRef, {
    ...cachedVapidKeys,
    createdAt: new Date().toISOString(),
  });
  webpush.setVapidDetails(cachedVapidKeys.subject, cachedVapidKeys.publicKey, cachedVapidKeys.privateKey);
  return cachedVapidKeys;
};

const PUSH_SUBS_CACHE_TTL_MS = 5 * 60 * 1000;
let cachedPushSubscriptions: StoredPushSubscription[] | null = null;
let lastPushSubsFetchTime = 0;

function invalidatePushSubscriptionsCache() {
  cachedPushSubscriptions = null;
  lastPushSubsFetchTime = 0;
}

const loadPushSubscriptionsFromStore = async (): Promise<StoredPushSubscription[]> => {
  if (!db) {
    return [...mockPushSubscriptions];
  }
  const now = Date.now();
  if (cachedPushSubscriptions && now - lastPushSubsFetchTime < PUSH_SUBS_CACHE_TTL_MS) {
    return cachedPushSubscriptions;
  }
  const snap = await db.collection("push_subscriptions").get();
  const list = snap.docs.map((d: any) => ({ ...d.data(), id: d.id } as StoredPushSubscription));
  cachedPushSubscriptions = list;
  lastPushSubsFetchTime = now;
  return list;
};

const upsertPushSubscriptionToStore = async (
  subscription: { endpoint: string; expirationTime?: number | null; keys: { p256dh: string; auth: string } },
  deviceLabel: string,
): Promise<StoredPushSubscription> => {
  const id = getEndpointHashId(subscription.endpoint);
  const nowISO = new Date().toISOString();
  const record: StoredPushSubscription = {
    id,
    endpoint: subscription.endpoint,
    expirationTime: subscription.expirationTime ?? null,
    keys: {
      p256dh: subscription.keys.p256dh,
      auth: subscription.keys.auth,
    },
    deviceLabel: deviceLabel || "Navegador",
    createdAt: nowISO,
    lastSuccessAt: nowISO,
  };

  if (!db) {
    const idx = mockPushSubscriptions.findIndex((s) => s.id === id || s.endpoint === record.endpoint);
    if (idx >= 0) {
      record.createdAt = mockPushSubscriptions[idx].createdAt || nowISO;
      mockPushSubscriptions[idx] = record;
    } else {
      mockPushSubscriptions.push(record);
    }
    syncData();
    return record;
  }

  const existingSnap = await getDoc(doc(db, "push_subscriptions", id));
  if (existingSnap.exists()) {
    record.createdAt = existingSnap.data()?.createdAt || nowISO;
  }
  await setDoc(doc(db, "push_subscriptions", id), sanitizeForFirestore(record), { merge: true });
  invalidatePushSubscriptionsCache();
  return record;
};

const deletePushSubscriptionFromStore = async (criteria: { id?: string; endpoint?: string }) => {
  const targetId = criteria.id || (criteria.endpoint ? getEndpointHashId(criteria.endpoint) : "");
  if (!targetId && !criteria.endpoint) return;

  if (!db) {
    mockPushSubscriptions = mockPushSubscriptions.filter(
      (s) => s.id !== targetId && (!criteria.endpoint || s.endpoint !== criteria.endpoint),
    );
    syncData();
    return;
  }

  if (targetId) {
    await deleteDoc(doc(db, "push_subscriptions", targetId));
    invalidatePushSubscriptionsCache();
  }
};

const loadPushSentKeysForDate = async (dateISO: string): Promise<Set<string>> => {
  if (!db) {
    return new Set(mockPushSentKeys.filter((k) => k.dateISO === dateISO).map((k) => k.id));
  }
  const snap = await db
    .collection("push_sent_logs")
    .where("dateISO", "==", dateISO)
    .get();
  return new Set(snap.docs.map((d: any) => d.id));
};

const markPushKeysAsSent = async (keys: string[], dateISO: string) => {
  if (keys.length === 0) return;
  const sentAt = new Date().toISOString();
  if (!db) {
    const existingSet = new Set(mockPushSentKeys.map((k) => k.id));
    for (const id of keys) {
      if (!existingSet.has(id)) {
        mockPushSentKeys.unshift({ id, dateISO, sentAt });
      }
    }
    if (mockPushSentKeys.length > 1000) {
      mockPushSentKeys = mockPushSentKeys.slice(0, 1000);
    }
    syncData();
    return;
  }
  const batch = writeBatch(db);
  for (const id of keys) {
    batch.set(doc(db, "push_sent_logs", id), { id, dateISO, sentAt }, { merge: true });
  }
  await batch.commit();
};

const sendAdminWebPushNotification = async (
  payload: {
    title: string;
    body: string;
    tag?: string;
    url?: string;
    type?: "new_client" | "payment_reminder" | "test" | "info";
    clientId?: string;
    tab?: string;
    requireInteraction?: boolean;
    data?: Record<string, any>;
  },
  onlyEndpoint?: string,
  options?: { bypassQuietHours?: boolean; bypassBusinessHours?: boolean },
): Promise<{
  total: number;
  sent: number;
  failed: number;
  removed: number;
  suppressedByQuietHours?: boolean;
  suppressedByBusinessHours?: boolean;
}> => {
  if (!options?.bypassQuietHours || !options?.bypassBusinessHours) {
    try {
      const settings = await loadServerSettings();
      const nowHHMM = getBrazilTimeHHMM();
      if (!options?.bypassBusinessHours) {
        const bhCheck = shouldBlockByBusinessHours(
          normalizeBusinessHoursConfig(settings.businessHoursConfig),
          "notification",
          nowHHMM,
          getBrazilDayOfWeek(),
        );
        if (bhCheck.blocked) {
          return {
            total: 0,
            sent: 0,
            failed: 0,
            removed: 0,
            suppressedByBusinessHours: true,
          };
        }
      }
      if (!options?.bypassQuietHours) {
        const quietCfg = normalizeQuietHoursConfig(settings.quietHoursConfig);
        if (isTimeInQuietWindow(quietCfg, nowHHMM)) {
          return {
            total: 0,
            sent: 0,
            failed: 0,
            removed: 0,
            suppressedByQuietHours: true,
          };
        }
      }
    } catch {}
  }

  await ensureVapidKeys();
  const allSubs = await loadPushSubscriptionsFromStore();
  const targets = onlyEndpoint
    ? allSubs.filter((s) => s.endpoint === onlyEndpoint)
    : allSubs;

  if (targets.length === 0) {
    return { total: 0, sent: 0, failed: 0, removed: 0 };
  }

  const serializedPayload = JSON.stringify({
    title: payload.title,
    body: payload.body,
    icon: "/pwa-192x192.png",
    badge: "/pwa-192x192.png",
    tag: payload.tag || "gm-emprestimo-push",
    url: payload.url || "/?view=admin",
    type: payload.type || "info",
    clientId: payload.clientId || "",
    tab: payload.tab || "",
    requireInteraction: payload.requireInteraction !== false,
    data: {
      ...(payload.data || {}),
      url: payload.url || "/?view=admin",
      type: payload.type || "info",
      clientId: payload.clientId || "",
      tab: payload.tab || "",
    },
  });

  let sent = 0;
  let failed = 0;
  let removed = 0;

  await Promise.allSettled(
    targets.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            expirationTime: sub.expirationTime ?? null,
            keys: sub.keys,
          },
          serializedPayload,
          { TTL: 60 * 60 * 12 },
        );
        sent++;
        if (!db) {
          const idx = mockPushSubscriptions.findIndex((s) => s.id === sub.id);
          if (idx >= 0) mockPushSubscriptions[idx].lastSuccessAt = new Date().toISOString();
        } else {
          await setDoc(
            doc(db, "push_subscriptions", sub.id),
            { lastSuccessAt: new Date().toISOString() },
            { merge: true },
          );
        }
      } catch (err: any) {
        const statusCode = Number(err?.statusCode || err?.status || 0);
        if (statusCode === 404 || statusCode === 410) {
          removed++;
          await deletePushSubscriptionFromStore({ id: sub.id, endpoint: sub.endpoint });
        } else {
          failed++;
          console.error(`[WebPush] Falha ao enviar para ${sub.deviceLabel} (${statusCode}):`, err?.message || err);
        }
      }
    }),
  );

  if (!db && (sent > 0 || removed > 0)) {
    syncData();
  }

  return { total: targets.length, sent, failed, removed };
};

const notifyNewClientPush = async (client: {
  id: string;
  nomeCompleto?: string;
  cpf?: string;
  valorSolicitado?: string | number | null;
}) => {
  try {
    const settings = await loadServerSettings();
    const pushCfg = normalizePushConfig(settings.pushConfig);
    const newClientPref = pushCfg.alertPreferences.new_client;
    if (!pushCfg.enabled || !newClientPref.enabled) return;

    const nowHHMM = getBrazilTimeHHMM();
    const dayOfWeek = getBrazilDayOfWeek();
    const bhCheck = shouldBlockByBusinessHours(
      normalizeBusinessHoursConfig(settings.businessHoursConfig),
      "notification",
      nowHHMM,
      dayOfWeek,
    );
    if (bhCheck.blocked) {
      console.log(
        `[WebPush] Notificação de novo cadastro bloqueada pelo horário comercial: ${bhCheck.reason}`,
      );
      return;
    }

    const quietCfg = normalizeQuietHoursConfig(settings.quietHoursConfig);
    if (isTimeInQuietWindow(quietCfg, nowHHMM)) {
      console.log(
        `[WebPush] Notificação de novo cadastro suprimida pela janela de silêncio (${quietCfg.startTime} - ${quietCfg.endTime}).`,
      );
      return;
    }

    if (
      newClientPref.respectPreferredWindow &&
      !isWithinPushPreferredSchedule(pushCfg, nowHHMM, dayOfWeek)
    ) {
      console.log(
        `[WebPush] Notificação de novo cadastro fora do horário/dia preferencial (${pushCfg.preferredSchedule.startTime} - ${pushCfg.preferredSchedule.endTime}).`,
      );
      return;
    }

    const valorNum = Number(client.valorSolicitado);
    const valorLabel =
      client.valorSolicitado && Number.isFinite(valorNum) && valorNum > 0
        ? ` • Valor: R$ ${valorNum.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
        : "";

    await sendAdminWebPushNotification({
      title: "📋 Novo Cadastro Recebido!",
      body: `${client.nomeCompleto || "Novo Cliente"}${client.cpf ? ` • CPF: ${client.cpf}` : ""}${valorLabel}`,
      tag: `gm-new-client-${client.id}`,
      type: "new_client",
      clientId: client.id,
      tab: "clientes",
      url: `/?view=admin&tab=clientes&clientId=${encodeURIComponent(client.id)}`,
      requireInteraction: newClientPref.requireInteraction,
    });
  } catch (err) {
    console.error("[WebPush] Erro ao notificar novo cadastro:", err);
  }
};

let isPushReminderRunning = false;

const isAlertReadyNow = (
  pushCfg: PushNotificationConfig,
  key: PushAlertTypeKey,
  targetDateISO: string,
  nowHHMM: string,
  dayOfWeek: number,
  force: boolean,
): boolean => {
  const pref = pushCfg.alertPreferences[key];
  if (!force) {
    if (!pref.enabled) return false;
    if (pushCfg.lastAlertDispatchDates?.[key] === targetDateISO) return false;
    const effectiveTime = getEffectiveAlertPreferredTime(pushCfg, key);
    if (nowHHMM < effectiveTime) return false;
    if (
      pref.respectPreferredWindow &&
      !isWithinPushPreferredSchedule(pushCfg, nowHHMM, dayOfWeek)
    ) {
      return false;
    }
  }
  return true;
};

const runPaymentReminderPushCheck = async (options: {
  trigger: "automatic" | "manual" | "schedule";
  dateISO?: string;
  force?: boolean;
  bypassBusinessHours?: boolean;
}) => {
  if (isPushReminderRunning) {
    return { alreadyRunning: true, evaluated: 0, dispatched: 0, sent: 0, dateISO: options.dateISO || getBrazilTodayISO() };
  }
  isPushReminderRunning = true;
  const targetDateISO = options.dateISO || getBrazilTodayISO();
  const nowHHMM = getBrazilTimeHHMM();
  const dayOfWeek = getBrazilDayOfWeek();
  const force = Boolean(options.force);
  const bypassBusinessHours = Boolean(options.bypassBusinessHours);

  try {
    const settings = await loadServerSettings();
    if (!bypassBusinessHours) {
      const bhCheck = shouldBlockByBusinessHours(
        normalizeBusinessHoursConfig(settings.businessHoursConfig),
        "notification",
        nowHHMM,
        dayOfWeek,
      );
      if (bhCheck.blocked) {
        return {
          alreadyRunning: false,
          blockedByBusinessHours: true,
          businessHoursReason: bhCheck.reason,
          evaluated: 0,
          dispatched: 0,
          dataUpdateDispatched: 0,
          sent: 0,
          dateISO: targetDateISO,
          skipped: "outside_business_hours",
        };
      }
    }

    const pushCfg = normalizePushConfig(settings.pushConfig);
    const quietCfg = normalizeQuietHoursConfig(settings.quietHoursConfig);

    const readyVenceHoje = isAlertReadyNow(pushCfg, "vence_hoje", targetDateISO, nowHHMM, dayOfWeek, force);
    const readyPreVenc = isAlertReadyNow(pushCfg, "pre_vencimento", targetDateISO, nowHHMM, dayOfWeek, force);
    const readyVencido = isAlertReadyNow(pushCfg, "vencido", targetDateISO, nowHHMM, dayOfWeek, force);
    const readyCongelado = isAlertReadyNow(pushCfg, "congelado_7d", targetDateISO, nowHHMM, dayOfWeek, force);
    const readyRecadastro = isAlertReadyNow(pushCfg, "recadastro_cliente", targetDateISO, nowHHMM, dayOfWeek, force);

    const shouldEvalPayments =
      force || readyVenceHoje || readyPreVenc || readyVencido || readyCongelado;
    const shouldEvalDataUpdates = force || readyRecadastro;

    if (!force && (!pushCfg.enabled || (!shouldEvalPayments && !shouldEvalDataUpdates))) {
      return {
        alreadyRunning: false,
        evaluated: 0,
        dispatched: 0,
        dataUpdateDispatched: 0,
        sent: 0,
        dateISO: targetDateISO,
        skipped: "disabled_or_not_scheduled",
      };
    }

    if (!force && isTimeInQuietWindow(quietCfg, nowHHMM)) {
      return {
        alreadyRunning: false,
        evaluated: 0,
        dispatched: 0,
        dataUpdateDispatched: 0,
        sent: 0,
        dateISO: targetDateISO,
        skipped: "quiet_hours",
      };
    }

    const subs = await loadPushSubscriptionsFromStore();
    if (subs.length === 0) {
      return {
        alreadyRunning: false,
        evaluated: 0,
        dispatched: 0,
        dataUpdateDispatched: 0,
        sent: 0,
        dateISO: targetDateISO,
        skipped: "no_subscriptions",
      };
    }

    const clients = await loadAllClientsForSchedule();
    const sentKeysForDate = force
      ? new Set<string>()
      : await loadPushSentKeysForDate(targetDateISO);

    let totalSentDeliveries = 0;
    const newSentKeys: string[] = [];
    const nextDispatchDates: Partial<Record<PushAlertTypeKey, string>> = {
      ...(pushCfg.lastAlertDispatchDates || {}),
    };

    // 1. Lembretes de Pagamento e Vencimentos (avaliados por tipo individual e horário preferencial)
    let candidatesCount = 0;
    let sortedPayments: any[] = [];
    if (shouldEvalPayments) {
      const evalSettings = {
        ...settings,
        autoScheduleConfig: {
          ...normalizeAutoScheduleConfig(settings.autoScheduleConfig),
          enabled: true,
          enviarPreVencimento: force ? pushCfg.incluirPreVencimento : readyPreVenc,
          preVencimentoModo: "janela" as const,
          enviarVenceHoje: force ? pushCfg.incluirVenceHoje : readyVenceHoje,
          enviarVencido: force ? pushCfg.incluirVencido : readyVencido,
          frequenciaVencidoDias: "1",
          enviarCongelado: force ? pushCfg.incluirCongelado7Dias : readyCongelado,
          frequenciaCongeladoDias: "1",
          incluirEmprestimos: true,
          incluirLembretesAbater: true,
        },
      };

      const candidates = evaluateAutoScheduleNotifications(clients, evalSettings, targetDateISO);
      candidatesCount = candidates.length;

      const pendingToPush = candidates.filter((item) => !sentKeysForDate.has(`push::${targetDateISO}::${item.id}`));

      const situacaoLabels: Record<string, string> = {
        vence_hoje: "Vence Hoje",
        pre_vencimento: "Vencimento Próximo",
        vencido: "Parcela em Atraso",
        congelado: "Juros Congelados (Prazo 7 dias)",
      };

      const situacaoToAlertKey: Record<string, PushAlertTypeKey> = {
        vence_hoje: "vence_hoje",
        pre_vencimento: "pre_vencimento",
        vencido: "vencido",
        congelado: "congelado_7d",
      };

      const priorityOrder = (s: string) =>
        s === "vence_hoje" ? 0 : s === "congelado" ? 1 : s === "vencido" ? 2 : 3;
      sortedPayments = [...pendingToPush].sort((a, b) => priorityOrder(a.situacao) - priorityOrder(b.situacao));

      if (sortedPayments.length > 0) {
        const individualSlice = sortedPayments.slice(0, 3);

        for (const item of individualSlice) {
          const sitLabel = situacaoLabels[item.situacao] || "Lembrete de Pagamento";
          const alertKey = situacaoToAlertKey[item.situacao] || "vence_hoje";
          const pref = pushCfg.alertPreferences[alertKey];
          const refText = item.parcelaNumero > 0 ? `Parcela ${item.parcelaNumero}` : "Lembrete (Abater)";
          const res = await sendAdminWebPushNotification(
            {
              title: `⏰ ${sitLabel}: ${item.clientName}`,
              body: `${refText} • Venc.: ${item.dataVencimento} • Valor: ${item.valor}`,
              tag: `gm-reminder-${targetDateISO}-${item.id}`,
              type: "payment_reminder",
              clientId: item.clientId,
              tab: "lembretes",
              url: `/?view=admin&tab=lembretes&clientId=${encodeURIComponent(item.clientId)}`,
              requireInteraction: pref?.requireInteraction ?? (item.situacao === "vence_hoje" || item.situacao === "congelado"),
            },
            undefined,
            { bypassQuietHours: force },
          );
          totalSentDeliveries += res.sent;
        }

        if (sortedPayments.length > 3) {
          const extraCount = sortedPayments.length - 3;
          const venceHojeCount = sortedPayments.filter((i) => i.situacao === "vence_hoje").length;
          const vencidoCount = sortedPayments.filter((i) => i.situacao === "vencido").length;
          const congeladoCount = sortedPayments.filter((i) => i.situacao === "congelado").length;
          const parts = [
            venceHojeCount > 0 ? `${venceHojeCount} vence hoje` : "",
            congeladoCount > 0 ? `${congeladoCount} congelado(s)` : "",
            vencidoCount > 0 ? `${vencidoCount} em atraso` : "",
          ].filter(Boolean);

          const sumRes = await sendAdminWebPushNotification(
            {
              title: `💰 ${sortedPayments.length} Lembretes de Pagamento Pendentes`,
              body: `Mais ${extraCount} cobrança(s) hoje${parts.length > 0 ? ` (${parts.join(" • ")})` : ""}. Toque para abrir a fila.`,
              tag: `gm-reminder-summary-${targetDateISO}`,
              type: "payment_reminder",
              tab: "lembretes",
              url: "/?view=admin&tab=lembretes",
              requireInteraction: true,
            },
            undefined,
            { bypassQuietHours: force },
          );
          totalSentDeliveries += sumRes.sent;
        }

        for (const item of sortedPayments) {
          newSentKeys.push(`push::${targetDateISO}::${item.id}`);
        }
      }

      if (force || readyCongelado) {
        const freeze7dPref = pushCfg.alertPreferences.congelado_7d;
        const freeze7dAlerts = evaluateFreeze7DaysAdminAlerts(
          clients,
          settings,
          targetDateISO,
        ).filter(
          (a) => a.phase === "vencido_pos_7d" || a.phase === "encerra_hoje",
        );
        const pendingFreeze7d = freeze7dAlerts.filter(
          (item) =>
            !sentKeysForDate.has(
              `push-freeze7d::${targetDateISO}::${item.id}::${item.phase}`,
            ),
        );
        const fmtBRL = (v: number) =>
          `R$ ${Number(v || 0).toLocaleString("pt-BR", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}`;

        for (const item of pendingFreeze7d.slice(0, 3)) {
          const isExpired = item.phase === "vencido_pos_7d";
          const res = await sendAdminWebPushNotification(
            {
              title: isExpired
                ? item.cobrarJurosApos7Dias
                  ? `⏱️ Prazo 7d Encerrou — Juros Retomados: ${item.clientName}`
                  : `⏱️ Prazo 7d Encerrou (Sem Juros Pós-7d): ${item.clientName}`
                : `⏳ Último Dia do Congelamento (7d): ${item.clientName}`,
              body: isExpired
                ? item.cobrarJurosApos7Dias
                  ? `${item.referencia} (${formatISOToBR(item.freezeEndISO)}): saldo base ${fmtBRL(item.saldoRestante)} com juros diários (${item.taxaDia}%/dia) → ${fmtBRL(item.valorAtualizado)}.`
                  : `${item.referencia} (${formatISOToBR(item.freezeEndISO)}): saldo mantido sem juros após 7 dias → ${fmtBRL(item.valorAtualizado)}.`
                : `${item.referencia} encerra 7 dias hoje (${formatISOToBR(item.freezeEndISO)}). Saldo restante: ${fmtBRL(item.saldoRestante)}.`,
              tag: `gm-freeze7d-${targetDateISO}-${item.id}-${item.phase}`,
              type: "payment_reminder",
              clientId: item.clientId,
              tab: "lembretes",
              url: `/?view=admin&tab=lembretes&clientId=${encodeURIComponent(item.clientId)}`,
              requireInteraction: freeze7dPref?.requireInteraction ?? true,
            },
            undefined,
            { bypassQuietHours: force },
          );
          totalSentDeliveries += res.sent;
        }

        if (pendingFreeze7d.length > 3) {
          const sumRes = await sendAdminWebPushNotification(
            {
              title: `⏱️ ${pendingFreeze7d.length} Parcelas com Prazo de 7 Dias / Juros Retomados`,
              body: `Há ${pendingFreeze7d.length} cobranças encerrando os 7 dias hoje ou com juros diários retomados. Toque para revisar.`,
              tag: `gm-freeze7d-summary-${targetDateISO}`,
              type: "payment_reminder",
              tab: "lembretes",
              url: "/?view=admin&tab=lembretes",
              requireInteraction: true,
            },
            undefined,
            { bypassQuietHours: force },
          );
          totalSentDeliveries += sumRes.sent;
        }

        for (const item of pendingFreeze7d) {
          newSentKeys.push(
            `push-freeze7d::${targetDateISO}::${item.id}::${item.phase}`,
          );
        }
      }

      if (readyVenceHoje) nextDispatchDates.vence_hoje = targetDateISO;
      if (readyPreVenc) nextDispatchDates.pre_vencimento = targetDateISO;
      if (readyVencido) nextDispatchDates.vencido = targetDateISO;
      if (readyCongelado) nextDispatchDates.congelado_7d = targetDateISO;
    }

    // 2. Lembretes de Atualização Cadastral dos Clientes (recadastro)
    let dueDataUpdatesForPush: ReturnType<typeof evaluateClientsDueForDataUpdate> = [];
    if (shouldEvalDataUpdates) {
      const recadastroPref = pushCfg.alertPreferences.recadastro_cliente;
      const allDueDataUpdates = evaluateClientsDueForDataUpdate(
        clients,
        pushCfg.clientDataUpdateMonths,
        targetDateISO,
      );

      const isFirstAutomaticSweep = !pushCfg.lastDataUpdatePushDate;
      dueDataUpdatesForPush = allDueDataUpdates.filter((item) => {
        const key = `push-data-update::${targetDateISO}::${item.clientId}`;
        if (sentKeysForDate.has(key)) return false;
        if (force) return true;
        return (
          isFirstAutomaticSweep ||
          item.daysOverdue === 0 ||
          (item.daysOverdue > 0 && item.daysOverdue % 7 === 0)
        );
      });

      if (dueDataUpdatesForPush.length > 0) {
        const slice = dueDataUpdatesForPush.slice(0, 3);
        for (const item of slice) {
          const res = await sendAdminWebPushNotification(
            {
              title: `🔄 Atualização Cadastral (${item.intervalMonths} meses): ${item.clientName}`,
              body: `Último cadastro/atualização em ${item.referenceDateBR}. Solicite novo cadastro do cliente.`,
              tag: `gm-data-update-${targetDateISO}-${item.clientId}`,
              type: "payment_reminder",
              clientId: item.clientId,
              tab: "lembretes",
              url: `/?view=admin&tab=lembretes`,
              requireInteraction: recadastroPref.requireInteraction,
            },
            undefined,
            { bypassQuietHours: force },
          );
          totalSentDeliveries += res.sent;
        }

        if (dueDataUpdatesForPush.length > 3) {
          const sumDataRes = await sendAdminWebPushNotification(
            {
              title: `🔄 ${dueDataUpdatesForPush.length} Cliente(s) para Atualização de Dados`,
              body: `Completaram ${pushCfg.clientDataUpdateMonths} meses desde o cadastro/atualização. Toque para conferir e solicitar recadastro.`,
              tag: `gm-data-update-summary-${targetDateISO}`,
              type: "payment_reminder",
              tab: "lembretes",
              url: "/?view=admin&tab=lembretes",
              requireInteraction: recadastroPref.requireInteraction,
            },
            undefined,
            { bypassQuietHours: force },
          );
          totalSentDeliveries += sumDataRes.sent;
        }

        for (const item of dueDataUpdatesForPush) {
          newSentKeys.push(`push-data-update::${targetDateISO}::${item.clientId}`);
        }
      }

      if (readyRecadastro) nextDispatchDates.recadastro_cliente = targetDateISO;
    }

    if (newSentKeys.length > 0) {
      await markPushKeysAsSent(newSentKeys, targetDateISO);
    }

    const updatedPushConfig: PushNotificationConfig = {
      ...pushCfg,
      lastReminderPushDate: shouldEvalPayments ? targetDateISO : pushCfg.lastReminderPushDate,
      lastReminderPushAt:
        sortedPayments.length > 0 || dueDataUpdatesForPush.length > 0
          ? new Date().toISOString()
          : pushCfg.lastReminderPushAt,
      lastDataUpdatePushDate: shouldEvalDataUpdates
        ? targetDateISO
        : pushCfg.lastDataUpdatePushDate,
      lastAlertDispatchDates: nextDispatchDates,
    };
    if (!db) {
      mockSettings = { ...(mockSettings || {}), pushConfig: updatedPushConfig };
      syncData();
    } else {
      await setDoc(
        doc(db, "admin_settings", "1"),
        sanitizeForFirestore({ pushConfig: updatedPushConfig }),
        { merge: true },
      );
      invalidateSettingsCache();
    }

    return {
      alreadyRunning: false,
      dateISO: targetDateISO,
      evaluated: candidatesCount,
      dispatched: sortedPayments.length,
      dataUpdateDispatched: dueDataUpdatesForPush.length,
      sent: totalSentDeliveries,
    };
  } finally {
    isPushReminderRunning = false;
  }
};

app.get("/api/push/status", requireAdmin, async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  try {
    const vapid = await ensureVapidKeys();
    const settings = await loadServerSettings();
    const subs = await loadPushSubscriptionsFromStore();
    const quietHoursConfig = normalizeQuietHoursConfig(settings.quietHoursConfig);
    const businessHoursConfig = normalizeBusinessHoursConfig(settings.businessHoursConfig);
    const nowHHMM = getBrazilTimeHHMM();
    const dayOfWeek = getBrazilDayOfWeek();
    res.json({
      supported: true,
      publicKey: vapid.publicKey,
      config: normalizePushConfig(settings.pushConfig),
      quietHoursConfig,
      quietHoursActive: isTimeInQuietWindow(quietHoursConfig, nowHHMM),
      businessHoursConfig,
      businessHoursOpen: isWithinBusinessHours(businessHoursConfig, nowHHMM, dayOfWeek),
      subscriptionCount: subs.length,
      subscriptions: subs.map((s) => ({
        id: s.id,
        endpoint: s.endpoint,
        deviceLabel: s.deviceLabel,
        createdAt: s.createdAt,
        lastSuccessAt: s.lastSuccessAt,
      })),
    });
  } catch (error: any) {
    console.error("Error fetching push status:", error);
    res.status(500).json({ error: "Falha ao carregar status das notificações push" });
  }
});

app.post("/api/push/subscribe", requireAdmin, async (req, res) => {
  try {
    const { subscription, deviceLabel } = req.body || {};
    let isValidEndpoint = false;
    if (subscription && typeof subscription.endpoint === "string") {
      try {
        const parsedEndpoint = new URL(subscription.endpoint);
        isValidEndpoint = parsedEndpoint.protocol === "https:" || parsedEndpoint.protocol === "http:";
      } catch {
        isValidEndpoint = false;
      }
    }
    if (
      !subscription ||
      !isValidEndpoint ||
      !subscription.keys?.p256dh ||
      !subscription.keys?.auth
    ) {
      return res.status(400).json({ error: "Assinatura Web Push inválida." });
    }
    const saved = await upsertPushSubscriptionToStore(subscription, String(deviceLabel || "Navegador"));
    res.json({
      success: true,
      subscription: {
        id: saved.id,
        endpoint: saved.endpoint,
        deviceLabel: saved.deviceLabel,
        createdAt: saved.createdAt,
        lastSuccessAt: saved.lastSuccessAt,
      },
    });
  } catch (error: any) {
    console.error("Error saving push subscription:", error);
    res.status(500).json({ error: "Falha ao registrar dispositivo para notificações push" });
  }
});

app.delete("/api/push/subscribe", requireAdmin, async (req, res) => {
  try {
    const endpoint = typeof req.body?.endpoint === "string"
      ? req.body.endpoint
      : typeof req.query?.endpoint === "string"
        ? req.query.endpoint
        : undefined;
    const id = typeof req.body?.id === "string"
      ? req.body.id
      : typeof req.query?.id === "string"
        ? req.query.id
        : undefined;

    await deletePushSubscriptionFromStore({ id, endpoint });
    res.json({ success: true });
  } catch (error: any) {
    console.error("Error deleting push subscription:", error);
    res.status(500).json({ error: "Falha ao remover dispositivo push" });
  }
});

app.put("/api/push/config", requireAdmin, async (req, res) => {
  try {
    const currentSettings = await loadServerSettings();
    const merged = normalizePushConfig({
      ...currentSettings.pushConfig,
      ...(req.body || {}),
      lastReminderPushDate: currentSettings.pushConfig?.lastReminderPushDate || "",
      lastReminderPushAt: currentSettings.pushConfig?.lastReminderPushAt || "",
      lastDataUpdatePushDate: currentSettings.pushConfig?.lastDataUpdatePushDate || "",
      lastAlertDispatchDates: {
        ...(currentSettings.pushConfig?.lastAlertDispatchDates || {}),
      },
    });
    if (!db) {
      mockSettings = { ...(mockSettings || {}), pushConfig: merged };
      syncData();
    } else {
      await setDoc(
        doc(db, "admin_settings", "1"),
        sanitizeForFirestore({ pushConfig: merged }),
        { merge: true },
      );
      invalidateSettingsCache();
    }
    broadcastUpdate("UPDATE_SETTINGS");
    res.json({ success: true, config: merged });
  } catch (error: any) {
    console.error("Error updating push config:", error);
    res.status(500).json({ error: "Falha ao salvar preferências de push" });
  }
});

app.post("/api/push/test", requireAdmin, async (req, res) => {
  try {
    const onlyEndpoint = typeof req.body?.endpoint === "string" ? req.body.endpoint : undefined;
    const scenario = req.body?.scenario === "new_client" ? "new_client" : "general";

    const settings = await loadServerSettings();
    const quietHoursActive = isTimeInQuietWindow(
      normalizeQuietHoursConfig(settings.quietHoursConfig),
      getBrazilTimeHHMM(),
    );
    const bypassQuietHours = req.body?.bypassQuietHours !== false;

    if (scenario === "new_client") {
      const sampleName =
        typeof req.body?.clientName === "string" && req.body.clientName.trim()
          ? req.body.clientName.trim()
          : "Cliente Exemplo (Teste)";
      const sampleCpf =
        typeof req.body?.cpf === "string" && req.body.cpf.trim()
          ? req.body.cpf.trim()
          : "123.456.789-00";
      const sampleVal = Number(req.body?.valorSolicitado);
      const valorLabel =
        Number.isFinite(sampleVal) && sampleVal > 0
          ? ` • Valor: R$ ${sampleVal.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
          : " • Valor: R$ 1.500,00";

      const result = await sendAdminWebPushNotification(
        {
          title: "📋 Novo Cadastro Recebido! (Teste)",
          body: `${sampleName} • CPF: ${sampleCpf}${valorLabel}`,
          tag: `gm-push-test-new-client-${Date.now()}`,
          type: "new_client",
          tab: "clientes",
          url: "/?view=admin&tab=clientes",
          requireInteraction: true,
        },
        onlyEndpoint,
        { bypassQuietHours, bypassBusinessHours: true },
      );
      return res.json({ success: true, scenario, quietHoursActive, ...result });
    }

    const result = await sendAdminWebPushNotification(
      {
        title: "🔔 Notificação Push Ativa — GM-Empréstimo",
        body: "Teste concluído! Você receberá novos cadastros e lembretes de pagamento em tempo real, mesmo em segundo plano.",
        tag: `gm-push-test-${Date.now()}`,
        type: "test",
        tab: "configuracoes",
        url: "/?view=admin&tab=configuracoes",
        requireInteraction: false,
      },
      onlyEndpoint,
      { bypassQuietHours, bypassBusinessHours: true },
    );
    res.json({ success: true, scenario, quietHoursActive, ...result });
  } catch (error: any) {
    console.error("Error sending test push:", error);
    res.status(500).json({ error: error?.message || "Falha ao enviar notificação push de teste" });
  }
});

app.post("/api/push/send-reminders-now", requireAdmin, async (req, res) => {
  try {
    const force = Boolean(req.body?.force);
    const bypassBusinessHours = Boolean(req.body?.bypassBusinessHours);
    const result = await runPaymentReminderPushCheck({
      trigger: "manual",
      dateISO: getBrazilTodayISO(),
      force,
      bypassBusinessHours,
    });
    if ((result as any).blockedByBusinessHours) {
      return res.status(409).json({
        success: false,
        error: (result as any).businessHoursReason || "Disparo bloqueado fora do horário comercial.",
        ...result,
      });
    }
    res.json({ success: true, ...result });
  } catch (error: any) {
    console.error("Error triggering payment reminder push:", error);
    res.status(500).json({ error: error?.message || "Falha ao disparar lembretes push" });
  }
});

app.all("/api/push/send-reminders-now", (_req, res) => {
  res.status(405).json({ error: "Método não permitido. Utilize POST para disparar lembretes." });
});

app.get("/api/whatsapp-schedule", requireAdmin, async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  try {
    if (req.query.fresh === '1' || req.query.fresh === 'true') {
      invalidateSettingsCache();
      invalidateScheduleLogsCache();
    }
    const settings = await loadServerSettings();
    const logs = await loadScheduleLogsFromStore();
    const todayISO = getBrazilTodayISO();
    const currentTimeSP = getBrazilTimeHHMM();
    const filterDate = typeof req.query.date === "string" ? req.query.date : "";
    const filteredLogs = filterDate
      ? logs.filter((l) => l.dateISO === filterDate)
      : logs;

    const todayLogs = logs.filter((l) => l.dateISO === todayISO);
    const summary = {
      todayTotal: todayLogs.length,
      todayPending: todayLogs.filter((l) => l.status === "pendente").length,
      todaySent: todayLogs.filter((l) => l.status === "enviado").length,
      todayErrors: todayLogs.filter((l) => l.status === "erro").length,
      todayIgnored: todayLogs.filter((l) => l.status === "ignorado").length,
    };

    res.json({
      logs: filteredLogs,
      config: settings.autoScheduleConfig,
      todayISO,
      currentTimeSP,
      summary,
    });
  } catch (error: any) {
    console.error("Error fetching whatsapp schedule:", error);
    res.status(500).json({ error: "Falha ao buscar fila de agendamentos" });
  }
});

app.post("/api/whatsapp-schedule/run", requireAdmin, async (req, res) => {
  try {
    const dateISO =
      typeof req.body?.dateISO === "string" && /^\d{4}-\d{2}-\d{2}$/.test(req.body.dateISO)
        ? req.body.dateISO
        : getBrazilTodayISO();
    const result = await runAutoWhatsAppSchedule({
      trigger: "manual",
      dateISO,
      bypassBusinessHours: Boolean(req.body?.bypassBusinessHours),
    });
    if ((result as any).blockedByBusinessHours) {
      return res.status(409).json({
        success: false,
        error: (result as any).businessHoursReason || "Execução bloqueada fora do horário comercial.",
        ...result,
      });
    }
    res.json({ success: true, ...result });
  } catch (error: any) {
    console.error("Error running manual whatsapp schedule:", error);
    res.status(500).json({ error: error?.message || "Falha ao executar agendamento" });
  }
});

app.all("/api/whatsapp-schedule/run", (_req, res) => {
  res.status(405).json({ error: "Método não permitido. Utilize POST para executar o agendamento." });
});

app.post("/api/whatsapp-schedule/bulk-mark-sent", requireAdmin, async (req, res) => {
  try {
    const rawIds = Array.isArray(req.body?.ids)
      ? req.body.ids
          .filter((v: unknown): v is string => typeof v === "string" && v.trim().length > 0 && v.length <= 256)
          .slice(0, 1000)
      : null;
    const scope = req.body?.scope === "todos" ? "todos" : "hoje";
    const dateISO =
      typeof req.body?.dateISO === "string" && /^\d{4}-\d{2}-\d{2}$/.test(req.body.dateISO)
        ? req.body.dateISO
        : getBrazilTodayISO();
    const allowedStatuses = new Set(
      Array.isArray(req.body?.statuses)
        ? req.body.statuses.filter((s: unknown) => s === "pendente" || s === "erro")
        : ["pendente", "erro"],
    );
    if (allowedStatuses.size === 0) {
      allowedStatuses.add("pendente");
    }

    const logs = await loadScheduleLogsFromStore();
    const idFilter = rawIds ? new Set(rawIds) : null;

    const targets = logs.filter((item) => {
      if (idFilter) {
        return idFilter.has(item.id) && item.status !== "enviado";
      }
      if (scope === "hoje" && item.dateISO !== dateISO) {
        return false;
      }
      return allowedStatuses.has(item.status);
    });

    if (targets.length === 0) {
      return res.json({ success: true, updatedCount: 0, items: [] });
    }

    const nowISO = new Date().toISOString();
    const updatedItems: ScheduledWhatsAppNotification[] = targets.map((item) => ({
      ...item,
      status: "enviado",
      sentAt: nowISO,
      deliveryMethod: "manual",
      errorMessage: "",
    }));

    await saveScheduleLogsBatchToStore(updatedItems);
    broadcastUpdate("AUTO_SCHEDULE_BULK_UPDATE", {
      action: "mark_sent",
      updatedCount: updatedItems.length,
    });
    res.json({ success: true, updatedCount: updatedItems.length, items: updatedItems });
  } catch (error: any) {
    console.error("Error bulk marking schedule logs as sent:", error);
    res.status(500).json({ error: error?.message || "Falha ao marcar notificações como enviadas" });
  }
});

app.all("/api/whatsapp-schedule/bulk-mark-sent", (_req, res) => {
  res.status(405).json({ error: "Método não permitido. Utilize POST." });
});

app.post("/api/whatsapp-schedule/bulk-retry-errors", requireAdmin, async (req, res) => {
  try {
    const rawIds = Array.isArray(req.body?.ids)
      ? req.body.ids
          .filter((v: unknown): v is string => typeof v === "string" && v.trim().length > 0 && v.length <= 256)
          .slice(0, 1000)
      : null;
    const scope = req.body?.scope === "todos" ? "todos" : "hoje";
    const dateISO =
      typeof req.body?.dateISO === "string" && /^\d{4}-\d{2}-\d{2}$/.test(req.body.dateISO)
        ? req.body.dateISO
        : getBrazilTodayISO();

    const logs = await loadScheduleLogsFromStore();
    const idFilter = rawIds ? new Set(rawIds) : null;
    const targets = logs.filter((item) => {
      if (item.status !== "erro") return false;
      if (idFilter) return idFilter.has(item.id);
      if (scope === "hoje" && item.dateISO !== dateISO) return false;
      return true;
    });

    if (targets.length === 0) {
      return res.json({
        success: true,
        total: 0,
        sent: 0,
        resetToPending: 0,
        errors: 0,
        mode: "none",
      });
    }

    const settings = await loadServerSettings();
    if (!req.body?.bypassBusinessHours) {
      const bhCheck = shouldBlockByBusinessHours(
        normalizeBusinessHoursConfig(settings.businessHoursConfig),
        "reminder",
        getBrazilTimeHHMM(),
        getBrazilDayOfWeek(),
      );
      if (bhCheck.blocked) {
        return res.status(409).json({
          success: false,
          blockedByBusinessHours: true,
          error: bhCheck.reason,
        });
      }
    }
    const config = normalizeAutoScheduleConfig(settings.autoScheduleConfig);
    const updatedItems: ScheduledWhatsAppNotification[] = [];
    let sent = 0;
    let resetToPending = 0;
    let errors = 0;

    if (config.modoEnvio === "webhook_api" && config.webhookUrl) {
      const CONCURRENCY = 4;
      for (let i = 0; i < targets.length; i += CONCURRENCY) {
        const chunk = targets.slice(i, i + CONCURRENCY);
        const results = await Promise.all(
          chunk.map(async (item) => {
            const result = await sendNotificationViaWebhook(
              item,
              config.webhookUrl,
              config.webhookToken,
              config.webhookProvider,
            );
            if (result.ok) {
              sent++;
              return {
                ...item,
                status: "enviado" as const,
                sentAt: new Date().toISOString(),
                deliveryMethod: "webhook_api" as const,
                errorMessage: "",
              };
            }
            errors++;
            return {
              ...item,
              status: "erro" as const,
              deliveryMethod: "webhook_api" as const,
              errorMessage: result.error || "Erro ao reenviar",
            };
          }),
        );
        updatedItems.push(...results);
        if (i + CONCURRENCY < targets.length) {
          await new Promise((r) => setTimeout(r, 350));
        }
      }
    } else {
      for (const item of targets) {
        resetToPending++;
        updatedItems.push({
          ...item,
          status: "pendente",
          errorMessage: "",
        });
      }
    }

    await saveScheduleLogsBatchToStore(updatedItems);
    broadcastUpdate("AUTO_SCHEDULE_BULK_UPDATE", {
      action: "retry_errors",
      total: targets.length,
      sent,
      resetToPending,
      errors,
    });

    res.json({
      success: true,
      total: targets.length,
      sent,
      resetToPending,
      errors,
      mode: config.modoEnvio === "webhook_api" && config.webhookUrl ? "webhook_api" : "whatsapp_business",
      items: updatedItems,
    });
  } catch (error: any) {
    console.error("Error bulk retrying schedule errors:", error);
    res.status(500).json({ error: error?.message || "Falha ao reprocessar erros da fila" });
  }
});

app.all("/api/whatsapp-schedule/bulk-retry-errors", (_req, res) => {
  res.status(405).json({ error: "Método não permitido. Utilize POST." });
});

app.patch("/api/whatsapp-schedule/:id", requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { status, phone, message, deliveryMethod, errorMessage } = req.body || {};
    const logs = await loadScheduleLogsFromStore();
    const existing = logs.find((l) => l.id === id);
    if (!existing) {
      return res.status(404).json({ error: "Agendamento não encontrado" });
    }
    const updatedPhone = phone !== undefined ? String(phone) : existing.phone;
    const updatedDigits = updatedPhone.replace(/\D/g, "");
    const normalizedDigits =
      updatedDigits.length > 11 && updatedDigits.startsWith("55")
        ? updatedDigits
        : updatedDigits
          ? `55${updatedDigits}`
          : "";

    const updated: ScheduledWhatsAppNotification = {
      ...existing,
      ...(status ? { status } : {}),
      ...(message !== undefined ? { message: String(message) } : {}),
      ...(phone !== undefined ? { phone: updatedPhone, phoneDigits: normalizedDigits } : {}),
      ...(deliveryMethod ? { deliveryMethod } : {}),
      ...(errorMessage !== undefined ? { errorMessage: String(errorMessage) } : {}),
      ...(status === "enviado" ? { sentAt: new Date().toISOString(), errorMessage: "" } : {}),
    };

    await saveScheduleLogToStore(updated);
    res.json({ success: true, item: updated });
  } catch (error: any) {
    console.error("Error updating schedule log:", error);
    res.status(500).json({ error: "Falha ao atualizar agendamento" });
  }
});

app.post("/api/whatsapp-schedule/:id/resend", requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const logs = await loadScheduleLogsFromStore();
    const existing = logs.find((l) => l.id === id);
    if (!existing) {
      return res.status(404).json({ error: "Agendamento não encontrado" });
    }
    const settings = await loadServerSettings();
    if (!req.body?.bypassBusinessHours) {
      const bhCheck = shouldBlockByBusinessHours(
        normalizeBusinessHoursConfig(settings.businessHoursConfig),
        "reminder",
        getBrazilTimeHHMM(),
        getBrazilDayOfWeek(),
      );
      if (bhCheck.blocked) {
        return res.status(409).json({
          success: false,
          blockedByBusinessHours: true,
          error: bhCheck.reason,
        });
      }
    }
    const config = normalizeAutoScheduleConfig(settings.autoScheduleConfig);
    if (config.modoEnvio === "webhook_api" && config.webhookUrl) {
      const result = await sendNotificationViaWebhook(
        existing,
        config.webhookUrl,
        config.webhookToken,
        config.webhookProvider,
      );
      const updated: ScheduledWhatsAppNotification = result.ok
        ? {
            ...existing,
            status: "enviado",
            sentAt: new Date().toISOString(),
            deliveryMethod: "webhook_api",
            errorMessage: "",
          }
        : {
            ...existing,
            status: "erro",
            deliveryMethod: "webhook_api",
            errorMessage: result.error || "Erro ao reenviar",
          };
      await saveScheduleLogToStore(updated);
      return res.json({ success: result.ok, item: updated, error: result.error });
    }
    const resetItem: ScheduledWhatsAppNotification = {
      ...existing,
      status: "pendente",
      errorMessage: "",
    };
    await saveScheduleLogToStore(resetItem);
    res.json({ success: true, item: resetItem });
  } catch (error: any) {
    console.error("Error resending schedule item:", error);
    res.status(500).json({ error: "Falha ao reenviar agendamento" });
  }
});

app.post("/api/whatsapp-schedule/test-webhook", requireAdmin, async (req, res) => {
  try {
    const settings = await loadServerSettings();
    const savedConfig = normalizeAutoScheduleConfig(settings.autoScheduleConfig);
    const webhookUrl = String(req.body?.webhookUrl ?? savedConfig.webhookUrl ?? "").trim();
    const webhookToken = String(req.body?.webhookToken ?? savedConfig.webhookToken ?? "").trim();
    const rawProvider = req.body?.webhookProvider ?? savedConfig.webhookProvider;
    const webhookProvider: WebhookProviderType =
      rawProvider === "evolution_api" || rawProvider === "z_api" ? rawProvider : "generico";
    const rawPhone = String(req.body?.testPhone || "").trim();
    const phoneDigits = normalizeWhatsAppDigitsShared(rawPhone);
    if (!phoneDigits || phoneDigits.length < 10) {
      return res.status(400).json({
        success: false,
        error: "Informe um número de WhatsApp válido (com DDD) para o teste.",
      });
    }
    const message =
      String(req.body?.testMessage || "").trim() ||
      "Teste de conexão GM-Empréstimo: envio automático via API configurado com sucesso!";
    const todayISO = getBrazilTodayISO();
    const testItem: ScheduledWhatsAppNotification = {
      id: `test_${Date.now()}`,
      dateISO: todayISO,
      createdAt: new Date().toISOString(),
      scheduledForTime: getBrazilTimeHHMM(),
      clientId: "test-webhook",
      clientName: "Teste GM-Empréstimo",
      clientCpf: "",
      phone: rawPhone,
      phoneDigits,
      hasCustomPhone: true,
      simIndex: 0,
      parcelaIndex: 0,
      parcelaNumero: 1,
      prazo: "mensal",
      dataVencimento: todayISO,
      situacao: "vence_hoje",
      dias: 0,
      valor: 0,
      valorDivida: 0,
      message,
      status: "pendente",
    };

    const result = await sendNotificationViaWebhook(
      testItem,
      webhookUrl,
      webhookToken,
      webhookProvider,
    );
    if (!result.ok) {
      return res.status(400).json({
        success: false,
        statusCode: result.statusCode || 400,
        error: result.error || "Falha ao enviar teste para o Webhook.",
      });
    }
    return res.json({
      success: true,
      statusCode: result.statusCode || 200,
      provider: webhookProvider,
      phoneDigits,
    });
  } catch (error: any) {
    console.error("Error testing webhook:", error);
    res.status(500).json({ success: false, error: error?.message || "Erro interno ao testar Webhook" });
  }
});

app.post("/api/whatsapp-schedule/dispatch-pending", requireAdmin, async (req, res) => {
  try {
    const rawIds = Array.isArray(req.body?.ids)
      ? req.body.ids
          .filter((v: unknown): v is string => typeof v === "string" && v.trim().length > 0 && v.length <= 256)
          .slice(0, 1000)
      : null;
    const scope = req.body?.scope === "todos" ? "todos" : "hoje";
    const dateISO =
      typeof req.body?.dateISO === "string" && /^\d{4}-\d{2}-\d{2}$/.test(req.body.dateISO)
        ? req.body.dateISO
        : getBrazilTodayISO();

    const settings = await loadServerSettings();
    if (!req.body?.bypassBusinessHours) {
      const bhCheck = shouldBlockByBusinessHours(
        normalizeBusinessHoursConfig(settings.businessHoursConfig),
        "reminder",
        getBrazilTimeHHMM(),
        getBrazilDayOfWeek(),
      );
      if (bhCheck.blocked) {
        return res.status(409).json({
          success: false,
          blockedByBusinessHours: true,
          error: bhCheck.reason,
        });
      }
    }

    const config = normalizeAutoScheduleConfig(settings.autoScheduleConfig);
    if (config.modoEnvio !== "webhook_api" || !config.webhookUrl) {
      return res.status(400).json({
        success: false,
        error: "Configure o modo 'API / Webhook Automático' e a URL do Webhook nas Configurações antes de disparar via API.",
      });
    }

    const logs = await loadScheduleLogsFromStore();
    const idFilter = rawIds ? new Set(rawIds) : null;
    const targets = logs.filter((item) => {
      if (item.status !== "pendente") return false;
      if (idFilter) return idFilter.has(item.id);
      if (scope === "hoje" && item.dateISO !== dateISO) return false;
      return true;
    });

    if (targets.length === 0) {
      return res.json({ success: true, total: 0, sent: 0, errors: 0, items: [] });
    }

    const updatedItems: ScheduledWhatsAppNotification[] = [];
    let sent = 0;
    let errors = 0;
    const CONCURRENCY = 4;

    for (let i = 0; i < targets.length; i += CONCURRENCY) {
      const chunk = targets.slice(i, i + CONCURRENCY);
      const results = await Promise.all(
        chunk.map(async (item) => {
          const result = await sendNotificationViaWebhook(
            item,
            config.webhookUrl,
            config.webhookToken,
            config.webhookProvider,
          );
          if (result.ok) {
            sent++;
            return {
              ...item,
              status: "enviado" as const,
              sentAt: new Date().toISOString(),
              deliveryMethod: "webhook_api" as const,
              errorMessage: "",
            };
          }
          errors++;
          return {
            ...item,
            status: "erro" as const,
            deliveryMethod: "webhook_api" as const,
            errorMessage: result.error || "Erro ao disparar via API",
          };
        }),
      );
      updatedItems.push(...results);
      if (i + CONCURRENCY < targets.length) {
        await new Promise((r) => setTimeout(r, 350));
      }
    }

    await saveScheduleLogsBatchToStore(updatedItems);
    broadcastUpdate("AUTO_SCHEDULE_BULK_UPDATE", {
      action: "dispatch_pending",
      total: targets.length,
      sent,
      errors,
    });

    res.json({
      success: true,
      total: targets.length,
      sent,
      errors,
      items: updatedItems,
    });
  } catch (error: any) {
    console.error("Error dispatching pending schedule items:", error);
    res.status(500).json({ error: error?.message || "Falha ao disparar pendentes via API" });
  }
});

app.delete("/api/whatsapp-schedule/:id", requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    if (!db) {
      mockScheduleLogs = mockScheduleLogs.filter((l) => l.id !== id);
      syncData();
      return res.json({ success: true });
    }
    await deleteDoc(doc(db, "whatsapp_schedule_logs", id));
    invalidateScheduleLogsCache();
    res.json({ success: true });
  } catch (error) {
    console.error("Error deleting schedule log:", error);
    res.status(500).json({ error: "Falha ao excluir registro de agendamento" });
  }
});

const startAutoScheduleCron = () => {
  let lastAutoPushAttemptDate = "";
  let lastAutoPushAttemptAt = 0;

  const checkAndRun = async () => {
    try {
      const settings = await loadServerSettings();
      const todayISO = getBrazilTodayISO();
      const nowTime = getBrazilTimeHHMM();
      const dayOfWeek = getBrazilDayOfWeek();
      const bhCfg = normalizeBusinessHoursConfig(settings.businessHoursConfig);
      const reminderBhCheck = shouldBlockByBusinessHours(bhCfg, "reminder", nowTime, dayOfWeek);
      const notificationBhCheck = shouldBlockByBusinessHours(bhCfg, "notification", nowTime, dayOfWeek);

      const config = normalizeAutoScheduleConfig(settings.autoScheduleConfig);
      if (
        config.enabled &&
        config.lastRunDate !== todayISO &&
        nowTime >= config.horarioExecucao &&
        !reminderBhCheck.blocked
      ) {
        console.log(`[AutoSchedule] Executando agendamento automático (${todayISO} ${nowTime} >= ${config.horarioExecucao})`);
        await runAutoWhatsAppSchedule({ trigger: "automatic", dateISO: todayISO });
      }

      const pushCfg = normalizePushConfig(settings.pushConfig);
      const nowMs = Date.now();
      const alreadyAttemptedRecently =
        lastAutoPushAttemptDate === todayISO && nowMs - lastAutoPushAttemptAt < 60 * 1000;

      const scheduledKeys: PushAlertTypeKey[] = [
        "vence_hoje",
        "pre_vencimento",
        "vencido",
        "congelado_7d",
        "recadastro_cliente",
      ];
      const hasAnyScheduledAlertDue = scheduledKeys.some((key) => {
        const pref = pushCfg.alertPreferences[key];
        if (!pref.enabled) return false;
        if (pushCfg.lastAlertDispatchDates?.[key] === todayISO) return false;
        if (nowTime < getEffectiveAlertPreferredTime(pushCfg, key)) return false;
        if (
          pref.respectPreferredWindow &&
          !isWithinPushPreferredSchedule(pushCfg, nowTime, dayOfWeek)
        ) {
          return false;
        }
        return true;
      });

      if (
        pushCfg.enabled &&
        hasAnyScheduledAlertDue &&
        !alreadyAttemptedRecently &&
        !notificationBhCheck.blocked
      ) {
        lastAutoPushAttemptDate = todayISO;
        lastAutoPushAttemptAt = nowMs;
        await runPaymentReminderPushCheck({ trigger: "automatic", dateISO: todayISO });
      }
    } catch (err: any) {
      if (!isFirestoreQuotaError(err)) {
        console.error("[AutoSchedule] Erro no ciclo automático:", err);
      }
    }
  };

  // Run initial check 12s after server start, then every 60 seconds
  setTimeout(checkAndRun, 12000);
  setInterval(checkAndRun, 60000);
};

// Ensure unmatched /api/* requests always return JSON 404 in all environments
app.use("/api", (req, res) => {
  res.status(404).json({
    error: "Rota não encontrada",
    method: req.method,
    path: req.originalUrl,
  });
});

// Error handler middleware
app.use((err: any, req: any, res: any, next: any) => {
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: "Payload muito grande. Os arquivos enviados são muito pesados." });
  }
  console.error("Unhandled error:", err);
  res.status(500).json({ error: "Erro interno do servidor", details: err.message });
});

// Vite middleware for development; static dist serving for production / compiled bundle
const isCompiledBundle =
  (typeof __filename === "string" && __filename.endsWith(".cjs")) ||
  (typeof process !== "undefined" &&
    Array.isArray(process.argv) &&
    String(process.argv[1] || "").endsWith(".cjs"));
const resolvedDistDir = resolveDistDir();
const useProductionStaticServer =
  process.env.NODE_ENV === "production" ||
  (isCompiledBundle && fs.existsSync(path.join(resolvedDistDir, "index.html")));

if (!useProductionStaticServer && !process.env.VERCEL) {
  async function startVite() {
    if (!process.env.DISABLE_HMR) {
      process.env.DISABLE_HMR = "true";
    }
    const hmrDisabled = process.env.DISABLE_HMR === "true";
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ...(hmrDisabled ? { hmr: false, ws: false } : {}),
      },
      appType: "spa",
    });
    if (hmrDisabled) {
      app.get("/@vite/client", async (_req, res, next) => {
        try {
          const transformed = await vite.transformRequest("/@vite/client");
          if (transformed?.code) {
            const patched = transformed.code
              .replace(
                "await wsTransport.connect(handlers);",
                "/* HMR WebSocket disabled */",
              )
              .replace(
                "wsTransport.send(data);",
                "/* HMR WebSocket disabled */",
              );
            res.setHeader("Content-Type", "application/javascript");
            res.setHeader("Cache-Control", "no-cache");
            return res.send(patched);
          }
        } catch {
          // fallback to standard vite middleware
        }
        return next();
      });
    }
    app.use((req, res, next) => {
      const p = (req.path || "").toLowerCase();
      if (
        p.startsWith("/.env") ||
        p === "/serviceaccountkey.json" ||
        p === "/data.json"
      ) {
        return res.status(403).end();
      }
      return next();
    });
    app.use(vite.middlewares);
    app.listen(PORT, "0.0.0.0", () => {
      console.log(`Server running on http://localhost:${PORT}`);
      startAutoScheduleCron();
    });
  }
  startVite();
} else if (!process.env.VERCEL) {
  // Serve static files in production (non-Vercel)
  app.use(
    express.static(resolvedDistDir, {
      index: false,
      etag: false,
      lastModified: false,
      setHeaders: (res, filePath) => {
        const normalized = filePath.replace(/\\/g, "/");
        if (
          normalized.endsWith("/index.html") ||
          normalized.endsWith("/sw.js") ||
          normalized.endsWith("/push-sw.js") ||
          normalized.endsWith("/registerSW.js") ||
          normalized.endsWith("/version.json") ||
          normalized.endsWith("/manifest.webmanifest")
        ) {
          applyNoStoreHeaders(res);
        } else if (normalized.includes("/assets/")) {
          res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
        }
      },
    }),
  );

  // Never serve HTML fallback for missing JS/CSS/SW/version files (prevents MIME-type crashes)
  app.use("/assets", (_req, res) => {
    res.status(404).type("text/plain").send("Asset not found");
  });
  app.get(["/sw.js", "/push-sw.js", "/version.json"], (_req, res) => {
    applyNoStoreHeaders(res);
    res.status(404).type("text/plain").send("Not found");
  });

  app.get("*", (_req, res) => {
    applyNoStoreHeaders(res);
    res.sendFile(path.join(resolvedDistDir, "index.html"), {
      etag: false,
      lastModified: false,
    });
  });
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
    startAutoScheduleCron();
  });
}

export default app;
