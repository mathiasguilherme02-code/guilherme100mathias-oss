import React, { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Check,
  Copy,
  Download,
  FileText,
  Phone,
  Printer,
  X,
} from "lucide-react";
import {
  buildSimplifiedLoanReport,
  buildSimplifiedLoanWhatsAppText,
} from "../utils/loanReport";

export interface LoanSimpleReportTarget {
  client: any;
  sim: any;
  simIndex: number;
}

interface LoanSimpleReportModalProps {
  target: LoanSimpleReportTarget | null;
  taxaAtrasoDia?: string | number;
  getPrazoLabel?: (prazo?: string) => string;
  formatCurrency: (value: number) => string;
  formatWhatsAppHref?: (phone: string | undefined, message: string) => string;
  onCopyText?: (text: string) => Promise<boolean> | boolean;
  onSendManualWhatsApp?: (clientName: string, message: string) => void;
  onClose: () => void;
}

export const LoanSimpleReportModal: React.FC<LoanSimpleReportModalProps> = ({
  target,
  taxaAtrasoDia,
  getPrazoLabel,
  formatCurrency,
  formatWhatsAppHref,
  onCopyText,
  onSendManualWhatsApp,
  onClose,
}) => {
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  useEffect(() => {
    if (!target) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [target, onClose]);

  const report = useMemo(() => {
    if (!target) return null;
    const allSims =
      target.client?.simulacoes ||
      (target.client?.simulacao ? [target.client.simulacao] : []);
    return buildSimplifiedLoanReport({
      client: target.client,
      sim: target.sim,
      simIndex: target.simIndex,
      totalSimulacoes: Array.isArray(allSims) ? allSims.length : 1,
      taxaGlobal: taxaAtrasoDia ?? "1",
      getPrazoLabel,
    });
  }, [target, taxaAtrasoDia, getPrazoLabel]);

  const whatsAppText = useMemo(() => {
    if (!report) return "";
    return buildSimplifiedLoanWhatsAppText(report);
  }, [report]);

  if (!target || !report) return null;

  const phoneDigits = String(report.clientPhone || "").replace(/\D/g, "");
  const hasValidPhone = phoneDigits.length >= 10;
  const waHref = hasValidPhone
    ? formatWhatsAppHref
      ? formatWhatsAppHref(report.clientPhone, whatsAppText)
      : `https://wa.me/${phoneDigits.startsWith("55") ? phoneDigits : `55${phoneDigits}`}?text=${encodeURIComponent(whatsAppText)}`
    : "";

  const handleCopy = async () => {
    try {
      let ok = false;
      if (onCopyText) {
        ok = Boolean(await onCopyText(whatsAppText));
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(whatsAppText);
        ok = true;
      }
      if (!ok) {
        const ta = document.createElement("textarea");
        ta.value = whatsAppText;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand("copy");
        document.body.removeChild(ta);
      }
      if (ok) {
        setCopiedSummary(true);
        toast.success("Resumo copiado! Pronto para colar e enviar ao cliente.");
        setTimeout(() => setCopiedSummary(false), 2500);
      } else {
        toast.error("Não foi possível copiar o resumo automaticamente.");
      }
    } catch {
      toast.error("Não foi possível copiar o resumo.");
    }
  };

  const handleDownloadPdf = async () => {
    setIsExportingPdf(true);
    try {
      const { exportEmprestimoSimplificadoPDF } = await import(
        "../utils/pdfExport"
      );
      exportEmprestimoSimplificadoPDF({
        report,
        formatCurrency,
      });
      toast.success("Relatório simplificado em PDF gerado com sucesso!");
    } catch (error) {
      console.error("Erro ao gerar PDF simplificado:", error);
      toast.error("Não foi possível gerar o PDF. Tente usar Imprimir.");
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const clientMetaParts = [
    report.clientCpf ? `CPF: ${report.clientCpf}` : "",
    report.clientPhone ? `Telefone: ${report.clientPhone}` : "",
  ].filter(Boolean);

  return (
    <div
      data-testid="loan-simple-report-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 p-3 sm:p-6 overflow-y-auto print:static print:inset-auto print:block print:bg-white print:p-0 print:overflow-visible"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="simple-report-sheet bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden print:max-w-none print:max-h-none print:shadow-none print:border-0 print:rounded-none print:overflow-visible">
        {/* Barra de Ações (oculta na impressão) */}
        <div className="bg-slate-900 text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 shrink-0 print:hidden">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0">
              <FileText size={18} />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold truncate">
                Relatório Simplificado · {report.loanTitle}
              </h3>
              <p className="text-xs text-slate-300 truncate">
                {report.clientName}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              data-testid="simple-report-copy-btn"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium border border-slate-700 transition-colors whitespace-nowrap shrink-0"
              title="Copiar resumo pronto para envio por mensagem"
            >
              {copiedSummary ? (
                <Check size={14} className="text-emerald-400" />
              ) : (
                <Copy size={14} />
              )}
              <span>{copiedSummary ? "Copiado" : "Copiar Resumo"}</span>
            </button>

            {hasValidPhone ? (
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="simple-report-whatsapp-link"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#25D366] hover:bg-[#128C7E] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                title="Enviar demonstrativo simplificado pelo WhatsApp"
              >
                <Phone size={14} />
                <span>Enviar WhatsApp</span>
              </a>
            ) : onSendManualWhatsApp ? (
              <button
                type="button"
                onClick={() =>
                  onSendManualWhatsApp(report.clientName, whatsAppText)
                }
                data-testid="simple-report-whatsapp-manual-btn"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#25D366] hover:bg-[#128C7E] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <Phone size={14} />
                <span>Enviar WhatsApp</span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isExportingPdf}
              data-testid="simple-report-pdf-btn"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <Download size={14} />
              <span>{isExportingPdf ? "Gerando PDF..." : "Baixar PDF"}</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              data-testid="simple-report-print-btn"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-900 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <Printer size={14} />
              <span>Imprimir</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar relatório simplificado"
              data-testid="simple-report-close-btn"
              className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors shrink-0"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Documento Simplificado (Visível na tela e na impressão) */}
        <div
          data-testid="simple-report-document"
          className="p-5 sm:p-8 overflow-y-auto space-y-6 text-slate-800 print:p-0 print:space-y-4 print:overflow-visible print:text-slate-900"
        >
          {/* Cabeçalho do Relatório */}
          <div className="border-b border-slate-200 pb-4 print:border-slate-300 print:pb-3">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-amber-600 tracking-wide">
                  GM-Empréstimo · Demonstrativo para o Cliente
                </p>
                <h2 className="text-xl sm:text-2xl font-bold text-slate-900 mt-0.5">
                  {report.clientName}
                </h2>
                {clientMetaParts.length > 0 && (
                  <p className="text-xs text-slate-500 mt-1 tabular-nums">
                    {clientMetaParts.join(" · ")}
                  </p>
                )}
              </div>
              <div className="text-left sm:text-right text-xs text-slate-600 space-y-0.5 tabular-nums">
                <p className="font-semibold text-slate-800">
                  {report.loanTitle} · {report.prazoLabel}
                  {report.isRenegociacao ? " · Renegociação" : ""}
                </p>
                <p>Data inicial: {report.startDateLabel}</p>
                <p>Emitido em: {report.generatedDateLabel}</p>
              </div>
            </div>
          </div>

          {/* Resumo Consolidado */}
          <div className="grid grid-cols-1 sm:grid-cols-3 print:grid-cols-3 gap-3 print:gap-2.5">
            <div className="simple-report-summary-card border border-emerald-200 rounded-xl p-3.5 bg-emerald-50/60 print:rounded-lg print:p-2.5 print:bg-white print:border-slate-300">
              <p className="text-xs text-emerald-700 print:text-slate-600">Total Já Pago</p>
              <p
                data-testid="simple-report-total-pago"
                className="text-base sm:text-lg font-bold text-emerald-700 mt-1 tabular-nums print:text-base print:text-slate-900"
              >
                {formatCurrency(report.totalPago)}
              </p>
            </div>
            <div
              className={`simple-report-summary-card border rounded-xl p-3.5 print:rounded-lg print:p-2.5 print:bg-white print:border-slate-300 ${
                report.totalAPagar > 0
                  ? "border-amber-200 bg-amber-50/60"
                  : "border-emerald-200 bg-emerald-50/60"
              }`}
            >
              <p
                className={`text-xs print:text-slate-600 ${
                  report.totalAPagar > 0
                    ? "text-amber-800"
                    : "text-emerald-700"
                }`}
              >
                Total a Pagar
              </p>
              <p
                data-testid="simple-report-total-a-pagar"
                className={`text-base sm:text-lg font-bold mt-1 tabular-nums print:text-base print:text-slate-900 ${
                  report.totalAPagar > 0
                    ? "text-amber-800"
                    : "text-emerald-700"
                }`}
              >
                {formatCurrency(report.totalAPagar)}
              </p>
            </div>
            <div className="simple-report-summary-card border border-slate-200 rounded-xl p-3.5 bg-slate-50/70 print:rounded-lg print:p-2.5 print:bg-white print:border-slate-300">
              <p className="text-xs text-slate-500">Progresso</p>
              <p className="text-base sm:text-lg font-bold text-slate-900 mt-1 tabular-nums">
                {report.paidParcelasCount} de {report.totalParcelas}
              </p>
              <p className="text-[11px] text-slate-500">
                {report.isAbater
                  ? report.totalParcelas === 1
                    ? "lembrete quitado"
                    : "lembretes quitados"
                  : report.totalParcelas === 1
                    ? "parcela quitada"
                    : "parcelas quitadas"}
              </p>
            </div>
          </div>

          {/* Seção 1: Datas Pagas e Valores */}
          <section data-testid="simple-report-paid-section">
            <div className="flex items-baseline justify-between mb-2.5">
              <h3 className="text-sm sm:text-base font-bold text-emerald-800">
                Pagamentos Realizados (Datas Pagas e Valores)
              </h3>
              <span className="text-xs text-slate-500 tabular-nums">
                {report.paidEntries.length}{" "}
                {report.paidEntries.length === 1 ? "lançamento" : "lançamentos"}
              </span>
            </div>

            <div className="border border-slate-200 rounded-xl overflow-hidden print:rounded-none print:border-slate-300">
              <table className="w-full text-left border-collapse text-sm print:text-xs">
                <thead>
                  <tr className="bg-emerald-900 text-white text-xs print:bg-slate-100 print:text-slate-900 print:border-b print:border-slate-400">
                    <th className="py-2.5 px-3.5 font-semibold print:py-1.5 print:px-2.5">Data Paga</th>
                    <th className="py-2.5 px-3.5 font-semibold print:py-1.5 print:px-2.5">Referência</th>
                    <th className="py-2.5 px-3.5 font-semibold hidden sm:table-cell print:table-cell print:py-1.5 print:px-2.5">
                      Venc. Original
                    </th>
                    <th className="py-2.5 px-3.5 font-semibold text-right print:py-1.5 print:px-2.5">
                      Valor Pago
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {report.paidEntries.length > 0 ? (
                    report.paidEntries.map((entry) => (
                      <tr
                        key={entry.id}
                        className="border-b border-slate-100 last:border-b-0 odd:bg-white even:bg-slate-50/70 print:border-slate-200 print:even:bg-white"
                      >
                        <td className="py-2.5 px-3.5 font-semibold text-slate-800 tabular-nums whitespace-nowrap print:py-1.5 print:px-2.5 print:text-slate-900">
                          {entry.dataPagamentoLabel}
                        </td>
                        <td className="py-2.5 px-3.5 text-slate-700 print:py-1.5 print:px-2.5 print:text-slate-800">
                          {entry.referencia}
                          <span className="block sm:hidden print:hidden text-[11px] text-slate-400 tabular-nums">
                            Venc.: {entry.dataVencimentoLabel}
                          </span>
                        </td>
                        <td className="py-2.5 px-3.5 text-slate-500 tabular-nums hidden sm:table-cell print:table-cell whitespace-nowrap print:py-1.5 print:px-2.5 print:text-slate-700">
                          {entry.dataVencimentoLabel}
                        </td>
                        <td className="py-2.5 px-3.5 text-right font-semibold text-emerald-700 tabular-nums whitespace-nowrap print:py-1.5 print:px-2.5 print:text-slate-900">
                          {formatCurrency(entry.valor)}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td
                        colSpan={4}
                        className="py-4 px-3.5 text-center text-xs text-slate-500 print:py-2.5"
                      >
                        Nenhum pagamento registrado até o momento.
                      </td>
                    </tr>
                  )}
                </tbody>
                {report.paidEntries.length > 0 && (
                  <tfoot>
                    <tr className="bg-emerald-50 border-t border-emerald-200 font-bold text-emerald-900 text-sm print:bg-slate-50 print:border-t print:border-slate-400 print:text-slate-900 print:text-xs">
                      <td colSpan={3} className="py-2.5 px-3.5 print:py-1.5 print:px-2.5">
                        Total Pago
                      </td>
                      <td className="py-2.5 px-3.5 text-right tabular-nums whitespace-nowrap print:py-1.5 print:px-2.5">
                        {formatCurrency(report.totalPago)}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </section>

          {/* Seção 2: Datas a Serem Pagas e Valores */}
          <section data-testid="simple-report-unpaid-section">
            <div className="flex items-baseline justify-between mb-2.5">
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                Valores a Pagar (Datas a Serem Pagas e Valores)
              </h3>
              <span className="text-xs text-slate-500 tabular-nums">
                {report.unpaidEntries.length}{" "}
                {report.unpaidEntries.length === 1 ? "pendente" : "pendentes"}
              </span>
            </div>

            <div className="border border-slate-200 rounded-xl overflow-hidden print:rounded-none print:border-slate-300">
              <table className="w-full text-left border-collapse text-sm print:text-xs">
                <thead>
                  <tr className="bg-slate-800 text-white text-xs print:bg-slate-100 print:text-slate-900 print:border-b print:border-slate-400">
                    <th className="py-2.5 px-3.5 font-semibold print:py-1.5 print:px-2.5">
                      Data a Pagar
                    </th>
                    <th className="py-2.5 px-3.5 font-semibold print:py-1.5 print:px-2.5">Referência</th>
                    <th className="py-2.5 px-3.5 font-semibold print:py-1.5 print:px-2.5">Situação</th>
                    <th className="py-2.5 px-3.5 font-semibold text-right print:py-1.5 print:px-2.5">
                      Valor a Pagar
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {report.unpaidEntries.length > 0 ? (
                    report.unpaidEntries.map((entry) => {
                      const statusColor =
                        entry.statusKind === "vencido"
                          ? "text-rose-700 font-semibold"
                          : entry.statusKind === "hoje"
                            ? "text-amber-700 font-semibold"
                            : entry.statusKind === "congelado"
                              ? "text-blue-700 font-medium"
                              : "text-slate-600";

                      return (
                        <tr
                          key={entry.id}
                          className="border-b border-slate-100 last:border-b-0 odd:bg-white even:bg-slate-50/70 print:border-slate-200 print:even:bg-white"
                        >
                          <td className="py-2.5 px-3.5 font-semibold text-slate-800 tabular-nums whitespace-nowrap print:py-1.5 print:px-2.5 print:text-slate-900">
                            {entry.dataVencimentoLabel}
                          </td>
                          <td className="py-2.5 px-3.5 text-slate-700 print:py-1.5 print:px-2.5 print:text-slate-800">
                            <span>{entry.referencia}</span>
                            {entry.abatimentosTotal > 0 && (
                              <span className="block text-[11px] text-slate-500 tabular-nums print:text-slate-600">
                                Original: {formatCurrency(entry.valorOriginal)} · Abatido:{" "}
                                {formatCurrency(entry.abatimentosTotal)}
                              </span>
                            )}
                          </td>
                          <td
                            className={`py-2.5 px-3.5 text-xs tabular-nums print:py-1.5 print:px-2.5 ${statusColor}`}
                          >
                            {entry.statusLabel}
                          </td>
                          <td className="py-2.5 px-3.5 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap print:py-1.5 print:px-2.5">
                            {formatCurrency(entry.valorAPagar)}
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td
                        colSpan={4}
                        className="py-4 px-3.5 text-center text-xs text-emerald-700 font-medium print:py-2.5 print:text-slate-700"
                      >
                        Todas as parcelas deste empréstimo estão quitadas.
                      </td>
                    </tr>
                  )}
                </tbody>
                {report.unpaidEntries.length > 0 && (
                  <tfoot>
                    <tr className="bg-amber-50 border-t border-amber-200 font-bold text-amber-900 text-sm print:bg-slate-50 print:border-t print:border-slate-400 print:text-slate-900 print:text-xs">
                      <td colSpan={3} className="py-2.5 px-3.5 print:py-1.5 print:px-2.5">
                        Total a Pagar
                      </td>
                      <td className="py-2.5 px-3.5 text-right tabular-nums whitespace-nowrap print:py-1.5 print:px-2.5">
                        {formatCurrency(report.totalAPagar)}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </section>

          <p className="text-[11px] text-slate-400 text-center pt-2 border-t border-slate-100 print:text-slate-600 print:border-slate-300 print:pt-2">
            GM-Empréstimo · Demonstrativo simplificado de pagamentos e vencimentos.
          </p>
        </div>
      </div>
    </div>
  );
};
