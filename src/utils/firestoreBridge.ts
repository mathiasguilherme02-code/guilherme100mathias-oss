let bridgeInstalled = false;
let cachedHasServerDb: boolean | null = null;
let lastSysinfoCheckAt = 0;
let inFlightSysinfoPromise: Promise<boolean> | null = null;
const SYSINFO_TTL_MS = 60000;
const SYSINFO_PROBE_TIMEOUT_MS = 10000;
const SYSINFO_SESSION_KEY = 'gm_sysinfo_cache_v1';

let fallbackModulePromise: Promise<typeof import('./firestoreBridgeFallback')> | null = null;

function loadFallbackModule() {
  if (!fallbackModulePromise) {
    fallbackModulePromise = import('./firestoreBridgeFallback');
  }
  return fallbackModulePromise;
}

export async function getLatestFirestoreRulesText(): Promise<string> {
  const mod = await loadFallbackModule();
  return mod.getLatestFirestoreRulesTextImpl();
}

export async function checkClientPortalReadyState(): Promise<'ready' | 'needs_rules' | 'needs_sync'> {
  const mod = await loadFallbackModule();
  return mod.checkClientPortalReadyStateImpl();
}

let capturedNativeFetch: typeof window.fetch | null = null;

function getNativeFetch(): typeof window.fetch {
  if (!capturedNativeFetch) {
    capturedNativeFetch = window.fetch.bind(window);
  }
  return capturedNativeFetch!;
}

export type BackendEngineType =
  | 'cloudsql'
  | 'firestore_server'
  | 'firestore_fallback'
  | 'local'
  | 'checking';

export interface BackendConnectionInfo {
  engine: BackendEngineType;
  dbLabel: string;
  environment: 'preview' | 'published' | 'local';
  environmentLabel: string;
  hasServerDb: boolean;
  isFallback: boolean;
  buildId: string;
  checkedAt: number;
}

function detectClientEnvironment(): {
  environment: 'preview' | 'published' | 'local';
  environmentLabel: string;
} {
  if (typeof window === 'undefined') {
    return { environment: 'local', environmentLabel: 'Servidor' };
  }
  const hostname = window.location.hostname || '';
  if (hostname.startsWith('ais-dev-')) {
    return { environment: 'preview', environmentLabel: 'Pré-visualização' };
  }
  if (hostname === 'localhost' || hostname === '127.0.0.1') {
    return { environment: 'local', environmentLabel: 'Local' };
  }
  return { environment: 'published', environmentLabel: 'Link Publicado' };
}

let cachedConnectionInfo: BackendConnectionInfo | null = null;

function buildFallbackConnectionInfo(buildId = ''): BackendConnectionInfo {
  const envInfo = detectClientEnvironment();
  return {
    engine: 'firestore_fallback',
    dbLabel: 'Firestore (gmemprestimo-69965)',
    ...envInfo,
    hasServerDb: false,
    isFallback: true,
    buildId,
    checkedAt: Date.now(),
  };
}

function buildServerConnectionInfo(
  serverEngine: string | undefined,
  serverLabel: string | undefined,
  buildId = '',
): BackendConnectionInfo {
  const envInfo = detectClientEnvironment();
  const isCloudSql = serverEngine !== 'firestore' && serverEngine !== 'local';
  const engine: BackendEngineType =
    serverEngine === 'firestore'
      ? 'firestore_server'
      : serverEngine === 'local'
        ? 'local'
        : 'cloudsql';
  return {
    engine,
    dbLabel:
      serverLabel ||
      (isCloudSql ? 'Cloud SQL (Principal)' : 'Firestore (Servidor)'),
    ...envInfo,
    hasServerDb: true,
    isFallback: false,
    buildId,
    checkedAt: Date.now(),
  };
}

function readCachedSysinfoFromSession(): boolean | null {
  try {
    const raw = window.sessionStorage?.getItem(SYSINFO_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      parsed.hasDb === true &&
      typeof parsed.ts === 'number' &&
      Date.now() - parsed.ts < SYSINFO_TTL_MS
    ) {
      cachedHasServerDb = true;
      lastSysinfoCheckAt = parsed.ts;
      cachedConnectionInfo = buildServerConnectionInfo(
        parsed.engine,
        parsed.dbLabel,
        parsed.buildId || '',
      );
      return true;
    }
  } catch {}
  return null;
}

function writeCachedSysinfoToSession(
  hasDb: boolean,
  meta?: { engine?: string; dbLabel?: string; buildId?: string },
) {
  try {
    if (hasDb) {
      window.sessionStorage?.setItem(
        SYSINFO_SESSION_KEY,
        JSON.stringify({
          hasDb: true,
          engine: meta?.engine || 'cloudsql',
          dbLabel: meta?.dbLabel || 'Cloud SQL (Principal)',
          buildId: meta?.buildId || '',
          ts: Date.now(),
        }),
      );
    } else {
      window.sessionStorage?.removeItem(SYSINFO_SESSION_KEY);
    }
  } catch {}
}

