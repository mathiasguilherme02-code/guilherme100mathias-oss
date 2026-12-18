import { calculateParcelaDetails, parseMonetaryNumber, toISODateOnly } from "./installmentMath";

export type CreditScoreGrade = "A" | "B" | "C" | "D";

export interface ClientCreditScoreResult {
  score: number;
  grade: CreditScoreGrade;
  riskLabel: string;
  hasHistory: boolean;
  punctualityRate: number | null;
  totalLoans: number;
  activeLoans: number;
  settledLoans: number;
  renegotiatedLoans: number;
  signedContractsCount: number;
  totalParcelas: number;
  paidParcelas: number;
  paidOnTimeCount: number;
  paidLateCount: number;
  openParcelas: number;
  overdueParcelas: number;
  maxOverdueDaysCurrent: number;
  totalOpenBalance: number;
  highestPrincipal: number;
  suggestedLimit: number;
  positives: string[];
  alerts: string[];
  recommendation: string;
}

export function evaluateClientCreditScore(
  client: any,
  opts?: {
    taxaAtrasoDia?: string | number;
    hoje?: Date;
  },
): ClientCreditScoreResult {
  const hoje = opts?.hoje ? new Date(opts.hoje) : new Date();
  hoje.setHours(0, 0, 0, 0);
  const taxaGlobal = opts?.taxaAtrasoDia ?? "8";

  const rawSims: any[] = Array.isArray(client?.simulacoes)
    ? client.simulacoes
    : client?.simulacao
      ? [client.simulacao]
      : [];

  let totalLoans = 0;
  let activeLoans = 0;
  let settledLoans = 0;
  let renegotiatedLoans = 0;
  let signedContractsCount = 0;

  let totalParcelas = 0;
  let paidParcelas = 0;
  let paidOnTimeCount = 0;
  let paidLateCount = 0;
  let openParcelas = 0;
  let overdueParcelas = 0;
  let maxOverdueDaysCurrent = 0;
  let totalOpenBalance = 0;
  let highestPrincipal = 0;

  for (const sim of rawSims) {
    if (!sim) continue;
    const status = String(sim.status || "aprovado");
    if (
      status === "reprovado" ||
      status === "cancelado_pelo_cliente" ||
      sim.clientAccepted === "nao"
    ) {
      continue;
    }

    if (status === "renegociado") {
      renegotiatedLoans += 1;
      continue;
    }

    if (status === "pendente") {
      continue;
    }

    totalLoans += 1;
    const principal = parseMonetaryNumber(sim.valorSolicitado || 0);
    if (principal > highestPrincipal) highestPrincipal = principal;

    if (sim.contratoDigital?.assinado) {
      signedContractsCount += 1;
    }

    const parcelas = Array.isArray(sim.parcelas) ? sim.parcelas : [];
    let simHasUnpaid = false;

    for (const p of parcelas) {
      if (!p) continue;
      totalParcelas += 1;
      const isPaid = Boolean(p.paga || p.status === "pago");

      if (isPaid) {
        paidParcelas += 1;
        const vencISO = toISODateOnly(p.dataVencimento);
        const pagISO = toISODateOnly(p.dataPagamento);
        if (vencISO && pagISO && pagISO > vencISO) {
          paidLateCount += 1;
        } else {
          paidOnTimeCount += 1;
        }
      } else {
        simHasUnpaid = true;
        openParcelas += 1;
        const calc = calculateParcelaDetails(p, {
          sim,
          taxaGlobal,
          hoje,
        });
        totalOpenBalance += Number(calc.valorAtualizado || 0);
        if (calc.diasAtrasoCalendario > 0 && !calc.isCongeladoEfetivo) {
          overdueParcelas += 1;
          if (calc.diasAtrasoCalendario > maxOverdueDaysCurrent) {
            maxOverdueDaysCurrent = calc.diasAtrasoCalendario;
          }
        }
      }
    }

    if (parcelas.length > 0 && !simHasUnpaid) {
      settledLoans += 1;
    } else if (!sim.arquivado && simHasUnpaid) {
      activeLoans += 1;
    }
  }

  const hasHistory = totalParcelas > 0 || renegotiatedLoans > 0;
  const punctualityRate =
    paidParcelas > 0
      ? Math.round((paidOnTimeCount / paidParcelas) * 100)
      : null;

  let score = 600;

  if (hasHistory) {
    score = 620;

    if (paidParcelas > 0 && punctualityRate !== null) {
      score += Math.round((punctualityRate / 100) * 170);
    }

    score += Math.min(settledLoans * 40, 160);
    score += Math.min(signedContractsCount * 20, 60);
    score -= Math.min(paidLateCount * 25, 125);
    score -= Math.min(overdueParcelas * 75, 225);
    score -= Math.min(maxOverdueDaysCurrent * 4, 220);
    score -= Math.min(renegotiatedLoans * 45, 90);
  }

  if (client?.statusManual === "inadimplente_antigo") {
    score -= 180;
  } else if (client?.statusManual === "muito_atrasado") {
    score -= 120;
  } else if (client?.statusManual === "atrasado") {
    score -= 60;
  }

  score = Math.max(0, Math.min(1000, Math.round(score)));

  let grade: CreditScoreGrade = "B";
  let riskLabel = "Risco Baixo";
  if (score >= 800) {
    grade = "A";
    riskLabel = "Risco Muito Baixo";
  } else if (score >= 650) {
    grade = "B";
    riskLabel = hasHistory ? "Risco Baixo" : "Avaliação Inicial";
  } else if (score >= 450) {
    grade = "C";
    riskLabel = "Risco Moderado";
  } else {
    grade = "D";
    riskLabel = "Alto Risco";
  }

  const baseLimitRef = highestPrincipal > 0 ? highestPrincipal : 500;
  let suggestedLimit = 0;

  if (!hasHistory && grade !== "D") {
    suggestedLimit = 800;
  } else if (grade === "A") {
    suggestedLimit = Math.max(1500, Math.round((baseLimitRef * 1.6) / 100) * 100);
  } else if (grade === "B") {
    suggestedLimit =
      overdueParcelas > 0
        ? Math.max(500, Math.round((baseLimitRef * 0.8) / 100) * 100)
        : Math.max(1000, Math.round((baseLimitRef * 1.2) / 100) * 100);
  } else if (grade === "C") {
    suggestedLimit =
      overdueParcelas > 0
        ? 0
        : Math.max(400, Math.round((baseLimitRef * 0.65) / 100) * 100);
  } else {
    suggestedLimit = 0;
  }

  const positives: string[] = [];
  const alerts: string[] = [];

  if (settledLoans > 0) {
    positives.push(
      `${settledLoans} ${settledLoans === 1 ? "empréstimo quitado" : "empréstimos quitados"} integralmente`,
    );
  }
  if (paidOnTimeCount > 0) {
    positives.push(
      `${paidOnTimeCount} ${paidOnTimeCount === 1 ? "parcela paga em dia" : "parcelas pagas em dia"}${punctualityRate !== null ? ` (${punctualityRate}% de pontualidade)` : ""}`,
    );
  }
  if (signedContractsCount > 0) {
    positives.push(
      `${signedContractsCount} ${signedContractsCount === 1 ? "contrato digital assinado" : "contratos digitais assinados"}`,
    );
  }
  if (!hasHistory) {
    positives.push("Cliente sem atrasos ou ocorrências anteriores na base");
  }

  if (overdueParcelas > 0) {
    alerts.push(
      `${overdueParcelas} ${overdueParcelas === 1 ? "parcela em atraso" : "parcelas em atraso"} (máx. ${maxOverdueDaysCurrent} dia(s))`,
    );
  }
  if (paidLateCount > 0) {
    alerts.push(
      `${paidLateCount} ${paidLateCount === 1 ? "parcela paga com atraso" : "parcelas pagas com atraso"} no histórico`,
    );
  }
  if (renegotiatedLoans > 0) {
    alerts.push(
      `${renegotiatedLoans} ${renegotiatedLoans === 1 ? "renegociação" : "renegociações"} registrada(s)`,
    );
  }
  if (
    client?.statusManual &&
    client.statusManual !== "automatico" &&
    ["atrasado", "muito_atrasado", "inadimplente_antigo"].includes(
      client.statusManual,
    )
  ) {
    alerts.push("Status manual marcado como inadimplente/atrasado");
  }

  let recommendation =
    "Cliente apto para análise inicial com limite de entrada conservador.";
  if (overdueParcelas > 0 || grade === "D") {
    recommendation =
      "Recomenda-se aguardar a quitação das parcelas em atraso antes de liberar novo crédito.";
  } else if (grade === "A") {
    recommendation =
      "Excelente histórico de pagamentos. Aprovação rápida recomendada dentro do limite sugerido.";
  } else if (grade === "B" && hasHistory) {
    recommendation =
      "Bom histórico de pagamento. Apto para renovação ou novo empréstimo dentro do limite sugerido.";
  } else if (grade === "C") {
    recommendation =
      "Histórico pede cautela. Recomenda-se liberar valor reduzido ou exigir entrada/garantia.";
  }

  return {
    score,
    grade,
    riskLabel,
    hasHistory,
    punctualityRate,
    totalLoans,
    activeLoans,
    settledLoans,
    renegotiatedLoans,
    signedContractsCount,
    totalParcelas,
    paidParcelas,
    paidOnTimeCount,
    paidLateCount,
    openParcelas,
    overdueParcelas,
    maxOverdueDaysCurrent,
    totalOpenBalance,
    highestPrincipal,
    suggestedLimit,
    positives,
    alerts,
    recommendation,
  };
}
