import React from "react";
import {
  AlertTriangle,
  BellRing,
  CalendarDays,
  CheckCircle2,
  Clock,
  MessageSquare,
  Save,
  ShieldCheck,
} from "lucide-react";
import {
  BusinessHoursConfig,
  getBusinessHoursStatus,
  normalizeBusinessHoursConfig,
} from "../utils/businessHours";
import { getBrazilDayOfWeek } from "../utils/pushNotifications";
import { getBrazilTimeHHMM } from "../utils/whatsappReminders";

interface BusinessHoursPanelProps {
  config: BusinessHoursConfig;
  isSaving: boolean;
  hasUnsavedChanges?: boolean;
  onChange: (nextConfig: BusinessHoursConfig) => void;
  onSave: (overrideConfig?: BusinessHoursConfig, successMessage?: string) => void;
}

const WEEKDAY_OPTIONS: Array<{ day: number; short: string; full: string }> = [
  { day: 0, short: "Dom", full: "Domingo" },
  { day: 1, short: "Seg", full: "Segunda-feira" },
  { day: 2, short: "Ter", full: "Terça-feira" },
  { day: 3, short: "Qua", full: "Quarta-feira" },
  { day: 4, short: "Qui", full: "Quinta-feira" },
  { day: 5, short: "Sex", full: "Sexta-feira" },
  { day: 6, short: "Sáb", full: "Sábado" },
];

const TIME_PRESETS = [
  { label: "08:00 – 18:00", start: "08:00", end: "18:00" },
  { label: "08:00 – 12:00", start: "08:00", end: "12:00" },
  { label: "09:00 – 18:00", start: "09:00", end: "18:00" },
  { label: "08:00 – 20:00", start: "08:00", end: "20:00" },
];

