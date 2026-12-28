import React from "react";
import {
  Calendar,
  CalendarPlus,
  ExternalLink,
  MessageSquare,
  Phone,
  Printer,
  QrCode,
  Search,
  Send,
  X,
} from "lucide-react";

export interface AdminCronogramaViewProps {
  clients: any[];
  cronogramaSearch: string;
  setCronogramaSearch: (value: string) => void;
  cronogramaStatusFilter: string;
  setCronogramaStatusFilter: (value: string) => void;
  cronogramaMonth: string;
  setCronogramaMonth: (value: string) => void;
  cronogramaYear: string;
  setCronogramaYear: (value: string) => void;
  safeStorageSet: (key: string, value: string) => void;
  cronogramaData: {
    hiddenByPeriodOrStatusCount: number;
    sampleHiddenDate?: string | null;
  };
  groupedCronograma: Record<string, any[]>;
  diasLembreteAntecipado: any;
  busyActionKeys: Record<string, boolean>;
  handleUpdateParcelaFreezePolicy: (
    simIndex: number,
    parcelaIndex: number,
    cobrar: boolean,
    clientId: string,
  ) => void;
  resolveWhatsAppTargetPhone: (phone: string, type: string) => string;
  buildWhatsAppPaymentMessage: (opts: any) => string;
  formatWhatsAppHref: (phone: string, msg: string) => string;
  handleWhatsAppLinkClick: (
    e: React.MouseEvent<HTMLAnchorElement>,
    phone: string,
    clientName: string,
    msg: string,
  ) => void;
  openManualWhatsAppSend: (clientName: string, msg: string) => void;
  setPixQrModalTarget: (target: any) => void;
  syncingParcelaCalendarKey: string | null;
  handleAddInstallmentToGoogleCalendar: (opts: any) => Promise<void> | void;
  getCustomWhatsAppMessages: (opts: any) => any[];
  openCustomWaMenuKey: string | null;
  setOpenCustomWaMenuKey: (key: string | null) => void;
  handleSelectClient: (client: any) => void;
  setAdminTab: (tab: any) => void;
  parseLocalDate: (dateStr: string) => Date;
  formatDate: (dateStr: string) => string;
  formatISOToBR: (dateStr: string) => string;
  formatCurrency: (val: number) => string;
}

