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
