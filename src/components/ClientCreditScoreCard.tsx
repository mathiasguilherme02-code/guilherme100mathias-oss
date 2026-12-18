import React from "react";
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";
import type { ClientCreditScoreResult, CreditScoreGrade } from "../utils/creditScore";

const GRADE_STYLES: Record<
  CreditScoreGrade,
  {
    badgeBg: string;
    badgeText: string;
    border: string;
    barColor: string;
    softBg: string;
  }
> = {
  A: {
    badgeBg: "bg-emerald-600 text-white",
    badgeText: "text-emerald-800",
    border: "border-emerald-200",
    barColor: "bg-emerald-500",
    softBg: "bg-emerald-50/70",
  },
  B: {
    badgeBg: "bg-blue-600 text-white",
    badgeText: "text-blue-800",
    border: "border-blue-200",
    barColor: "bg-blue-500",
    softBg: "bg-blue-50/70",
  },
  C: {
    badgeBg: "bg-amber-500 text-slate-950",
    badgeText: "text-amber-900",
    border: "border-amber-200",
    barColor: "bg-amber-500",
    softBg: "bg-amber-50/70",
  },
  D: {
    badgeBg: "bg-rose-600 text-white",
    badgeText: "text-rose-800",
    border: "border-rose-200",
    barColor: "bg-rose-500",
    softBg: "bg-rose-50/70",
  },
};

export const CreditScoreMiniBadge: React.FC<{
  analysis: ClientCreditScoreResult;
  onDarkHeader?: boolean;
}> = ({ analysis, onDarkHeader = false }) => {
  const styles = GRADE_STYLES[analysis.grade];
  if (onDarkHeader) {
    return (
      <span
        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold shadow-xs ${styles.badgeBg}`}
        title={`Score Interno: ${analysis.score}/1000 (${analysis.riskLabel})`}
      >
        <Award size={13} />
        Score {analysis.grade} · {analysis.score} pts
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold border ${styles.softBg} ${styles.badgeText} ${styles.border}`}
      title={`${analysis.riskLabel} (${analysis.score}/1000 pontos)`}
    >
      Score {analysis.grade} · {analysis.score}
    </span>
  );
};

interface ClientCreditScoreCardProps {
  analysis: ClientCreditScoreResult;
  formatCurrency: (val: number) => string;
}

