import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

const addPdfHeaderAndFooters = (
  doc: jsPDF,
  title: string,
  subtitle: string,
  extraLine?: string,
) => {
  const pageWidth = doc.internal.pageSize.getWidth();

  // Top accent bar
  doc.setFillColor(234, 179, 8); // yellow-500
  doc.rect(0, 0, pageWidth, 3, "F");

  // Brand + title
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42); // slate-900
  doc.text(title, 14, 15);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105); // slate-600
  doc.text(subtitle, 14, 21);

  let nextY = 25;
  if (extraLine) {
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139); // slate-500
    doc.text(extraLine, 14, nextY);
    nextY += 4;
  }

  // Divider line
  doc.setDrawColor(226, 232, 240); // slate-200
  doc.setLineWidth(0.4);
  doc.line(14, nextY, pageWidth - 14, nextY);

  return nextY + 5;
};

const addPageFooters = (doc: jsPDF, footerLeft: string) => {
  const pageCount = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.line(14, pageHeight - 12, pageWidth - 14, pageHeight - 12);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(footerLeft, 14, pageHeight - 7);
    doc.text(`Página ${i} de ${pageCount}`, pageWidth - 14, pageHeight - 7, {
      align: "right",
    });
  }
};

const getNowFormatted = () => {
  const now = new Date();
  return `${now.toLocaleDateString("pt-BR")} às ${now.toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  })}`;
};

const getTipoLabel = (tipo: string) => {
  switch (tipo) {
    case "aporte":
      return "Aporte";
    case "entrada":
      return "Entrada";
    case "entrada_prevista":
      return "Previsto";
    case "saida":
      return "Saída";
    case "renegociado":
      return "Renegociado";
    case "despesa_fixa":
      return "Despesa Fixa";
    case "despesa_prevista":
      return "Despesa Prevista";
    default:
      return "Retirada";
  }
};

export interface FluxoPdfSummary {
  saldo: number;
  fundoDeCaixa: number;
  monthEntradas: number;
  monthPendentes: number;
  monthInadimplencia: number;
  monthSaidas: number;
  monthRetiradas: number;
  monthDespesasPrevistas: number;
  monthAportes: number;
  monthRenegociados: number;
}

export interface ExportFluxoCaixaPDFParams {
  periodLabel: string;
  filePeriod: string;
  typeFilterLabel: string;
  summary: FluxoPdfSummary;
  transactions: any[];
  formatCurrency: (value: number) => string;
  formatDate: (dateString: string) => string;
}

