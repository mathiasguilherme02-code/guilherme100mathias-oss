import {
  calculateParcelaDetails,
  diffDaysISO,
  formatISOToBR,
  parseMonetaryNumber,
  toISODateOnly,
} from "./installmentMath";

export interface PaidReportEntry {
  id: string;
  parcelaNumero: number;
  referencia: string;
  kind: "parcela" | "abatimento" | "quitacao";
  dataPagamentoISO: string;
  dataPagamentoLabel: string;
  dataVencimentoISO: string;
  dataVencimentoLabel: string;
  hasExplicitPaidDate: boolean;
  valor: number;
}

export type UnpaidStatusKind = "a_vencer" | "hoje" | "vencido" | "congelado";

export interface UnpaidReportEntry {
  id: string;
  parcelaNumero: number;
  referencia: string;
  dataVencimentoISO: string;
  dataVencimentoLabel: string;
  valorOriginal: number;
  abatimentosTotal: number;
  valorAPagar: number;
  statusKind: UnpaidStatusKind;
  statusLabel: string;
  diasAtraso: number;
}

export interface SimplifiedLoanReportData {
  clientName: string;
  clientCpf: string;
  clientPhone: string;
  loanNumber: number;
  totalLoansCount: number;
  loanTitle: string;
  prazoKey: string;
  prazoLabel: string;
  isAbater: boolean;
  isRenegociacao: boolean;
  isArchived: boolean;
  startDateISO: string;
  startDateLabel: string;
  generatedDateISO: string;
  generatedDateLabel: string;
  valorSolicitado: number;
  totalParcelas: number;
  paidParcelasCount: number;
  unpaidParcelasCount: number;
  totalPago: number;
  totalAPagar: number;
  paidEntries: PaidReportEntry[];
  unpaidEntries: UnpaidReportEntry[];
}

export interface BuildSimplifiedLoanReportParams {
  client: any;
  sim: any;
  simIndex: number;
  totalSimulacoes: number;
  taxaGlobal?: string | number;
  getPrazoLabel?: (prazo?: string) => string;
  hoje?: Date | string;
}

const DEFAULT_PRAZO_LABELS: Record<string, string> = {
  dia: "Diário",
  semanal: "Semanal",
  quinzenal: "Quinzenal",
  mensal: "Mensal",
  quinto_dia_util: "5º Dia Útil",
  abater: "Abater (Flexível)",
  única: "Parcela Única",
  unica: "Parcela Única",
};

const resolvePrazoText = (
  prazo?: string,
  customResolver?: (p?: string) => string,
): string => {
  if (customResolver) {
    const resolved = customResolver(prazo);
    if (resolved) return resolved;
  }
  const key = String(prazo || "").trim();
  return DEFAULT_PRAZO_LABELS[key] || (key ? key : "Personalizado");
};

export const formatBRLReport = (value: number): string => {
  const num = Number(value) || 0;
  return num.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
};

