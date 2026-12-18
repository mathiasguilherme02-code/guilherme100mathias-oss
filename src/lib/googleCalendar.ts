import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import { auth } from "./firebase";
import { addDaysISO, toISODateOnly } from "../utils/installmentMath";

export const SCOPES = [
  "https://www.googleapis.com/auth/calendar.events",
] as const;

const CALENDAR_API_BASE = "https://www.googleapis.com/calendar/v3";
const TIME_ZONE = "America/Sao_Paulo";

const calendarProvider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  calendarProvider.addScope(scope);
}
calendarProvider.setCustomParameters({
  prompt: "consent select_account",
  include_granted_scopes: "true",
});

// Token stored strictly in memory — never persisted in localStorage or sessionStorage.
let cachedAccessToken: string | null = null;
let cachedUser: User | null = null;
let isSigningIn = false;

export interface GoogleCalendarEventSummary {
  id: string;
  summary: string;
  description?: string;
  location?: string;
  htmlLink?: string;
  status?: string;
  start?: {
    date?: string;
    dateTime?: string;
    timeZone?: string;
  };
  end?: {
    date?: string;
    dateTime?: string;
    timeZone?: string;
  };
  created?: string;
  updated?: string;
}

export interface CalendarCommitmentInput {
  title: string;
  description?: string;
  dateISO: string;
  timeHHMM?: string;
  durationMinutes?: number;
  location?: string;
  recurrence?: string[];
}

export class GoogleCalendarAuthError extends Error {
  status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.name = "GoogleCalendarAuthError";
    this.status = status;
  }
}

export function getCachedCalendarAccessToken(): string | null {
  return cachedAccessToken;
}

export function getCachedCalendarUser(): User | null {
  return cachedUser;
}

export function initGoogleCalendarAuth(
  onConnected: (user: User, token: string) => void,
  onDisconnected: () => void,
): () => void {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user && cachedAccessToken) {
      cachedUser = user;
      onConnected(user, cachedAccessToken);
    } else if (!isSigningIn) {
      cachedAccessToken = null;
      cachedUser = user;
      onDisconnected();
    }
  });
}

export async function connectGoogleCalendar(): Promise<{
  user: User;
  accessToken: string;
}> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, calendarProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error(
        "Não foi possível obter a permissão do Google Agenda. Tente novamente.",
      );
    }
    cachedAccessToken = credential.accessToken;
    cachedUser = result.user;
    return {
      user: result.user,
      accessToken: cachedAccessToken,
    };
  } catch (error: any) {
    const code = error?.code || "";
    if (code === "auth/popup-closed-by-user") {
      throw new Error("A janela de conexão com o Google foi fechada antes de concluir.");
    }
    if (code === "auth/popup-blocked") {
      throw new Error(
        "O navegador bloqueou o pop-up do Google. Permita pop-ups para este site e tente novamente.",
      );
    }
    if (code === "auth/cancelled-popup-request") {
      throw new Error("Já existe uma janela de login do Google aberta.");
    }
    throw error;
  } finally {
    isSigningIn = false;
  }
}

export async function disconnectGoogleCalendar(): Promise<void> {
  cachedAccessToken = null;
  cachedUser = null;
  try {
    await signOut(auth);
  } catch {
    // Ignore sign-out errors
  }
}

export function clearMemoryCalendarToken(): void {
  cachedAccessToken = null;
  cachedUser = null;
}

function addMinutesToTime(
  dateISO: string,
  timeHHMM: string,
  durationMinutes: number,
): { endDateISO: string; endTimeHHMM: string } {
  const [hhStr, mmStr] = timeHHMM.split(":");
  const startMinutes = Number(hhStr) * 60 + Number(mmStr);
  const totalMinutes = startMinutes + Math.max(5, durationMinutes);
  const dayOffset = Math.floor(totalMinutes / (24 * 60));
  const remMinutes = totalMinutes % (24 * 60);
  const endH = String(Math.floor(remMinutes / 60)).padStart(2, "0");
  const endM = String(remMinutes % 60).padStart(2, "0");
  const endDateISO = dayOffset > 0 ? addDaysISO(dateISO, dayOffset) : dateISO;
  return { endDateISO, endTimeHHMM: `${endH}:${endM}` };
}