export const AdminCronogramaView: React.FC<AdminCronogramaViewProps> = ({
  clients,
  cronogramaSearch,
  setCronogramaSearch,
  cronogramaStatusFilter,
  setCronogramaStatusFilter,
  cronogramaMonth,
  setCronogramaMonth,
  cronogramaYear,
  setCronogramaYear,
  safeStorageSet,
  cronogramaData,
  groupedCronograma,
  diasLembreteAntecipado,
  busyActionKeys,
  handleUpdateParcelaFreezePolicy,
  resolveWhatsAppTargetPhone,
  buildWhatsAppPaymentMessage,
  formatWhatsAppHref,
  handleWhatsAppLinkClick,
  openManualWhatsAppSend,
  setPixQrModalTarget,
  syncingParcelaCalendarKey,
  handleAddInstallmentToGoogleCalendar,
  getCustomWhatsAppMessages,
  openCustomWaMenuKey,
  setOpenCustomWaMenuKey,
  handleSelectClient,
  setAdminTab,
  parseLocalDate,
  formatDate,
  formatISOToBR,
  formatCurrency,
}) => {
  return (
    <div className="bg-white rounded-2xl shadow-xl p-6 mb-8">
      <div className="flex flex-wrap justify-between items-center gap-3 mb-6">
        <h2 className="text-xl font-bold text-slate-800 flex items-center gap-2">
          <Calendar size={24} className="text-yellow-500" />
          Cronograma de Clientes
        </h2>
        <div className="flex flex-wrap gap-2 print:hidden">
          <div className="relative">
            <Search
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              size={16}
            />
            <input
              type="text"
              value={cronogramaSearch}
              onChange={(e) => setCronogramaSearch(e.target.value)}
              placeholder="Buscar cliente..."
              className="pl-9 pr-8 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-yellow-500 outline-none bg-white w-52"
            />
            {cronogramaSearch && (
              <button
                type="button"
                onClick={() => setCronogramaSearch("")}
                title="Limpar busca"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X size={14} />
              </button>
            )}
          </div>
          <button
            onClick={() => window.print()}
            className="bg-yellow-100 text-yellow-700 p-2 rounded-lg hover:bg-yellow-200 transition-colors flex items-center justify-center"
            title="Salvar PDF/Imprimir"
          >
            <Printer size={20} />
          </button>
          <select
            value={cronogramaStatusFilter}
            onChange={(e) => {
              setCronogramaStatusFilter(e.target.value);
              try {
                safeStorageSet("gm_cronograma_status_filter", e.target.value);
              } catch {}
            }}
            className="px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-yellow-500 outline-none bg-white"
          >
            <option value="all">Todos os Status</option>
            <option value="congeladas">Congeladas</option>
            <option value="vencidas">Vencidas</option>
            <option value="hoje">Vencendo Hoje</option>
            <option value="a_vencer">A Vencer</option>
          </select>
          <select
            value={cronogramaMonth}
            onChange={(e) => {
              setCronogramaMonth(e.target.value);
              try {
                safeStorageSet("gm_cronograma_month", e.target.value);
              } catch {}
            }}
            className="px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-yellow-500 outline-none bg-white"
          >
            <option value="all">Ano Todo</option>
            <option value="01">Janeiro</option>
            <option value="02">Fevereiro</option>
            <option value="03">Março</option>
            <option value="04">Abril</option>
            <option value="05">Maio</option>
            <option value="06">Junho</option>
            <option value="07">Julho</option>
            <option value="08">Agosto</option>
            <option value="09">Setembro</option>
            <option value="10">Outubro</option>
            <option value="11">Novembro</option>
            <option value="12">Dezembro</option>
          </select>
          <select
            value={cronogramaYear}
            onChange={(e) => {
              setCronogramaYear(e.target.value);
              try {
                safeStorageSet("gm_cronograma_year", e.target.value);
              } catch {}
            }}
            className="px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-yellow-500 outline-none bg-white"
          >
            <option value="all">Todos os Anos</option>
            <option value="2024">2024</option>
            <option value="2025">2025</option>
            <option value="2026">2026</option>
            <option value="2027">2027</option>
            <option value="2028">2028</option>
            <option value="2029">2029</option>
            <option value="2030">2030</option>
          </select>
        </div>
      </div>

      {cronogramaSearch.trim() && cronogramaData.hiddenByPeriodOrStatusCount > 0 && (
        <div className="mb-6 p-3 rounded-xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-3 text-sm print:hidden">
          <span className="text-amber-900">
            Encontramos{" "}
            <strong>{cronogramaData.hiddenByPeriodOrStatusCount}</strong>{" "}
            parcela(s) para &ldquo;{cronogramaSearch.trim()}&rdquo; em outro
            mês/ano ou status
            {cronogramaData.sampleHiddenDate
              ? ` (ex.: ${formatDate(cronogramaData.sampleHiddenDate)})`
              : ""}
            .
          </span>
          <button
            type="button"
            onClick={() => {
              setCronogramaStatusFilter("all");
              setCronogramaMonth("all");
              setCronogramaYear("all");
              safeStorageSet("gm_cronograma_status_filter", "all");
              safeStorageSet("gm_cronograma_month", "all");
              safeStorageSet("gm_cronograma_year", "all");
            }}
            className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold text-xs transition-colors"
          >
            Ver todos os meses e anos
          </button>
        </div>
      )}

      {Object.keys(groupedCronograma).length > 0 ? (
        <div className="space-y-8">
          {Object.entries(groupedCronograma).map(
            ([date, parcelas]: [string, any[]]) => {
              const hoje = new Date();
              hoje.setHours(0, 0, 0, 0);
              const vencimento = parseLocalDate(date);
              vencimento.setHours(0, 0, 0, 0);

              const isVencida = vencimento < hoje;
              const isVencendoHoje = vencimento.getTime() === hoje.getTime();

              const diffParaVencimento = vencimento.getTime() - hoje.getTime();
              const diasParaVencimento = Math.round(
                diffParaVencimento / (1000 * 60 * 60 * 24),
              );
              const maxDiasAntecipado = Math.min(
                60,
                Math.max(
                  1,
                  parseInt(String(diasLembreteAntecipado || "3"), 10) || 3,
                ),
              );
              const isPreVencimento =
                diasParaVencimento >= 1 &&
                diasParaVencimento <= maxDiasAntecipado;

              let dateLabel = formatDate(date);
              let dateColor = "text-slate-700 bg-slate-100";

              const allFrozen =
                parcelas.length > 0 &&
                parcelas.every((p: any) => Boolean(p.isCongeladoEfetivo));

              if (cronogramaStatusFilter === "congeladas" || allFrozen) {
                dateLabel += " (Congeladas)";
                dateColor = "text-blue-800 bg-blue-100 border-blue-200";
              } else if (isVencendoHoje) {
                dateLabel += " (Vence Hoje)";
                dateColor = "text-yellow-800 bg-yellow-100 border-yellow-200";
              } else if (isVencida) {
                dateLabel += " (Vencida)";
                dateColor = "text-red-800 bg-red-100 border-red-200";
              } else if (isPreVencimento) {
                dateLabel += ` (Vence em ${diasParaVencimento} dia${diasParaVencimento > 1 ? "s" : ""})`;
                dateColor = "text-blue-800 bg-blue-100 border-blue-200";
              } else {
                dateLabel += " (A Vencer)";
                dateColor = "text-blue-800 bg-blue-100 border-blue-200";
              }

              return (
                <div
                  key={date}
                  className="border border-slate-200 rounded-xl overflow-hidden"
                >
                  <div
                    className={`px-6 py-3 border-b font-semibold flex items-center gap-2 ${dateColor}`}
                  >
                    <Calendar size={18} />
                    {dateLabel}
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200">
                          <th className="py-3 px-6 font-semibold text-slate-700">
                            Cliente
                          </th>
                          <th className="py-3 px-6 font-semibold text-slate-700">
                            Telefone
                          </th>
                          <th className="py-3 px-6 font-semibold text-slate-700">
                            Parcela / Lembrete
                          </th>
                          <th className="py-3 px-6 font-semibold text-slate-700">
                            Status
                          </th>
                          <th className="py-3 px-6 font-semibold text-slate-700">
                            Valor
                          </th>
                          <th className="py-3 px-6 font-semibold text-slate-700 text-right print:hidden">
                            Ação
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {parcelas.map((p, idx) => (
                          <tr
                            key={idx}
                            className="border-b border-slate-100 hover:bg-slate-50 transition-colors"
                          >
                            <td className="py-3 px-6 font-medium text-slate-800">
                              {p.clientName}
                            </td>
                            <td className="py-3 px-6 text-slate-600">
                              {p.clientPhone}
                            </td>
                            <td className="py-3 px-6 text-slate-600">
                              {p.prazo === "abater" ? "Lembrete" : p.numero}
                            </td>
                            <td className="py-3 px-6">
                              {p.isCongeladoEfetivo ? (
                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-100 text-blue-800 border border-blue-200 whitespace-nowrap">
                                  {p.isCongelado7DiasAtivo && p.freezeEndDateISO
                                    ? `❄️ ${p.isManualFrozen ? "Congelada (7d" : "Congelada 40% ("} até ${formatISOToBR(p.freezeEndDateISO)})`
                                    : `❄️ Congeladas${p.dataCongelamento ? ` (${formatDate(p.dataCongelamento)})` : ""}`}
                                </span>
                              ) : isVencendoHoje ? (
                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-yellow-100 text-yellow-800 border border-yellow-200 whitespace-nowrap">
                                  Vence Hoje
                                </span>
                              ) : isVencida ? (
                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-800 border border-red-200 whitespace-nowrap">
                                  Vencida ({p.diasAtraso}d
                                  {p.isPrazo7DiasVencido ? " · Pós-7d" : ""})
                                </span>
                              ) : (
                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200 whitespace-nowrap">
                                  A Vencer
                                </span>
                              )}
                              {(p.isCongeladoEfetivo ||
                                p.isPrazo7DiasVencido ||
                                Boolean(p.jurosCongelados) ||
                                Boolean(p.isCongelamento) ||
                                Boolean(p.freezeStartDateISO)) && (
                                <div className="mt-1">
                                  <button
                                    type="button"
                                    disabled={Boolean(
                                      busyActionKeys[
                                        `freeze:${p.clientId}:${p.simIndex}:${p.parcelaIndex}`
                                      ],
                                    )}
                                    onClick={() =>
                                      handleUpdateParcelaFreezePolicy(
                                        p.simIndex,
                                        p.parcelaIndex,
                                        !p.calcDetails?.cobrarJurosApos7Dias,
                                        p.clientId,
                                      )
                                    }
                                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
                                      p.calcDetails?.cobrarJurosApos7Dias !==
                                      false
                                        ? "bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100"
                                        : "bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100"
                                    }`}
                                    title="Clique para alternar se os juros diários serão cobrados após os 7 dias"
                                  >
                                    <span>
                                      {p.calcDetails?.cobrarJurosApos7Dias !==
                                      false
                                        ? "Pós-7d: Cobrar juros"
                                        : "Pós-7d: Sem juros"}
                                    </span>
                                  </button>
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-6 text-slate-600">
                              {formatCurrency(p.valorRestante)}
                            </td>
                            <td className="py-3 px-6 text-right print:hidden">
                              <div className="flex items-center justify-end gap-2">
                                {(() => {
                                  const cronoWa = (() => {
                                    if (p.isCongeladoEfetivo) {
                                      return {
                                        phone: resolveWhatsAppTargetPhone(
                                          p.clientPhone,
                                          "congelado",
                                        ),
                                        msg: buildWhatsAppPaymentMessage({
                                          type: "congelado",
                                          cliente: p.clientName,
                                          p,
                                          sim: p.sim,
                                          client: p.client,
                                          prazo: p.prazo,
                                          valor: p.valorRestante,
                                          valorDivida: p.valorComJuros,
                                          dataStr:
                                            p.freezeStartDateISO ||
                                            p.dataCongelamento ||
                                            p.dataVencimento,
                                        }),
                                      };
                                    }
                                    if (isVencendoHoje) {
                                      return {
                                        phone: resolveWhatsAppTargetPhone(
                                          p.clientPhone,
                                          "vence_hoje",
                                        ),
                                        msg: buildWhatsAppPaymentMessage({
                                          type: "vence_hoje",
                                          cliente: p.clientName,
                                          p,
                                          sim: p.sim,
                                          client: p.client,
                                          prazo: p.prazo,
                                          valor: p.valorRestante,
                                          dataStr: p.dataVencimento,
                                        }),
                                      };
                                    }
                                    if (isPreVencimento) {
                                      return {
                                        phone: resolveWhatsAppTargetPhone(
                                          p.clientPhone,
                                          "pre_vencimento",
                                        ),
                                        msg: buildWhatsAppPaymentMessage({
                                          type: "pre_vencimento",
                                          cliente: p.clientName,
                                          p,
                                          sim: p.sim,
                                          client: p.client,
                                          prazo: p.prazo,
                                          valor: p.valorRestante,
                                          dias: diasParaVencimento,
                                          dataStr: p.dataVencimento,
                                        }),
                                      };
                                    }
                                    if (isVencida) {
                                      return {
                                        phone: resolveWhatsAppTargetPhone(
                                          p.clientPhone,
                                          "vencido",
                                        ),
                                        msg: buildWhatsAppPaymentMessage({
                                          type: "vencido",
                                          cliente: p.clientName,
                                          p,
                                          sim: p.sim,
                                          client: p.client,
                                          prazo: p.prazo,
                                          valor: p.valorRestante,
                                          valorDivida: p.valorComJuros,
                                          dias: p.diasAtraso,
                                          dataStr: p.dataVencimento,
                                        }),
                                      };
                                    }
                                    return {
                                      phone: resolveWhatsAppTargetPhone(
                                        p.clientPhone,
                                        "a_vencer",
                                      ),
                                      msg: buildWhatsAppPaymentMessage({
                                        type: "a_vencer",
                                        cliente: p.clientName,
                                        p,
                                        sim: p.sim,
                                        client: p.client,
                                        prazo: p.prazo,
                                        valor: p.valorRestante,
                                        dataStr: p.dataVencimento,
                                      }),
                                    };
                                  })();
                                  return (
                                    <>
                                      <a
                                        href={formatWhatsAppHref(
                                          cronoWa.phone,
                                          cronoWa.msg,
                                        )}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        onClick={(e) =>
                                          handleWhatsAppLinkClick(
                                            e,
                                            cronoWa.phone,
                                            p.clientName,
                                            cronoWa.msg,
                                          )
                                        }
                                        className="text-green-600 hover:text-green-800 p-1 rounded-full hover:bg-green-50 transition-colors"
                                        title="Notificar via WhatsApp Business"
                                      >
                                        <Phone size={18} />
                                      </a>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          openManualWhatsAppSend(
                                            p.clientName,
                                            cronoWa.msg,
                                          )
                                        }
                                        className="text-emerald-700 hover:text-emerald-900 p-1 rounded-full hover:bg-emerald-50 transition-colors"
                                        title="Digitar número manual e enviar mensagem"
                                      >
                                        <Send size={15} />
                                      </button>
                                    </>
                                  );
                                })()}
                                {!p.paga &&
                                  p.status !== "pago" &&
                                  Number(p.valorRestante || 0) > 0 && (
                                    <button
                                      type="button"
                                      data-testid={`crono-qr-pix-btn-${p.clientId}-${p.simIndex}-${p.parcelaIndex}`}
                                      onClick={() =>
                                        setPixQrModalTarget({
                                          clientName: p.clientName,
                                          clientPhone: p.clientPhone,
                                          referencia:
                                            p.prazo === "abater"
                                              ? `Lembrete #${p.numero}`
                                              : `Parcela #${p.numero}`,
                                          dataVencimentoLabel: formatDate(
                                            p.dataVencimento,
                                          ),
                                          diasAtraso: Number(p.diasAtraso || 0),
                                          valor: Number(p.valorRestante || 0),
                                          txidHint: `${p.prazo === "abater" ? "LEM" : "PAR"}${p.numero || 1}`,
                                          tone: p.isCongeladoEfetivo
                                            ? "frozen"
                                            : isVencendoHoje
                                              ? "today"
                                              : isVencida
                                                ? "overdue"
                                                : "upcoming",
                                          statusLabel: p.isCongeladoEfetivo
                                            ? p.isCongelado7DiasAtivo &&
                                              p.freezeEndDateISO
                                              ? `Juros congelados até ${formatISOToBR(p.freezeEndDateISO)}`
                                              : "Juros congelados"
                                            : isVencendoHoje
                                              ? "Vence hoje"
                                              : isVencida
                                                ? undefined
                                                : isPreVencimento
                                                  ? `Vence em ${diasParaVencimento} ${diasParaVencimento === 1 ? "dia" : "dias"}`
                                                  : "Parcela a vencer",
                                        })
                                      }
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-300 transition-colors whitespace-nowrap shrink-0"
                                      title="Gerar QR Code e código Pix copia-e-cola para esta cobrança"
                                    >
                                      <QrCode size={13} />
                                      <span>QR Pix</span>
                                    </button>
                                  )}
                                {!p.paga &&
                                  p.status !== "pago" &&
                                  (p.googleCalendarEventId ? (
                                    p.googleCalendarHtmlLink ? (
                                      <a
                                        href={p.googleCalendarHtmlLink}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold bg-sky-50 text-sky-800 hover:bg-sky-100 border border-sky-200 transition-colors whitespace-nowrap shrink-0"
                                        title="Salvo no Google Agenda — abrir"
                                      >
                                        <ExternalLink size={12} />
                                        <span>Na Agenda</span>
                                      </a>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold bg-sky-50 text-sky-800 border border-sky-200 whitespace-nowrap shrink-0">
                                        Na Agenda
                                      </span>
                                    )
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={
                                        syncingParcelaCalendarKey ===
                                        `crono:${p.clientId}:${p.simIndex}:${p.parcelaIndex}`
                                      }
                                      onClick={() =>
                                        void handleAddInstallmentToGoogleCalendar(
                                          {
                                            uniqueKey: `crono:${p.clientId}:${p.simIndex}:${p.parcelaIndex}`,
                                            clientId: p.clientId,
                                            simIndex: p.simIndex,
                                            parcelaIndex: p.parcelaIndex,
                                            clientName: p.clientName,
                                            clientPhone: p.clientPhone,
                                            referencia:
                                              p.prazo === "abater"
                                                ? `Lembrete #${p.numero}`
                                                : `Parcela #${p.numero}`,
                                            dateISO: p.dataVencimento,
                                            valor: Number(p.valorRestante || 0),
                                            statusLabel: isVencendoHoje
                                              ? "Vence hoje"
                                              : isVencida
                                                ? `Vencida (${p.diasAtraso}d)`
                                                : "Parcela a vencer",
                                          },
                                        )
                                      }
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold bg-sky-50 text-sky-800 hover:bg-sky-100 border border-sky-200 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
                                      title="Adicionar vencimento desta parcela ao Google Agenda"
                                    >
                                      <CalendarPlus size={13} />
                                      <span>
                                        {syncingParcelaCalendarKey ===
                                        `crono:${p.clientId}:${p.simIndex}:${p.parcelaIndex}`
                                          ? "..."
                                          : "Agenda"}
                                      </span>
                                    </button>
                                  ))}
                                {(() => {
                                  const customMsgs = getCustomWhatsAppMessages({
                                    cliente: p.clientName,
                                    p,
                                    sim: p.sim,
                                    client: p.client,
                                    prazo: p.prazo,
                                    valor: p.valorRestante,
                                    valorDivida: p.valorComJuros,
                                    dias: isVencida
                                      ? p.diasAtraso
                                      : Math.max(0, diasParaVencimento),
                                    dataStr: p.isCongeladoEfetivo
                                      ? p.freezeStartDateISO ||
                                        p.dataCongelamento ||
                                        p.dataVencimento
                                      : p.dataVencimento,
                                    clientPhoneOverride: p.clientPhone,
                                  });
                                  if (customMsgs.length === 0) return null;
                                  const menuKey = `crono-${p.clientId}-${p.simIndex}-${p.parcelaIndex}`;
                                  const isOpen =
                                    openCustomWaMenuKey === menuKey;
                                  return (
                                    <div className="relative">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setOpenCustomWaMenuKey(
                                            isOpen ? null : menuKey,
                                          )
                                        }
                                        className="text-slate-600 hover:text-emerald-700 p-1 rounded-full hover:bg-slate-100 transition-colors"
                                        title="Enviar outro modelo personalizado via WhatsApp"
                                      >
                                        <MessageSquare size={16} />
                                      </button>
                                      {isOpen && (
                                        <div className="absolute right-0 mt-1 w-56 bg-white border border-slate-200 rounded-xl shadow-lg z-30 py-1 text-left">
                                          <div className="px-3 py-1.5 text-[11px] font-semibold text-slate-500 border-b border-slate-100">
                                            Modelos Personalizados
                                          </div>
                                          {customMsgs.map((cm) => (
                                            <a
                                              key={cm.id}
                                              href={formatWhatsAppHref(
                                                cm.phone,
                                                cm.message,
                                              )}
                                              target="_blank"
                                              rel="noopener noreferrer"
                                              onClick={(e) => {
                                                setOpenCustomWaMenuKey(null);
                                                handleWhatsAppLinkClick(
                                                  e,
                                                  cm.phone,
                                                  p.clientName,
                                                  cm.message,
                                                );
                                              }}
                                              className="flex items-center justify-between gap-2 px-3 py-2 text-xs text-slate-700 hover:bg-emerald-50 hover:text-emerald-800 transition-colors"
                                            >
                                              <div className="min-w-0">
                                                <div className="truncate font-medium">
                                                  {cm.label}
                                                </div>
                                                {cm.hasCustomPhone && (
                                                  <div className="text-[10px] text-slate-500 tabular-nums truncate">
                                                    Para: {cm.phone}
                                                  </div>
                                                )}
                                              </div>
                                              <Phone
                                                size={12}
                                                className="text-emerald-600 shrink-0"
                                              />
                                            </a>
                                          ))}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })()}
                                <button
                                  onClick={() => {
                                    const client = clients.find(
                                      (c) => c.id === p.clientId,
                                    );
                                    if (client) {
                                      handleSelectClient(client);
                                      setAdminTab("clientes");
                                    }
                                  }}
                                  className="text-indigo-600 hover:text-indigo-900 font-medium text-sm"
                                >
                                  Ver Cliente
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                        <tr className="bg-slate-50 font-bold border-t-2 border-slate-200">
                          <td
                            colSpan={4}
                            className="py-3 px-6 text-right text-slate-800"
                          >
                            Total a Receber no Dia:
                          </td>
                          <td className="py-3 px-6 text-slate-800">
                            {formatCurrency(
                              parcelas.reduce(
                                (acc, p) => acc + (p.valorRestante || 0),
                                0,
                              ),
                            )}
                          </td>
                          <td className="print:hidden"></td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            },
          )}
        </div>
      ) : (
        <div className="p-12 text-center flex flex-col items-center justify-center">
          <Calendar size={64} className="text-slate-300 mb-4" />
          <h3 className="text-xl font-medium text-slate-700 mb-2">
            Nenhuma parcela encontrada
          </h3>
          <p className="text-slate-500">
            Não há vencimentos para os filtros selecionados.
          </p>
        </div>
      )}
    </div>
  );
};