export const buildSimplifiedLoanReport = ({
  client,
  sim,
  simIndex,
  totalSimulacoes,
  taxaGlobal = "1",
  getPrazoLabel,
  hoje,
}: BuildSimplifiedLoanReportParams): SimplifiedLoanReportData => {
  const todayDate = hoje ? new Date(hoje) : new Date();
  const hojeISO = toISODateOnly(todayDate) || toISODateOnly(new Date());
  const generatedDateLabel = formatISOToBR(hojeISO);

  const safeTotalSims = Math.max(1, Number(totalSimulacoes) || 1);
  const loanNumber =
    safeTotalSims > 1 ? Math.max(1, safeTotalSims - simIndex) : 1;

  const prazoKey = String(sim?.prazo || "");
  const isAbater = prazoKey === "abater";
  const prazoLabel = resolvePrazoText(prazoKey, getPrazoLabel);

  const rawParcelas = Array.isArray(sim?.parcelas) ? sim.parcelas : [];
  const startDateISO =
    toISODateOnly(sim?.dataInicial) ||
    toISODateOnly(sim?.dataCriacao) ||
    toISODateOnly(rawParcelas[0]?.dataInicial) ||
    toISODateOnly(client?.dataCadastro) ||
    "";
  const startDateLabel = startDateISO
    ? formatISOToBR(startDateISO)
    : "Não informada";

  const paidEntries: PaidReportEntry[] = [];
  const unpaidEntries: UnpaidReportEntry[] = [];
  let paidParcelasCount = 0;

  rawParcelas.forEach((p: any, idx: number) => {
    const parcelaNumero = Number(p?.numero) || idx + 1;
    const baseRef = isAbater
      ? `Lembrete #${parcelaNumero}`
      : `Parcela #${parcelaNumero}`;
    const refWithTag = p?.isCongelamento
      ? `${baseRef} (Apenas Juros)`
      : baseRef;

    const calc = calculateParcelaDetails(p, {
      sim,
      taxaGlobal,
      hoje: hojeISO,
    });

    const dueISO = calc.vencimentoISO || toISODateOnly(p?.dataVencimento);
    const dueLabel = dueISO ? formatISOToBR(dueISO) : "Sem data";

    const abatimentos = (Array.isArray(p?.abatimentos) ? p.abatimentos : [])
      .map((a: any, aIdx: number) => {
        const abValor = Math.max(
          0,
          parseMonetaryNumber(a?.valor ?? a?.value ?? 0),
        );
        const abDateISO =
          toISODateOnly(a?.data || a?.dataPagamento || a?.date) || dueISO;
        return {
          idx: aIdx,
          dataISO: abDateISO,
          dataLabel: abDateISO ? formatISOToBR(abDateISO) : "Sem data",
          hasExplicitDate: Boolean(
            toISODateOnly(a?.data || a?.dataPagamento || a?.date),
          ),
          valor: abValor,
        };
      })
      .filter((a: any) => a.valor > 0);

    const abatimentosTotal = abatimentos.reduce(
      (sum: number, a: any) => sum + a.valor,
      0,
    );

    if (abatimentos.length > 0) {
      abatimentos.forEach((a: any) => {
        paidEntries.push({
          id: `ab-${parcelaNumero}-${a.idx}`,
          parcelaNumero,
          referencia: `Abatimento · ${baseRef}`,
          kind: "abatimento",
          dataPagamentoISO: a.dataISO,
          dataPagamentoLabel: a.hasExplicitDate
            ? a.dataLabel
            : dueISO
              ? `Ref. ${dueLabel}`
              : "Sem data",
          dataVencimentoISO: dueISO,
          dataVencimentoLabel: dueLabel,
          hasExplicitPaidDate: a.hasExplicitDate,
          valor: a.valor,
        });
      });
    }

    if (calc.isPago) {
      paidParcelasCount += 1;
      const explicitPaidISO = toISODateOnly(p?.dataPagamento);
      const effectivePaidISO = explicitPaidISO || dueISO;
      const effectivePaidLabel = explicitPaidISO
        ? formatISOToBR(explicitPaidISO)
        : dueISO
          ? `Ref. venc. ${dueLabel}`
          : "Data não informada";

      if (abatimentosTotal > 0) {
        const remainingSettlement = calc.valorOriginal - abatimentosTotal;
        if (remainingSettlement > 0.01) {
          paidEntries.push({
            id: `quit-${parcelaNumero}-${idx}`,
            parcelaNumero,
            referencia: `Quitação · ${refWithTag}`,
            kind: "quitacao",
            dataPagamentoISO: effectivePaidISO,
            dataPagamentoLabel: effectivePaidLabel,
            dataVencimentoISO: dueISO,
            dataVencimentoLabel: dueLabel,
            hasExplicitPaidDate: Boolean(explicitPaidISO),
            valor: remainingSettlement,
          });
        } else if (remainingSettlement < -0.01 && calc.valorOriginal > 0) {
          // Quando p.valor armazenava apenas o saldo final pós-abatimento
          paidEntries.push({
            id: `quit-${parcelaNumero}-${idx}`,
            parcelaNumero,
            referencia: `Quitação · ${refWithTag}`,
            kind: "quitacao",
            dataPagamentoISO: effectivePaidISO,
            dataPagamentoLabel: effectivePaidLabel,
            dataVencimentoISO: dueISO,
            dataVencimentoLabel: dueLabel,
            hasExplicitPaidDate: Boolean(explicitPaidISO),
            valor: calc.valorOriginal,
          });
        }
      } else {
        paidEntries.push({
          id: `pag-${parcelaNumero}-${idx}`,
          parcelaNumero,
          referencia: refWithTag,
          kind: "parcela",
          dataPagamentoISO: effectivePaidISO,
          dataPagamentoLabel: effectivePaidLabel,
          dataVencimentoISO: dueISO,
          dataVencimentoLabel: dueLabel,
          hasExplicitPaidDate: Boolean(explicitPaidISO),
          valor: calc.valorOriginal,
        });
      }
      return;
    }

    // Parcela a ser paga
    let statusKind: UnpaidStatusKind = "a_vencer";
    let statusLabel = "A vencer";
    const diasCalendario = dueISO ? diffDaysISO(hojeISO, dueISO) : 0;

    if (calc.isCongeladoEfetivo) {
      statusKind = "congelado";
      statusLabel = calc.freezeEndDateISO
        ? `Juros congelados até ${formatISOToBR(calc.freezeEndDateISO)}`
        : "Juros congelados";
    } else if (dueISO && dueISO === hojeISO) {
      statusKind = "hoje";
      statusLabel = "Vence hoje";
    } else if (dueISO && dueISO < hojeISO) {
      statusKind = "vencido";
      const atraso = Math.max(1, diasCalendario);
      statusLabel = `Em atraso (${atraso} ${atraso === 1 ? "dia" : "dias"})`;
    }

    unpaidEntries.push({
      id: `pend-${parcelaNumero}-${idx}`,
      parcelaNumero,
      referencia: refWithTag,
      dataVencimentoISO: dueISO,
      dataVencimentoLabel: dueLabel,
      valorOriginal: calc.valorOriginal,
      abatimentosTotal: calc.abatimentosTotal,
      valorAPagar: calc.valorAtualizado,
      statusKind,
      statusLabel,
      diasAtraso: statusKind === "vencido" ? Math.max(1, diasCalendario) : 0,
    });
  });

  paidEntries.sort((a, b) => {
    const cmpDate = (a.dataPagamentoISO || "").localeCompare(
      b.dataPagamentoISO || "",
    );
    if (cmpDate !== 0) return cmpDate;
    return a.parcelaNumero - b.parcelaNumero;
  });

  unpaidEntries.sort((a, b) => {
    const cmpDate = (a.dataVencimentoISO || "").localeCompare(
      b.dataVencimentoISO || "",
    );
    if (cmpDate !== 0) return cmpDate;
    return a.parcelaNumero - b.parcelaNumero;
  });

  const totalPago = paidEntries.reduce((sum, item) => sum + item.valor, 0);
  const totalAPagar = unpaidEntries.reduce(
    (sum, item) => sum + item.valorAPagar,
    0,
  );

  const loanTitle =
    safeTotalSims > 1 ? `Empréstimo #${loanNumber}` : "Empréstimo";

  return {
    clientName: String(client?.nomeCompleto || "Cliente"),
    clientCpf: String(client?.cpf || ""),
    clientPhone: String(client?.telefone || ""),
    loanNumber,
    totalLoansCount: safeTotalSims,
    loanTitle,
    prazoKey,
    prazoLabel,
    isAbater,
    isRenegociacao: Boolean(sim?.isRenegociacao),
    isArchived: Boolean(sim?.arquivado),
    startDateISO,
    startDateLabel,
    generatedDateISO: hojeISO,
    generatedDateLabel,
    valorSolicitado: Math.max(0, parseMonetaryNumber(sim?.valorSolicitado || 0)),
    totalParcelas: rawParcelas.length,
    paidParcelasCount,
    unpaidParcelasCount: unpaidEntries.length,
    totalPago,
    totalAPagar,
    paidEntries,
    unpaidEntries,
  };
};

