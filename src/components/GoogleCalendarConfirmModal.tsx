import React from "react";
import { AlertTriangle, CalendarCheck, Trash2, X } from "lucide-react";

export interface GoogleCalendarConfirmRequest {
  actionType: "update" | "delete";
  title: string;
  description: string;
  eventTitle: string;
  eventWhenLabel: string;
  confirmCalendarLabel: string;
  localOnlyLabel?: string;
  isProcessing?: boolean;
  onConfirmCalendarAndLocal: () => Promise<void> | void;
  onLocalOnly?: () => Promise<void> | void;
  onCancel: () => void;
}

interface GoogleCalendarConfirmModalProps {
  request: GoogleCalendarConfirmRequest | null;
  isBusy?: boolean;
}

export const GoogleCalendarConfirmModal: React.FC<
  GoogleCalendarConfirmModalProps
> = ({ request, isBusy = false }) => {
  if (!request) return null;
  const isDelete = request.actionType === "delete";

  return (
    <div
      data-testid="google-calendar-confirm-modal"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/65 backdrop-blur-xs p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isBusy) request.onCancel();
      }}
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden">
        <div
          className={`px-5 py-4 flex items-center justify-between gap-3 text-white ${
            isDelete ? "bg-rose-700" : "bg-sky-700"
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {isDelete ? (
              <AlertTriangle size={20} className="shrink-0" />
            ) : (
              <CalendarCheck size={20} className="shrink-0" />
            )}
            <h3 className="text-sm sm:text-base font-bold truncate">
              {request.title}
            </h3>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={request.onCancel}
            aria-label="Cancelar operação"
            className="p-1 rounded-lg text-white/80 hover:text-white hover:bg-white/10"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
            {request.description}
          </p>

          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Compromisso no Google Agenda
            </div>
            <div className="text-sm font-bold text-slate-900 break-words">
              {request.eventTitle}
            </div>
            <div className="text-xs font-semibold text-sky-800 tabular-nums">
              {request.eventWhenLabel}
            </div>
          </div>

          <div className="flex flex-col gap-2 pt-1">
            <button
              type="button"
              data-testid="gcal-confirm-primary-btn"
              disabled={isBusy}
              onClick={() => void request.onConfirmCalendarAndLocal()}
              className={`w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold text-white transition-colors disabled:opacity-60 ${
                isDelete
                  ? "bg-rose-600 hover:bg-rose-700"
                  : "bg-sky-600 hover:bg-sky-700"
              }`}
            >
              {isDelete ? <Trash2 size={14} /> : <CalendarCheck size={14} />}
              <span>
                {isBusy ? "Processando..." : request.confirmCalendarLabel}
              </span>
            </button>

            {request.localOnlyLabel && request.onLocalOnly && (
              <button
                type="button"
                data-testid="gcal-confirm-local-only-btn"
                disabled={isBusy}
                onClick={() => void request.onLocalOnly?.()}
                className="w-full px-4 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 transition-colors disabled:opacity-60"
              >
                {request.localOnlyLabel}
              </button>
            )}

            <button
              type="button"
              data-testid="gcal-confirm-cancel-btn"
              disabled={isBusy}
              onClick={request.onCancel}
              className="w-full px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors disabled:opacity-60"
            >
              Cancelar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