export const exportFluxoCaixaPDF = ({
  periodLabel,
  filePeriod,
  typeFilterLabel,
  summary,
  transactions,
  formatCurrency,
  formatDate,
}: ExportFluxoCaixaPDFParams) => {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });

  let cursorY = addPdfHeaderAndFooters(
    doc,
    "GM-Empréstimo · Resumo Financeiro (Fluxo de Caixa)",
    `Período: ${periodLabel}  |  Filtro: ${typeFilterLabel}  |  Emitido em: ${getNowFormatted()}`,
  );

  // Section 1: Summary KPIs
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(30, 41, 59);
  doc.text("Resumo Financeiro Consolidado", 14, cursorY);
  cursorY += 3;

  autoTable(doc, {
    startY: cursorY,
    margin: { left: 14, right: 14 },
    head: [["Indicador Financeiro", "Valor", "Indicador Financeiro", "Valor"]],
    body: [
      [
        "Fundo de Caixa (Saldo do Período)",
        formatCurrency(summary.saldo),
        "Fundo de Caixa Acumulado",
        formatCurrency(summary.fundoDeCaixa),
      ],
      [
        "Entradas Efetivadas",
        formatCurrency(summary.monthEntradas),
        "Aportes no Período",
        formatCurrency(summary.monthAportes),
      ],
      [
        "Entradas Pendentes (A Receber)",
        formatCurrency(summary.monthPendentes),
        "Inadimplências no Período",
        formatCurrency(summary.monthInadimplencia),
      ],
      [
        "Saídas de Empréstimos",
        formatCurrency(summary.monthSaidas),
        "Despesas Efetivadas (Retiradas)",
        formatCurrency(summary.monthRetiradas),
      ],
      [
        "Despesas Previstas",
        formatCurrency(summary.monthDespesasPrevistas),
        "Renegociados / Abater (Sem saída)",
        formatCurrency(summary.monthRenegociados),
      ],
    ],
    theme: "grid",
    styles: {
      fontSize: 8.5,
      cellPadding: 2.5,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.25,
    },
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      fontSize: 8.5,
    },
    columnStyles: {
      0: { cellWidth: 53, fontStyle: "bold", fillColor: [248, 250, 252] },
      1: { cellWidth: 38, halign: "right", fontStyle: "bold" },
      2: { cellWidth: 53, fontStyle: "bold", fillColor: [248, 250, 252] },
      3: { cellWidth: 38, halign: "right", fontStyle: "bold" },
    },
    didParseCell: (data) => {
      if (data.section === "body" && data.row.index === 0 && data.column.index === 1) {
        data.cell.styles.textColor =
          summary.saldo >= 0 ? [29, 78, 216] : [190, 18, 60];
      }
    },
  });

  cursorY = ((doc as any).lastAutoTable?.finalY || cursorY + 40) + 8;

  // Section 2: Detailed Transactions
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(30, 41, 59);
  doc.text(
    `Histórico de Movimentações (${transactions.length} ${transactions.length === 1 ? "registro" : "registros"})`,
    14,
    cursorY,
  );
  cursorY += 3;

  const txRows =
    transactions.length > 0
      ? transactions.map((t: any) => {
          const dateClean = (t.data || "").split("T")[0];
          const formattedDate = dateClean ? formatDate(dateClean) : "-";
          const isPositive = ["entrada", "aporte", "entrada_prevista"].includes(
            t.tipo,
          );
          const isRenegociado = t.tipo === "renegociado";
          const valorStr = `${isPositive ? "+ " : isRenegociado ? "" : "- "}${formatCurrency(Number(t.valor || 0))}`;
          const saldoStr =
            t.tipo === "entrada_prevista" || isRenegociado
              ? "-"
              : formatCurrency(Number(t.saldoApos || 0));
          const descFull = t.detalhes
            ? `${t.descricao || ""}\n${t.detalhes}`
            : t.descricao || "-";

          return [formattedDate, getTipoLabel(t.tipo), descFull, valorStr, saldoStr];
        })
      : [
          [
            "-",
            "-",
            "Nenhuma movimentação registrada para o período e filtro selecionados.",
            "-",
            "-",
          ],
        ];

  autoTable(doc, {
    startY: cursorY,
    margin: { left: 14, right: 14, bottom: 18 },
    head: [["Data", "Tipo", "Descrição Detalhada", "Valor", "Saldo Após"]],
    body: txRows,
    theme: "striped",
    styles: {
      fontSize: 8,
      cellPadding: 2.3,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      valign: "middle",
    },
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      fontSize: 8.5,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 34 },
      1: { cellWidth: 26, fontStyle: "bold" },
      2: { cellWidth: 68 },
      3: { cellWidth: 27, halign: "right", fontStyle: "bold" },
      4: { cellWidth: 27, halign: "right" },
    },
    didParseCell: (data) => {
      if (data.section === "body" && transactions.length > 0 && data.column.index === 3) {
        const text = String(data.cell.raw || "");
        if (text.startsWith("+")) {
          data.cell.styles.textColor = [5, 150, 105];
        } else if (text.startsWith("-")) {
          data.cell.styles.textColor = [225, 29, 72];
        } else {
          data.cell.styles.textColor = [79, 70, 229];
        }
      }
    },
  });

  addPageFooters(doc, `GM-Empréstimo · Fluxo de Caixa (${periodLabel})`);
  doc.save(`fluxo-caixa-${filePeriod}.pdf`);
};

export interface LembretesPdfSummary {
  totalCount: number;
  totalValor: number;
  pendentesCount: number;
  pendentesValor: number;
  vencidosCount: number;
  vencidosValor: number;
  pagosCount: number;
  pagosValor: number;
}

export interface ExportLembretesPDFParams {
  scopeLabel: string;
  periodLabel: string;
  statusLabel: string;
  clientFilterLabel: string;
  summary: LembretesPdfSummary;
  items: any[];
  formatCurrency: (value: number) => string;
  formatDate: (dateString: string) => string;
  getPrazoLabel: (prazo: string) => string;
}