export const ClientCreditScoreCard: React.FC<ClientCreditScoreCardProps> = ({
  analysis,
  formatCurrency,
}) => {
  const styles = GRADE_STYLES[analysis.grade];
  const pct = Math.max(4, Math.min(100, Math.round((analysis.score / 1000) * 100)));

  return (
    <div
      className={`rounded-2xl border ${styles.border} ${styles.softBg} p-5 shadow-xs print:hidden`}
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-200/80">
        <div className="flex items-start gap-3">
          <div
            className={`w-12 h-12 rounded-xl flex flex-col items-center justify-center font-extrabold shrink-0 shadow-xs ${styles.badgeBg}`}
          >
            <span className="text-[10px] uppercase tracking-wider leading-none opacity-90">
              Classe
            </span>
            <span className="text-xl leading-tight">{analysis.grade}</span>
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-bold text-slate-900">
                Análise de Crédito &amp; Risco Interno
              </h3>
              <span
                className={`text-xs font-bold px-2.5 py-0.5 rounded-full bg-white border ${styles.border} ${styles.badgeText}`}
              >
                {analysis.riskLabel}
              </span>
            </div>
            <p className="text-xs text-slate-600 mt-1">{analysis.recommendation}</p>
          </div>
        </div>

        <div className="w-full lg:w-64 shrink-0 bg-white border border-slate-200 rounded-xl p-3">
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="font-semibold text-slate-600">Pontuação</span>
            <span className="font-extrabold text-slate-900 tabular-nums">
              {analysis.score} / 1000
            </span>
          </div>
          <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${styles.barColor}`}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 my-4">
        <div className="bg-white border border-slate-200/90 rounded-xl p-3">
          <span className="block text-[11px] font-medium text-slate-500">
            Pontualidade
          </span>
          <span className="block text-base font-extrabold text-slate-900 mt-0.5 tabular-nums">
            {analysis.punctualityRate !== null
              ? `${analysis.punctualityRate}%`
              : "Sem histórico"}
          </span>
          <span className="block text-[11px] text-slate-500 tabular-nums">
            {analysis.paidParcelas > 0
              ? `${analysis.paidOnTimeCount}/${analysis.paidParcelas} em dia`
              : "0 parcelas pagas"}
          </span>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-xl p-3">
          <span className="block text-[11px] font-medium text-slate-500">
            Contratos Quitados
          </span>
          <span className="block text-base font-extrabold text-slate-900 mt-0.5 tabular-nums">
            {analysis.settledLoans}
          </span>
          <span className="block text-[11px] text-slate-500 tabular-nums">
            {analysis.activeLoans} ativo(s) · {analysis.renegotiatedLoans} reneg.
          </span>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-xl p-3">
          <span className="block text-[11px] font-medium text-slate-500">
            Saldo em Aberto
          </span>
          <span className="block text-base font-extrabold text-slate-900 mt-0.5 tabular-nums">
            {formatCurrency(analysis.totalOpenBalance)}
          </span>
          <span className="block text-[11px] text-slate-500 tabular-nums">
            {analysis.overdueParcelas > 0
              ? `${analysis.overdueParcelas} em atraso (${analysis.maxOverdueDaysCurrent}d)`
              : `${analysis.openParcelas} parcela(s) a vencer`}
          </span>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-xl p-3">
          <span className="block text-[11px] font-medium text-slate-500 flex items-center gap-1">
            <TrendingUp size={12} className="text-emerald-600" />
            Limite Sugerido
          </span>
          <span
            className={`block text-base font-extrabold mt-0.5 tabular-nums ${
              analysis.suggestedLimit > 0 ? "text-emerald-700" : "text-rose-700"
            }`}
          >
            {analysis.suggestedLimit > 0
              ? formatCurrency(analysis.suggestedLimit)
              : "Bloqueado (R$ 0)"}
          </span>
          <span className="block text-[11px] text-slate-500 tabular-nums">
            Maior empréstimo:{" "}
            {analysis.highestPrincipal > 0
              ? formatCurrency(analysis.highestPrincipal)
              : "-"}
          </span>
        </div>
      </div>

      {(analysis.positives.length > 0 || analysis.alerts.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          {analysis.positives.length > 0 && (
            <div className="bg-white/90 border border-emerald-200/80 rounded-xl p-3 space-y-1.5">
              <div className="font-bold text-emerald-800 flex items-center gap-1.5">
                <ShieldCheck size={14} />
                Pontos Positivos
              </div>
              {analysis.positives.map((item, idx) => (
                <div key={idx} className="flex items-start gap-1.5 text-slate-700">
                  <CheckCircle2
                    size={13}
                    className="text-emerald-600 shrink-0 mt-0.5"
                  />
                  <span>{item}</span>
                </div>
              ))}
            </div>
          )}
          {analysis.alerts.length > 0 && (
            <div className="bg-white/90 border border-rose-200/80 rounded-xl p-3 space-y-1.5">
              <div className="font-bold text-rose-800 flex items-center gap-1.5">
                <ShieldAlert size={14} />
                Pontos de Atenção
              </div>
              {analysis.alerts.map((item, idx) => (
                <div key={idx} className="flex items-start gap-1.5 text-slate-700">
                  <AlertTriangle
                    size={13}
                    className="text-amber-600 shrink-0 mt-0.5"
                  />
                  <span>{item}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const CreditApprovalAdvisorBanner: React.FC<{
  analysis: ClientCreditScoreResult;
  requestedValue: number;
  formatCurrency: (val: number) => string;
}> = ({ analysis, requestedValue, formatCurrency }) => {
  const styles = GRADE_STYLES[analysis.grade];
  const exceedsLimit =
    analysis.suggestedLimit === 0 || requestedValue > analysis.suggestedLimit;

  return (
    <div
      className={`mb-4 rounded-xl border p-3.5 text-xs ${
        exceedsLimit
          ? "bg-amber-50 border-amber-300 text-amber-950"
          : `${styles.softBg} ${styles.border} text-slate-800`
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-bold">
          <CreditScoreMiniBadge analysis={analysis} />
          <span>Parecer Automático para Aprovação</span>
        </div>
        <span className="font-semibold tabular-nums">
          Solicitado: {formatCurrency(requestedValue)} · Limite sugerido:{" "}
          {analysis.suggestedLimit > 0
            ? formatCurrency(analysis.suggestedLimit)
            : "R$ 0,00 (aguardar regularização)"}
        </span>
      </div>
      <p className="mt-1.5 leading-relaxed">
        {exceedsLimit && analysis.suggestedLimit > 0
          ? `Atenção: o valor solicitado (${formatCurrency(requestedValue)}) está acima do limite sugerido (${formatCurrency(analysis.suggestedLimit)}) para este histórico. Avalie se deseja aprovar com valor reduzido.`
          : analysis.recommendation}
      </p>
    </div>
  );
};
