export type PushAlertTypeKey =
  | "new_client"
  | "vence_hoje"
  | "pre_vencimento"
  | "vencido"
  | "congelado_7d"
  | "recadastro_cliente";

export interface PushAlertPreferenceItem {
  enabled: boolean;
  preferredTime: string; // "HH:MM"
  useCustomTime: boolean;
  requireInteraction: boolean;
  respectPreferredWindow: boolean;
}

export interface PushPreferredScheduleConfig {
  enabled: boolean;
  startTime: string; // "HH:MM"
  endTime: string; // "HH:MM"
  allowedDays: number[]; // 0=Dom .. 6=Sáb
}

export interface PushAlertTypeMeta {
  key: PushAlertTypeKey;
  label: string;
  description: string;
  category: "Tempo Real" | "Cobranças" | "Relacionamento";
  supportsScheduledTime: boolean;
  defaultTime: string;
  defaultRequireInteraction: boolean;
  defaultRespectPreferredWindow: boolean;
}

export const PUSH_ALERT_TYPE_METADATA: PushAlertTypeMeta[] = [
  {
    key: "new_client",
    label: "Novos Cadastros de Clientes",
    description:
      "Alerta imediato assim que um cliente envia a ficha cadastral (nome, CPF e valor).",
    category: "Tempo Real",
    supportsScheduledTime: false,
    defaultTime: "08:00",
    defaultRequireInteraction: true,
    defaultRespectPreferredWindow: false,
  },
  {
    key: "vence_hoje",
    label: "Parcelas que Vencem Hoje",
    description:
      "Resumo e destaque das parcelas e lembretes com vencimento na data atual.",
    category: "Cobranças",
    supportsScheduledTime: true,
    defaultTime: "08:30",
    defaultRequireInteraction: true,
    defaultRespectPreferredWindow: true,
  },
  {
    key: "pre_vencimento",
    label: "Pré-Vencimento",
    description:
      "Aviso antecipado antes do vencimento conforme a janela de dias configurada.",
    category: "Cobranças",
    supportsScheduledTime: true,
    defaultTime: "09:00",
    defaultRequireInteraction: false,
    defaultRespectPreferredWindow: true,
  },
  {
    key: "vencido",
    label: "Parcelas em Atraso (Vencidas)",
    description:
      "Alertas de parcelas vencidas pendentes de recebimento ou negociação.",
    category: "Cobranças",
    supportsScheduledTime: true,
    defaultTime: "10:00",
    defaultRequireInteraction: false,
    defaultRespectPreferredWindow: true,
  },
  {
    key: "congelado_7d",
    label: "Juros Congelados (Prazo 7 dias)",
    description:
      "Acompanhamento de dívidas com juros congelados próximas ao prazo limite.",
    category: "Cobranças",
    supportsScheduledTime: true,
    defaultTime: "09:30",
    defaultRequireInteraction: true,
    defaultRespectPreferredWindow: true,
  },
  {
    key: "recadastro_cliente",
    label: "Atualização Cadastral (Recadastro)",
    description:
      "Lembrete periódico ao administrador quando o cliente atinge o ciclo de recadastro.",
    category: "Relacionamento",
    supportsScheduledTime: true,
    defaultTime: "10:30",
    defaultRequireInteraction: true,
    defaultRespectPreferredWindow: true,
  },
];

export const DEFAULT_PUSH_PREFERRED_SCHEDULE: PushPreferredScheduleConfig = {
  enabled: false,
  startTime: "08:00",
  endTime: "19:00",
  allowedDays: [1, 2, 3, 4, 5, 6],
};

export interface PushNotificationConfig {
  enabled: boolean;
  notifyNewClients: boolean;
  notifyPaymentReminders: boolean;
  notifyClientDataUpdateReminders: boolean;
  clientDataUpdateMonths: number;
  horarioLembretePush: string;
  incluirPreVencimento: boolean;
  incluirVenceHoje: boolean;
  incluirVencido: boolean;
  incluirCongelado7Dias: boolean;
  preferredSchedule: PushPreferredScheduleConfig;
  alertPreferences: Record<PushAlertTypeKey, PushAlertPreferenceItem>;
  lastReminderPushDate: string;
  lastReminderPushAt: string;
  lastDataUpdatePushDate: string;
  lastAlertDispatchDates: Partial<Record<PushAlertTypeKey, string>>;
}

