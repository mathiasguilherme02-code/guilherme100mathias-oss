import React, { useMemo } from "react";
import {
  BellRing,
  CalendarClock,
  CheckCircle2,
  MessageSquare,
  Minus,
  Plus,
  Save,
} from "lucide-react";
import {
  evaluateAutoScheduleNotifications,
  getBrazilTodayISO,
  parseLocalDateShared,
} from "../utils/whatsappReminders";
import { formatISOToBR } from "../utils/installmentMath";

interface ReminderLeadTimePanelProps {
  diasAntecipado: string;
  preVencimentoModo: "janela" | "dia_exato";
  whatsappPreVencimentoEnabled: boolean;
  pushPreVencimentoEnabled: boolean;
  clients: any[];
  taxaAtrasoDia?: string | number;
  isSaving: boolean;
  hasUnsavedChanges?: boolean;
  onChangeDias: (dias: string) => void;
  onBlurDias: () => void;
  onChangeModo: (modo: "janela" | "dia_exato") => void;
  onToggleWhatsAppPreVencimento: (enabled: boolean) => void;
  onTogglePushPreVencimento: (enabled: boolean) => void;
  onSave: () => void;
}

const LEAD_TIME_PRESETS = [1, 2, 3, 5, 7, 15, 30];

const addDaysBR = (baseISO: string, days: number): string => {
  const d = parseLocalDateShared(baseISO);
  d.setDate(d.getDate() + days);
  return d.toLocaleDateString("pt-BR");
};

