import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  BellRing,
  Calendar,
  CalendarCheck,
  CalendarPlus,
  Check,
  Clock,
  Edit2,
  ExternalLink,
  Plus,
  Repeat,
  RotateCcw,
  StickyNote,
  Trash2,
} from "lucide-react";
import {
  AdminPersonalReminder,
  formatReminderRecurrenceBadge,
  getAdminPersonalReminderStatus,
  sortAdminPersonalReminders,
} from "../utils/adminPersonalReminders";
import { formatISOToBR } from "../utils/installmentMath";
import { getBrazilTodayISO } from "../utils/whatsappReminders";

interface AdminPersonalRemindersSectionProps {
  reminders: AdminPersonalReminder[];
  isSaving: boolean;
  syncingReminderId?: string | null;
  onOpenNew: () => void;
  onOpenEdit: (item: AdminPersonalReminder) => void;
  onToggleComplete: (item: AdminPersonalReminder) => void;
  onDelete: (item: AdminPersonalReminder) => void;
  onSyncToCalendar?: (item: AdminPersonalReminder) => void;
  onRemoveFromCalendar?: (item: AdminPersonalReminder) => void;
}

export const AdminPersonalRemindersSection: React.FC<
  AdminPersonalRemindersSectionProps
> = ({
  reminders,
  isSaving,
  syncingReminderId = null,
  onOpenNew,
  onOpenEdit,
  onToggleComplete,
  onDelete,
  onSyncToCalendar,
  onRemoveFromCalendar,
}) => {
  const [showCompleted, setShowCompleted] = useState(false);
  const todayISO = getBrazilTodayISO();

  const sorted = useMemo(
    () => sortAdminPersonalReminders(reminders, todayISO),
    [reminders, todayISO],
  );

  const activeItems = useMemo(
    () => sorted.filter((r) => !r.completed),
    [sorted],
  );
  const completedItems = useMemo(
    () => sorted.filter((r) => r.completed),
    [sorted],
  );

  const urgentCount = useMemo(
    () =>
      activeItems.filter((r) => {
        const st = getAdminPersonalReminderStatus(r, todayISO);
        return st.isDueToday || st.isOverdue;
      }).length,
    [activeItems, todayISO],
  );

  const visibleItems = showCompleted ? sorted : activeItems;

  return (
    <div
      data-testid="admin-personal-reminders-section"
      className={`mb-6 rounded-2xl p-4 sm:p-5 border-2 transition-colors ${
        urgentCount > 0
          ? "border-amber-400 bg-amber-50/75 shadow-sm"
          : "border-slate-200 bg-slate-50/70"
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
        <div className="flex items-start gap-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              urgentCount > 0
                ? "bg-amber-400 text-slate-950 shadow-xs"
                : "bg-slate-800 text-amber-400"
            }`}
          >
            {urgentCount > 0 ? <BellRing size={20} /> : <StickyNote size={20} />}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                Meus Lembretes Pessoais (Admin)
              </h3>
              {urgentCount > 0 && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-rose-600 text-white animate-pulse">
                  <AlertTriangle size={11} />
                  {urgentCount}{" "}
                  {urgentCount === 1
                    ? "vencendo hoje / atrasado"
                    : "vencendo hoje / atrasados"}
                </span>
              )}
              {activeItems.length > 0 && urgentCount === 0 && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-200 text-slate-700">
                  {activeItems.length} ativo(s)
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 mt-0.5">
              Suas anotações pessoais aparecem sempre em primeiro lugar antes de todas as cobranças de clientes.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden shrink-0">
          {completedItems.length > 0 && (
            <button
              type="button"
              onClick={() => setShowCompleted((v) => !v)}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 transition-colors"
            >
              {showCompleted
                ? `Ocultar concluídos (${completedItems.length})`
                : `Ver concluídos (${completedItems.length})`}
            </button>
          )}
          <button
            type="button"
            data-testid="section-anotar-lembretes-btn"
            onClick={onOpenNew}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-500 border border-amber-500 shadow-xs transition-colors"
          >
            <Plus size={14} />
            <span>Anotar Lembretes</span>
          </button>
        </div>
      </div>

      {visibleItems.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {visibleItems.map((item) => {
            const st = getAdminPersonalReminderStatus(item, todayISO);
            const isSyncing = syncingReminderId === item.id;
            const isSyncedToCalendar = Boolean(item.googleCalendarEventId);
            const recurrenceLabel = formatReminderRecurrenceBadge(item);
            const cardCls =
              st.phase === "hoje"
                ? "bg-white border-2 border-amber-500 ring-2 ring-amber-300/60 shadow-md"
                : st.phase === "atrasado"
                  ? "bg-rose-50/90 border-2 border-rose-500 ring-2 ring-rose-200 shadow-md"
                  : st.phase === "concluido"
                    ? "bg-emerald-50/60 border border-emerald-200 opacity-85"
                    : "bg-white border border-slate-200 shadow-2xs";

            return (
              <div
                key={item.id}
                data-testid={`apr-card-${item.id}`}
                className={`rounded-xl p-3.5 flex flex-col justify-between gap-2.5 transition-all ${cardCls}`}
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-bold tabular-nums">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border ${
                          st.phase === "hoje"
                            ? "bg-amber-100 text-amber-950 border-amber-300"
                            : st.phase === "atrasado"
                              ? "bg-rose-100 text-rose-900 border-rose-300"
                              : st.phase === "concluido"
                                ? "bg-emerald-100 text-emerald-800 border-emerald-200"
                                : "bg-slate-100 text-slate-800 border-slate-200"
                        }`}
                      >
                        <Calendar size={12} />
                        {formatISOToBR(item.dateISO)}
                      </span>
                      {item.timeHHMM && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-800 border border-slate-200">
                          <Clock size={12} />
                          {item.timeHHMM}
                        </span>
                      )}
                      {recurrenceLabel && (
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-800 border border-indigo-200 text-[11px] font-semibold"
                          title="Lembrete com repetição automática ao concluir"
                        >
                          <Repeat size={11} />
                          {recurrenceLabel}
                        </span>
                      )}
                      {isSyncedToCalendar && (
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-50 text-sky-800 border border-sky-200 text-[11px] font-semibold"
                          title="Evento registrado no Google Agenda"
                        >
                          <CalendarCheck size={11} />
                          Na Agenda
                        </span>
                      )}
                    </div>

                    {st.phase === "hoje" ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-amber-500 text-slate-950 shadow-2xs animate-pulse">
                        <BellRing size={11} />
                        VENCE HOJE — ATENÇÃO
                      </span>
                    ) : st.phase === "atrasado" ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-rose-600 text-white shadow-2xs">
                        <AlertTriangle size={11} />
                        ATRASADO ({st.daysOverdue}d)
                      </span>
                    ) : st.phase === "concluido" ? (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                        Concluído
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                        Agendado
                      </span>
                    )}
                  </div>

                  <p
                    className={`text-sm whitespace-pre-wrap leading-relaxed ${
                      st.phase === "concluido"
                        ? "line-through text-slate-500"
                        : st.phase === "hoje" || st.phase === "atrasado"
                          ? "font-semibold text-slate-950"
                          : "text-slate-800"
                    }`}
                  >
                    {item.note}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-slate-200/70 print:hidden">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {isSyncedToCalendar ? (
                      <>
                        {item.googleCalendarHtmlLink && (
                          <a
                            href={item.googleCalendarHtmlLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 transition-colors"
                            title="Abrir evento no Google Agenda"
                          >
                            <ExternalLink size={11} />
                            Ver na Agenda
                          </a>
                        )}
                        {onRemoveFromCalendar && (
                          <button
                            type="button"
                            disabled={isSaving || isSyncing}
                            onClick={() => onRemoveFromCalendar(item)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-600 bg-white hover:bg-rose-50 hover:text-rose-700 border border-slate-200 transition-colors disabled:opacity-60"
                            title="Remover este evento do Google Agenda"
                          >
                            Remover da Agenda
                          </button>
                        )}
                      </>
                    ) : (
                      onSyncToCalendar && (
                        <button
                          type="button"
                          disabled={isSaving || isSyncing}
                          data-testid={`apr-sync-calendar-${item.id}`}
                          onClick={() => onSyncToCalendar(item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold text-sky-800 bg-sky-50 hover:bg-sky-100 border border-sky-200 transition-colors disabled:opacity-60"
                          title="Adicionar este lembrete ao Google Agenda"
                        >
                          <CalendarPlus size={12} />
                          <span>
                            {isSyncing ? "Enviando..." : "Google Agenda"}
                          </span>
                        </button>
                      )
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isSaving || isSyncing}
                      onClick={() => onToggleComplete(item)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors disabled:opacity-60 ${
                        item.completed
                          ? "bg-white text-slate-700 border-slate-300 hover:bg-slate-100"
                          : "bg-emerald-600 text-white border-emerald-700 hover:bg-emerald-700"
                      }`}
                    >
                      {item.completed ? (
                        <>
                          <RotateCcw size={12} />
                          Reabrir
                        </>
                      ) : (
                        <>
                          <Check size={12} />
                          Concluir
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={isSaving || isSyncing}
                      onClick={() => onOpenEdit(item)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 transition-colors disabled:opacity-60"
                      title="Editar lembrete"
                    >
                      <Edit2 size={12} />
                      Editar
                    </button>
                    <button
                      type="button"
                      disabled={isSaving || isSyncing}
                      onClick={() => onDelete(item)}
                      className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-100 transition-colors disabled:opacity-60"
                      title="Excluir lembrete pessoal"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-white/80 border border-dashed border-slate-300 rounded-xl p-4 text-center text-xs text-slate-500">
          Nenhum lembrete pessoal anotado. Clique em <strong>Anotar Lembretes</strong> para criar um lembrete com data, horário e anotações.
        </div>
      )}
    </div>
  );
};