export const buildDefaultAlertPreferences = (
  baseHorario = "09:00",
): Record<PushAlertTypeKey, PushAlertPreferenceItem> => ({
  new_client: {
    enabled: true,
    preferredTime: "08:00",
    useCustomTime: false,
    requireInteraction: true,
    respectPreferredWindow: false,
  },
  vence_hoje: {
    enabled: true,
    preferredTime: baseHorario,
    useCustomTime: false,
    requireInteraction: true,
    respectPreferredWindow: true,
  },
  pre_vencimento: {
    enabled: true,
    preferredTime: baseHorario,
    useCustomTime: false,
    requireInteraction: false,
    respectPreferredWindow: true,
  },
  vencido: {
    enabled: true,
    preferredTime: baseHorario,
    useCustomTime: false,
    requireInteraction: false,
    respectPreferredWindow: true,
  },
  congelado_7d: {
    enabled: true,
    preferredTime: baseHorario,
    useCustomTime: false,
    requireInteraction: true,
    respectPreferredWindow: true,
  },
  recadastro_cliente: {
    enabled: true,
    preferredTime: baseHorario,
    useCustomTime: false,
    requireInteraction: true,
    respectPreferredWindow: true,
  },
});

export const DEFAULT_PUSH_CONFIG: PushNotificationConfig = {
  enabled: true,
  notifyNewClients: true,
  notifyPaymentReminders: true,
  notifyClientDataUpdateReminders: true,
  clientDataUpdateMonths: 3,
  horarioLembretePush: "09:00",
  incluirPreVencimento: true,
  incluirVenceHoje: true,
  incluirVencido: true,
  incluirCongelado7Dias: true,
  preferredSchedule: {
    ...DEFAULT_PUSH_PREFERRED_SCHEDULE,
    allowedDays: [...DEFAULT_PUSH_PREFERRED_SCHEDULE.allowedDays],
  },
  alertPreferences: buildDefaultAlertPreferences("09:00"),
  lastReminderPushDate: "",
  lastReminderPushAt: "",
  lastDataUpdatePushDate: "",
  lastAlertDispatchDates: {},
};

const isValidHHMM = (val: unknown): val is string =>
  typeof val === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(val.trim());

export function normalizePushPreferredSchedule(
  raw: any,
): PushPreferredScheduleConfig {
  const src = raw && typeof raw === "object" ? raw : {};
  const rawDays = Array.isArray(src.allowedDays)
    ? Array.from(
        new Set<number>(
          src.allowedDays
            .map((d: any) => parseInt(String(d), 10))
            .filter((d: number) => Number.isInteger(d) && d >= 0 && d <= 6),
        ),
      ).sort((a, b) => a - b)
    : [...DEFAULT_PUSH_PREFERRED_SCHEDULE.allowedDays];

  return {
    enabled:
      src.enabled !== undefined
        ? Boolean(src.enabled)
        : DEFAULT_PUSH_PREFERRED_SCHEDULE.enabled,
    startTime: isValidHHMM(src.startTime)
      ? src.startTime.trim()
      : DEFAULT_PUSH_PREFERRED_SCHEDULE.startTime,
    endTime: isValidHHMM(src.endTime)
      ? src.endTime.trim()
      : DEFAULT_PUSH_PREFERRED_SCHEDULE.endTime,
    allowedDays: rawDays,
  };
}

