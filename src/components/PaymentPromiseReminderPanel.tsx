import React, { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Calculator,
  CalendarCheck,
  CalendarPlus,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Percent,
  Phone,
  QrCode,
  RotateCcw,
  Save,
  Send,
  Tag,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import type { PixQrModalTarget } from "./PixQrModal";
import {
  addDaysISO,
  formatISOToBR,
  parseMonetaryNumber,
} from "../utils/installmentMath";
import {
  formatCurrencyShared,
  getBrazilTodayISO,
} from "../utils/whatsappReminders";
import {
  calculatePromiseAmountDetails,
  DEFAULT_PROMISE_REMINDER_TEMPLATE,
  extractOverdueParcelasForPromise,
  PaymentPromiseReminder,
  renderPromiseReminderMessage,
} from "../utils/paymentPromiseReminders";

interface PaymentPromiseReminderPanelProps {
  clients: any[];
  templateText: string;
  reminders: PaymentPromiseReminder[];
  taxaJuros?: string;
  hasUnsavedTemplateChanges?: boolean;
  isSaving: boolean;
  onChangeTemplate: (text: string) => void;
  onSaveTemplate: () => void;
  onSaveRemindersList: (
    nextList: PaymentPromiseReminder[],
    successMessage?: string,
  ) => Promise<boolean> | void;
  onSendWhatsApp: (
    phone: string,
    message: string,
    clientName: string,
  ) => boolean;
  onOpenPixQr?: (target: PixQrModalTarget) => void;
  isGoogleCalendarConnected?: boolean;
  onConnectGoogleCalendar?: () => Promise<boolean>;
  onCreateCalendarCommitment?: (commitment: {
    title: string;
    dateISO: string;
    timeHHMM?: string;
    description?: string;
  }) => Promise<{ id: string; htmlLink?: string } | null>;
  onDeletePromiseReminder?: (item: PaymentPromiseReminder) => Promise<void> | void;
}

const PROMISE_RENEWAL_TAGS = [
  "{calculo_renovacao}",
  "{juros_renovacao}",
  "{valor_com_juros}",
  "{valor_emprestado}",
  "{taxa_juros}",
];

const PROMISE_TAGS = [
  "{cliente}",
  "{referencia}",
  "{data_vencimento}",
  "{data_pagamento}",
  "{dias}",
  "{taxa_dia}",
  "{valor_original}",
  "{juros_diario}",
  "{juros_atraso}",
  "{valor}",
  ...PROMISE_RENEWAL_TAGS,
];

export const PaymentPromiseReminderPanel: React.FC<
  PaymentPromiseReminderPanelProps
> = ({
  clients,
  templateText,
  reminders,
  taxaJuros,
  hasUnsavedTemplateChanges = false,
  isSaving,
  onChangeTemplate,
  onSaveTemplate,
  onSaveRemindersList,
  onSendWhatsApp,
  onOpenPixQr,
  isGoogleCalendarConnected = false,
  onConnectGoogleCalendar,
  onCreateCalendarCommitment,
  onDeletePromiseReminder,
}) => {
  const todayISO = getBrazilTodayISO();
  const overdueCandidates = useMemo(
    () => extractOverdueParcelasForPromise(clients, todayISO),
    [clients, todayISO],
  );

  const [selectedCandidateKey, setSelectedCandidateKey] =
    useState<string>("manual");
  const [clientName, setClientName] = useState<string>("");
  const [phone, setPhone] = useState<string>("");
  const [referencia, setReferencia] = useState<string>("Parcela em atraso");
  const [dueDateISO, setDueDateISO] = useState<string>(() =>
    addDaysISO(todayISO, -5),
  );
  const [promisedDateISO, setPromisedDateISO] = useState<string>(todayISO);
  const [baseValueInput, setBaseValueInput] = useState<string>("350");
  const [dailyRateInput, setDailyRateInput] = useState<string>("8");
  const [observacao, setObservacao] = useState<string>("");
  const [showTemplateEditor, setShowTemplateEditor] = useState<boolean>(false);
  const [syncToGoogleCalendar, setSyncToGoogleCalendar] = useState<boolean>(
    isGoogleCalendarConnected,
  );
  const [isConnectingCalendar, setIsConnectingCalendar] = useState<boolean>(false);
  const [syncingPromiseId, setSyncingPromiseId] = useState<string | null>(null);
  const templateTextareaRef = useRef<HTMLTextAreaElement>(null);

  const selectedCandidate = useMemo(
    () => overdueCandidates.find((c) => c.key === selectedCandidateKey) || null,
    [overdueCandidates, selectedCandidateKey],
  );

  const handleSelectCandidate = (key: string) => {
    setSelectedCandidateKey(key);
    if (key === "manual") return;
    const found = overdueCandidates.find((c) => c.key === key);
    if (!found) return;
    setClientName(found.clientName);
    setPhone(found.phone);
    setReferencia(found.referencia);
    setDueDateISO(found.dueDateISO);
    setPromisedDateISO((prev) =>
      prev && prev >= found.dueDateISO ? prev : todayISO,
    );
    setBaseValueInput(String(found.valorOriginal));
    setDailyRateInput("8");
  };

  const parsedRate = useMemo(() => {
    const num = parseFloat(String(dailyRateInput || "8").replace(",", "."));
    return Number.isFinite(num) && num >= 0 ? num : 8;
  }, [dailyRateInput]);

  const calc = useMemo(
    () =>
      calculatePromiseAmountDetails({
        valorOriginal: parseMonetaryNumber(baseValueInput),
        dueDateISO,
        promisedDateISO,
        dailyRatePercent: parsedRate,
        parcelaRaw: selectedCandidate?.parcelaRaw,
        simRaw: selectedCandidate?.simRaw,
      }),
    [
      baseValueInput,
      dueDateISO,
      promisedDateISO,
      parsedRate,
      selectedCandidate,
    ],
  );

  const renderedPreview = useMemo(
    () =>
      renderPromiseReminderMessage(templateText, {
        cliente: clientName || "Cliente",
        referencia: referencia || "sua parcela",
        calc,
        simRaw: selectedCandidate?.simRaw,
        taxaJuros,
      }),
    [templateText, clientName, referencia, calc, selectedCandidate, taxaJuros],
  );

  const pendingTodayCount = useMemo(
    () =>
      reminders.filter(
        (r) => r.status === "pendente" && r.promisedDateISO <= todayISO,
      ).length,
    [reminders, todayISO],
  );

  const activeRemindersCount = useMemo(
    () =>
      reminders.filter(
        (r) => r.status === "pendente" || r.status === "enviado",
      ).length,
    [reminders],
  );

  const sortedReminders = useMemo(() => {
    const statusWeight: Record<PaymentPromiseReminder["status"], number> = {
      pendente: 0,
      enviado: 1,
      pago: 2,
      cancelado: 3,
    };
    return [...reminders].sort((a, b) => {
      const wDiff = statusWeight[a.status] - statusWeight[b.status];
      if (wDiff !== 0) return wDiff;
      return a.promisedDateISO.localeCompare(b.promisedDateISO);
    });
  }, [reminders]);

  const insertTagAtCursor = (tag: string) => {
    const el = templateTextareaRef.current;
    const current = templateText || DEFAULT_PROMISE_REMINDER_TEMPLATE;
    if (!el) {
      onChangeTemplate(`${current} ${tag}`.trim());
      return;
    }
    const start = el.selectionStart ?? current.length;
    const end = el.selectionEnd ?? current.length;
    const next = current.slice(0, start) + tag + current.slice(end);
    onChangeTemplate(next);
    setTimeout(() => {
      el.focus();
      el.setSelectionRange(start + tag.length, start + tag.length);
    }, 0);
  };

  const buildPromiseCalendarPayload = (item: {
    clientName: string;
    referencia: string;
    dueDateISO: string;
    promisedDateISO: string;
    valorFinalPromessa: number;
    phone?: string;
    observacao?: string;
  }) => ({
    title: `Promessa Pagamento: ${item.clientName} (${formatCurrencyShared(item.valorFinalPromessa)})`,
    dateISO: item.promisedDateISO,
    description: [
      `Cliente: ${item.clientName}`,
      `Referência: ${item.referencia}`,
      `Vencimento original: ${formatISOToBR(item.dueDateISO)}`,
      `Prometido para: ${formatISOToBR(item.promisedDateISO)}`,
      `Valor atualizado: ${formatCurrencyShared(item.valorFinalPromessa)}`,
      item.phone ? `WhatsApp: ${item.phone}` : "",
      item.observacao ? `Observação: ${item.observacao}` : "",
    ]
      .filter(Boolean)
      .join("\n"),
  });

  const handleToggleSyncCheckbox = async (checked: boolean) => {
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

  const handleRegisterPromise = async () => {
    if (!dueDateISO || !promisedDateISO) {
      toast.error(
        "Informe a data de vencimento e a data prometida para o pagamento.",
      );
      return;
    }
    if (calc.valorOriginal <= 0) {
      toast.error("Informe um valor de parcela maior que zero.");
      return;
    }

    let googleCalendarEventId: string | undefined;
    let googleCalendarHtmlLink: string | undefined;

    if (syncToGoogleCalendar && onCreateCalendarCommitment) {
      const created = await onCreateCalendarCommitment(
        buildPromiseCalendarPayload({
          clientName: clientName.trim() || "Cliente",
          referencia: referencia.trim() || "Parcela em atraso",
          dueDateISO: calc.dueDateISO,
          promisedDateISO: calc.promisedDateISO,
          valorFinalPromessa: calc.valorTotalAtualizado,
          phone: phone.trim(),
          observacao: observacao.trim(),
        }),
      );
      if (created?.id) {
        googleCalendarEventId = created.id;
        googleCalendarHtmlLink = created.htmlLink;
      }
    }

    const newItem: PaymentPromiseReminder = {
      id: `promise-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      clientId: selectedCandidate?.clientId,
      clientName: clientName.trim() || "Cliente",
      phone: phone.trim(),
      simIndex: selectedCandidate?.simIndex,
      parcelaIndex: selectedCandidate?.parcelaIndex,
      parcelaNumero: selectedCandidate?.parcelaNumero,
      referencia: referencia.trim() || "Parcela em atraso",
      dueDateISO: calc.dueDateISO,
      promisedDateISO: calc.promisedDateISO,
      dailyRatePercent: calc.dailyRatePercent,
      valorOriginal: calc.valorOriginal,
      abatimentosTotal: calc.abatimentosTotal,
      diasAtraso: calc.diasJurosCobrados,
      jurosTotal: calc.jurosTotal,
      valorFinalPromessa: calc.valorTotalAtualizado,
      observacao: observacao.trim(),
      message: renderedPreview,
      status: "pendente",
      createdAt: new Date().toISOString(),
      ...(googleCalendarEventId ? { googleCalendarEventId } : {}),
      ...(googleCalendarHtmlLink ? { googleCalendarHtmlLink } : {}),
    };

    const nextList = [newItem, ...reminders];
    await onSaveRemindersList(
      nextList,
      googleCalendarEventId
        ? `Promessa salva e adicionada ao Google Agenda para ${formatISOToBR(newItem.promisedDateISO)}!`
        : `Lembrete de promessa salvo para ${formatISOToBR(newItem.promisedDateISO)} (${formatCurrencyShared(newItem.valorFinalPromessa)})!`,
    );
    setObservacao("");
  };

  const handleCopyPreview = async () => {
    try {
      await navigator.clipboard.writeText(renderedPreview);
      toast.success("Mensagem do lembrete copiada!");
    } catch {
      toast.error("Não foi possível copiar automaticamente.");
    }
  };

  const handleLoadReminderIntoCalculator = (item: PaymentPromiseReminder) => {
    const matchedKey =
      item.clientId &&
      item.simIndex !== undefined &&
      item.parcelaIndex !== undefined
        ? `${item.clientId}::${item.simIndex}::${item.parcelaIndex}`
        : "manual";
    const existsCandidate = overdueCandidates.some((c) => c.key === matchedKey);
    setSelectedCandidateKey(existsCandidate ? matchedKey : "manual");
    setClientName(item.clientName);
    setPhone(item.phone || "");
    setReferencia(item.referencia);
    setDueDateISO(item.dueDateISO);
    setPromisedDateISO(item.promisedDateISO);
    setBaseValueInput(String(item.valorOriginal));
    setDailyRateInput(String(item.dailyRatePercent ?? 8));
    setObservacao(item.observacao || "");
    toast.info("Dados da promessa carregados para recálculo.");
  };

  const handleTogglePaidReminder = async (item: PaymentPromiseReminder) => {
    const isNowPaid = item.status !== "pago";
    const nextList: PaymentPromiseReminder[] = reminders.map((r) =>
      r.id === item.id
        ? {
            ...r,
            status: isNowPaid ? "pago" : "pendente",
            paidAt: isNowPaid ? new Date().toISOString() : undefined,
            updatedAt: new Date().toISOString(),
          }
        : r,
    );
    await onSaveRemindersList(
      nextList,
      isNowPaid
        ? `Promessa de ${item.clientName} marcada como paga!`
        : `Promessa de ${item.clientName} reaberta como pendente.`,
    );
  };

  const handleSyncExistingPromiseToCalendar = async (
    item: PaymentPromiseReminder,
  ) => {
    if (!onCreateCalendarCommitment) return;
    setSyncingPromiseId(item.id);
    try {
      const created = await onCreateCalendarCommitment(
        buildPromiseCalendarPayload(item),
      );
      if (!created?.id) return;
      const nextList: PaymentPromiseReminder[] = reminders.map((r) =>
        r.id === item.id
          ? {
              ...r,
              googleCalendarEventId: created.id,
              googleCalendarHtmlLink: created.htmlLink,
              updatedAt: new Date().toISOString(),
            }
          : r,
      );
      await onSaveRemindersList(
        nextList,
        `Promessa de ${item.clientName} adicionada ao Google Agenda!`,
      );
    } finally {
      setSyncingPromiseId(null);
    }
  };

  const handleDeleteReminder = async (item: PaymentPromiseReminder) => {
    if (onDeletePromiseReminder) {
      await onDeletePromiseReminder(item);
      return;
    }
    const nextList = reminders.filter((r) => r.id !== item.id);
    await onSaveRemindersList(nextList, "Lembrete de promessa removido.");
  };

  return (
    <div
      id="section-payment-promise-reminder"
      data-testid="payment-promise-panel"
      className="mt-6 pt-6 border-t border-slate-200"
    >
      <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-5">
        {/* Cabeçalho */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-bold text-slate-800 flex items-center gap-2">
                <CalendarCheck size={18} className="text-rose-600" />
                Lembrete de Promessa de Pagamento (Parcela Atrasada — 8% ao dia)
              </h3>
              <span
                data-testid="promise-active-count-badge"
                className="px-2.5 py-0.5 rounded-md bg-rose-100 text-rose-900 border border-rose-300 text-xs font-bold tabular-nums"
              >
                {activeRemindersCount}{" "}
                {activeRemindersCount === 1
                  ? "promessa ativa"
                  : "promessas ativas"}
              </span>
              {pendingTodayCount > 0 && (
                <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-bold tabular-nums">
                  {pendingTodayCount} vence(m) hoje ou em atraso
                </span>
              )}
              {hasUnsavedTemplateChanges && (
                <span className="px-2 py-0.5 rounded-md bg-yellow-100 text-yellow-800 border border-yellow-300 text-[11px] font-semibold">
                  Modelo não salvo
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Informe a data em que o cliente prometeu pagar uma parcela atrasada para calcular automaticamente os juros de{" "}
              <strong className="text-slate-700">8% ao dia</strong> entre o vencimento da parcela e a data combinada, gerando o lembrete pronto para envio e acompanhamento.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowTemplateEditor((v) => !v)}
              className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors"
            >
              {showTemplateEditor ? "Ocultar Modelo" : "Editar Modelo de Texto"}
            </button>
            <button
              type="button"
              data-testid="save-promise-template-btn"
              disabled={isSaving}
              onClick={onSaveTemplate}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors"
            >
              <Save size={14} />
              {isSaving ? "Salvando..." : "Salvar Modelo"}
            </button>
          </div>
        </div>

        {/* Grade Principal: Calculadora (esquerda) + Mensagem/Ações (direita) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Coluna Esquerda */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-4 space-y-4">
            {/* Seletor de Cliente / Parcela Atrasada */}
            <div className="space-y-1.5">
              <label
                htmlFor="promise-client-parcela-select"
                className="block text-xs font-bold text-slate-800"
              >
                Selecionar cliente com parcela em atraso ({overdueCandidates.length} disponível(is))
              </label>
              <select
                id="promise-client-parcela-select"
                data-testid="promise-client-parcela-select"
                value={selectedCandidateKey}
                onChange={(e) => handleSelectCandidate(e.target.value)}
                className="w-full px-3 py-2 text-xs font-medium text-slate-800 bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-rose-500 outline-none"
              >
                <option value="manual">
                  Preenchimento manual (informar datas e valor livremente)
                </option>
                {overdueCandidates.map((cand) => (
                  <option key={cand.key} value={cand.key}>
                    {cand.clientName} — {cand.referencia} (Venc.:{" "}
                    {formatISOToBR(cand.dueDateISO)} ·{" "}
                    {formatCurrencyShared(cand.valorOriginal)} ·{" "}
                    {cand.diasAtrasoHoje}d atraso)
                  </option>
                ))}
              </select>
            </div>

            {/* Dados do Cliente e Referência */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="promise-client-name"
                  className="block text-[11px] font-semibold text-slate-600 mb-1"
                >
                  Nome do Cliente
                </label>
                <input
                  id="promise-client-name"
                  data-testid="promise-client-name"
                  type="text"
                  placeholder="Ex: Maria Silva"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-rose-500 outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="promise-client-phone"
                  className="block text-[11px] font-semibold text-slate-600 mb-1"
                >
                  WhatsApp (opcional)
                </label>
                <input
                  id="promise-client-phone"
                  data-testid="promise-client-phone"
                  type="text"
                  placeholder="(31) 99999-9999"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-rose-500 outline-none tabular-nums"
                />
              </div>

              <div>
                <label
                  htmlFor="promise-referencia"
                  className="block text-[11px] font-semibold text-slate-600 mb-1"
                >
                  Referência
                </label>
                <input
                  id="promise-referencia"
                  data-testid="promise-referencia"
                  type="text"
                  placeholder="Ex: Parcela 2"
                  value={referencia}
                  onChange={(e) => setReferencia(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-rose-500 outline-none"
                />
              </div>
            </div>

            {/* Datas e Valores */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label
                  htmlFor="promise-due-date"
                  className="block text-[11px] font-semibold text-slate-600 mb-1"
                >
                  Vencimento da Parcela
                </label>
                <input
                  id="promise-due-date"
                  data-testid="promise-due-date"
                  type="date"
                  value={dueDateISO}
                  onChange={(e) => setDueDateISO(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-rose-500 outline-none tabular-nums"
                />
              </div>

              <div>
                <label
                  htmlFor="promise-payment-date"
                  className="block text-[11px] font-semibold text-rose-700 mb-1"
                >
                  Data Prometida Pagamento
                </label>
                <input
                  id="promise-payment-date"
                  data-testid="promise-payment-date"
                  type="date"
                  value={promisedDateISO}
                  onChange={(e) => setPromisedDateISO(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs font-bold text-slate-900 bg-rose-50/70 border border-rose-300 rounded-lg focus:ring-2 focus:ring-rose-500 outline-none tabular-nums"
                />
              </div>

              <div>
                <label
                  htmlFor="promise-base-value"
                  className="block text-[11px] font-semibold text-slate-600 mb-1"
                >
                  Valor Original (R$)
                </label>
                <input
                  id="promise-base-value"
                  data-testid="promise-base-value"
                  type="number"
                  min={0}
                  step="0.01"
                  value={baseValueInput}
                  onChange={(e) => setBaseValueInput(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-rose-500 outline-none tabular-nums"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="promise-daily-rate"
                    className="block text-[11px] font-semibold text-slate-600"
                  >
                    Juros/Dia (%)
                  </label>
                  {parsedRate !== 8 && (
                    <button
                      type="button"
                      onClick={() => setDailyRateInput("8")}
                      className="text-[10px] font-bold text-rose-700 hover:underline"
                    >
                      Usar 8%
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="promise-daily-rate"
                    data-testid="promise-daily-rate"
                    type="number"
                    min={0}
                    max={100}
                    step="0.1"
                    value={dailyRateInput}
                    onChange={(e) => setDailyRateInput(e.target.value)}
                    className="w-full pl-2.5 pr-7 py-1.5 text-xs font-bold text-slate-900 bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-rose-500 outline-none tabular-nums"
                  />
                  <Percent
                    size={12}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                </div>
              </div>
            </div>

            {/* Atalhos rápidos para a data prometida */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-slate-500 mr-1">
                Prometeu pagar em:
              </span>
              {[
                { label: "Hoje", offset: 0 },
                { label: "Amanhã (+1d)", offset: 1 },
                { label: "+2 dias", offset: 2 },
                { label: "+3 dias", offset: 3 },
                { label: "+5 dias", offset: 5 },
                { label: "+7 dias", offset: 7 },
              ].map((shortcut) => {
                const target = addDaysISO(todayISO, shortcut.offset);
                const active = promisedDateISO === target;
                return (
                  <button
                    key={shortcut.label}
                    type="button"
                    data-testid={`promise-date-shortcut-${shortcut.offset}`}
                    onClick={() => setPromisedDateISO(target)}
                    className={`px-2 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
                      active
                        ? "bg-rose-600 text-white border-rose-700"
                        : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
                    }`}
                  >
                    {shortcut.label}
                  </button>
                );
              })}
            </div>

            {/* Observação */}
            <div>
              <label
                htmlFor="promise-note"
                className="block text-[11px] font-semibold text-slate-600 mb-1"
              >
                Observação do acordo (opcional)
              </label>
              <input
                id="promise-note"
                data-testid="promise-note"
                type="text"
                placeholder="Ex: Cliente confirmou que recebe e transfere via Pix às 14h"
                value={observacao}
                onChange={(e) => setObservacao(e.target.value)}
                className="w-full px-3 py-1.5 text-xs text-slate-800 bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-rose-500 outline-none"
              />
            </div>

            {/* Resumo do Cálculo de 8% ao dia */}
            <div
              data-testid="promise-calculation-summary"
              className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200">
                <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <Calculator size={14} className="text-rose-600" />
                  Cálculo dos Juros Diários ({calc.dailyRatePercent}% ao dia)
                </span>
                <span className="text-[11px] font-bold text-slate-600 tabular-nums">
                  {formatISOToBR(calc.dueDateISO)} →{" "}
                  {formatISOToBR(calc.promisedDateISO)}
                </span>
              </div>

              {calc.isPromisedBeforeDue && (
                <div className="p-2 rounded-lg bg-amber-50 border border-amber-200 flex items-center gap-2 text-[11px] text-amber-900">
                  <AlertTriangle
                    size={14}
                    className="text-amber-600 shrink-0"
                  />
                  <span>
                    A data informada para pagamento é anterior ao vencimento — nenhum juro diário é cobrado.
                  </span>
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs tabular-nums">
                <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                  <div className="text-[10px] font-semibold text-slate-500 uppercase">
                    Dias de Atraso
                  </div>
                  <div
                    data-testid="promise-calc-days"
                    className="text-sm font-bold text-slate-900 mt-0.5"
                  >
                    {calc.diasJurosCobrados}{" "}
                    {calc.diasJurosCobrados === 1 ? "dia" : "dias"}
                  </div>
                </div>

                <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                  <div className="text-[10px] font-semibold text-slate-500 uppercase">
                    Juros por Dia ({calc.dailyRatePercent}%)
                  </div>
                  <div
                    data-testid="promise-calc-daily-interest"
                    className="text-sm font-bold text-slate-900 mt-0.5"
                  >
                    {formatCurrencyShared(calc.jurosPorDia)}
                  </div>
                </div>

                <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                  <div className="text-[10px] font-semibold text-slate-500 uppercase">
                    Total de Juros
                  </div>
                  <div
                    data-testid="promise-calc-total-interest"
                    className="text-sm font-bold text-rose-700 mt-0.5"
                  >
                    + {formatCurrencyShared(calc.jurosTotal)}
                  </div>
                </div>

                <div className="bg-rose-50 p-2.5 rounded-lg border border-rose-200">
                  <div className="text-[10px] font-bold text-rose-800 uppercase">
                    Total p/ {formatISOToBR(calc.promisedDateISO)}
                  </div>
                  <div
                    data-testid="promise-calc-final-total"
                    className="text-sm font-extrabold text-rose-900 mt-0.5"
                  >
                    {formatCurrencyShared(calc.valorTotalAtualizado)}
                  </div>
                </div>
              </div>

              {calc.abatimentosTotal > 0 && (
                <p className="text-[11px] text-slate-600 tabular-nums">
                  Valor original:{" "}
                  <strong>{formatCurrencyShared(calc.valorOriginal)}</strong> ·
                  Abatimentos já registrados na parcela:{" "}
                  <strong className="text-emerald-700">
                    - {formatCurrencyShared(calc.abatimentosTotal)}
                  </strong>
                </p>
              )}
            </div>
          </div>

          {/* Coluna Direita: Texto do Lembrete, Edição de Modelo & Disparo */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-4 space-y-3.5">
            {showTemplateEditor && (
              <div className="space-y-2 pb-3 border-b border-slate-200">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="promise-template-textarea"
                    className="text-xs font-bold text-slate-800"
                  >
                    Modelo da Mensagem de Promessa
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeTemplate(DEFAULT_PROMISE_REMINDER_TEMPLATE)
                    }
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900"
                  >
                    <RotateCcw size={11} />
                    Restaurar Padrão
                  </button>
                </div>

                <textarea
                  ref={templateTextareaRef}
                  id="promise-template-textarea"
                  data-testid="promise-template-textarea"
                  rows={5}
                  value={templateText}
                  onChange={(e) => onChangeTemplate(e.target.value)}
                  className="w-full p-2.5 text-xs text-slate-800 bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-rose-500 outline-none leading-relaxed"
                />

                <div className="flex flex-wrap gap-1">
                  {PROMISE_TAGS.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => insertTagAtCursor(tag)}
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-mono font-semibold border rounded transition-colors ${
                        PROMISE_RENEWAL_TAGS.includes(tag)
                          ? "bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300"
                          : "bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200"
                      }`}
                    >
                      <Tag size={9} />
                      {tag}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  Prévia do Lembrete Calculado
                </h4>
                <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                  Base: {calc.dailyRatePercent}%/dia
                </span>
              </div>

              <div
                data-testid="promise-message-preview"
                className="p-3 rounded-lg bg-emerald-50/60 border border-emerald-200 text-xs text-slate-800 whitespace-pre-wrap leading-relaxed min-h-[130px]"
              >
                {renderedPreview}
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-1">
              {onCreateCalendarCommitment && (
                <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-sky-200 bg-sky-50/70 text-xs text-slate-800 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    data-testid="promise-google-calendar-checkbox"
                    checked={syncToGoogleCalendar}
                    disabled={isSaving || isConnectingCalendar}
                    onChange={(e) => handleToggleSyncCheckbox(e.target.checked)}
                    className="w-3.5 h-3.5 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                  />
                  <CalendarPlus size={14} className="text-sky-600 shrink-0" />
                  <span className="font-semibold">
                    {isConnectingCalendar
                      ? "Conectando ao Google Agenda..."
                      : "Adicionar compromisso no Google Agenda"}
                  </span>
                </label>
              )}

              <button
                type="button"
                data-testid="add-promise-reminder-btn"
                disabled={isSaving || isConnectingCalendar}
                onClick={handleRegisterPromise}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-60 rounded-lg transition-colors shadow-2xs"
              >
                <CalendarCheck size={15} />
                Registrar Lembrete de Promessa
              </button>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  data-testid="copy-promise-message-btn"
                  onClick={handleCopyPreview}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg transition-colors"
                >
                  <Copy size={13} />
                  Copiar Mensagem
                </button>

                {onOpenPixQr && calc.valorTotalAtualizado > 0 && (
                  <button
                    type="button"
                    data-testid="promise-preview-qr-pix-btn"
                    onClick={() =>
                      onOpenPixQr({
                        clientName: clientName.trim() || "Cliente",
                        clientPhone: phone.trim(),
                        referencia: referencia.trim() || "Promessa de Pagamento",
                        dataVencimentoLabel: formatISOToBR(
                          calc.promisedDateISO || calc.dueDateISO,
                        ),
                        diasAtraso: calc.diasJurosCobrados,
                        valor: Number(calc.valorTotalAtualizado || 0),
                        txidHint: `PRM${selectedCandidate?.parcelaNumero || 1}`,
                        tone: "promise",
                        statusLabel: `Promessa para ${formatISOToBR(calc.promisedDateISO || calc.dueDateISO)}${calc.diasJurosCobrados > 0 ? ` (${calc.diasJurosCobrados}d de juros)` : ""}`,
                      })
                    }
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-lg transition-colors"
                  >
                    <QrCode size={13} />
                    Gerar QR Pix
                  </button>
                )}

                <button
                  type="button"
                  data-testid="send-promise-whatsapp-btn"
                  onClick={() =>
                    onSendWhatsApp(
                      phone,
                      renderedPreview,
                      clientName || "Cliente",
                    )
                  }
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#25D366] hover:bg-[#128C7E] rounded-lg transition-colors col-span-2 sm:col-span-1"
                >
                  <Send size={13} />
                  Enviar WhatsApp
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Lista de Promessas Salvas */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
            <div>
              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                Lembretes de Promessa Registrados ({sortedReminders.length})
              </h4>
              <p className="text-[11px] text-slate-500">
                Acompanhe compromissos futuros e envie o lembrete com o cálculo exato no dia combinado.
              </p>
            </div>
          </div>

          {sortedReminders.length === 0 ? (
            <div className="py-6 px-3 text-center rounded-lg bg-slate-50 border border-dashed border-slate-200">
              <CheckCircle2
                size={20}
                className="text-slate-400 mx-auto mb-1.5"
              />
              <p className="text-xs font-semibold text-slate-700">
                Nenhuma promessa de pagamento registrada ainda
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Selecione uma parcela atrasada ou preencha as datas acima e clique em &ldquo;Registrar Lembrete de Promessa&rdquo;.
              </p>
            </div>
          ) : (
            <div
              data-testid="promise-reminders-list"
              className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1"
            >
              {sortedReminders.map((item) => {
                const isDueToday =
                  item.status === "pendente" && item.promisedDateISO === todayISO;
                const isOverduePromise =
                  item.status === "pendente" && item.promisedDateISO < todayISO;

                return (
                  <div
                    key={item.id}
                    data-testid={`promise-reminder-item-${item.id}`}
                    className={`p-3 rounded-xl border flex flex-col md:flex-row md:items-center justify-between gap-3 ${
                      item.status === "pago"
                        ? "bg-emerald-50/50 border-emerald-200"
                        : isOverduePromise
                          ? "bg-red-50/60 border-red-200"
                          : isDueToday
                            ? "bg-amber-50/70 border-amber-300"
                            : "bg-slate-50 border-slate-200"
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-slate-900">
                          {item.clientName}
                        </span>
                        <span className="text-[11px] font-medium text-slate-600">
                          · {item.referencia}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                            item.status === "pago"
                              ? "bg-emerald-100 text-emerald-800 border-emerald-200"
                              : item.status === "enviado"
                                ? "bg-sky-100 text-sky-800 border-sky-200"
                                : isOverduePromise
                                  ? "bg-red-100 text-red-800 border-red-200"
                                  : isDueToday
                                    ? "bg-amber-100 text-amber-900 border-amber-300"
                                    : "bg-slate-200 text-slate-700 border-slate-300"
                          }`}
                        >
                          {item.status === "pago"
                            ? "Pago"
                            : item.status === "enviado"
                              ? "Enviado"
                              : isOverduePromise
                                ? "Promessa Atrasada"
                                : isDueToday
                                  ? "Pagar Hoje"
                                  : "Agendado"}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600 tabular-nums">
                        <span>
                          Venc.: <strong>{formatISOToBR(item.dueDateISO)}</strong>
                        </span>
                        <span>
                          Promessa:{" "}
                          <strong className="text-slate-900">
                            {formatISOToBR(item.promisedDateISO)}
                          </strong>
                        </span>
                        <span>
                          {item.diasAtraso}{" "}
                          {item.diasAtraso === 1 ? "dia" : "dias"} ×{" "}
                          {item.dailyRatePercent}%/dia
                        </span>
                        <span>
                          Original: {formatCurrencyShared(item.valorOriginal)}
                        </span>
                        <span className="font-bold text-rose-800">
                          Total Atualizado:{" "}
                          {formatCurrencyShared(item.valorFinalPromessa)}
                        </span>
                      </div>

                      {item.observacao && (
                        <p className="text-[11px] text-slate-500 italic">
                          Obs.: {item.observacao}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleLoadReminderIntoCalculator(item)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors"
                        title="Carregar na calculadora para editar/recalcular"
                      >
                        <Upload size={12} />
                        Recalcular
                      </button>

                      {item.googleCalendarEventId ? (
                        item.googleCalendarHtmlLink ? (
                          <a
                            href={item.googleCalendarHtmlLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-sky-800 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg transition-colors"
                            title="Compromisso salvo no Google Agenda — clique para abrir"
                          >
                            <ExternalLink size={12} />
                            Na Agenda
                          </a>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-sky-800 bg-sky-50 border border-sky-200 rounded-lg">
                            <CalendarCheck size={12} />
                            Na Agenda
                          </span>
                        )
                      ) : (
                        item.status !== "pago" &&
                        onCreateCalendarCommitment && (
                          <button
                            type="button"
                            disabled={isSaving || syncingPromiseId === item.id}
                            onClick={() => handleSyncExistingPromiseToCalendar(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-sky-800 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg transition-colors disabled:opacity-60"
                            title="Adicionar este compromisso ao Google Agenda"
                          >
                            <CalendarPlus size={12} />
                            {syncingPromiseId === item.id
                              ? "Enviando..."
                              : "Agenda"}
                          </button>
                        )
                      )}

                      {item.status !== "pago" &&
                        onOpenPixQr &&
                        Number(item.valorFinalPromessa || 0) > 0 && (
                          <button
                            type="button"
                            data-testid={`promise-qr-pix-${item.id}`}
                            onClick={() =>
                              onOpenPixQr({
                                clientName: item.clientName || "Cliente",
                                clientPhone: item.phone || "",
                                referencia:
                                  item.referencia || "Promessa de Pagamento",
                                dataVencimentoLabel: formatISOToBR(
                                  item.promisedDateISO || item.dueDateISO,
                                ),
                                diasAtraso: Number(item.diasAtraso || 0),
                                valor: Number(item.valorFinalPromessa || 0),
                                txidHint: `PRM${item.parcelaNumero || 1}`,
                                tone: isOverduePromise
                                  ? "overdue"
                                  : isDueToday
                                    ? "today"
                                    : "promise",
                                statusLabel: isOverduePromise
                                  ? `Promessa em atraso (${formatISOToBR(item.promisedDateISO)})`
                                  : isDueToday
                                    ? `Promessa para pagar hoje (${formatISOToBR(item.promisedDateISO)})`
                                    : `Promessa agendada para ${formatISOToBR(item.promisedDateISO)}`,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-lg transition-colors"
                            title="Gerar QR Code e código Pix copia-e-cola para esta promessa"
                          >
                            <QrCode size={12} />
                            QR Pix
                          </button>
                        )}

                      {item.status !== "pago" && (
                        <button
                          type="button"
                          onClick={async () => {
                            const sent = onSendWhatsApp(
                              item.phone || "",
                              item.message,
                              item.clientName,
                            );
                            if (sent && item.status === "pendente") {
                              const nextList: PaymentPromiseReminder[] =
                                reminders.map((r) =>
                                  r.id === item.id
                                    ? {
                                        ...r,
                                        status: "enviado",
                                        sentAt: new Date().toISOString(),
                                      }
                                    : r,
                                );
                              await onSaveRemindersList(
                                nextList,
                                `Lembrete enviado para ${item.clientName}!`,
                              );
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-[#25D366] hover:bg-[#128C7E] rounded-lg transition-colors"
                          title={
                            item.phone
                              ? `Enviar para ${item.phone}`
                              : "Informar número e enviar no WhatsApp"
                          }
                        >
                          {item.phone ? <Send size={12} /> : <Phone size={12} />}
                          WhatsApp
                        </button>
                      )}

                      <button
                        type="button"
                        data-testid={`promise-mark-paid-${item.id}`}
                        onClick={() => handleTogglePaidReminder(item)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors ${
                          item.status === "pago"
                            ? "bg-white text-slate-700 border-slate-300 hover:bg-slate-100"
                            : "bg-emerald-600 text-white border-emerald-700 hover:bg-emerald-700"
                        }`}
                      >
                        <Check size={12} />
                        {item.status === "pago" ? "Reabrir" : "Pago"}
                      </button>

                      <button
                        type="button"
                        data-testid={`promise-delete-${item.id}`}
                        onClick={() => void handleDeleteReminder(item)}
                        className="p-1.5 text-red-600 hover:bg-red-100 rounded-lg transition-colors"
                        title="Excluir lembrete de promessa"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
