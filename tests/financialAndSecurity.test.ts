import test from "node:test";
import assert from "node:assert/strict";
import { calculateParcelaDetails } from "../src/utils/installmentMath";
import { generateVencidaMessageShared } from "../src/utils/whatsappReminders";
import { evaluateClientCreditScore } from "../src/utils/creditScore";
import {
  toCanonicalDateYMD,
  verifyClientSecondFactor,
  enforceNonAdminClientUpdateBoundaries,
} from "../src/utils/clientSecurity";
import JSZip from "jszip";
import {
  buildGoogleCalendarRecurrenceRules,
  buildNextRecurringReminder,
  computeNextReminderDateISO,
  formatReminderRecurrenceBadge,
  normalizeAdminPersonalReminders,
} from "../src/utils/adminPersonalReminders";
import {
  buildClientsExcelRows,
  buildClientsXlsxZip,
  generateClientsXlsxBuffer,
} from "../src/utils/clientsExcelExport";
import { calculateQuintoDiaUtilDetails } from "../src/utils/holidays";
import { evaluateFreeze7DaysAdminAlerts } from "../src/utils/installmentMath";

test("calculateParcelaDetails computes late interest and abatimentos accurately", () => {
  const hoje = new Date(2026, 4, 15, 0, 0, 0, 0); // 2026-05-15
  const calc = calculateParcelaDetails(
    {
      numero: 1,
      valor: "500",
      dataVencimento: "2026-05-10",
      paga: false,
      abatimentos: [{ data: "2026-05-15", valor: 100 }],
    },
    {
      sim: { taxaAtrasoDia: "2" },
      taxaGlobal: "8",
      hoje,
    },
  );

  assert.equal(calc.valorOriginal, 500);
  assert.equal(calc.diasAtrasoCalendario, 5);
  assert.equal(calc.jurosTotal, 50); // 500 * 0.02 * 5
  assert.equal(calc.abatimentosTotal, 100);
  assert.equal(calc.valorAtualizado, 450); // 500 + 50 - 100
});

test("calculateParcelaDetails freezes overdue days within 7-day freeze window", () => {
  const hoje = new Date(2026, 4, 16, 0, 0, 0, 0); // 2026-05-16 (within 7 days of 2026-05-13 freeze)
  const calc = calculateParcelaDetails(
    {
      numero: 1,
      valor: "1000",
      dataVencimento: "2026-05-10",
      paga: false,
      jurosCongelados: true,
      dataCongelamento: "2026-05-13",
    },
    {
      sim: { taxaAtrasoDia: "1" },
      taxaGlobal: "8",
      hoje,
    },
  );

  assert.equal(calc.isManualFrozen, true);
  assert.equal(calc.isCongeladoEfetivo, true);
  assert.equal(calc.diasJurosCobrados, 3); // 2026-05-10 -> 2026-05-13
  assert.equal(calc.jurosTotal, 30);
  assert.equal(calc.valorAtualizado, 1030);
});

test("generateVencidaMessageShared includes both original installment value and updated total", () => {
  const hoje = new Date(2026, 4, 13, 0, 0, 0, 0);
  const msg = generateVencidaMessageShared(
    {
      taxaAtrasoDia: "8",
      msgLembreteVencido:
        "Oi {cliente}, {referencia} ({valor_parcela}) venceu em {data} ({dias} dias). Total: {valor}.",
    },
    "Maria Oliveira",
    {
      numero: 2,
      valor: "420",
      dataVencimento: "2026-05-10",
      paga: false,
    },
    3,
    520.8,
    "mensal",
    { taxaAtrasoDia: "8" },
    undefined,
    undefined,
    hoje,
  );

  assert.match(msg, /Maria/);
  assert.match(msg, /420,00/);
  assert.match(msg, /520,80/);
  assert.match(msg, /3/);
});