export function normalizePushConfig(raw: any): PushNotificationConfig {
  const src = raw && typeof raw === "object" ? raw : {};
  const horario = isValidHHMM(src.horarioLembretePush)
    ? src.horarioLembretePush.trim()
    : DEFAULT_PUSH_CONFIG.horarioLembretePush;
  const parsedMonths = parseInt(String(src.clientDataUpdateMonths ?? ""), 10);
  const clientDataUpdateMonths =
    Number.isFinite(parsedMonths) && parsedMonths >= 1 && parsedMonths <= 24
      ? parsedMonths
      : DEFAULT_PUSH_CONFIG.clientDataUpdateMonths;

  const notifyNewClients =
    src.notifyNewClients !== undefined
      ? Boolean(src.notifyNewClients)
      : DEFAULT_PUSH_CONFIG.notifyNewClients;
  const notifyPaymentReminders =
    src.notifyPaymentReminders !== undefined
      ? Boolean(src.notifyPaymentReminders)
      : DEFAULT_PUSH_CONFIG.notifyPaymentReminders;
  const notifyClientDataUpdateReminders =
    src.notifyClientDataUpdateReminders !== undefined
      ? Boolean(src.notifyClientDataUpdateReminders)
      : DEFAULT_PUSH_CONFIG.notifyClientDataUpdateReminders;

  const incluirPreVencimento =
    src.incluirPreVencimento !== undefined
      ? Boolean(src.incluirPreVencimento)
      : DEFAULT_PUSH_CONFIG.incluirPreVencimento;
  const incluirVenceHoje =
    src.incluirVenceHoje !== undefined
      ? Boolean(src.incluirVenceHoje)
      : DEFAULT_PUSH_CONFIG.incluirVenceHoje;
  const incluirVencido =
    src.incluirVencido !== undefined
      ? Boolean(src.incluirVencido)
      : DEFAULT_PUSH_CONFIG.incluirVencido;
  const incluirCongelado7Dias =
    src.incluirCongelado7Dias !== undefined
      ? Boolean(src.incluirCongelado7Dias)
      : DEFAULT_PUSH_CONFIG.incluirCongelado7Dias;

  const legacyEnabledMap: Record<PushAlertTypeKey, boolean> = {
    new_client: notifyNewClients,
    vence_hoje: notifyPaymentReminders && incluirVenceHoje,
    pre_vencimento: notifyPaymentReminders && incluirPreVencimento,
    vencido: notifyPaymentReminders && incluirVencido,
    congelado_7d: notifyPaymentReminders && incluirCongelado7Dias,
    recadastro_cliente: notifyClientDataUpdateReminders,
  };

  const defaults = buildDefaultAlertPreferences(horario);
  const rawPrefs =
    src.alertPreferences && typeof src.alertPreferences === "object"
      ? src.alertPreferences
      : {};

  const alertPreferences = {} as Record<
    PushAlertTypeKey,
    PushAlertPreferenceItem
  >;

  for (const meta of PUSH_ALERT_TYPE_METADATA) {
    const key = meta.key;
    const defItem = defaults[key];
    const r =
      rawPrefs[key] && typeof rawPrefs[key] === "object" ? rawPrefs[key] : null;
    alertPreferences[key] = {
      enabled:
        r && r.enabled !== undefined
          ? Boolean(r.enabled)
          : legacyEnabledMap[key],
      preferredTime:
        r && isValidHHMM(r.preferredTime)
          ? r.preferredTime.trim()
          : meta.supportsScheduledTime
            ? horario
            : defItem.preferredTime,
      useCustomTime:
        r && r.useCustomTime !== undefined
          ? Boolean(r.useCustomTime)
          : defItem.useCustomTime,
      requireInteraction:
        r && r.requireInteraction !== undefined
          ? Boolean(r.requireInteraction)
          : defItem.requireInteraction,
      respectPreferredWindow:
        r && r.respectPreferredWindow !== undefined
          ? Boolean(r.respectPreferredWindow)
          : defItem.respectPreferredWindow,
    };
  }

  const rawDispatchDates =
    src.lastAlertDispatchDates && typeof src.lastAlertDispatchDates === "object"
      ? src.lastAlertDispatchDates
      : {};
  const lastAlertDispatchDates: Partial<Record<PushAlertTypeKey, string>> = {};
  for (const meta of PUSH_ALERT_TYPE_METADATA) {
    const val = rawDispatchDates[meta.key];
    if (typeof val === "string" && /^\d{4}-\d{2}-\d{2}$/.test(val)) {
      lastAlertDispatchDates[meta.key] = val;
    }
  }

  return {
    enabled:
      src.enabled !== undefined
        ? Boolean(src.enabled)
        : DEFAULT_PUSH_CONFIG.enabled,
    notifyNewClients: alertPreferences.new_client.enabled,
    notifyPaymentReminders:
      alertPreferences.vence_hoje.enabled ||
      alertPreferences.pre_vencimento.enabled ||
      alertPreferences.vencido.enabled ||
      alertPreferences.congelado_7d.enabled,
    notifyClientDataUpdateReminders: alertPreferences.recadastro_cliente.enabled,
    clientDataUpdateMonths,
    horarioLembretePush: horario,
    incluirPreVencimento: alertPreferences.pre_vencimento.enabled,
    incluirVenceHoje: alertPreferences.vence_hoje.enabled,
    incluirVencido: alertPreferences.vencido.enabled,
    incluirCongelado7Dias: alertPreferences.congelado_7d.enabled,
    preferredSchedule: normalizePushPreferredSchedule(src.preferredSchedule),
    alertPreferences,
    lastReminderPushDate:
      typeof src.lastReminderPushDate === "string"
        ? src.lastReminderPushDate
        : "",
    lastReminderPushAt:
      typeof src.lastReminderPushAt === "string"
        ? src.lastReminderPushAt
        : "",
    lastDataUpdatePushDate:
      typeof src.lastDataUpdatePushDate === "string"
        ? src.lastDataUpdatePushDate
        : "",
    lastAlertDispatchDates,
  };
}

