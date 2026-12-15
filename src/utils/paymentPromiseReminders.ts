import {
  calculateParcelaDetails,
  diffDaysISO,
  formatISOToBR,
  parseMonetaryNumber,
  toISODateOnly,
} from "./installmentMath";
import {
  computeRenovacaoTags,
  formatCurrencyShared,
  getBrazilTodayISO,
  isSimulacaoAtivaShared,
} from "./whatsappReminders";

export const DEFAULT_PROMISE_REMINDER_TEMPLATE =
  "Olá {cliente}, a GM-Empréstimo lembra do seu compromisso para pagamento de {referencia} (vencimento em {data_vencimento}), combinado para {data_pagamento}.\n\nValor original: {valor_original}\nDias de atraso até {data_pagamento}: {dias} dia(s) ({taxa_dia}% ao dia = {juros_atraso})\nTotal atualizado para pagamento: {valor}\n\nNossa chave Pix: 31972323040 (Silmara).";

export interface PaymentPromiseReminder {
  id: string;
  clientId?: string;
  clientName: string;
  phone?: string;
  simIndex?: number;
  parcelaIndex?: number;
  parcelaNumero?: number;
  referencia: string;
  dueDateISO: string;
  promisedDateISO: string;
  dailyRatePercent: number;
  valorOriginal: number;
  abatimentosTotal: number;
  diasAtraso: number;
  jurosTotal: number;
  valorFinalPromessa: number;
  observacao?: string;
  message: string;
  status: "pendente" | "enviado" | "pago" | "cancelado";
  createdAt: string;
  updatedAt?: string;
  sentAt?: string;
  paidAt?: string;
  googleCalendarEventId?: string;
  googleCalendarHtmlLink?: string;
}

export interface OverdueParcelaCandidate {
  key: string;
  clientId: string;
  clientName: string;
  phone: string;
  simIndex: number;
  parcelaIndex: number;
  parcelaNumero: number;
  prazo: string;
  referencia: string;
  dueDateISO: string;
  valorOriginal: number;
  abatimentosTotal: number;
  diasAtrasoHoje: number;
  parcelaRaw: any;
  simRaw: any;
}

export interface PromiseAmountCalculation {
  dueDateISO: string;
  promisedDateISO: string;
  isPromisedBeforeDue: boolean;
  dailyRatePercent: number;
  valorOriginal: number;
  abatimentosTotal: number;
  valorBaseCalculo: number;
  diasEntreDatas: number;
  diasJurosCobrados: number;
  jurosPorDia: number;
  jurosTotal: number;
  valorTotalAtualizado: number;
}

export function normalizePaymentPromiseReminders(
  raw: unknown,
): PaymentPromiseReminder[] {
  if (!Array.isArray(raw)) return [];
  const validStatuses = new Set(["pendente", "enviado", "pago", "cancelado"]);

  return raw
    .filter((item): item is Record<string, any> => Boolean(item && typeof item === "object"))
    .map((item) => {
      const dueDateISO = toISODateOnly(item.dueDateISO) || getBrazilTodayISO();
      const promisedDateISO = toISODateOnly(item.promisedDateISO) || dueDateISO;
      const rateParsed = Number(item.dailyRatePercent);
      const dailyRatePercent =
        Number.isFinite(rateParsed) && rateParsed >= 0 ? rateParsed : 8;
      const status = validStatuses.has(item.status)
        ? (item.status as PaymentPromiseReminder["status"])
        : "pendente";

      return {
        id: String(item.id || `promise-${Date.now()}`),
        clientId: item.clientId ? String(item.clientId) : undefined,
        clientName: String(item.clientName || "Cliente").trim() || "Cliente",
        phone: item.phone ? String(item.phone).trim() : "",
        simIndex:
          typeof item.simIndex === "number" && Number.isInteger(item.simIndex)
            ? item.simIndex
            : undefined,
        parcelaIndex:
          typeof item.parcelaIndex === "number" && Number.isInteger(item.parcelaIndex)
            ? item.parcelaIndex
            : undefined,
        parcelaNumero:
          typeof item.parcelaNumero === "number" && Number.isFinite(item.parcelaNumero)
            ? item.parcelaNumero
            : undefined,
        referencia: String(item.referencia || "Parcela em atraso").trim(),
        dueDateISO,
        promisedDateISO,
        dailyRatePercent,
        valorOriginal: Math.max(0, parseMonetaryNumber(item.valorOriginal)),
        abatimentosTotal: Math.max(0, parseMonetaryNumber(item.abatimentosTotal)),
        diasAtraso: Math.max(0, Math.round(Number(item.diasAtraso) || 0)),
        jurosTotal: Math.max(0, parseMonetaryNumber(item.jurosTotal)),
        valorFinalPromessa: Math.max(0, parseMonetaryNumber(item.valorFinalPromessa)),
        observacao: item.observacao ? String(item.observacao).trim() : "",
        message: String(item.message || ""),
        status,
        createdAt: String(item.createdAt || new Date().toISOString()),
        updatedAt: item.updatedAt ? String(item.updatedAt) : undefined,
        sentAt: item.sentAt ? String(item.sentAt) : undefined,
        paidAt: item.paidAt ? String(item.paidAt) : undefined,
        googleCalendarEventId:
          typeof item.googleCalendarEventId === "string" &&
          item.googleCalendarEventId.trim()
            ? item.googleCalendarEventId.trim()
            : undefined,
        googleCalendarHtmlLink:
          typeof item.googleCalendarHtmlLink === "string" &&
          item.googleCalendarHtmlLink.trim().startsWith("https://")
            ? item.googleCalendarHtmlLink.trim()
            : undefined,
      };
    });
}