export const BusinessHoursPanel: React.FC<BusinessHoursPanelProps> = ({
  config,
  isSaving,
  hasUnsavedChanges = false,
  onChange,
  onSave,
}) => {
  const cfg = normalizeBusinessHoursConfig(config);
  const nowHHMM = getBrazilTimeHHMM();
  const todayDow = getBrazilDayOfWeek();
  const status = getBusinessHoursStatus(cfg, nowHHMM, todayDow);
  const isSameTime = cfg.startTime === cfg.endTime;

  const toggleDay = (day: number) => {
    const exists = cfg.allowedDays.includes(day);
    const nextDays = exists
      ? cfg.allowedDays.filter((d) => d !== day)
      : [...cfg.allowedDays, day].sort((a, b) => a - b);
    onChange({
      ...cfg,
      allowedDays: nextDays,
    });
  };

  return (
    <div
      id="section-business-hours"
      data-testid="business-hours-panel"
      className="mt-6 pt-6 border-t border-slate-200"
    >
      <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-4">
        {/* Cabeçalho */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-bold text-slate-800 flex items-center gap-2">
                <Clock size={18} className="text-sky-600" />
                Horário Comercial de Funcionamento
              </h3>
              {hasUnsavedChanges && (
                <span className="px-2 py-0.5 rounded-md bg-yellow-100 text-yellow-800 border border-yellow-300 text-[11px] font-semibold">
                  Alterações não salvas
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Defina os dias e o expediente oficial do aplicativo (Horário de Brasília) para validar o disparo de lembretes e notificações, evitando envios fora do horário desejado.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span
              data-testid="business-hours-status-badge"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border tabular-nums ${
                !cfg.enabled
                  ? "bg-slate-100 text-slate-600 border-slate-200"
                  : status.isOpen
                    ? "bg-emerald-100 text-emerald-800 border-emerald-200"
                    : "bg-amber-100 text-amber-900 border-amber-300"
              }`}
            >
              {!cfg.enabled ? (
                "Validação Desativada"
              ) : status.isOpen ? (
                <>
                  <CheckCircle2 size={12} />
                  Aberto Agora ({cfg.startTime} – {cfg.endTime})
                </>
              ) : (
                <>
                  <AlertTriangle size={12} />
                  Fora do Horário ({cfg.startTime} – {cfg.endTime})
                </>
              )}
            </span>

            <button
              type="button"
              data-testid="save-business-hours-btn"
              disabled={isSaving}
              onClick={() => onSave()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors"
            >
              <Save size={14} />
              {isSaving ? "Salvando..." : "Salvar Horário Comercial"}
            </button>
          </div>
        </div>

        {/* Corpo principal */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <label className="flex items-start gap-2.5 cursor-pointer flex-1">
              <input
                type="checkbox"
                data-testid="business-hours-enabled-toggle"
                checked={cfg.enabled}
                onChange={(e) => {
                  const nextCfg: BusinessHoursConfig = {
                    ...cfg,
                    enabled: e.target.checked,
                  };
                  onChange(nextCfg);
                  onSave(
                    nextCfg,
                    e.target.checked
                      ? `Horário comercial ativado (${nextCfg.startTime} às ${nextCfg.endTime})!`
                      : "Validação de horário comercial desativada.",
                  );
                }}
                className="mt-0.5 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
              />
              <div>
                <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <ShieldCheck size={14} className="text-sky-600" />
                  Restringir envio de lembretes e notificações ao horário comercial
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                  Quando ativado, nenhum lembrete ou notificação nos canais selecionados abaixo será disparado fora dos dias e horários permitidos (Agora: <strong className="text-slate-700 tabular-nums">{nowHHMM}</strong> em Brasília).
                </p>
              </div>
            </label>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <div>
                <label
                  htmlFor="input-business-hours-start"
                  className="block text-[11px] font-semibold text-slate-600 mb-1"
                >
                  Início do Expediente
                </label>
                <input
                  id="input-business-hours-start"
                  data-testid="business-hours-start"
                  type="time"
                  value={cfg.startTime}
                  onChange={(e) =>
                    onChange({
                      ...cfg,
                      startTime: e.target.value || "08:00",
                    })
                  }
                  className="px-3 py-1.5 text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-sky-500 outline-none tabular-nums"
                />
              </div>

              <span className="text-xs text-slate-400 font-semibold mt-4">
                até
              </span>

              <div>
                <label
                  htmlFor="input-business-hours-end"
                  className="block text-[11px] font-semibold text-slate-600 mb-1"
                >
                  Fim do Expediente
                </label>
                <input
                  id="input-business-hours-end"
                  data-testid="business-hours-end"
                  type="time"
                  value={cfg.endTime}
                  onChange={(e) =>
                    onChange({
                      ...cfg,
                      endTime: e.target.value || "18:00",
                    })
                  }
                  className="px-3 py-1.5 text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-sky-500 outline-none tabular-nums"
                />
              </div>
            </div>
          </div>

          {/* Atalhos de horário */}
          <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="text-[11px] text-slate-500">
              {isSameTime ? (
                <span className="text-amber-700 font-semibold">
                  Horário inicial e final iguais: disparos liberados durante todo o dia nos dias selecionados.
                </span>
              ) : (
                <span>
                  Janela configurada:{" "}
                  <strong className="text-slate-700 tabular-nums">
                    {cfg.startTime} às {cfg.endTime}
                  </strong>{" "}
                  ({status.daysSummary})
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mr-1">
                Atalhos:
              </span>
              {TIME_PRESETS.map((preset) => {
                const isActive =
                  cfg.startTime === preset.start && cfg.endTime === preset.end;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    data-testid={`business-hours-preset-${preset.start}-${preset.end}`}
                    onClick={() =>
                      onChange({
                        ...cfg,
                        startTime: preset.start,
                        endTime: preset.end,
                      })
                    }
                    className={`px-2 py-1 text-[11px] font-semibold border rounded-md transition-colors tabular-nums ${
                      isActive
                        ? "bg-sky-600 text-white border-sky-700"
                        : "text-slate-700 bg-slate-100 hover:bg-slate-200 border-slate-200"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Dias da semana permitidos */}
          <div className="pt-3 border-t border-slate-100 space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <CalendarDays size={14} className="text-sky-600" />
                Dias da semana de funcionamento
              </span>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  data-testid="business-hours-days-weekdays"
                  onClick={() =>
                    onChange({ ...cfg, allowedDays: [1, 2, 3, 4, 5] })
                  }
                  className="px-2 py-0.5 text-[11px] font-semibold rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 transition-colors"
                >
                  Seg–Sex
                </button>
                <button
                  type="button"
                  data-testid="business-hours-days-mon-sat"
                  onClick={() =>
                    onChange({ ...cfg, allowedDays: [1, 2, 3, 4, 5, 6] })
                  }
                  className="px-2 py-0.5 text-[11px] font-semibold rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 transition-colors"
                >
                  Seg–Sáb
                </button>
                <button
                  type="button"
                  data-testid="business-hours-days-all"
                  onClick={() =>
                    onChange({ ...cfg, allowedDays: [0, 1, 2, 3, 4, 5, 6] })
                  }
                  className="px-2 py-0.5 text-[11px] font-semibold rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 transition-colors"
                >
                  Todos
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {WEEKDAY_OPTIONS.map((item) => {
                const selected = cfg.allowedDays.includes(item.day);
                return (
                  <button
                    key={item.day}
                    type="button"
                    data-testid={`business-hours-day-${item.day}`}
                    title={item.full}
                    onClick={() => toggleDay(item.day)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                      selected
                        ? "bg-sky-600 text-white border-sky-700 shadow-2xs"
                        : "bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    {item.short}
                  </button>
                );
              })}
            </div>

            {cfg.enabled && cfg.allowedDays.length === 0 && (
              <p className="text-[11px] text-red-600 font-semibold">
                Selecione ao menos um dia da semana para permitir o envio de lembretes e notificações.
              </p>
            )}
          </div>

          {/* Escopo de validação */}
          <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="flex items-start gap-2 p-2.5 rounded-lg border border-slate-200 bg-slate-50/70 cursor-pointer select-none">
              <input
                type="checkbox"
                data-testid="business-hours-validate-reminders"
                checked={cfg.validateReminders}
                onChange={(e) =>
                  onChange({ ...cfg, validateReminders: e.target.checked })
                }
                className="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              <div className="text-xs">
                <div className="font-bold text-slate-800 flex items-center gap-1.5">
                  <MessageSquare size={13} className="text-emerald-600" />
                  Validar Lembretes (WhatsApp)
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Bloqueia o agendamento automático, reenvios e disparos da fila de cobrança fora do expediente.
                </p>
              </div>
            </label>

            <label className="flex items-start gap-2 p-2.5 rounded-lg border border-slate-200 bg-slate-50/70 cursor-pointer select-none">
              <input
                type="checkbox"
                data-testid="business-hours-validate-notifications"
                checked={cfg.validateNotifications}
                onChange={(e) =>
                  onChange({ ...cfg, validateNotifications: e.target.checked })
                }
                className="mt-0.5 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
              />
              <div className="text-xs">
                <div className="font-bold text-slate-800 flex items-center gap-1.5">
                  <BellRing size={13} className="text-sky-600" />
                  Validar Notificações (Push e Painel)
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Evita notificações Push automáticas, alertas sonoros e avisos nativos fora do horário comercial.
                </p>
              </div>
            </label>
          </div>

          {cfg.enabled && !status.isOpen && (
            <div
              data-testid="business-hours-blocked-banner"
              className="p-3 rounded-lg bg-amber-50 border border-amber-200 flex items-start gap-2 text-xs text-amber-900"
            >
              <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Disparos suspensos no momento</p>
                <p className="text-[11px] text-amber-800 mt-0.5">{status.reason}</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
