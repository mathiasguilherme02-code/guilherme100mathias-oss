export type AdminReminderRepeatFrequency =
  | "none"
  | "daily"
  | "weekly"
  | "biweekly"
  | "monthly"
  | "yearly";

export interface AdminPersonalReminder {
  id: string;
  dateISO: string; // YYYY-MM-DD
  timeHHMM: string; // HH:mm (optional)
  note: string;
  completed: boolean;
  completedAt?: string;
  createdAt: string;
  updatedAt?: string;
  googleCalendarEventId?: string;
  googleCalendarHtmlLink?: string;
  repeatFrequency?: AdminReminderRepeatFrequency;
  repeatCount?: number; // undefined = continuous when repeatFrequency !== "none"
  repeatCurrentIndex?: number; // 1-based occurrence counter
  repeatAnchorDay?: number; // 1..31 anchor day for monthly/yearly repetitions
}

export type AdminPersonalReminderPhase =
  | "atrasado"
  | "hoje"
  | "agendado"
  | "concluido";

const VALID_REPEAT_FREQUENCIES = new Set<AdminReminderRepeatFrequency>([
  "none",
  "daily",
  "weekly",
  "biweekly",
  "monthly",
  "yearly",
]);

const sanitizeDateISO = (raw: unknown): string => {
  const s = String(raw || "").trim();
  const match = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : "";
};

const sanitizeTimeHHMM = (raw: unknown): string => {
  const s = String(raw || "").trim();
  const match = s.match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  return match ? `${match[1]}:${match[2]}` : "";
};

const sanitizeGoogleEventLink = (raw: unknown): string | undefined => {
  const s = String(raw || "").trim();
  if (!s) return undefined;
  return s.startsWith("https://") ? s : undefined;
};

export const sanitizeRepeatFrequency = (
  raw: unknown,
): AdminReminderRepeatFrequency => {
  const val = String(raw || "none").trim().toLowerCase() as AdminReminderRepeatFrequency;
  return VALID_REPEAT_FREQUENCIES.has(val) ? val : "none";
};

const sanitizePositiveInt = (
  raw: unknown,
  minVal: number,
  maxVal: number,
): number | undefined => {
  if (raw === null || raw === undefined || raw === "") return undefined;
  const num = Number(raw);
  if (!Number.isFinite(num)) return undefined;
  const intVal = Math.floor(num);
  if (intVal < minVal) return minVal;
  if (intVal > maxVal) return maxVal;
  return intVal;
};

const getDaysInMonthUTC = (year: number, month1To12: number): number => {
  return new Date(Date.UTC(year, month1To12, 0)).getUTCDate();
};

export function computeNextReminderDateISO(
  dateISO: string,
  frequency: AdminReminderRepeatFrequency,
  anchorDay?: number,
): string {
  const clean = sanitizeDateISO(dateISO);
  if (!clean || frequency === "none") return clean;

  const [yStr, mStr, dStr] = clean.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) {
    return clean;
  }

  if (frequency === "daily" || frequency === "weekly" || frequency === "biweekly") {
    const stepDays = frequency === "daily" ? 1 : frequency === "weekly" ? 7 : 14;
    const dt = new Date(Date.UTC(y, m - 1, d + stepDays));
    return dt.toISOString().slice(0, 10);
  }

  if (frequency === "monthly") {
    let nextMonth = m + 1;
    let nextYear = y;
    if (nextMonth > 12) {
      nextMonth = 1;
      nextYear += 1;
    }
    const targetDay = anchorDay && anchorDay >= 1 && anchorDay <= 31 ? anchorDay : d;
    const maxDay = getDaysInMonthUTC(nextYear, nextMonth);
    const clampedDay = Math.min(targetDay, maxDay);
    return `${String(nextYear).padStart(4, "0")}-${String(nextMonth).padStart(2, "0")}-${String(clampedDay).padStart(2, "0")}`;
  }

  if (frequency === "yearly") {
    const nextYear = y + 1;
    const targetDay = anchorDay && anchorDay >= 1 && anchorDay <= 31 ? anchorDay : d;
    const maxDay = getDaysInMonthUTC(nextYear, m);
    const clampedDay = Math.min(targetDay, maxDay);
    return `${String(nextYear).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(clampedDay).padStart(2, "0")}`;
  }

  return clean;
}

export function getRepeatFrequencyShortLabel(
  frequency?: AdminReminderRepeatFrequency,
): string {
  switch (frequency) {
    case "daily":
      return "Diário";
    case "weekly":
      return "Semanal";
    case "biweekly":
      return "Quinzenal";
    case "monthly":
      return "Mensal";
    case "yearly":
      return "Anual";
    default:
      return "";
  }
}