export function extractOverdueParcelasForPromise(
  clients: any[],
  todayISO: string = getBrazilTodayISO(),
): OverdueParcelaCandidate[] {
  const results: OverdueParcelaCandidate[] = [];

  for (const c of clients || []) {
    if (!c || c.id === "admin-transactions") continue;
    const sims = c.simulacoes || (c.simulacao ? [c.simulacao] : []);

    sims.forEach((s: any, sIdx: number) => {
      if (!isSimulacaoAtivaShared(s)) return;
      const parcelas = Array.isArray(s.parcelas) ? s.parcelas : [];

      parcelas.forEach((p: any, pIdx: number) => {
        const isPago = Boolean(p?.paga || p?.status === "pago");
        if (isPago) return;
        const dueDateISO = toISODateOnly(p?.dataVencimento);
        if (!dueDateISO) return;

        const diasAtrasoHoje = diffDaysISO(todayISO, dueDateISO);
        if (diasAtrasoHoje <= 0) return;

        const abatimentosTotal = Array.isArray(p?.abatimentos)
          ? p.abatimentos.reduce(
              (acc: number, a: any) =>
                acc + Math.max(0, parseMonetaryNumber(a?.valor ?? a?.value ?? 0)),
              0,
            )
          : 0;

        const parcelaNumero = Number(p?.numero || pIdx + 1);
        const referencia =
          s?.prazo === "abater"
            ? "Lembrete de Pagamento (Abater)"
            : `Parcela ${parcelaNumero}`;

        results.push({
          key: `${c.id}::${sIdx}::${pIdx}`,
          clientId: String(c.id),
          clientName: String(c.nomeCompleto || "Cliente"),
          phone: String(c.telefone || ""),
          simIndex: sIdx,
          parcelaIndex: pIdx,
          parcelaNumero,
          prazo: String(s?.prazo || "mensal"),
          referencia,
          dueDateISO,
          valorOriginal: Math.max(0, parseMonetaryNumber(p?.valor || 0)),
          abatimentosTotal,
          diasAtrasoHoje,
          parcelaRaw: p,
          simRaw: s,
        });
      });
    });
  }

  return results.sort((a, b) => {
    const diff = b.diasAtrasoHoje - a.diasAtrasoHoje;
    if (diff !== 0) return diff;
    return a.clientName.localeCompare(b.clientName);
  });
}