type SysinfoProbeResult =
  | { status: 'server'; engine?: string; dbLabel?: string; buildId?: string }
  | { status: 'fallback'; buildId?: string }
  | { status: 'unknown' };

async function probeServerDbOnce(): Promise<SysinfoProbeResult> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), SYSINFO_PROBE_TIMEOUT_MS) : null;
  try {
    const res = await getNativeFetch()(`/api/sysinfo?_t=${Date.now()}`, {
      cache: 'no-store',
      ...(controller ? { signal: controller.signal } : {}),
    });
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (res.ok && contentType.includes('application/json')) {
      const data = await res.json();
      if (data?.hasDb) {
        return {
          status: 'server',
          engine: typeof data.engine === 'string' ? data.engine : 'cloudsql',
          dbLabel: typeof data.dbLabel === 'string' ? data.dbLabel : 'Cloud SQL (Principal)',
          buildId: typeof data.buildId === 'string' ? data.buildId : '',
        };
      }
      return {
        status: 'fallback',
        buildId: typeof data?.buildId === 'string' ? data.buildId : '',
      };
    }
    return { status: 'unknown' };
  } catch {
    return { status: 'unknown' };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function checkHasServerDb(forceRefresh = false): Promise<boolean> {
  const now = Date.now();
  if (!forceRefresh) {
    if (cachedHasServerDb === true && now - lastSysinfoCheckAt < SYSINFO_TTL_MS) {
      return true;
    }

    const sessionCached = readCachedSysinfoFromSession();
    if (sessionCached === true) {
      return true;
    }
  }

  if (inFlightSysinfoPromise) {
    return inFlightSysinfoPromise;
  }

  inFlightSysinfoPromise = (async () => {
    try {
      let verdict = await probeServerDbOnce();
      if (verdict.status === 'unknown') {
        await new Promise((r) => setTimeout(r, 500));
        verdict = await probeServerDbOnce();
      }
      if (verdict.status === 'fallback') {
        cachedHasServerDb = false;
        lastSysinfoCheckAt = Date.now();
        cachedConnectionInfo = buildFallbackConnectionInfo(verdict.buildId || '');
        writeCachedSysinfoToSession(false);
        return false;
      }
      // On 'server' OR transient 'unknown' timeout/5xx, stay on primary /api/* backend
      // so slow cold starts on another device never split writes into client Firestore.
      if (verdict.status === 'server') {
        cachedHasServerDb = true;
        lastSysinfoCheckAt = Date.now();
        cachedConnectionInfo = buildServerConnectionInfo(
          verdict.engine,
          verdict.dbLabel,
          verdict.buildId || '',
        );
        writeCachedSysinfoToSession(true, verdict);
      } else {
        cachedHasServerDb = null;
        lastSysinfoCheckAt = 0;
        if (!cachedConnectionInfo) {
          cachedConnectionInfo = buildServerConnectionInfo('cloudsql', 'Cloud SQL (Principal)', '');
        }
      }
      return true;
    } finally {
      inFlightSysinfoPromise = null;
    }
  })();

  return inFlightSysinfoPromise;
}

export async function fetchBackendConnectionInfo(
  forceRefresh = false,
): Promise<BackendConnectionInfo> {
  if (forceRefresh) {
    cachedHasServerDb = null;
    lastSysinfoCheckAt = 0;
  }
  const hasServer = await checkHasServerDb(forceRefresh);
  if (cachedConnectionInfo) {
    return cachedConnectionInfo;
  }
  return hasServer
    ? buildServerConnectionInfo('cloudsql', 'Cloud SQL (Principal)', '')
    : buildFallbackConnectionInfo('');
}

export async function apiFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const native = getNativeFetch();
  const rawUrl =
    typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.toString()
        : input.url;

  const isLocalApi =
    rawUrl.startsWith('/api/') ||
    (typeof window !== 'undefined' && rawUrl.startsWith(`${window.location.origin}/api/`));

  if (!isLocalApi || rawUrl.includes('/api/sysinfo') || rawUrl.includes('/api/app-version')) {
    return native(input, init);
  }

  const hasServerDb = await checkHasServerDb();
  if (hasServerDb) {
    return native(input, init);
  }

  const mod = await loadFallbackModule();
  return mod.handleFirestoreApiRequest(rawUrl, init);
}

export function installFirestoreApiBridge() {
  if (bridgeInstalled || typeof window === 'undefined') return;
  bridgeInstalled = true;
  getNativeFetch();

  try {
    const ownDesc = Object.getOwnPropertyDescriptor(window, 'fetch');
    if (!ownDesc || ownDesc.configurable) {
      Object.defineProperty(window, 'fetch', {
        value: apiFetch,
        writable: true,
        configurable: true,
        enumerable: ownDesc ? ownDesc.enumerable : true,
      });
      return;
    }
    if (ownDesc.writable) {
      window.fetch = apiFetch;
      return;
    }
  } catch {
    // Non-configurable window.fetch in AI Studio iframe is handled via direct apiFetch calls
  }
}