export const exportLembretesPDF = ({
  scopeLabel,
  periodLabel,
  statusLabel,
  clientFilterLabel,
  summary,
  items,
  formatCurrency,
  formatDate,
  getPrazoLabel,
}: ExportLembretesPDFParams) => {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });

  let cursorY = addPdfHeaderAndFooters(
    doc,
    "GM-Empréstimo · Lembretes Agendados",
    `Escopo: ${scopeLabel}  |  Período: ${periodLabel}  |  Status: ${statusLabel}`,
    `Cliente: ${clientFilterLabel}  |  Emitido em: ${getNowFormatted()}`,
  );

  // Section 1: Summary Strip
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(30, 41, 59);
  doc.text("Resumo Consolidado", 14, cursorY);
  cursorY += 3;

  const filteredTotalValor = items.reduce(
    (acc: number, item: any) => acc + Number(item.valorRestante || 0),
    0,
  );

  autoTable(doc, {
    startY: cursorY,
    margin: { left: 14, right: 14 },
    head: [
      [
        "Total no Período",
        "Pendentes (A Receber)",
        "Vencidos (Em Atraso)",
        "Pagos",
      ],
    ],
    body: [
      [
        `${formatCurrency(summary.totalValor)}\n(${summary.totalCount} ${summary.totalCount === 1 ? "item" : "itens"})`,
        `${formatCurrency(summary.pendentesValor)}\n(${summary.pendentesCount} ${summary.pendentesCount === 1 ? "pendente" : "pendentes"})`,
        `${formatCurrency(summary.vencidosValor)}\n(${summary.vencidosCount} ${summary.vencidosCount === 1 ? "vencido" : "vencidos"})`,
        `${formatCurrency(summary.pagosValor)}\n(${summary.pagosCount} ${summary.pagosCount === 1 ? "pago" : "pagos"})`,
      ],
    ],
    theme: "grid",
    styles: {
      fontSize: 8.5,
      cellPadding: 2.5,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.25,
      fontStyle: "bold",
    },
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: [255, 255, 255],
      fontSize: 8.5,
    },
    columnStyles: {
      0: { cellWidth: 45.5 },
      1: { cellWidth: 45.5, textColor: [180, 83, 9] },
      2: { cellWidth: 45.5, textColor: [185, 28, 28] },
      3: { cellWidth: 45.5, textColor: [4, 120, 87] },
    },
  });

  cursorY = ((doc as any).lastAutoTable?.finalY || cursorY + 25) + 8;

  // Section 2: Filtered Reminders Table
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(30, 41, 59);
  doc.text(
    `Lista de Lembretes Filtrados (${items.length} ${items.length === 1 ? "registro" : "registros"} · ${formatCurrency(filteredTotalValor)})`,
    14,
    cursorY,
  );
  cursorY += 3;

  const getReminderStatusText = (item: any) => {
    if (item.statusKey === "pago") return "Pago";
    if (item.statusKey === "congelado") {
      return item.dataCongelamento
        ? `Congelado\nAté ${formatDate(item.dataCongelamento)}`
        : "Congelado";
    }
    if (item.statusKey === "hoje") return "Vence Hoje";
    if (item.statusKey === "vencido") {
      return `Vencido\n${item.diasAtraso} ${item.diasAtraso === 1 ? "dia" : "dias"} de atraso`;
    }
    return item.isPreVencimento
      ? `A Vencer\nEm ${item.diasParaVencimento} ${item.diasParaVencimento === 1 ? "dia" : "dias"}`
      : "A Vencer";
  };

  const rows =
    items.length > 0
      ? items.map((item: any) => {
          const subVenc =
            item.isPago && item.dataPagamento
              ? `Pago em ${formatDate(item.dataPagamento)}`
              : item.modoLembrete === "quinto_dia_util" ||
                  item.prazo === "quinto_dia_util"
                ? "5º Dia Útil"
                : "Vencimento agendado";
          const vencCell = `${formatDate(item.dataVencimentoClean)}\n${subVenc}`;

          const clientSub = [item.clientCpf, item.clientPhone]
            .filter(Boolean)
            .join(" · ");
          const clientCell = clientSub
            ? `${item.clientName}\n${clientSub}`
            : item.clientName;

          const refTitle =
            item.prazo === "abater"
              ? `Lembrete #${item.numero}`
              : `Parcela #${item.numero}`;
          const refSub = `${getPrazoLabel(item.prazo)}${item.isRenegociacao ? " · Renegociação" : ""}`;
          const refCell = `${refTitle}\n${refSub}`;

          const statusCell = getReminderStatusText(item);
          const valorCell = formatCurrency(Number(item.valorRestante || 0));

          return [vencCell, clientCell, refCell, statusCell, valorCell];
        })
      : [
          [
            "-",
            "Nenhum lembrete encontrado para os filtros selecionados.",
            "-",
            "-",
            "-",
          ],
        ];

  autoTable(doc, {
    startY: cursorY,
    margin: { left: 14, right: 14, bottom: 18 },
    head: [["Vencimento", "Cliente", "Referência", "Status", "Valor"]],
    body: rows,
    foot:
      items.length > 0
        ? [
            [
              `Total Filtrado (${items.length} ${items.length === 1 ? "item" : "itens"})`,
              "",
              "",
              "",
              formatCurrency(filteredTotalValor),
            ],
          ]
        : undefined,
    theme: "striped",
    styles: {
      fontSize: 8,
      cellPadding: 2.3,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      valign: "middle",
    },
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      fontSize: 8.5,
    },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: "bold",
      fontSize: 8.5,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 34 },
      1: { cellWidth: 52 },
      2: { cellWidth: 36 },
      3: { cellWidth: 32, fontStyle: "bold" },
      4: { cellWidth: 28, halign: "right", fontStyle: "bold" },
    },
    didParseCell: (data) => {
      if (data.section === "foot" && data.column.index === 4) {
        data.cell.styles.halign = "right";
      }
      if (data.section === "body" && items.length > 0 && data.column.index === 3) {
        const status = items[data.row.index]?.statusKey;
        if (status === "pago") data.cell.styles.textColor = [4, 120, 87];
        else if (status === "vencido") data.cell.styles.textColor = [185, 28, 28];
        else if (status === "hoje") data.cell.styles.textColor = [180, 83, 9];
        else if (status === "congelado") data.cell.styles.textColor = [29, 78, 216];
      }
    },
  });

  addPageFooters(doc, `GM-Empréstimo · Lembretes Agendados (${periodLabel})`);
  const dateStamp = new Date().toISOString().split("T")[0];
  doc.save(`lembretes-agendados-${dateStamp}.pdf`);
};