export function calculatePromiseAmountDetails(params: {
  valorOriginal: number;
  dueDateISO: string;
  promisedDateISO: string;
  dailyRatePercent?: number;
  parcelaRaw?: any;
  simRaw?: any;
}): PromiseAmountCalculation {
  const dueDateISO = toISODateOnly(params.dueDateISO) || getBrazilTodayISO();
  const promisedDateISO = toISODateOnly(params.promisedDateISO) || dueDateISO;
  const rawRate =
    params.dailyRatePercent !== undefined && Number.isFinite(params.dailyRatePercent)
      ? Math.max(0, params.dailyRatePercent)
      : 8;
  const valorOriginalInput = Math.max(0, parseMonetaryNumber(params.valorOriginal));
  const isPromisedBeforeDue = promisedDateISO < dueDateISO;
  const diasEntreDatas = Math.max(0, diffDaysISO(promisedDateISO, dueDateISO));

  const targetParcela = params.parcelaRaw
    ? {
        ...params.parcelaRaw,
        valor: valorOriginalInput,
        dataVencimento: dueDateISO,
        paga: false,
        status: "pendente",
      }
    : {
        valor: valorOriginalInput,
        dataVencimento: dueDateISO,
        abatimentos: [],
        paga: false,
        status: "pendente",
      };

  const targetSim = params.simRaw
    ? {
        ...params.simRaw,
        ...(rawRate === 0 ? { prazo: "abater" } : {}),
        taxaAtrasoDia: String(rawRate),
        aplicarJurosDiarios: rawRate > 0,
      }
    : {
        prazo: rawRate > 0 ? "mensal" : "abater",
        taxaAtrasoDia: String(rawRate),
        aplicarJurosDiarios: rawRate > 0,
      };

  const calc = calculateParcelaDetails(targetParcela, {
    sim: targetSim,
    taxaGlobal: String(rawRate),
    hoje: promisedDateISO,
  });

  const valorBaseCalculo =
    calc.abatimentosTotal > 0 ? calc.saldoAposUltimoAbatimento : calc.valorOriginal;
  const jurosPorDia = rawRate > 0 ? valorBaseCalculo * (rawRate / 100) : 0;

  return {
    dueDateISO,
    promisedDateISO,
    isPromisedBeforeDue,
    dailyRatePercent: rawRate,
    valorOriginal: calc.valorOriginal,
    abatimentosTotal: calc.abatimentosTotal,
    valorBaseCalculo,
    diasEntreDatas,
    diasJurosCobrados: rawRate > 0 ? calc.diasJurosCobrados : 0,
    jurosPorDia,
    jurosTotal: rawRate > 0 ? calc.jurosTotal : 0,
    valorTotalAtualizado:
      rawRate > 0 ? calc.valorAtualizado : calc.saldoAposUltimoAbatimento,
  };
}

export function renderPromiseReminderMessage(
  template: string,
  params: {
    cliente: string;
    referencia: string;
    calc: PromiseAmountCalculation;
    simRaw?: any;
    taxaJuros?: string;
  },
): string {
  const fullName = String(params.cliente || "Cliente").trim().replace(/\s+/g, " ");
  const firstName = fullName.split(/\s+/)[0] || "Cliente";
  const vencBR = formatISOToBR(params.calc.dueDateISO);
  const promBR = formatISOToBR(params.calc.promisedDateISO);
  const taxaFmt = Number.isInteger(params.calc.dailyRatePercent)
    ? String(params.calc.dailyRatePercent)
    : params.calc.dailyRatePercent.toFixed(2).replace(".", ",");

  const renovacao = computeRenovacaoTags(
    params.simRaw,
    params.taxaJuros ? { taxaJuros: params.taxaJuros } : undefined,
    params.simRaw ? 0 : params.calc.valorOriginal || 1000,
  );

  const rawTemplate =
    template && template.trim() ? template : DEFAULT_PROMISE_REMINDER_TEMPLATE;

  return rawTemplate
    .replace(/\r\n/g, "\n")
    .replace(/\{(?:cliente_completo|nome_completo)\}/gi, () => fullName)
    .replace(/\{(?:cliente|nome)\}/gi, () => firstName)
    .replace(/\{referencia\}/gi, () => params.referencia || "sua parcela")
    .replace(/\{data_vencimento\}/gi, () => vencBR)
    .replace(/\{(?:data_pagamento|data_promessa)\}/gi, () => promBR)
    .replace(/\{data\}/gi, () => promBR)
    .replace(/\{dias\}/gi, () => String(params.calc.diasJurosCobrados))
    .replace(/\{taxa_dia\}/gi, () => taxaFmt)
    .replace(/\{valor_original\}/gi, () =>
      formatCurrencyShared(params.calc.valorOriginal),
    )
    .replace(/\{abatimentos_total\}/gi, () =>
      formatCurrencyShared(params.calc.abatimentosTotal),
    )
    .replace(/\{juros_diario\}/gi, () =>
      formatCurrencyShared(params.calc.jurosPorDia),
    )
    .replace(/\{juros_atraso\}/gi, () =>
      formatCurrencyShared(params.calc.jurosTotal),
    )
    .replace(/\{valor\}/gi, () =>
      formatCurrencyShared(params.calc.valorTotalAtualizado),
    )
    .replace(
      /\{(?:calculo_renovacao|renovacao_calculo|calculo_juros_renovacao)\}/gi,
      () => renovacao.calculoRenovacao,
    )
    .replace(
      /\{(?:juros_renovacao|valor_juros_renovacao|valor_renovar)\}/gi,
      () => renovacao.jurosRenovacao,
    )
    .replace(
      /\{(?:valor_com_juros|total_renovacao)\}/gi,
      () => renovacao.valorComJuros,
    )
    .replace(/\{valor_emprestado\}/gi, () => renovacao.valorEmprestado)
    .replace(/\{taxa_juros\}/gi, () => renovacao.taxaJuros)
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