test("evaluateClientCreditScore produces valid 0-1000 score and grade", () => {
  const result = evaluateClientCreditScore({
    id: "c1",
    nomeCompleto: "João Silva",
    cpf: "12345678901",
    telefone: "31999998888",
    endereco: "Rua A",
    cidade: "BH",
    estado: "MG",
    atividadeFinanceira: "Autônomo",
    arquivos: [{ name: "doc", url: "https://example.com/a" }],
    simulacoes: [
      {
        status: "aprovado",
        clientAccepted: "sim",
        valorSolicitado: "1000",
        parcelas: [
          { numero: 1, valor: "700", dataVencimento: "2026-01-10", paga: true, dataPagamento: "2026-01-10" },
          { numero: 2, valor: "700", dataVencimento: "2026-02-10", paga: true, dataPagamento: "2026-02-09" },
        ],
      },
    ],
  });

  assert.ok(result.score >= 0 && result.score <= 1000);
  assert.ok(["A", "B", "C", "D"].includes(result.grade));
  assert.ok(result.suggestedLimit >= 0);
});

test("verifyClientSecondFactor validates DOB and phone suffix cleanly", () => {
  const client = {
    cpf: "12345678901",
    dataNascimento: "1992-07-15",
    telefone: "(31) 99887-4321",
  };

  assert.equal(toCanonicalDateYMD("15/07/1992"), "19920715");
  assert.equal(verifyClientSecondFactor(client, "15/07/1992").ok, true);
  assert.equal(verifyClientSecondFactor(client, "4321").ok, true);
  assert.equal(verifyClientSecondFactor(client, "31998874321").ok, true);

  const missing = verifyClientSecondFactor(client, "");
  assert.equal(missing.ok, false);
  const wrong = verifyClientSecondFactor(client, "0000");
  assert.equal(wrong.ok, false);

  const systemLedger = verifyClientSecondFactor({ id: "admin-transactions", cpf: "00000000000" }, "");
  assert.equal(systemLedger.ok, false);

  const incompleteStub = verifyClientSecondFactor({ id: "c2", cpf: "98765432100" }, "");
  assert.equal(incompleteStub.ok, false);
});

test("enforceNonAdminClientUpdateBoundaries prevents tampering with approved loan terms and installments", () => {
  const prev = {
    id: "c1",
    cpf: "12345678901",
    observacoesAdmin: "Nota secreta",
    simulacoes: [
      {
        id: "sim1",
        status: "aprovado",
        clientAccepted: "sim",
        valorSolicitado: "1000",
        valorTotal: "1400",
        taxaJuros: "40",
        dataCriacao: "2026-01-01",
        parcelas: [
          { numero: 1, valor: "700", dataVencimento: "2026-02-01", paga: false, status: "pendente" },
          { numero: 2, valor: "700", dataVencimento: "2026-03-01", paga: false, status: "pendente" },
        ],
      },
    ],
  };

  const tampered: any = {
    id: "c1",
    cpf: "99999999999",
    observacoesAdmin: "Hack",
    simulacoes: [
      {
        id: "sim1",
        status: "aprovado",
        clientAccepted: "sim",
        valorSolicitado: "1",
        valorTotal: "1",
        taxaJuros: "0",
        dataCriacao: "2026-01-01",
        parcelas: [
          { numero: 1, valor: "1", dataVencimento: "2099-01-01", paga: true, status: "pago" },
        ],
      },
    ],
  };

  enforceNonAdminClientUpdateBoundaries(prev, tampered);

  assert.equal(tampered.cpf, "12345678901");
  assert.equal(tampered.observacoesAdmin, "Nota secreta");
  assert.equal(tampered.simulacoes[0].valorSolicitado, "1000");
  assert.equal(tampered.simulacoes[0].valorTotal, "1400");
  assert.equal(tampered.simulacoes[0].parcelas.length, 2);
  assert.equal(tampered.simulacoes[0].parcelas[0].valor, "700");
  assert.equal(tampered.simulacoes[0].parcelas[0].paga, false);
  assert.equal(tampered.simulacoes[0].parcelas[0].dataVencimento, "2026-02-01");
});

