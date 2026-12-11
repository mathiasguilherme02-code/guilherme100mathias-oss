let bridgeInstalled = false;
let cachedHasServerDb: boolean | null = null;
let lastSysinfoCheckAt = 0;
let inFlightSysinfoPromise: Promise<boolean> | null = null;
const SYSINFO_TTL_MS = 30000;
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
  return capturedNativeFetch;
}

function readCachedSysinfoFromSession(): boolean | null {
  try {
    const raw = window.sessionStorage?.getItem(SYSINFO_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.hasDb === 'boolean' &&
      typeof parsed.ts === 'number' &&
      Date.now() - parsed.ts < SYSINFO_TTL_MS
    ) {
      cachedHasServerDb = parsed.hasDb;
      lastSysinfoCheckAt = parsed.ts;
      return parsed.hasDb;
    }
  } catch {}
  return null;
}

function writeCachedSysinfoToSession(hasDb: boolean) {
  try {
    window.sessionStorage?.setItem(
      SYSINFO_SESSION_KEY,
      JSON.stringify({ hasDb, ts: Date.now() }),
    );
  } catch {}
}

async function checkHasServerDb(): Promise<boolean> {
  const now = Date.now();
  if (cachedHasServerDb !== null && now - lastSysinfoCheckAt < SYSINFO_TTL_MS) {
    return cachedHasServerDb;
  }

  const sessionCached = readCachedSysinfoFromSession();
  if (sessionCached !== null) {
    return sessionCached;
  }

  if (inFlightSysinfoPromise) {
    return inFlightSysinfoPromise;
  }

  inFlightSysinfoPromise = (async () => {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 2500) : null;
    try {
      const res = await getNativeFetch()('/api/sysinfo', {
        cache: 'no-store',
        ...(controller ? { signal: controller.signal } : {}),
      });
      if (res.ok) {
        const data = await res.json();
        cachedHasServerDb = Boolean(data?.hasDb);
        lastSysinfoCheckAt = Date.now();
        writeCachedSysinfoToSession(cachedHasServerDb);
        return cachedHasServerDb;
      }
    } catch {
      // ignore and fall back to client Firestore
    } finally {
      if (timer) clearTimeout(timer);
      inFlightSysinfoPromise = null;
    }
    cachedHasServerDb = false;
    lastSysinfoCheckAt = Date.now();
    return false;
  })();

  return inFlightSysinfoPromise;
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

  if (!isLocalApi || rawUrl.includes('/api/sysinfo')) {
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