export function buildCalendarEventPayload(input: CalendarCommitmentInput) {
  const cleanDate = toISODateOnly(input.dateISO);
  if (!cleanDate) {
    throw new Error("Data inválida para o compromisso no Google Agenda.");
  }

  const cleanTime = String(input.timeHHMM || "").trim();
  const hasTime = /^([01]\d|2[0-3]):([0-5]\d)$/.test(cleanTime);

  const summary = String(input.title || "Compromisso GM-Empréstimo").trim();
  const description = String(input.description || "").trim();
  const location = String(input.location || "").trim();
  const recurrence =
    Array.isArray(input.recurrence) && input.recurrence.length > 0
      ? input.recurrence
      : undefined;

  if (hasTime) {
    const duration = input.durationMinutes ?? 30;
    const { endDateISO, endTimeHHMM } = addMinutesToTime(
      cleanDate,
      cleanTime,
      duration,
    );
    return {
      summary,
      ...(description ? { description } : {}),
      ...(location ? { location } : {}),
      start: {
        dateTime: `${cleanDate}T${cleanTime}:00-03:00`,
        timeZone: TIME_ZONE,
      },
      end: {
        dateTime: `${endDateISO}T${endTimeHHMM}:00-03:00`,
        timeZone: TIME_ZONE,
      },
      ...(recurrence ? { recurrence } : {}),
      reminders: {
        useDefault: false,
        overrides: [
          { method: "popup", minutes: 30 },
          { method: "popup", minutes: 0 },
        ],
      },
    };
  }

  const nextDayISO = addDaysISO(cleanDate, 1);
  return {
    summary,
    ...(description ? { description } : {}),
    ...(location ? { location } : {}),
    start: {
      date: cleanDate,
    },
    end: {
      date: nextDayISO,
    },
    ...(recurrence ? { recurrence } : {}),
    reminders: {
      useDefault: true,
    },
  };
}

async function calendarFetch<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token = cachedAccessToken;
  if (!token) {
    throw new GoogleCalendarAuthError(
      "Conecte sua conta Google para acessar o Google Agenda.",
      401,
    );
  }

  const res = await fetch(`${CALENDAR_API_BASE}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });

  if (res.status === 401 || res.status === 403) {
    if (res.status === 401) {
      cachedAccessToken = null;
    }
    let apiMsg = "";
    try {
      const errJson = await res.json();
      apiMsg = errJson?.error?.message || "";
    } catch {}
    throw new GoogleCalendarAuthError(
      res.status === 401
        ? "Sua sessão do Google Agenda expirou. Reconecte para continuar."
        : apiMsg || "Permissão insuficiente no Google Agenda. Reconecte autorizando a agenda.",
      res.status,
    );
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      data?.error?.message ||
        `Erro ao comunicar com o Google Agenda (${res.status}).`,
    );
  }

  return data as T;
}

export async function listUpcomingCalendarEvents(params?: {
  maxResults?: number;
  timeMinISO?: string;
}): Promise<GoogleCalendarEventSummary[]> {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const timeMin = params?.timeMinISO || startOfToday.toISOString();
  const maxResults = params?.maxResults ?? 15;

  const qs = new URLSearchParams({
    timeMin,
    singleEvents: "true",
    orderBy: "startTime",
    maxResults: String(maxResults),
  });

  const data = await calendarFetch<{ items?: GoogleCalendarEventSummary[] }>(
    `/calendars/primary/events?${qs.toString()}`,
    { method: "GET" },
  );

  return Array.isArray(data.items)
    ? data.items.filter((ev) => ev.status !== "cancelled")
    : [];
}

export async function createCalendarEvent(
  input: CalendarCommitmentInput,
): Promise<GoogleCalendarEventSummary> {
  const payload = buildCalendarEventPayload(input);
  return calendarFetch<GoogleCalendarEventSummary>(
    `/calendars/primary/events`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}

export async function updateCalendarEvent(
  eventId: string,
  input: CalendarCommitmentInput,
): Promise<GoogleCalendarEventSummary> {
  const cleanId = encodeURIComponent(String(eventId || "").trim());
  if (!cleanId) {
    throw new Error("Identificador do evento no Google Agenda não encontrado.");
  }
  const payload = buildCalendarEventPayload(input);
  return calendarFetch<GoogleCalendarEventSummary>(
    `/calendars/primary/events/${cleanId}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    },
  );
}

export async function deleteCalendarEvent(eventId: string): Promise<void> {
  const cleanId = encodeURIComponent(String(eventId || "").trim());
  if (!cleanId) return;
  await calendarFetch<void>(`/calendars/primary/events/${cleanId}`, {
    method: "DELETE",
  });
}