export interface ExportEmprestimoSimplificadoPDFParams {
  report: import("./loanReport").SimplifiedLoanReportData;
  formatCurrency: (value: number) => string;
}

export const exportEmprestimoSimplificadoPDF = ({
  report,
  formatCurrency,
}: ExportEmprestimoSimplificadoPDFParams) => {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });

  const clientMeta = [
    `Cliente: ${report.clientName}`,
    report.clientCpf ? `CPF: ${report.clientCpf}` : "",
    report.clientPhone ? `Tel: ${report.clientPhone}` : "",
  ]
    .filter(Boolean)
    .join("  |  ");

  const loanMeta = [
    `${report.loanTitle} (${report.prazoLabel}${report.isRenegociacao ? " · Renegociação" : ""})`,
    `Início: ${report.startDateLabel}`,
    `Emitido em: ${getNowFormatted()}`,
  ].join("  |  ");

  let cursorY = addPdfHeaderAndFooters(
    doc,
    "GM-Empréstimo · Relatório Simplificado de Empréstimo",
    clientMeta,
    loanMeta,
  );

  // Resumo Consolidado
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(30, 41, 59);
  doc.text("Resumo do Empréstimo", 14, cursorY);
  cursorY += 3;

  const progressLabel = `${report.paidParcelasCount} de ${report.totalParcelas} ${
    report.isAbater
      ? report.totalParcelas === 1
        ? "lembrete pago"
        : "lembretes pagos"
      : report.totalParcelas === 1
        ? "parcela paga"
        : "parcelas pagas"
  }`;

  autoTable(doc, {
    startY: cursorY,
    margin: { left: 14, right: 14 },
    head: [["Total Já Pago", "Total a Pagar", "Situação"]],
    body: [
      [
        formatCurrency(report.totalPago),
        formatCurrency(report.totalAPagar),
        progressLabel,
      ],
    ],
    theme: "grid",
    styles: {
      fontSize: 9,
      cellPadding: 2.8,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.25,
      fontStyle: "bold",
    },
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: [255, 255, 255],
      fontSize: 8.5,
    },
    columnStyles: {
      0: { cellWidth: 55, textColor: [4, 120, 87] },
      1: {
        cellWidth: 55,
        textColor: report.totalAPagar > 0 ? [180, 83, 9] : [4, 120, 87],
      },
      2: { cellWidth: 72 },
    },
  });

  cursorY = ((doc as any).lastAutoTable?.finalY || cursorY + 22) + 8;

  // Tabela 1: Pagamentos Realizados (Datas Pagas e Valores)
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(4, 120, 87);
  doc.text(
    `Pagamentos Realizados — Datas Pagas e Valores (${report.paidEntries.length})`,
    14,
    cursorY,
  );
  cursorY += 3;

  const paidRows =
    report.paidEntries.length > 0
      ? report.paidEntries.map((item) => [
          item.dataPagamentoLabel,
          item.referencia,
          item.dataVencimentoLabel,
          formatCurrency(item.valor),
        ])
      : [
          [
            "-",
            "Nenhum pagamento registrado até o momento.",
            "-",
            formatCurrency(0),
          ],
        ];

  autoTable(doc, {
    startY: cursorY,
    margin: { left: 14, right: 14, bottom: 18 },
    head: [["Data Paga", "Referência", "Vencimento Original", "Valor Pago"]],
    body: paidRows,
    foot:
      report.paidEntries.length > 0
        ? [
            [
              `Total Pago (${report.paidEntries.length} ${report.paidEntries.length === 1 ? "lançamento" : "lançamentos"})`,
              "",
              "",
              formatCurrency(report.totalPago),
            ],
          ]
        : undefined,
    theme: "striped",
    styles: {
      fontSize: 8.5,
      cellPadding: 2.5,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      valign: "middle",
    },
    headStyles: {
      fillColor: [6, 95, 70],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      fontSize: 8.5,
    },
    footStyles: {
      fillColor: [236, 253, 245],
      textColor: [6, 95, 70],
      fontStyle: "bold",
      fontSize: 8.5,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 42, fontStyle: "bold" },
      1: { cellWidth: 68 },
      2: { cellWidth: 38 },
      3: { cellWidth: 34, halign: "right", fontStyle: "bold", textColor: [4, 120, 87] },
    },
    didParseCell: (data) => {
      if (data.section === "foot" && data.column.index === 3) {
        data.cell.styles.halign = "right";
      }
    },
  });

  cursorY = ((doc as any).lastAutoTable?.finalY || cursorY + 30) + 9;

  // Check if near bottom of page before next heading
  const pageHeight = doc.internal.pageSize.getHeight();
  if (cursorY > pageHeight - 40) {
    doc.addPage();
    cursorY = 18;
  }

  // Tabela 2: Valores a Pagar (Datas a Serem Pagas e Valores)
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(180, 83, 9);
  doc.text(
    `Parcelas a Pagar — Datas a Serem Pagas e Valores (${report.unpaidEntries.length})`,
    14,
    cursorY,
  );
  cursorY += 3;

  const unpaidRows =
    report.unpaidEntries.length > 0
      ? report.unpaidEntries.map((item) => [
          item.dataVencimentoLabel,
          item.referencia,
          item.statusLabel,
          formatCurrency(item.valorAPagar),
        ])
      : [
          [
            "-",
            "Todas as parcelas deste empréstimo estão quitadas.",
            "Quitado",
            formatCurrency(0),
          ],
        ];

  autoTable(doc, {
    startY: cursorY,
    margin: { left: 14, right: 14, bottom: 18 },
    head: [["Data a Pagar", "Referência", "Situação", "Valor a Pagar"]],
    body: unpaidRows,
    foot:
      report.unpaidEntries.length > 0
        ? [
            [
              `Total a Pagar (${report.unpaidEntries.length} ${report.unpaidEntries.length === 1 ? "pendente" : "pendentes"})`,
              "",
              "",
              formatCurrency(report.totalAPagar),
            ],
          ]
        : undefined,
    theme: "striped",
    styles: {
      fontSize: 8.5,
      cellPadding: 2.5,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      valign: "middle",
    },
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      fontSize: 8.5,
    },
    footStyles: {
      fillColor: [254, 243, 199],
      textColor: [146, 64, 14],
      fontStyle: "bold",
      fontSize: 8.5,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 42, fontStyle: "bold" },
      1: { cellWidth: 58 },
      2: { cellWidth: 48, fontStyle: "bold" },
      3: { cellWidth: 34, halign: "right", fontStyle: "bold" },
    },
    didParseCell: (data) => {
      if (data.section === "foot" && data.column.index === 3) {
        data.cell.styles.halign = "right";
      }
      if (
        data.section === "body" &&
        report.unpaidEntries.length > 0 &&
        data.column.index === 2
      ) {
        const st = report.unpaidEntries[data.row.index]?.statusKind;
        if (st === "vencido") data.cell.styles.textColor = [185, 28, 28];
        else if (st === "hoje") data.cell.styles.textColor = [180, 83, 9];
        else if (st === "congelado") data.cell.styles.textColor = [29, 78, 216];
      }
    },
  });

  addPageFooters(
    doc,
    `GM-Empréstimo · Demonstrativo para o Cliente (${report.clientName})`,
  );

  const safeClientSlug =
    report.clientName
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .toLowerCase() || "cliente";

  doc.save(
    `relatorio-simplificado-${safeClientSlug}-emprestimo-${report.loanNumber}.pdf`,
  );
};