export function updatePushAlertPreference(
  config: PushNotificationConfig,
  key: PushAlertTypeKey,
  patch: Partial<PushAlertPreferenceItem>,
): PushNotificationConfig {
  const normalized = normalizePushConfig(config);
  const current = normalized.alertPreferences[key];
  const updatedItem: PushAlertPreferenceItem = {
    ...current,
    ...patch,
    preferredTime:
      patch.preferredTime !== undefined && isValidHHMM(patch.preferredTime)
        ? patch.preferredTime.trim()
        : current.preferredTime,
  };

  const nextAlertPreferences = {
    ...normalized.alertPreferences,
    [key]: updatedItem,
  };

  const anyPaymentAlertEnabled =
    nextAlertPreferences.vence_hoje.enabled ||
    nextAlertPreferences.pre_vencimento.enabled ||
    nextAlertPreferences.vencido.enabled ||
    nextAlertPreferences.congelado_7d.enabled;

  return {
    ...normalized,
    notifyNewClients: nextAlertPreferences.new_client.enabled,
    incluirVenceHoje: nextAlertPreferences.vence_hoje.enabled,
    incluirPreVencimento: nextAlertPreferences.pre_vencimento.enabled,
    incluirVencido: nextAlertPreferences.vencido.enabled,
    incluirCongelado7Dias: nextAlertPreferences.congelado_7d.enabled,
    notifyPaymentReminders: anyPaymentAlertEnabled,
    notifyClientDataUpdateReminders:
      nextAlertPreferences.recadastro_cliente.enabled,
    alertPreferences: nextAlertPreferences,
  };
}

export function getEffectiveAlertPreferredTime(
  config: PushNotificationConfig,
  key: PushAlertTypeKey,
): string {
  const normalized = normalizePushConfig(config);
  const pref = normalized.alertPreferences[key];
  if (pref.useCustomTime && isValidHHMM(pref.preferredTime)) {
    return pref.preferredTime;
  }
  return normalized.horarioLembretePush;
}

export function getBrazilDayOfWeek(): number {
  try {
    const weekday = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Sao_Paulo",
      weekday: "short",
    }).format(new Date());
    const map: Record<string, number> = {
      Sun: 0,
      Mon: 1,
      Tue: 2,
      Wed: 3,
      Thu: 4,
      Fri: 5,
      Sat: 6,
    };
    return map[weekday] ?? new Date().getDay();
  } catch {
    return new Date().getDay();
  }
}

export function isWithinPushPreferredSchedule(
  config: PushNotificationConfig | null | undefined,
  currentHHMM: string,
  dayOfWeek: number = getBrazilDayOfWeek(),
): boolean {
  const cfg = normalizePushConfig(config);
  const sched = cfg.preferredSchedule;
  if (!sched.enabled) return true;
  if (!sched.allowedDays.includes(dayOfWeek)) return false;

  const toMinutes = (hhmm: string): number | null => {
    const m = /^(\d{2}):(\d{2})$/.exec(String(hhmm || "").trim());
    if (!m) return null;
    const hh = parseInt(m[1], 10);
    const mm = parseInt(m[2], 10);
    if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
    return hh * 60 + mm;
  };

  const start = toMinutes(sched.startTime);
  const end = toMinutes(sched.endTime);
  const current = toMinutes(currentHHMM);
  if (start === null || end === null || current === null) return true;
  if (start === end) return true;

  if (start < end) {
    return current >= start && current <= end;
  }
  return current >= start || current <= end;
}


export interface NewClientAlertConfig {
  soundEnabled: boolean;
  nativeNotificationEnabled: boolean;
}

export const DEFAULT_NEW_CLIENT_ALERT_CONFIG: NewClientAlertConfig = {
  soundEnabled: true,
  nativeNotificationEnabled: true,
};

