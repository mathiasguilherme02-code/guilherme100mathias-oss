import { getBrazilDayOfWeek } from "./pushNotifications";
import { getBrazilTimeHHMM } from "./whatsappReminders";

export interface BusinessHoursConfig {
  enabled: boolean;
  startTime: string; // "HH:MM"
  endTime: string; // "HH:MM"
  allowedDays: number[]; // 0 = Dom .. 6 = Sáb
  validateReminders: boolean;
  validateNotifications: boolean;
}

export const DEFAULT_BUSINESS_HOURS_CONFIG: BusinessHoursConfig = {
  enabled: false,
  startTime: "08:00",
  endTime: "18:00",
  allowedDays: [1, 2, 3, 4, 5],
  validateReminders: true,
  validateNotifications: true,
};

const WEEKDAY_SHORT_LABELS: Record<number, string> = {
  0: "Dom",
  1: "Seg",
  2: "Ter",
  3: "Qua",
  4: "Qui",
  5: "Sex",
  6: "Sáb",
};

const isValidHHMM = (val: unknown): val is string =>
  typeof val === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(val.trim());

const toMinutes = (hhmm: string): number | null => {
  const m = /^(\d{2}):(\d{2})$/.exec(String(hhmm || "").trim());
  if (!m) return null;
  const hh = parseInt(m[1], 10);
  const mm = parseInt(m[2], 10);
  if (!Number.isFinite(hh) || !Number.isFinite(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return null;
  }
  return hh * 60 + mm;
};

export function normalizeBusinessHoursConfig(raw: any): BusinessHoursConfig {
  const src = raw && typeof raw === "object" ? raw : {};

  const rawDays = Array.isArray(src.allowedDays)
    ? Array.from(
        new Set<number>(
          src.allowedDays
            .map((d: any) => parseInt(String(d), 10))
            .filter((d: number) => Number.isInteger(d) && d >= 0 && d <= 6),
        ),
      ).sort((a, b) => a - b)
    : [...DEFAULT_BUSINESS_HOURS_CONFIG.allowedDays];

  return {
    enabled:
      src.enabled !== undefined
        ? Boolean(src.enabled)
        : DEFAULT_BUSINESS_HOURS_CONFIG.enabled,
    startTime: isValidHHMM(src.startTime)
      ? src.startTime.trim()
      : DEFAULT_BUSINESS_HOURS_CONFIG.startTime,
    endTime: isValidHHMM(src.endTime)
      ? src.endTime.trim()
      : DEFAULT_BUSINESS_HOURS_CONFIG.endTime,
    allowedDays: rawDays,
    validateReminders:
      src.validateReminders !== undefined
        ? Boolean(src.validateReminders)
        : DEFAULT_BUSINESS_HOURS_CONFIG.validateReminders,
    validateNotifications:
      src.validateNotifications !== undefined
        ? Boolean(src.validateNotifications)
        : DEFAULT_BUSINESS_HOURS_CONFIG.validateNotifications,
  };
}

export function formatBusinessDaysSummary(allowedDays: number[]): string {
  const days = Array.from(
    new Set(allowedDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)),
  ).sort((a, b) => a - b);

  if (days.length === 0) return "Nenhum dia selecionado";
  if (days.length === 7) return "Todos os dias";
  if (days.join(",") === "1,2,3,4,5") return "Seg a Sex";
  if (days.join(",") === "1,2,3,4,5,6") return "Seg a Sáb";
  return days.map((d) => WEEKDAY_SHORT_LABELS[d] || "").filter(Boolean).join(", ");
}

export function isWithinBusinessHours(
  config: BusinessHoursConfig | null | undefined,
  currentHHMM: string = getBrazilTimeHHMM(),
  dayOfWeek: number = getBrazilDayOfWeek(),
): boolean {
  const cfg = normalizeBusinessHoursConfig(config);
  if (!cfg.enabled) return true;
  if (cfg.allowedDays.length === 0 || !cfg.allowedDays.includes(dayOfWeek)) {
    return false;
  }

  const start = toMinutes(cfg.startTime);
  const end = toMinutes(cfg.endTime);
  const current = toMinutes(currentHHMM);

  if (start === null || end === null || current === null) return true;
  if (start === end) return true;

  if (start < end) {
    return current >= start && current <= end;
  }
  // Cross-midnight window
  return current >= start || current <= end;
}

export interface BusinessHoursStatusResult {
  enabled: boolean;
  isOpen: boolean;
  isDayAllowed: boolean;
  windowLabel: string;
  daysSummary: string;
  reason: string;
}

export function getBusinessHoursStatus(
  config: BusinessHoursConfig | null | undefined,
  currentHHMM: string = getBrazilTimeHHMM(),
  dayOfWeek: number = getBrazilDayOfWeek(),
): BusinessHoursStatusResult {
  const cfg = normalizeBusinessHoursConfig(config);
  const windowLabel = `${cfg.startTime} – ${cfg.endTime}`;
  const daysSummary = formatBusinessDaysSummary(cfg.allowedDays);

  if (!cfg.enabled) {
    return {
      enabled: false,
      isOpen: true,
      isDayAllowed: true,
      windowLabel,
      daysSummary,
      reason: "Horário comercial desativado (envios liberados em qualquer horário).",
    };
  }

  const isDayAllowed = cfg.allowedDays.includes(dayOfWeek);
  const isOpen = isWithinBusinessHours(cfg, currentHHMM, dayOfWeek);

  if (isOpen) {
    return {
      enabled: true,
      isOpen: true,
      isDayAllowed: true,
      windowLabel,
      daysSummary,
      reason: `Dentro do horário comercial (${windowLabel} · ${daysSummary}).`,
    };
  }

  if (!isDayAllowed) {
    const todayName = WEEKDAY_SHORT_LABELS[dayOfWeek] || "Hoje";
    return {
      enabled: true,
      isOpen: false,
      isDayAllowed: false,
      windowLabel,
      daysSummary,
      reason:
        cfg.allowedDays.length === 0
          ? "Envio bloqueado: nenhum dia da semana está habilitado no horário comercial."
          : `Fora do horário comercial: ${todayName} não está habilitado para disparos (funcionamento: ${daysSummary}, ${windowLabel}).`,
    };
  }

  return {
    enabled: true,
    isOpen: false,
    isDayAllowed: true,
    windowLabel,
    daysSummary,
    reason: `Fora do horário comercial (${currentHHMM} em Brasília). Envios permitidos somente entre ${cfg.startTime} e ${cfg.endTime} (${daysSummary}).`,
  };
}

export function shouldBlockByBusinessHours(
  config: BusinessHoursConfig | null | undefined,
  channel: "reminder" | "notification",
  currentHHMM: string = getBrazilTimeHHMM(),
  dayOfWeek: number = getBrazilDayOfWeek(),
): {
  blocked: boolean;
  reason: string;
  status: BusinessHoursStatusResult;
} {
  const cfg = normalizeBusinessHoursConfig(config);
  const status = getBusinessHoursStatus(cfg, currentHHMM, dayOfWeek);

  if (!cfg.enabled) {
    return { blocked: false, reason: "", status };
  }

  if (channel === "reminder" && !cfg.validateReminders) {
    return { blocked: false, reason: "", status };
  }

  if (channel === "notification" && !cfg.validateNotifications) {
    return { blocked: false, reason: "", status };
  }

  if (!status.isOpen) {
    return {
      blocked: true,
      reason: status.reason,
      status,
    };
  }

  return { blocked: false, reason: "", status };
}