test("admin personal reminder recurrence computes dates, clamps month-ends, and stops at repeatCount", () => {
  // Daily, weekly, biweekly
  assert.equal(computeNextReminderDateISO("2026-12-31", "daily"), "2027-01-01");
  assert.equal(computeNextReminderDateISO("2026-12-18", "weekly"), "2026-12-25");
  assert.equal(computeNextReminderDateISO("2026-12-18", "biweekly"), "2027-01-01");

  // Monthly preserving anchorDay 31 through Feb and back to Mar
  assert.equal(computeNextReminderDateISO("2026-01-31", "monthly", 31), "2026-02-28");
  assert.equal(computeNextReminderDateISO("2026-02-28", "monthly", 31), "2026-03-31");

  // Yearly leap-year clamping (Feb 29 -> Feb 28)
  assert.equal(computeNextReminderDateISO("2024-02-29", "yearly", 29), "2025-02-28");

  // Normalized storage preserves recurrence metadata cleanly
  const [normalized] = normalizeAdminPersonalReminders([
    {
      id: "apr-1",
      dateISO: "2026-12-18",
      timeHHMM: "09:30",
      note: "Pagar internet",
      completed: false,
      createdAt: "2026-12-18T09:00:00.000Z",
      repeatFrequency: "monthly",
      repeatCount: 3,
      repeatCurrentIndex: 2,
      repeatAnchorDay: 18,
    },
  ]);

  assert.equal(normalized.repeatFrequency, "monthly");
  assert.equal(normalized.repeatCount, 3);
  assert.equal(normalized.repeatCurrentIndex, 2);
  assert.equal(formatReminderRecurrenceBadge(normalized), "Mensal (2/3)");

  // Occurrence 2 -> 3 spawns next reminder
  const third = buildNextRecurringReminder(normalized, "2026-12-18T10:00:00.000Z");
  assert.ok(third);
  assert.equal(third?.dateISO, "2027-01-18");
  assert.equal(third?.repeatCurrentIndex, 3);
  assert.equal(third?.repeatCount, 3);

  // Occurrence 3 -> stops because repeatCount === 3
  const fourth = third ? buildNextRecurringReminder(third, "2027-01-18T10:00:00.000Z") : null;
  assert.equal(fourth, null);

  // Continuous series keeps spawning without limit
  const continuousNext = buildNextRecurringReminder({
    id: "apr-cont",
    dateISO: "2026-12-18",
    timeHHMM: "",
    note: "Backup semanal",
    completed: false,
    createdAt: "2026-12-18T09:00:00.000Z",
    repeatFrequency: "weekly",
    repeatCurrentIndex: 4,
  });
  assert.ok(continuousNext);
  assert.equal(continuousNext?.dateISO, "2026-12-25");
  assert.equal(continuousNext?.repeatCurrentIndex, 5);
  assert.equal(continuousNext?.repeatCount, undefined);

  // Google Calendar RRULE mapping
  assert.deepEqual(buildGoogleCalendarRecurrenceRules("biweekly", 5, 2), [
    "RRULE:FREQ=WEEKLY;INTERVAL=2;COUNT=4",
  ]);
  assert.deepEqual(buildGoogleCalendarRecurrenceRules("monthly"), [
    "RRULE:FREQ=MONTHLY",
  ]);
  assert.equal(buildGoogleCalendarRecurrenceRules("none"), undefined);
});

test("clientsExcelExport generates valid OpenXML XLSX via jszip with escaping and currency formatting", async () => {
  const rows = buildClientsExcelRows(
    [
      { id: "admin-transactions", nomeCompleto: "IGNORAR SISTEMA" },
      {
        id: "c-zeta",
        nomeCompleto: "Zeta & Cia <Teste>",
        cpf: "11122233344",
        telefone: "31999990000",
        dataCadastro: "2026-01-10T12:00:00Z",
        simulacoes: [
          {
            status: "aprovado",
            clientAccepted: "sim",
            parcelas: [
              { numero: 1, valor: "500", dataVencimento: "2026-12-30", paga: false },
              { numero: 2, valor: "500", dataVencimento: "2026-11-10", paga: true },
            ],
          },
        ],
      },
      {
        id: "c-ana",
        nomeCompleto: "Ana Beatriz",
        cpf: "55566677788",
        telefone: "31988887777",
        simulacoes: [],
      },
    ],
    {
      taxaAtrasoDia: "8",
      getClientStatusLabel: () => "Em dia",
      getClientMaxDiasAtraso: () => 0,
    },
  );

  assert.equal(rows.length, 2);
  assert.equal(rows[0]["Nome Completo"], "Ana Beatriz");
  assert.equal(rows[1]["Nome Completo"], "Zeta & Cia <Teste>");
  assert.equal(rows[1]["Parcelas em Aberto"], 1);
  assert.equal(rows[1]["Parcelas Pagas"], 1);
  assert.equal(rows[1]["Valor Total a Pagar (R$)"], 500);

  const bytes = await generateClientsXlsxBuffer(rows);
  assert.ok(bytes.byteLength > 200);

  const loaded = await JSZip.loadAsync(bytes);
  for (const part of [
    "[Content_Types].xml",
    "_rels/.rels",
    "xl/workbook.xml",
    "xl/_rels/workbook.xml.rels",
    "xl/styles.xml",
    "xl/worksheets/sheet1.xml",
  ]) {
    assert.ok(loaded.file(part), `Missing OpenXML part: ${part}`);
  }

  const sheetXml = await loaded.file("xl/worksheets/sheet1.xml")!.async("string");
  assert.match(sheetXml, /Zeta &amp; Cia &lt;Teste&gt;/);
  assert.match(sheetXml, /state="frozen"/);
  assert.match(sheetXml, /<autoFilter /);
  assert.match(sheetXml, /s="2"><v>500<\/v>/);

  const stylesXml = await loaded.file("xl/styles.xml")!.async("string");
  assert.match(stylesXml, /numFmtId="164"/);
  assert.ok(buildClientsXlsxZip(rows));
});