export function normalizeNewClientAlertConfig(raw: any): NewClientAlertConfig {
  const src = raw && typeof raw === "object" ? raw : {};
  return {
    soundEnabled:
      src.soundEnabled !== undefined
        ? Boolean(src.soundEnabled)
        : DEFAULT_NEW_CLIENT_ALERT_CONFIG.soundEnabled,
    nativeNotificationEnabled:
      src.nativeNotificationEnabled !== undefined
        ? Boolean(src.nativeNotificationEnabled)
        : DEFAULT_NEW_CLIENT_ALERT_CONFIG.nativeNotificationEnabled,
  };
}

export interface QuietHoursConfig {
  enabled: boolean;
  startTime: string; // "HH:MM"
  endTime: string; // "HH:MM"
}

export const DEFAULT_QUIET_HOURS_CONFIG: QuietHoursConfig = {
  enabled: false,
  startTime: "22:00",
  endTime: "08:00",
};

export function normalizeQuietHoursConfig(raw: any): QuietHoursConfig {
  const src = raw && typeof raw === "object" ? raw : {};
  const validTime = (val: any, fallback: string): string => {
    if (typeof val !== "string") return fallback;
    const trimmed = val.trim();
    return /^([01]\d|2[0-3]):[0-5]\d$/.test(trimmed) ? trimmed : fallback;
  };
  return {
    enabled:
      src.enabled !== undefined
        ? Boolean(src.enabled)
        : DEFAULT_QUIET_HOURS_CONFIG.enabled,
    startTime: validTime(src.startTime, DEFAULT_QUIET_HOURS_CONFIG.startTime),
    endTime: validTime(src.endTime, DEFAULT_QUIET_HOURS_CONFIG.endTime),
  };
}

export function isTimeInQuietWindow(
  config: QuietHoursConfig | null | undefined,
  currentHHMM: string,
): boolean {
  const cfg = normalizeQuietHoursConfig(config);
  if (!cfg.enabled) return false;

  const toMinutes = (hhmm: string): number | null => {
    const m = /^(\d{2}):(\d{2})$/.exec(String(hhmm || "").trim());
    if (!m) return null;
    let hh = parseInt(m[1], 10);
    const mm = parseInt(m[2], 10);
    if (hh === 24) hh = 0;
    if (
      !Number.isFinite(hh) ||
      !Number.isFinite(mm) ||
      hh < 0 ||
      hh > 23 ||
      mm < 0 ||
      mm > 59
    ) {
      return null;
    }
    return hh * 60 + mm;
  };

  const start = toMinutes(cfg.startTime);
  const end = toMinutes(cfg.endTime);
  const current = toMinutes(currentHHMM);
  if (start === null || end === null || current === null) return false;
  if (start === end) return false;

  if (start < end) {
    return current >= start && current < end;
  }
  return current >= start || current < end;
}

export interface PushDeviceSummary {
  id: string;
  endpoint: string;
  deviceLabel: string;
  createdAt: string;
  lastSuccessAt?: string;
}