export const buildSimplifiedLoanWhatsAppText = (
  report: SimplifiedLoanReportData,
): string => {
  const firstName = report.clientName.trim().split(/\s+/)[0] || "Cliente";
  const lines: string[] = [
    `Olá ${firstName}, segue o demonstrativo simplificado do seu ${report.loanTitle} (${report.prazoLabel}) — GM-Empréstimo:`,
    "",
    `• Valor contratado: ${formatBRLReport(report.valorSolicitado)}`,
    `• Data inicial: ${report.startDateLabel}`,
    `• Total já pago: ${formatBRLReport(report.totalPago)}`,
    `• Total a pagar: ${formatBRLReport(report.totalAPagar)}`,
    "",
    `✅ *Pagamentos Realizados (${report.paidEntries.length})*`,
  ];

  if (report.paidEntries.length === 0) {
    lines.push("• Nenhum pagamento registrado até o momento.");
  } else {
    report.paidEntries.forEach((entry) => {
      lines.push(
        `• ${entry.dataPagamentoLabel} — ${formatBRLReport(entry.valor)} (${entry.referencia})`,
      );
    });
  }

  lines.push("");
  lines.push(`📅 *Valores a Pagar (${report.unpaidEntries.length})*`);

  if (report.unpaidEntries.length === 0) {
    lines.push("• Empréstimo totalmente quitado.");
  } else {
    report.unpaidEntries.forEach((entry) => {
      const suffix =
        entry.statusKind === "vencido" || entry.statusKind === "hoje"
          ? ` — ${entry.statusLabel}`
          : "";
      lines.push(
        `• ${entry.dataVencimentoLabel} — ${formatBRLReport(entry.valorAPagar)} (${entry.referencia}${suffix})`,
      );
    });
  }

  lines.push("");
  lines.push(`Emitido em ${report.generatedDateLabel}.`);

  return lines.join("\n");
};
