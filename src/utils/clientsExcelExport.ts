import JSZip from "jszip";
import { calculateParcelaDetails } from "./installmentMath";
import {
  getBrazilTodayISO,
  isSimulacaoAtivaShared,
} from "./whatsappReminders";

export interface ExportClientsExcelOptions {
  taxaAtrasoDia?: string | number;
  getClientStatusLabel: (client: any) => string;
  getClientMaxDiasAtraso: (client: any) => number;
  filename?: string;
}

export interface ClientExcelRow {
  "Nome Completo": string;
  CPF: string;
  RG: string;
  "Data de Nascimento": string;
  Telefone: string;
  Status: string;
  "Dias de Atraso": number;
  "Valor Total a Pagar (R$)": number;
  "Empréstimos Ativos": number;
  "Parcelas em Aberto": number;
  "Parcelas Pagas": number;
  "Data de Cadastro": string;
  "Última Atualização Cadastral": string;
  "Nome da Mãe": string;
  CEP: string;
  Endereço: string;
  Número: string;
  Complemento: string;
  Bairro: string;
  Cidade: string;
  Estado: string;
  "Parente / Contato": string;
  "Grau de Parentesco": string;
  "Telefone do Parente": string;
  "Quem Indicou": string;
  "Atividade Financeira": string;
  "Redes Sociais": string;
  "Qtd. Arquivos": number;
  Observações: string;
  "Observações Admin": string;
}

const formatDateFieldForExcel = (raw: any): string => {
  if (!raw) return "";
  const str = String(raw).trim();
  const isoPart = str.includes("T") ? str.split("T")[0] : str;
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoPart)) {
    const [y, m, d] = isoPart.split("-");
    return `${d}/${m}/${y}`;
  }
  return str;
};

const safeText = (val: any): string => {
  if (val === null || val === undefined) return "";
  return String(val).trim();
};

const escapeXml = (str: string): string =>
  str
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

const colIndexToLetter = (index: number): string => {
  let n = index;
  let letters = "";
  while (n >= 0) {
    letters = String.fromCharCode((n % 26) + 65) + letters;
    n = Math.floor(n / 26) - 1;
  }
  return letters;
};

export const buildClientsExcelRows = (
  clients: any[],
  options: ExportClientsExcelOptions,
): ClientExcelRow[] => {
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);

  const registeredClients = (clients || [])
    .filter((c) => c && c.id !== "admin-transactions")
    .slice()
    .sort((a, b) =>
      String(a?.nomeCompleto || "").localeCompare(
        String(b?.nomeCompleto || ""),
        "pt-BR",
      ),
    );

  return registeredClients.map((client) => {
    const allSims = Array.isArray(client.simulacoes)
      ? client.simulacoes
      : client.simulacao
        ? [client.simulacao]
        : [];
    const activeSims = allSims.filter(isSimulacaoAtivaShared);

    let totalAPagar = 0;
    let parcelasEmAberto = 0;
    let parcelasPagas = 0;

    for (const sim of activeSims) {
      const parcelas = Array.isArray(sim?.parcelas) ? sim.parcelas : [];
      for (const p of parcelas) {
        if (p?.paga || p?.status === "pago") {
          parcelasPagas += 1;
        } else {
          parcelasEmAberto += 1;
          const calc = calculateParcelaDetails(p, {
            sim,
            taxaGlobal: options.taxaAtrasoDia,
            hoje,
          });
          totalAPagar += Number(calc.valorAtualizado || 0);
        }
      }
    }

    const roundedTotal = Math.round(totalAPagar * 100) / 100;

    return {
      "Nome Completo": safeText(client.nomeCompleto),
      CPF: safeText(client.cpf),
      RG: safeText(client.rg),
      "Data de Nascimento": formatDateFieldForExcel(client.dataNascimento),
      Telefone: safeText(client.telefone),
      Status: options.getClientStatusLabel(client),
      "Dias de Atraso": Math.max(0, Number(options.getClientMaxDiasAtraso(client) || 0)),
      "Valor Total a Pagar (R$)": roundedTotal,
      "Empréstimos Ativos": activeSims.length,
      "Parcelas em Aberto": parcelasEmAberto,
      "Parcelas Pagas": parcelasPagas,
      "Data de Cadastro": formatDateFieldForExcel(client.dataCadastro),
      "Última Atualização Cadastral": formatDateFieldForExcel(
        client.ultimaAtualizacaoCadastro || client.dataAtualizacaoCadastro,
      ),
      "Nome da Mãe": safeText(client.nomeMae),
      CEP: safeText(client.cep),
      Endereço: safeText(client.endereco),
      Número: safeText(client.numero),
      Complemento: safeText(client.complemento),
      Bairro: safeText(client.bairro),
      Cidade: safeText(client.cidade),
      Estado: safeText(client.estado),
      "Parente / Contato": safeText(client.parenteNome),
      "Grau de Parentesco": safeText(client.parenteGrau),
      "Telefone do Parente": safeText(client.parenteTelefone),
      "Quem Indicou": safeText(client.quemIndicou),
      "Atividade Financeira": safeText(client.atividadeFinanceira),
      "Redes Sociais": safeText(client.redesSociais),
      "Qtd. Arquivos": Array.isArray(client.arquivos)
        ? client.arquivos.length
        : 0,
      Observações: safeText(client.observacoes),
      "Observações Admin": safeText(client.observacoesAdmin),
    };
  });
};