export function isPushSupportedInBrowser(): boolean {
  if (typeof window === "undefined") return false;
  return (
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

export function getBrowserDeviceLabel(): string {
  if (typeof navigator === "undefined") return "Navegador";
  const ua = navigator.userAgent;
  let browser = "Navegador";
  if (/Edg\//.test(ua)) browser = "Edge";
  else if (/Chrome\//.test(ua) && !/Edg\//.test(ua)) browser = "Chrome";
  else if (/Firefox\//.test(ua)) browser = "Firefox";
  else if (/Safari\//.test(ua) && !/Chrome\//.test(ua)) browser = "Safari";

  let os = "Desktop";
  if (/Android/i.test(ua)) os = "Android";
  else if (/iPhone|iPad|iPod/i.test(ua)) os = "iOS";
  else if (/Windows/i.test(ua)) os = "Windows";
  else if (/Mac OS X/i.test(ua)) os = "Mac";
  else if (/Linux/i.test(ua)) os = "Linux";

  return `${browser} (${os})`;
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding)
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function ensurePushServiceWorkerRegistration(): Promise<ServiceWorkerRegistration> {
  if (!("serviceWorker" in navigator)) {
    throw new Error("Service Worker não suportado neste navegador.");
  }

  let registration = await navigator.serviceWorker.getRegistration("/");
  const activeScript = registration?.active?.scriptURL || registration?.waiting?.scriptURL || registration?.installing?.scriptURL || "";
  if (!registration || (!import.meta.env.DEV && activeScript.endsWith("/push-sw.js"))) {
    const swUrl = import.meta.env.DEV ? "/push-sw.js" : "/sw.js";
    try {
      registration = await navigator.serviceWorker.register(swUrl, {
        scope: "/",
        updateViaCache: "none",
      });
    } catch {
      registration = await navigator.serviceWorker.register("/push-sw.js", {
        scope: "/",
        updateViaCache: "none",
      });
    }
  } else {
    registration.update().catch(() => {});
  }

  const readyReg = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise<ServiceWorkerRegistration>((_, reject) =>
      setTimeout(
        () => reject(new Error("Tempo esgotado aguardando o Service Worker.")),
        8000,
      ),
    ),
  ]);
  return readyReg;
}

export async function getCurrentPushSubscription(): Promise<PushSubscription | null> {
  if (!isPushSupportedInBrowser()) return null;
  try {
    const reg = await navigator.serviceWorker.getRegistration("/");
    if (!reg || !reg.pushManager) return null;
    return await reg.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export async function subscribeBrowserPush(
  vapidPublicKey: string,
): Promise<PushSubscription> {
  if (!isPushSupportedInBrowser()) {
    throw new Error("Este navegador não suporta Notificações Push.");
  }

  let permission = Notification.permission;
  if (permission === "default") {
    permission = await Notification.requestPermission();
  }
  if (permission !== "granted") {
    throw new Error(
      permission === "denied"
        ? "Permissão bloqueada pelo navegador. Libere as notificações nas configurações do site."
        : "Permissão de notificação não concedida.",
    );
  }

  const registration = await ensurePushServiceWorkerRegistration();
  const existing = await registration.pushManager.getSubscription();
  if (existing) {
    return existing;
  }

  const applicationServerKey = urlBase64ToUint8Array(vapidPublicKey);
  return await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: applicationServerKey as BufferSource,
  });
}

export async function unsubscribeBrowserPush(): Promise<string | null> {
  const existing = await getCurrentPushSubscription();
  if (!existing) return null;
  const endpoint = existing.endpoint;
  await existing.unsubscribe();
  return endpoint;
}

export interface BrowserPushDiagnostics {
  notificationSupported: boolean;
  serviceWorkerSupported: boolean;
  pushManagerSupported: boolean;
  pushSupported: boolean;
  permission: NotificationPermission | "unsupported";
  serviceWorkerRegistered: boolean;
  serviceWorkerActive: boolean;
  hasSubscription: boolean;
  endpoint: string | null;
  checkedAt: string;
}

export async function checkBrowserPushDiagnostics(): Promise<BrowserPushDiagnostics> {
  const checkedAt = new Date().toISOString();
  if (typeof window === "undefined") {
    return {
      notificationSupported: false,
      serviceWorkerSupported: false,
      pushManagerSupported: false,
      pushSupported: false,
      permission: "unsupported",
      serviceWorkerRegistered: false,
      serviceWorkerActive: false,
      hasSubscription: false,
      endpoint: null,
      checkedAt,
    };
  }

  const notificationSupported = "Notification" in window;
  const serviceWorkerSupported = "serviceWorker" in navigator;
  const pushManagerSupported = "PushManager" in window;
  const pushSupported =
    notificationSupported && serviceWorkerSupported && pushManagerSupported;
  const permission: NotificationPermission | "unsupported" =
    notificationSupported ? Notification.permission : "unsupported";

  let serviceWorkerRegistered = false;
  let serviceWorkerActive = false;
  let hasSubscription = false;
  let endpoint: string | null = null;

  if (serviceWorkerSupported) {
    try {
      const reg = await navigator.serviceWorker.getRegistration("/");
      if (reg) {
        serviceWorkerRegistered = true;
        serviceWorkerActive = Boolean(reg.active);
        if (reg.pushManager) {
          const sub = await reg.pushManager.getSubscription();
          if (sub) {
            hasSubscription = true;
            endpoint = sub.endpoint;
          }
        }
      }
    } catch {}
  }

  return {
    notificationSupported,
    serviceWorkerSupported,
    pushManagerSupported,
    pushSupported,
    permission,
    serviceWorkerRegistered,
    serviceWorkerActive,
    hasSubscription,
    endpoint,
    checkedAt,
  };
}

