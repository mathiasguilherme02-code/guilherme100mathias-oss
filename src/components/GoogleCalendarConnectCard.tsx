import React from "react";
import {
  AlertTriangle,
  CalendarCheck,
  CalendarClock,
  ExternalLink,
  LogOut,
  RefreshCw,
  Trash2,
} from "lucide-react";
import type { GoogleCalendarEventSummary } from "../lib/googleCalendar";
import { formatISOToBR } from "../utils/installmentMath";

interface GoogleCalendarConnectCardProps {
  isCheckingAuth: boolean;
  isConnected: boolean;
  userEmail?: string | null;
  userName?: string | null;
  isConnecting: boolean;
  authNotice?: string | null;
  events: GoogleCalendarEventSummary[];
  isLoadingEvents: boolean;
  eventsError?: string | null;
  deletingEventId?: string | null;
  compact?: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
  onRefreshEvents: () => void;
  onRequestDeleteEvent: (ev: GoogleCalendarEventSummary) => void;
}

function formatGoogleEventWhen(ev: GoogleCalendarEventSummary): string {
  if (ev.start?.dateTime) {
    const [datePart, timePartRaw] = ev.start.dateTime.split("T");
    const timePart = (timePartRaw || "").slice(0, 5);
    return `${formatISOToBR(datePart)}${timePart ? ` às ${timePart}` : ""}`;
  }
  if (ev.start?.date) {
    return `${formatISOToBR(ev.start.date)} (Dia inteiro)`;
  }
  return "Data não informada";
}

export const GoogleCalendarConnectCard: React.FC<
  GoogleCalendarConnectCardProps
> = ({
  isCheckingAuth,
  isConnected,
  userEmail,
  userName,
  isConnecting,
  authNotice,
  events,
  isLoadingEvents,
  eventsError,
  deletingEventId = null,
  compact = false,
  onConnect,
  onDisconnect,
  onRefreshEvents,
  onRequestDeleteEvent,
}) => {
  return (
    <div
      data-testid="google-calendar-connect-card"
      className={`rounded-2xl border transition-colors ${
        isConnected
          ? "bg-sky-50/60 border-sky-200"
          : "bg-slate-50 border-slate-200"
      } ${compact ? "p-4" : "p-5"}`}
    >
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              isConnected
                ? "bg-sky-600 text-white shadow-xs"
                : "bg-slate-800 text-sky-300"
            }`}
          >
            {isConnected ? (
              <CalendarCheck size={20} />
            ) : (
              <CalendarClock size={20} />
            )}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                Google Agenda (Google Calendar)
              </h3>
              {isCheckingAuth ? (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-200 text-slate-600">
                  Verificando...
                </span>
              ) : isConnected ? (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                  Conectado{userEmail ? `: ${userEmail}` : ""}
                </span>
              ) : (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-200 text-slate-700">
                  Desconectado
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 mt-0.5">
              {isConnected
                ? `Compromissos criados pelo painel${userName ? ` (${userName})` : ""} podem ser adicionados e acompanhados diretamente na sua Google Agenda.`
                : "Conecte sua conta Google para enviar automaticamente lembretes pessoais, promessas de pagamento e vencimentos para o seu Google Agenda."}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 print:hidden">
          {!isConnected ? (
            <button
              type="button"
              data-testid="google-calendar-signin-btn"
              disabled={isConnecting || isCheckingAuth}
              onClick={onConnect}
              className="inline-flex items-center gap-2.5 px-4 py-2 rounded-lg bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 shadow-xs text-xs font-semibold transition-all disabled:opacity-60 cursor-pointer"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 48 48"
                width="18"
                height="18"
                aria-hidden="true"
              >
                <path
                  fill="#EA4335"
                  d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                />
                <path
                  fill="#4285F4"
                  d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                />
                <path
                  fill="#FBBC05"
                  d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                />
                <path
                  fill="#34A853"
                  d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                />
              </svg>
              <span>
                {isConnecting ? "Conectando..." : "Sign in with Google · Agenda"}
              </span>
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={isLoadingEvents}
                onClick={onRefreshEvents}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-sky-900 bg-white hover:bg-sky-100 border border-sky-300 transition-colors disabled:opacity-60"
              >
                <RefreshCw
                  size={13}
                  className={isLoadingEvents ? "animate-spin" : ""}
                />
                <span>Atualizar Agenda</span>
              </button>
              <button
                type="button"
                onClick={onDisconnect}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 transition-colors"
                title="Desconectar sessão do Google Agenda"
              >
                <LogOut size={13} />
                <span>Desconectar</span>
              </button>
            </>
          )}
        </div>
      </div>

      {authNotice && (
        <div className="mt-3 p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-900 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle size={14} className="text-amber-600 shrink-0" />
            <span>{authNotice}</span>
          </div>
          {!isConnected && (
            <button
              type="button"
              onClick={onConnect}
              className="px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-500 text-slate-950 font-bold text-[11px] shrink-0"
            >
              Reconectar
            </button>
          )}
        </div>
      )}

      {isConnected && (
        <div className="mt-3 pt-3 border-t border-sky-200/80">
          <div className="flex items-center justify-between gap-2 mb-2">
            <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
              Próximos compromissos no Google Agenda
            </h4>
            <span className="text-[11px] text-slate-500 tabular-nums">
              {isLoadingEvents ? "Carregando..." : `${events.length} evento(s)`}
            </span>
          </div>

          {eventsError ? (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center justify-between gap-2">
              <span>{eventsError}</span>
              <button
                type="button"
                onClick={onRefreshEvents}
                className="px-2.5 py-1 rounded-lg bg-white border border-rose-300 text-rose-800 font-semibold hover:bg-rose-100 shrink-0"
              >
                Tentar novamente
              </button>
            </div>
          ) : isLoadingEvents ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="h-14 rounded-xl bg-white/70 border border-sky-100 animate-pulse" />
              <div className="h-14 rounded-xl bg-white/70 border border-sky-100 animate-pulse" />
            </div>
          ) : events.length === 0 ? (
            <div className="p-3 rounded-xl bg-white/80 border border-dashed border-sky-200 text-xs text-slate-500 text-center">
              Nenhum compromisso futuro encontrado no seu Google Agenda a partir de hoje.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
              {events.map((ev) => (
                <div
                  key={ev.id}
                  data-testid={`gcal-event-${ev.id}`}
                  className="bg-white rounded-xl border border-sky-100 p-2.5 flex items-start justify-between gap-2 shadow-2xs"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 truncate">
                      {ev.summary || "Compromisso sem título"}
                    </p>
                    <p className="text-[11px] text-sky-800 font-semibold tabular-nums mt-0.5">
                      {formatGoogleEventWhen(ev)}
                    </p>
                    {ev.description && (
                      <p className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">
                        {ev.description}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0 print:hidden">
                    {ev.htmlLink && (
                      <a
                        href={ev.htmlLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 rounded-lg text-sky-700 hover:bg-sky-50 transition-colors"
                        title="Abrir no Google Agenda"
                      >
                        <ExternalLink size={13} />
                      </a>
                    )}
                    <button
                      type="button"
                      disabled={deletingEventId === ev.id}
                      onClick={() => onRequestDeleteEvent(ev)}
                      className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 transition-colors disabled:opacity-50"
                      title="Excluir evento do Google Agenda"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
