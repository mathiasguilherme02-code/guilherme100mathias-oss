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
  return capturedNativeFetch;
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
      return true;
    }
  } catch {}
  return null;
}

function writeCachedSysinfoToSession(hasDb: boolean) {
  try {
    if (hasDb) {
      window.sessionStorage?.setItem(
        SYSINFO_SESSION_KEY,
        JSON.stringify({ hasDb: true, ts: Date.now() }),
      );
    } else {
      window.sessionStorage?.removeItem(SYSINFO_SESSION_KEY);
    }
  } catch {}
}

function isManagedBackendHost(): boolean {
  if (typeof window === 'undefined') return false;
  const host = (window.location.hostname || '').toLowerCase();
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.endsWith('.run.app')
  );
}

async function probeServerDbOnce(): Promise<'server' | 'fallback' | 'unknown'> {
  if (isManagedBackendHost()) {
    return 'server';
  }
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), SYSINFO_PROBE_TIMEOUT_MS) : null;
  try {
    const res = await getNativeFetch()('/api/sysinfo', {
      cache: 'no-store',
      ...(controller ? { signal: controller.signal } : {}),
    });
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (res.ok && contentType.includes('application/json')) {
      const data = await res.json();
      return data?.hasDb ? 'server' : 'fallback';
    }
    return 'unknown';
  } catch {
    return 'unknown';
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function checkHasServerDb(): Promise<boolean> {
  if (isManagedBackendHost()) {
    cachedHasServerDb = true;
    return true;
  }

  const now = Date.now();
  if (cachedHasServerDb === true && now - lastSysinfoCheckAt < SYSINFO_TTL_MS) {
    return true;
  }

  const sessionCached = readCachedSysinfoFromSession();
  if (sessionCached === true) {
    return true;
  }

  if (inFlightSysinfoPromise) {
    return inFlightSysinfoPromise;
  }

  inFlightSysinfoPromise = (async () => {
    try {
      let verdict = await probeServerDbOnce();
      if (verdict === 'unknown') {
        await new Promise((r) => setTimeout(r, 500));
        verdict = await probeServerDbOnce();
      }
      if (verdict === 'fallback') {
        cachedHasServerDb = false;
        lastSysinfoCheckAt = Date.now();
        writeCachedSysinfoToSession(false);
        return false;
      }
      // On 'server' OR transient 'unknown' timeout/5xx, stay on primary /api/* backend
      // so slow cold starts on another device never split writes into client Firestore.
      if (verdict === 'server') {
        cachedHasServerDb = true;
        lastSysinfoCheckAt = Date.now();
        writeCachedSysinfoToSession(true);
      } else {
        cachedHasServerDb = null;
        lastSysinfoCheckAt = 0;
      }
      return true;
    } finally {
      inFlightSysinfoPromise = null;
    }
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
