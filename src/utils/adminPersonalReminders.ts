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
}

export type AdminPersonalReminderPhase =
  | "atrasado"
  | "hoje"
  | "agendado"
  | "concluido";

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
