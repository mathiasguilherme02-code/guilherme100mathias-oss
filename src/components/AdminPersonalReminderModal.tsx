import React, { useEffect, useState } from "react";
import {
  Calendar,
  CalendarCheck,
  CalendarPlus,
  Clock,
  Save,
  StickyNote,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type { AdminPersonalReminder } from "../utils/adminPersonalReminders";
import { getBrazilTodayISO, getBrazilTimeHHMM } from "../utils/whatsappReminders";

interface AdminPersonalReminderModalProps {
  isOpen: boolean;
  editingReminder: AdminPersonalReminder | null;
  isSaving: boolean;
  isGoogleCalendarConnected: boolean;
  onConnectGoogleCalendar?: () => Promise<boolean>;
  onClose: () => void;
  onSave: (payload: {
    id?: string;
    dateISO: string;
    timeHHMM: string;
    note: string;
    syncToGoogleCalendar: boolean;
  }) => Promise<boolean>;
}

export const AdminPersonalReminderModal: React.FC<
  AdminPersonalReminderModalProps
> = ({
  isOpen,
  editingReminder,
  isSaving,
  isGoogleCalendarConnected,
  onConnectGoogleCalendar,
  onClose,
  onSave,
}) => {
  const [dateISO, setDateISO] = useState<string>("");
  const [timeHHMM, setTimeHHMM] = useState<string>("");
  const [note, setNote] = useState<string>("");
  const [syncToGoogleCalendar, setSyncToGoogleCalendar] =
    useState<boolean>(false);
  const [isConnectingCalendar, setIsConnectingCalendar] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (editingReminder) {
      setDateISO(editingReminder.dateISO || getBrazilTodayISO());
      setTimeHHMM(editingReminder.timeHHMM || "");
      setNote(editingReminder.note || "");
      setSyncToGoogleCalendar(
        Boolean(editingReminder.googleCalendarEventId) ||
          isGoogleCalendarConnected,
      );
    } else {
      setDateISO(getBrazilTodayISO());
      setTimeHHMM(getBrazilTimeHHMM());
      setNote("");
      setSyncToGoogleCalendar(isGoogleCalendarConnected);
    }
  }, [isOpen, editingReminder, isGoogleCalendarConnected]);

  if (!isOpen) return null;

  const isAlreadySynced = Boolean(editingReminder?.googleCalendarEventId);

  const handleToggleGoogleSync = async (checked: boolean) => {
    if (!checked) {
      setSyncToGoogleCalendar(false);
      return;
    }
    if (!isGoogleCalendarConnected && onConnectGoogleCalendar) {
      setIsConnectingCalendar(true);
      try {
        const ok = await onConnectGoogleCalendar();
        setSyncToGoogleCalendar(ok);
      } finally {
        setIsConnectingCalendar(false);
      }
      return;
    }
    setSyncToGoogleCalendar(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dateISO) {
      toast.error("Informe a data do lembrete.");
      return;
    }
    if (!note.trim()) {
      toast.error("Escreva uma anotação para o lembrete.");
      return;
    }
    const ok = await onSave({
      ...(editingReminder ? { id: editingReminder.id } : {}),
      dateISO,
      timeHHMM: timeHHMM.trim(),
      note: note.trim(),
      syncToGoogleCalendar,
    });
    if (ok) {
      onClose();
    }
  };

  return (
    <div
      data-testid="admin-personal-reminder-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSaving) onClose();
      }}
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden my-auto">
        <div className="bg-slate-900 text-white px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0">
              <StickyNote size={20} />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold truncate">
                {editingReminder
                  ? "Editar Lembrete Pessoal"
                  : "Anotar Lembrete Pessoal (Admin)"}
              </h3>
              <p className="text-xs text-slate-300 truncate">
                Aparece antes de todos os demais lembretes com destaque no dia
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            aria-label="Fechar modal de lembrete"
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="apr-date-input"
                className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-1"
              >
                <Calendar size={14} className="text-amber-600" />
                Data do Lembrete
              </label>
              <input
                id="apr-date-input"
                data-testid="apr-date-input"
                type="date"
                required
                value={dateISO}
                onChange={(e) => setDateISO(e.target.value)}
                className="w-full px-3 py-2 text-sm font-medium text-slate-900 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-amber-500 outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="apr-time-input"
                className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-1"
              >
                <Clock size={14} className="text-amber-600" />
                Horário
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  id="apr-time-input"
                  data-testid="apr-time-input"
                  type="time"
                  value={timeHHMM}
                  onChange={(e) => setTimeHHMM(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-medium text-slate-900 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-amber-500 outline-none"
                />
                {timeHHMM && (
                  <button
                    type="button"
                    onClick={() => setTimeHHMM("")}
                    title="Limpar horário"
                    className="px-2 py-2 text-xs text-slate-500 hover:text-slate-800 border border-slate-200 rounded-xl bg-slate-50"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            </div>
          </div>

          <div>
            <label
              htmlFor="apr-note-input"
              className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-1"
            >
              <StickyNote size={14} className="text-amber-600" />
              Anotações
            </label>
            <textarea
              id="apr-note-input"
              data-testid="apr-note-input"
              rows={4}
              required
              autoFocus
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Escreva aqui o seu lembrete pessoal (ex.: ligar para cliente, conferir pagamento, pagar despesa, retornar contato...)"
              className="w-full px-3 py-2.5 text-sm text-slate-900 bg-slate-50 focus:bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-amber-500 outline-none resize-y leading-relaxed"
            />
          </div>

          <div
            className={`rounded-xl border p-3 transition-colors ${
              syncToGoogleCalendar || isAlreadySynced
                ? "bg-sky-50/80 border-sky-300"
                : "bg-slate-50 border-slate-200"
            }`}
          >
            <label className="flex items-start gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                data-testid="apr-google-calendar-checkbox"
                checked={syncToGoogleCalendar}
                disabled={isSaving || isConnectingCalendar}
                onChange={(e) => handleToggleGoogleSync(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
              />
              <div className="text-xs leading-relaxed">
                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                  {isAlreadySynced ? (
                    <CalendarCheck size={14} className="text-sky-600" />
                  ) : (
                    <CalendarPlus size={14} className="text-sky-600" />
                  )}
                  <span>
                    {isAlreadySynced
                      ? "Atualizar compromisso no Google Agenda"
                      : "Adicionar compromisso no Google Agenda"}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  {isConnectingCalendar
                    ? "Conectando ao Google Agenda..."
                    : isAlreadySynced
                      ? "Este lembrete já está vinculado ao seu Google Agenda. Ao salvar alterações, confirmaremos antes de atualizar lá."
                      : isGoogleCalendarConnected
                        ? "Ao salvar, o evento será criado automaticamente no seu Google Agenda."
                        : "Google Agenda ainda não conectado nesta sessão. Marque para conectar sua conta Google."}
                </p>
              </div>
            </label>
          </div>

          <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900 leading-relaxed">
            <strong>Destaque automático:</strong> Este lembrete aparecerá antes de todos os demais em Lembretes Agendados e ficará destacado no topo do painel no dia em que vencer.
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              disabled={isSaving || isConnectingCalendar}
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSaving || isConnectingCalendar}
              data-testid="apr-save-btn"
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-500 disabled:opacity-60 shadow-xs transition-colors"
            >
              <Save size={15} />
              <span>
                {isSaving
                  ? "Salvando..."
                  : editingReminder
                    ? "Salvar Alterações"
                    : "Salvar Lembrete"}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