export function formatReminderRecurrenceBadge(
  item: Pick<
    AdminPersonalReminder,
    "repeatFrequency" | "repeatCount" | "repeatCurrentIndex"
  >,
): string {
  const freq = sanitizeRepeatFrequency(item.repeatFrequency);
  if (freq === "none") return "";
  const label = getRepeatFrequencyShortLabel(freq);
  const idx = item.repeatCurrentIndex && item.repeatCurrentIndex >= 1 ? item.repeatCurrentIndex : 1;
  if (item.repeatCount && item.repeatCount >= 2) {
    return `${label} (${idx}/${item.repeatCount})`;
  }
  return idx > 1 ? `${label} (#${idx})` : `${label} (contínuo)`;
}

export function buildNextRecurringReminder(
  item: AdminPersonalReminder,
  nowISO: string = new Date().toISOString(),
): AdminPersonalReminder | null {
  const freq = sanitizeRepeatFrequency(item.repeatFrequency);
  if (freq === "none") return null;

  const currentIdx =
    item.repeatCurrentIndex && item.repeatCurrentIndex >= 1
      ? item.repeatCurrentIndex
      : 1;
  if (item.repeatCount && currentIdx >= item.repeatCount) {
    return null;
  }

  const parsedAnchorDay =
    item.repeatAnchorDay ??
    (Number(sanitizeDateISO(item.dateISO).split("-")[2]) || undefined);
  const nextDateISO = computeNextReminderDateISO(
    item.dateISO,
    freq,
    parsedAnchorDay,
  );
  if (!nextDateISO || nextDateISO === item.dateISO) return null;

  return {
    id: `apr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    dateISO: nextDateISO,
    timeHHMM: item.timeHHMM || "",
    note: item.note,
    completed: false,
    createdAt: nowISO,
    repeatFrequency: freq,
    ...(item.repeatCount && item.repeatCount >= 2
      ? { repeatCount: item.repeatCount }
      : {}),
    repeatCurrentIndex: currentIdx + 1,
    ...(parsedAnchorDay ? { repeatAnchorDay: parsedAnchorDay } : {}),
    ...(item.googleCalendarHtmlLink
      ? { googleCalendarHtmlLink: item.googleCalendarHtmlLink }
      : {}),
  };
}

export function buildGoogleCalendarRecurrenceRules(
  frequency?: AdminReminderRepeatFrequency,
  repeatCount?: number,
  currentIndex: number = 1,
): string[] | undefined {
  const freq = sanitizeRepeatFrequency(frequency);
  if (freq === "none") return undefined;

  let rrule = "";
  if (freq === "daily") rrule = "RRULE:FREQ=DAILY";
  else if (freq === "weekly") rrule = "RRULE:FREQ=WEEKLY";
  else if (freq === "biweekly") rrule = "RRULE:FREQ=WEEKLY;INTERVAL=2";
  else if (freq === "monthly") rrule = "RRULE:FREQ=MONTHLY";
  else if (freq === "yearly") rrule = "RRULE:FREQ=YEARLY";
  if (!rrule) return undefined;

  if (repeatCount && repeatCount >= 2) {
    const remaining = Math.max(1, repeatCount - Math.max(1, currentIndex) + 1);
    if (remaining <= 1) return undefined;
    rrule += `;COUNT=${remaining}`;
  }

  return [rrule];
}

export function normalizeAdminPersonalReminders(
  raw: unknown,
): AdminPersonalReminder[] {
  if (!Array.isArray(raw)) return [];
  const seenIds = new Set<string>();
  const result: AdminPersonalReminder[] = [];

  for (let i = 0; i < raw.length && result.length < 300; i++) {
    const item = raw[i];
    if (!item || typeof item !== "object") continue;

    const note = String((item as any).note || "").trim();
    const dateISO = sanitizeDateISO((item as any).dateISO);
    if (!note || !dateISO) continue;

    let id = String((item as any).id || "").trim();
    if (!id || seenIds.has(id)) {
      id = `apr-${dateISO}-${i}-${Math.random().toString(36).slice(2, 6)}`;
    }
    seenIds.add(id);

    const timeHHMM = sanitizeTimeHHMM((item as any).timeHHMM);
    const completed = Boolean((item as any).completed);
    const completedAt =
      completed && typeof (item as any).completedAt === "string"
        ? (item as any).completedAt
        : undefined;
    const createdAt =
      typeof (item as any).createdAt === "string" &&
      (item as any).createdAt.trim()
        ? (item as any).createdAt.trim()
        : new Date().toISOString();
    const updatedAt =
      typeof (item as any).updatedAt === "string" &&
      (item as any).updatedAt.trim()
        ? (item as any).updatedAt.trim()
        : undefined;
    const googleCalendarEventId =
      typeof (item as any).googleCalendarEventId === "string" &&
      (item as any).googleCalendarEventId.trim()
        ? (item as any).googleCalendarEventId.trim()
        : undefined;
    const googleCalendarHtmlLink = sanitizeGoogleEventLink(
      (item as any).googleCalendarHtmlLink,
    );

    const repeatFrequency = sanitizeRepeatFrequency(
      (item as any).repeatFrequency,
    );
    const isRecurring = repeatFrequency !== "none";
    const repeatCount = isRecurring
      ? sanitizePositiveInt((item as any).repeatCount, 2, 999)
      : undefined;
    const repeatCurrentIndex = isRecurring
      ? sanitizePositiveInt((item as any).repeatCurrentIndex, 1, 999) ?? 1
      : undefined;
    const repeatAnchorDay = isRecurring
      ? sanitizePositiveInt((item as any).repeatAnchorDay, 1, 31) ??
        (Number(dateISO.split("-")[2]) || undefined)
      : undefined;

    result.push({
      id,
      dateISO,
      timeHHMM,
      note,
      completed,
      ...(completedAt ? { completedAt } : {}),
      createdAt,
      ...(updatedAt ? { updatedAt } : {}),
      ...(googleCalendarEventId ? { googleCalendarEventId } : {}),
      ...(googleCalendarHtmlLink ? { googleCalendarHtmlLink } : {}),
      ...(isRecurring ? { repeatFrequency } : {}),
      ...(isRecurring && repeatCount ? { repeatCount } : {}),
      ...(isRecurring && repeatCurrentIndex ? { repeatCurrentIndex } : {}),
      ...(isRecurring && repeatAnchorDay ? { repeatAnchorDay } : {}),
    });
  }

  return result;
}

export function getAdminPersonalReminderStatus(
  item: AdminPersonalReminder,
  todayISO: string,
): {
  phase: AdminPersonalReminderPhase;
  isDueToday: boolean;
  isOverdue: boolean;
  daysOverdue: number;
} {
  if (item.completed) {
    return {
      phase: "concluido",
      isDueToday: false,
      isOverdue: false,
      daysOverdue: 0,
    };
  }
  if (item.dateISO === todayISO) {
    return {
      phase: "hoje",
      isDueToday: true,
      isOverdue: false,
      daysOverdue: 0,
    };
  }
  if (item.dateISO < todayISO) {
    const d1 = new Date(`${item.dateISO}T00:00:00Z`).getTime();
    const d2 = new Date(`${todayISO}T00:00:00Z`).getTime();
    const diff = Number.isFinite(d1) && Number.isFinite(d2)
      ? Math.max(1, Math.round((d2 - d1) / (1000 * 60 * 60 * 24)))
      : 1;
    return {
      phase: "atrasado",
      isDueToday: false,
      isOverdue: true,
      daysOverdue: diff,
    };
  }
  return {
    phase: "agendado",
    isDueToday: false,
    isOverdue: false,
    daysOverdue: 0,
  };
}

export function sortAdminPersonalReminders(
  list: AdminPersonalReminder[],
  todayISO: string,
): AdminPersonalReminder[] {
  const rank: Record<AdminPersonalReminderPhase, number> = {
    hoje: 0,
    atrasado: 1,
    agendado: 2,
    concluido: 3,
  };
  return [...list].sort((a, b) => {
    const stA = getAdminPersonalReminderStatus(a, todayISO);
    const stB = getAdminPersonalReminderStatus(b, todayISO);
    const rDiff = rank[stA.phase] - rank[stB.phase];
    if (rDiff !== 0) return rDiff;

    if (stA.phase === "concluido") {
      return (b.completedAt || b.dateISO).localeCompare(a.completedAt || a.dateISO);
    }

    const dDiff = a.dateISO.localeCompare(b.dateISO);
    if (dDiff !== 0) return dDiff;

    const tA = a.timeHHMM || "99:99";
    const tB = b.timeHHMM || "99:99";
    const tDiff = tA.localeCompare(tB);
    if (tDiff !== 0) return tDiff;

    return b.createdAt.localeCompare(a.createdAt);
  });
}