export interface DigitalContractData {
  assinado?: boolean;
  codigoAutenticacao?: string;
  assinadoEm?: string;
  assinadoEmBR?: string;
  nomeSignatario?: string;
  cpfSignatario?: string;
  signatureDataUrl?: string;
  assinaturaTexto?: string;
  hasSignatureImage?: boolean;
  aceiteTermos?: boolean;
}

export interface ExportDigitalContractPDFParams {
  clientName: string;
  clientCpf: string;
  clientPhone: string;
  clientAddress: string;
  loanNumber: number;
  loanDate: string;
  prazoLabel: string;
  principalValue: number;
  totalValue?: number;
  taxaJurosLabel?: string;
  taxaMoraLabel: string;
  parcelas: Array<{
    numero: number;
    dataVencimento: string;
    valor: number;
    paga: boolean;
    statusLabel: string;
  }>;
  contratoDigital?: DigitalContractData | null;
  formatCurrency: (val: number) => string;
  formatDate: (val: string) => string;
}

export const exportDigitalContractPDF = ({
  clientName,
  clientCpf,
  clientPhone,
  clientAddress,
  loanNumber,
  loanDate,
  prazoLabel,
  principalValue,
  taxaMoraLabel,
  parcelas,
  contratoDigital,
  formatCurrency,
  formatDate,
}: ExportDigitalContractPDFParams) => {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();

  let cursorY = addPdfHeaderAndFooters(
    doc,
    "NOTA PROMISSÓRIA E CONTRATO DIGITAL — GM-EMPRÉSTIMO",
    `Instrumento Particular de Confissão de Dívida · Contrato #${loanNumber} (${loanDate || "Data atual"})`,
    `Emitido em: ${getNowFormatted()}`,
  );

  // Quadro Identificação do Devedor / Emitente
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(14, cursorY, pageWidth - 28, 24, 2, 2, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text("IDENTIFICAÇÃO DO EMITENTE / DEVEDOR", 18, cursorY + 5.5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.8);
  doc.setTextColor(51, 65, 85);
  doc.text(`Nome: ${clientName || "-"}`, 18, cursorY + 11);
  doc.text(`CPF: ${clientCpf || "-"}    ·    Telefone: ${clientPhone || "-"}`, 18, cursorY + 16);
  doc.text(`Endereço: ${(clientAddress || "Conforme ficha cadastral").slice(0, 88)}`, 18, cursorY + 21);

  cursorY += 29;

  // Quadro Condições Financeiras
  doc.setFillColor(254, 252, 232);
  doc.setDrawColor(250, 204, 21);
  doc.roundedRect(14, cursorY, pageWidth - 28, 22, 2, 2, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(113, 63, 18);
  doc.text("RESUMO DAS CONDIÇÕES APROVADAS", 18, cursorY + 5.5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.8);
  doc.setTextColor(30, 41, 59);
  doc.text(
    `Valor Liberado (Principal): ${formatCurrency(principalValue)}    ·    Plano / Parcelamento: ${prazoLabel}`,
    18,
    cursorY + 11.5,
  );
  doc.text(
    `Mora em atraso: ${taxaMoraLabel}`,
    18,
    cursorY + 17.5,
  );

  cursorY += 27;

  // Cláusulas do compromisso
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text("CLÁUSULAS E DECLARAÇÃO DE CONFISSÃO DE DÍVIDA", 14, cursorY);
  cursorY += 4.5;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.2);
  doc.setTextColor(51, 65, 85);
  const clauses = [
    `1. Pelo presente instrumento particular com força de Nota Promissória, o(a) EMITENTE identificado(a) acima reconhece dever e compromete-se a pagar à credora GM-EMPRÉSTIMO as parcelas nas datas discriminadas abaixo.`,
    `2. Em caso de atraso no pagamento de qualquer parcela, incidirão juros diários de mora conforme taxa informada (${taxaMoraLabel}) até a efetiva quitação ou eventual acordo de congelamento registrado pelo credor.`,
    `3. O aceite eletrônico acompanhado de assinatura digital na tela, CPF do titular e carimbo de data/hora constitui manifestação inequívoca de vontade e concordância integral com estes termos.`,
  ];

  for (const clause of clauses) {
    const wrapped = doc.splitTextToSize(clause, pageWidth - 28);
    doc.text(wrapped, 14, cursorY);
    cursorY += wrapped.length * 3.8 + 1.5;
  }

  cursorY += 2;

  // Tabela de Parcelas
  autoTable(doc, {
    startY: cursorY,
    head: [["Referência", "Data de Vencimento", "Valor Original", "Situação"]],
    body: parcelas.map((p) => [
      `Parcela #${p.numero}`,
      formatDate(p.dataVencimento),
      formatCurrency(p.valor),
      p.statusLabel,
    ]),
    margin: { left: 14, right: 14 },
    styles: { fontSize: 8.5, cellPadding: 2.3 },
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: [255, 255, 255],
      fontStyle: "bold",
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 36, fontStyle: "bold" },
      1: { cellWidth: 46 },
      2: { cellWidth: 42, halign: "right", fontStyle: "bold" },
      3: { cellWidth: 58 },
    },
  });

  const finalY = ((doc as any).lastAutoTable?.finalY || cursorY + 30) + 8;
  const pageHeight = doc.internal.pageSize.getHeight();
  let sigY = finalY;
  if (sigY + 46 > pageHeight - 18) {
    doc.addPage();
    sigY = 20;
  }

  if (contratoDigital?.assinado) {
    doc.setFillColor(236, 253, 245);
    doc.setDrawColor(16, 185, 129);
    doc.roundedRect(14, sigY, pageWidth - 28, 42, 2, 2, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.setTextColor(6, 95, 70);
    doc.text("ASSINATURA DIGITAL REGISTRADA E VERIFICADA", 18, sigY + 6);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.3);
    doc.setTextColor(15, 23, 42);
    doc.text(
      `Signatário: ${contratoDigital.nomeSignatario || clientName}   ·   CPF: ${contratoDigital.cpfSignatario || clientCpf}`,
      18,
      sigY + 12,
    );
    doc.text(
      `Assinado em: ${contratoDigital.assinadoEmBR || "-"}   ·   Código: ${contratoDigital.codigoAutenticacao || "-"}`,
      18,
      sigY + 17,
    );

    if (
      contratoDigital.signatureDataUrl &&
      contratoDigital.signatureDataUrl.toLowerCase().startsWith("data:image/png;base64,")
    ) {
      try {
        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(203, 213, 225);
        doc.roundedRect(18, sigY + 20, 74, 18, 1.5, 1.5, "FD");
        doc.addImage(contratoDigital.signatureDataUrl, "PNG", 20, sigY + 21, 70, 16);
      } catch {
        doc.text(
          `Assinatura eletrônica: ${contratoDigital.assinaturaTexto || contratoDigital.nomeSignatario || clientName}`,
          18,
          sigY + 28,
        );
      }
    } else {
      doc.setFont("helvetica", "italic");
      doc.setFontSize(11);
      doc.text(
        `/s/ ${contratoDigital.assinaturaTexto || contratoDigital.nomeSignatario || clientName}`,
        18,
        sigY + 29,
      );
    }
  } else {
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(14, sigY, pageWidth - 28, 28, 2, 2, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    doc.text("AGUARDANDO ASSINATURA DIGITAL DO CLIENTE", 18, sigY + 8);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.2);
    doc.text(
      "O cliente ainda não registrou o aceite e a assinatura eletrônica no Portal do Cliente.",
      18,
      sigY + 14.5,
    );
    doc.line(18, sigY + 23, 108, sigY + 23);
    doc.setFontSize(7.5);
    doc.text(`${clientName} (${clientCpf})`, 18, sigY + 26.5);
  }

  addPageFooters(
    doc,
    `GM-Empréstimo · Contrato Digital #${loanNumber} (${clientName})`,
  );

  const safeSlug =
    clientName
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .toLowerCase() || "cliente";

  doc.save(`contrato-promissoria-${safeSlug}-emprestimo-${loanNumber}.pdf`);
};