export const buildClientsXlsxZip = (rows: ClientExcelRow[]): JSZip => {
  const sheetName = "Clientes Cadastrados";
  const keys =
    rows.length > 0 ? (Object.keys(rows[0]) as (keyof ClientExcelRow)[]) : [];

  const colsXml = keys
    .map((key, idx) => {
      let maxLen = String(key).length;
      for (const row of rows) {
        const len = String(row[key] ?? "").length;
        if (len > maxLen) maxLen = len;
      }
      const width = Math.min(Math.max(maxLen + 3, 12), 42);
      return `<col min="${idx + 1}" max="${idx + 1}" width="${width}" customWidth="1"/>`;
    })
    .join("");

  const headerCells = keys
    .map((key, idx) => {
      const ref = `${colIndexToLetter(idx)}1`;
      return `<c r="${ref}" t="inlineStr" s="1"><is><t xml:space="preserve">${escapeXml(String(key))}</t></is></c>`;
    })
    .join("");

  const bodyRowsXml = rows
    .map((row, rowIdx) => {
      const excelRowNum = rowIdx + 2;
      const cells = keys
        .map((key, colIdx) => {
          const ref = `${colIndexToLetter(colIdx)}${excelRowNum}`;
          const val = row[key];
          if (typeof val === "number" && Number.isFinite(val)) {
            const styleIdx = key === "Valor Total a Pagar (R$)" ? 2 : 0;
            return `<c r="${ref}" s="${styleIdx}"><v>${val}</v></c>`;
          }
          return `<c r="${ref}" t="inlineStr" s="0"><is><t xml:space="preserve">${escapeXml(String(val ?? ""))}</t></is></c>`;
        })
        .join("");
      return `<row r="${excelRowNum}">${cells}</row>`;
    })
    .join("");

  const lastCol = keys.length > 0 ? colIndexToLetter(keys.length - 1) : "A";
  const lastRow = rows.length + 1;

  const worksheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <dimension ref="A1:${lastCol}${lastRow}"/>
  <sheetViews>
    <sheetView workbookViewId="0">
      <pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>
    </sheetView>
  </sheetViews>
  <cols>${colsXml}</cols>
  <sheetData>
    <row r="1">${headerCells}</row>
    ${bodyRowsXml}
  </sheetData>
  <autoFilter ref="A1:${lastCol}${lastRow}"/>
</worksheet>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="1">
    <numFmt numFmtId="164" formatCode="&quot;R$&quot; #,##0.00"/>
  </numFmts>
  <fonts count="2">
    <font><sz val="11"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1E293B"/></patternFill></fill>
  </fills>
  <borders count="1">
    <border><left/><right/><top/><bottom/><diagonal/></border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="3">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
  </cellXfs>
</styleSheet>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="${escapeXml(sheetName)}" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`;

  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

  const zip = new JSZip();
  zip.file("[Content_Types].xml", contentTypesXml);
  zip.file("_rels/.rels", rootRelsXml);
  zip.file("xl/workbook.xml", workbookXml);
  zip.file("xl/_rels/workbook.xml.rels", workbookRelsXml);
  zip.file("xl/styles.xml", stylesXml);
  zip.file("xl/worksheets/sheet1.xml", worksheetXml);
  return zip;
};

export const generateClientsXlsxBuffer = async (
  rows: ClientExcelRow[],
): Promise<Uint8Array> => {
  const zip = buildClientsXlsxZip(rows);
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
};

export const exportClientsToExcel = async (
  clients: any[],
  options: ExportClientsExcelOptions,
): Promise<number> => {
  const rows = buildClientsExcelRows(clients, options);
  if (rows.length === 0) return 0;

  const zip = buildClientsXlsxZip(rows);
  const blob = await zip.generateAsync({
    type: "blob",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    compression: "DEFLATE",
  });
  const todayISO = getBrazilTodayISO();
  const filename = options.filename || `clientes_cadastrados_${todayISO}.xlsx`;

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return rows.length;
};