test("calculateQuintoDiaUtilDetails skips weekends and Jan 1 holiday", () => {
  // January 2026: Jan 1 (Thu, holiday), Jan 2 (Fri, 1st), Jan 3-4 (weekend),
  // Jan 5 (Mon, 2nd), Jan 6 (Tue, 3rd), Jan 7 (Wed, 4th), Jan 8 (Thu, 5th)
  const jan2026 = calculateQuintoDiaUtilDetails(2026, 0);
  assert.equal(jan2026.iso, "2026-01-08");
  assert.equal(jan2026.skippedHolidays.length >= 1, true);
  assert.equal(jan2026.skippedHolidays[0].dateISO, "2026-01-01");
});

test("evaluateFreeze7DaysAdminAlerts classifies freeze phases and excludes admin-transactions", () => {
  const alerts = evaluateFreeze7DaysAdminAlerts(
    [
      { id: "admin-transactions", nomeCompleto: "Ledger" },
      {
        id: "c1",
        nomeCompleto: "Carlos Teste",
        simulacoes: [
          {
            status: "aprovado",
            clientAccepted: "sim",
            prazo: "mensal",
            taxaAtrasoDia: "2",
            parcelas: [
              {
                numero: 1,
                valor: "500",
                dataVencimento: "2026-05-01",
                paga: false,
                jurosCongelados: true,
                dataCongelamento: "2026-05-05",
              },
              {
                numero: 2,
                valor: "500",
                dataVencimento: "2026-04-01",
                paga: false,
                jurosCongelados: true,
                dataCongelamento: "2026-04-20",
              },
            ],
          },
        ],
      },
    ],
    { taxaAtrasoDia: "2" },
    new Date(2026, 4, 12, 0, 0, 0, 0), // 2026-05-12: parcel 1 ends today (5+7), parcel 2 expired pos-7d
  );

  assert.equal(alerts.length, 2);
  const p1 = alerts.find((a) => a.parcelaNumero === 1);
  const p2 = alerts.find((a) => a.parcelaNumero === 2);
  assert.equal(p1?.phase, "encerra_hoje");
  assert.equal(p2?.phase, "vencido_pos_7d");
});

test("calculateParcelaDetails handles multiple chronological abatimentos without negative balance", () => {
  const calc = calculateParcelaDetails(
    {
      numero: 1,
      valor: "1000",
      dataVencimento: "2026-05-01",
      paga: false,
      abatimentos: [
        { data: "2026-05-06", valor: 300 },
        { data: "2026-05-11", valor: 1000 },
      ],
    },
    {
      sim: { taxaAtrasoDia: "1" },
      taxaGlobal: "1",
      hoje: new Date(2026, 4, 11, 0, 0, 0, 0),
    },
  );

  assert.equal(calc.abatimentosTotal, 1300);
  assert.ok(calc.valorAtualizado >= 0);
  assert.equal(calc.saldoAposUltimoAbatimento, 0);
});