export interface ExportLoanDetailsPDFParams {
  clientName: string;
  clientCpf?: string;
  clientPhone?: string;
  loanNumber: number;
  statusLabel: string;
  prazoLabel: string;
  startDateLabel?: string;
  principalValue: number;
  totalUpdatedValue: number;
  taxaJurosLabel?: string;
  taxaMoraLabel?: string;
  parcelas: Array<{
    numero: number;
    dataVencimento: string;
    valorOriginal: number;
    abatido: number;
    jurosAtraso: number;
    valorAtualizado: number;
    statusLabel: string;
    dataPagamento?: string;
  }>;
  formatCurrency: (val: number) => string;
  formatDate: (val: string) => string;
}

export const exportLoanDetailsPDF = ({
  clientName,
  clientCpf,
  clientPhone,
  loanNumber,
  statusLabel,
  prazoLabel,
  startDateLabel,
  principalValue,
  totalUpdatedValue,
  taxaJurosLabel,
  taxaMoraLabel,
  parcelas,
  formatCurrency,
  formatDate,
}: ExportLoanDetailsPDFParams) => {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();

  let cursorY = addPdfHeaderAndFooters(
    doc,
    `DETALHES DO EMPRÉSTIMO #${loanNumber} — GM-EMPRÉSTIMO`,
    `Cliente: ${clientName || "Cliente"}${clientCpf ? ` · CPF: ${clientCpf}` : ""}${clientPhone ? ` · Tel.: ${clientPhone}` : ""}`,
    `Situação: ${statusLabel} · Emitido em: ${getNowFormatted()}`,
  );

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(14, cursorY, pageWidth - 28, 22, 2, 2, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text("RESUMO DO EMPRÉSTIMO", 18, cursorY + 5.5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.8);
  doc.setTextColor(51, 65, 85);
  doc.text(
    `Valor Solicitado: ${formatCurrency(principalValue)}   ·   Total Atualizado: ${formatCurrency(totalUpdatedValue)}   ·   Prazo: ${prazoLabel}`,
    18,
    cursorY + 11.5,
  );
  doc.text(
    `Data Inicial: ${startDateLabel || "Não informada"}${taxaJurosLabel ? `   ·   Taxa: ${taxaJurosLabel}` : ""}${taxaMoraLabel ? `   ·   Mora: ${taxaMoraLabel}` : ""}`,
    18,
    cursorY + 17.5,
  );

  cursorY += 27;

  autoTable(doc, {
    startY: cursorY,
    head: [
      [
        "Parcela",
        "Vencimento",
        "Valor Base",
        "Abatido",
        "Juros Atraso",
        "Atualizado",
        "Situação",
      ],
    ],
    body:
      parcelas.length > 0
        ? parcelas.map((p) => [
            `#${p.numero}`,
            formatDate(p.dataVencimento),
            formatCurrency(p.valorOriginal),
            p.abatido > 0 ? formatCurrency(p.abatido) : "-",
            p.jurosAtraso > 0 ? formatCurrency(p.jurosAtraso) : "-",
            formatCurrency(p.valorAtualizado),
            p.dataPagamento
              ? `${p.statusLabel} (${formatDate(p.dataPagamento)})`
              : p.statusLabel,
          ])
        : [["-", "-", "-", "-", "-", "-", "Nenhuma parcela cadastrada"]],
    margin: { left: 14, right: 14 },
    styles: { fontSize: 8, cellPadding: 2.2 },
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: [255, 255, 255],
      fontStyle: "bold",
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 16, fontStyle: "bold" },
      1: { cellWidth: 24 },
      2: { cellWidth: 26, halign: "right" },
      3: { cellWidth: 22, halign: "right" },
      4: { cellWidth: 24, halign: "right" },
      5: { cellWidth: 26, halign: "right", fontStyle: "bold" },
      6: { cellWidth: 44 },
    },
  });

  addPageFooters(
    doc,
    `GM-Empréstimo · Empréstimo #${loanNumber} (${clientName || "Cliente"})`,
  );

  const safeSlug =
    (clientName || "cliente")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .toLowerCase() || "cliente";

  doc.save(`emprestimo-${safeSlug}-simulacao-${loanNumber}.pdf`);
};