export const ReminderLeadTimePanel: React.FC<ReminderLeadTimePanelProps> = ({
  diasAntecipado,
  preVencimentoModo,
  whatsappPreVencimentoEnabled,
  pushPreVencimentoEnabled,
  clients,
  taxaAtrasoDia,
  isSaving,
  hasUnsavedChanges = false,
  onChangeDias,
  onBlurDias,
  onChangeModo,
  onToggleWhatsAppPreVencimento,
  onTogglePushPreVencimento,
  onSave,
}) => {
  const normalizedDays = useMemo(() => {
    const parsed = parseInt(String(diasAntecipado || "3"), 10);
    if (!Number.isFinite(parsed)) return 3;
    return Math.min(60, Math.max(1, parsed));
  }, [diasAntecipado]);

  const previewData = useMemo(() => {
    const todayISO = getBrazilTodayISO();
    const todayDate = parseLocalDateShared(todayISO);
    todayDate.setHours(0, 0, 0, 0);

    const matches = evaluateAutoScheduleNotifications(
      clients,
      {
        diasLembreteAntecipado: String(normalizedDays),
        taxaAtrasoDia,
        autoScheduleConfig: {
          enabled: true,
          horarioExecucao: "09:00",
          modoEnvio: "fila_whatsapp_business",
          webhookUrl: "",
          webhookToken: "",
          enviarPreVencimento: true,
          preVencimentoModo,
          enviarVenceHoje: false,
          enviarVencido: false,
          frequenciaVencidoDias: "3",
          enviarCongelado: false,
          frequenciaCongeladoDias: "7",
          incluirEmprestimos: true,
          incluirLembretesAbater: true,
        },
      },
      todayISO,
    );

    const enriched = matches
      .map((item) => ({
        ...item,
        diffDays: item.dias,
        vencimentoBR: formatISOToBR(item.dataVencimento),
        valorBRL: (Number(item.valor) || 0).toLocaleString("pt-BR", {
          style: "currency",
          currency: "BRL",
        }),
      }))
      .sort((a, b) => a.diffDays - b.diffDays);

    const minTargetBR = addDaysBR(
      todayISO,
      preVencimentoModo === "dia_exato" ? normalizedDays : 1,
    );
    const maxTargetBR = addDaysBR(todayISO, normalizedDays);

    return {
      total: enriched.length,
      sample: enriched.slice(0, 4),
      minTargetBR,
      maxTargetBR,
    };
  }, [clients, normalizedDays, preVencimentoModo, taxaAtrasoDia]);

  return (
    <div
      data-testid="reminder-lead-time-panel"
      className="mt-6 pt-6 border-t border-slate-200"
    >
      <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-4">
        {/* Cabeçalho */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-bold text-slate-800 flex items-center gap-2">
                <CalendarClock size={18} className="text-amber-600" />
                Antecedência para Notificações Automáticas de Lembrete
              </h3>
              <span
                data-testid="reminder-lead-time-badge"
                className="px-2.5 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-300 text-xs font-bold tabular-nums"
              >
                {normalizedDays} {normalizedDays === 1 ? "dia antes" : "dias antes"}
              </span>
              {hasUnsavedChanges && (
                <span className="px-2 py-0.5 rounded-md bg-yellow-100 text-yellow-800 border border-yellow-300 text-[11px] font-semibold">
                  Alterações não salvas
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Defina com quantos dias de antecedência em relação ao vencimento o
              sistema deve disparar automaticamente os avisos de pré-vencimento
              (notificações Push e lembretes via WhatsApp).
            </p>
          </div>

          <button
            type="button"
            data-testid="save-reminder-lead-time-btn"
            disabled={isSaving}
            onClick={onSave}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors shrink-0"
          >
            <Save size={14} />
            {isSaving ? "Salvando..." : "Salvar Antecedência"}
          </button>
        </div>

        {/* Corpo em 2 colunas */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Configuração de dias, modo e canais */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-4 space-y-4">
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="reminder-lead-time-input"
                  className="text-xs font-bold text-slate-800"
                >
                  Tempo de antecedência (1 a 60 dias)
                </label>
                <span className="text-[11px] text-slate-500 tabular-nums">
                  {preVencimentoModo === "dia_exato"
                    ? `Disparo somente em ${previewData.maxTargetBR}`
                    : normalizedDays === 1
                      ? `Vencimentos de amanhã (${previewData.maxTargetBR})`
                      : `De ${previewData.minTargetBR} até ${previewData.maxTargetBR}`}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="inline-flex items-center border border-slate-300 rounded-lg bg-slate-50 overflow-hidden">
                  <button
                    type="button"
                    aria-label="Diminuir dias de antecedência"
                    data-testid="reminder-lead-time-dec"
                    onClick={() =>
                      onChangeDias(String(Math.max(1, normalizedDays - 1)))
                    }
                    disabled={normalizedDays <= 1}
                    className="p-2 text-slate-700 hover:bg-slate-200 disabled:opacity-40 transition-colors"
                  >
                    <Minus size={14} />
                  </button>
                  <input
                    id="reminder-lead-time-input"
                    data-testid="reminder-lead-time-input"
                    type="number"
                    min={1}
                    max={60}
                    step={1}
                    value={diasAntecipado}
                    onChange={(e) => onChangeDias(e.target.value)}
                    onBlur={onBlurDias}
                    className="w-16 py-1.5 text-center text-sm font-bold text-slate-900 bg-white border-x border-slate-300 outline-none tabular-nums"
                  />
                  <button
                    type="button"
                    aria-label="Aumentar dias de antecedência"
                    data-testid="reminder-lead-time-inc"
                    onClick={() =>
                      onChangeDias(String(Math.min(60, normalizedDays + 1)))
                    }
                    disabled={normalizedDays >= 60}
                    className="p-2 text-slate-700 hover:bg-slate-200 disabled:opacity-40 transition-colors"
                  >
                    <Plus size={14} />
                  </button>
                </div>

                <span className="text-xs font-semibold text-slate-600">
                  {normalizedDays === 1
                    ? "dia antes do vencimento"
                    : "dias antes do vencimento"}
                </span>

                <input
                  aria-label="Controle deslizante de dias de antecedência"
                  data-testid="reminder-lead-time-slider"
                  type="range"
                  min={1}
                  max={60}
                  step={1}
                  value={normalizedDays}
                  onChange={(e) => onChangeDias(e.target.value)}
                  className="flex-1 min-w-[140px] accent-amber-600 cursor-pointer"
                />
              </div>

              {/* Atalhos rápidos */}
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[11px] font-semibold text-slate-500 mr-1">
                  Atalhos:
                </span>
                {LEAD_TIME_PRESETS.map((preset) => {
                  const active = normalizedDays === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      data-testid={`reminder-lead-time-preset-${preset}`}
                      onClick={() => onChangeDias(String(preset))}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors tabular-nums ${
                        active
                          ? "bg-amber-500 text-slate-950 border-amber-600 shadow-2xs"
                          : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
                      }`}
                    >
                      {preset} {preset === 1 ? "dia" : "dias"}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Regra de Disparo */}
            <div className="pt-3 border-t border-slate-100 space-y-2">
              <span className="block text-xs font-bold text-slate-800">
                Regra de disparo automático (WhatsApp agendado)
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  data-testid="reminder-lead-time-mode-janela"
                  onClick={() => onChangeModo("janela")}
                  className={`text-left p-2.5 rounded-lg border transition-colors ${
                    preVencimentoModo === "janela"
                      ? "bg-amber-50 border-amber-400 text-amber-950"
                      : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  <div className="text-xs font-bold">
                    Janela de {normalizedDays}{" "}
                    {normalizedDays === 1 ? "dia" : "dias"}
                  </div>
                  <p className="text-[11px] opacity-80 mt-0.5">
                    Inclui qualquer parcela entre 1 e {normalizedDays}{" "}
                    {normalizedDays === 1 ? "dia" : "dias"} antes do vencimento.
                  </p>
                </button>

                <button
                  type="button"
                  data-testid="reminder-lead-time-mode-dia-exato"
                  onClick={() => onChangeModo("dia_exato")}
                  className={`text-left p-2.5 rounded-lg border transition-colors ${
                    preVencimentoModo === "dia_exato"
                      ? "bg-amber-50 border-amber-400 text-amber-950"
                      : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  <div className="text-xs font-bold">
                    Apenas no dia exato ({normalizedDays}d)
                  </div>
                  <p className="text-[11px] opacity-80 mt-0.5">
                    Notifica somente quando faltarem exatamente{" "}
                    {normalizedDays} {normalizedDays === 1 ? "dia" : "dias"}.
                  </p>
                </button>
              </div>
            </div>

            {/* Canais vinculados */}
            <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="flex items-start gap-2 p-2.5 rounded-lg border border-slate-200 bg-slate-50/70 cursor-pointer select-none">
                <input
                  type="checkbox"
                  data-testid="lead-time-toggle-push"
                  checked={pushPreVencimentoEnabled}
                  onChange={(e) => onTogglePushPreVencimento(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                />
                <div className="text-xs">
                  <div className="font-bold text-slate-800 flex items-center gap-1.5">
                    <BellRing size={13} className="text-amber-600" />
                    Push Automático (Pré-Vencimento)
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Receber notificação no navegador para parcelas nessa janela.
                  </p>
                </div>
              </label>

              <label className="flex items-start gap-2 p-2.5 rounded-lg border border-slate-200 bg-slate-50/70 cursor-pointer select-none">
                <input
                  type="checkbox"
                  data-testid="lead-time-toggle-whatsapp"
                  checked={whatsappPreVencimentoEnabled}
                  onChange={(e) =>
                    onToggleWhatsAppPreVencimento(e.target.checked)
                  }
                  className="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                <div className="text-xs">
                  <div className="font-bold text-slate-800 flex items-center gap-1.5">
                    <MessageSquare size={13} className="text-emerald-600" />
                    WhatsApp Automático (Pré-Vencimento)
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Incluir na fila diária / webhook de disparo automático.
                  </p>
                </div>
              </label>
            </div>
          </div>

          {/* Coluna Direita: Simulação em Tempo Real das Parcelas Elegíveis */}
          <div
            data-testid="reminder-lead-time-preview"
            className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <div>
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  Prévia de Cobranças Elegíveis Hoje
                </h4>
                <p className="text-[11px] text-slate-500">
                  Considerando {normalizedDays}{" "}
                  {normalizedDays === 1 ? "dia" : "dias"} de antecedência
                </p>
              </div>
              <span
                data-testid="reminder-lead-time-preview-count"
                className="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-xs font-bold tabular-nums"
              >
                {previewData.total}
              </span>
            </div>

            {previewData.total === 0 ? (
              <div className="py-5 px-3 text-center rounded-lg bg-slate-50 border border-dashed border-slate-200">
                <CheckCircle2
                  size={20}
                  className="text-emerald-600 mx-auto mb-1.5"
                />
                <p className="text-xs font-semibold text-slate-700">
                  Nenhuma parcela pendente nessa janela hoje
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Aumente os dias de antecedência para ampliar a abrangência dos
                  lembretes.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {previewData.sample.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-slate-800 truncate">
                        {item.clientName}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {item.prazo === "abater"
                          ? "Lembrete (Abater)"
                          : `Parcela ${item.parcelaNumero}`}{" "}
                        · Venc.: {item.vencimentoBR}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="inline-block px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-bold text-[10px] tabular-nums">
                        {item.diffDays === 1
                          ? "Em 1 dia"
                          : `Em ${item.diffDays} dias`}
                      </span>
                      <p className="text-[11px] font-semibold text-slate-700 mt-0.5 tabular-nums">
                        {item.valorBRL}
                      </p>
                    </div>
                  </div>
                ))}
                {previewData.total > previewData.sample.length && (
                  <p className="text-[11px] text-slate-500 text-center pt-1 tabular-nums">
                    + {previewData.total - previewData.sample.length} outra(s)
                    cobrança(s) dentro da janela de {normalizedDays}{" "}
                    {normalizedDays === 1 ? "dia" : "dias"}.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
