import crypto from "crypto";

const safeEqualStr = (a: string, b: string): boolean => {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
};

export const toCanonicalDateYMD = (raw: unknown): string => {
  const s = String(raw || "").trim();
  if (!s) return "";
  const brMatch = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (brMatch) return `${brMatch[3]}${brMatch[2]}${brMatch[1]}`;
  const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) return `${isoMatch[1]}${isoMatch[2]}${isoMatch[3]}`;
  const digits = s.replace(/\D/g, "");
  if (digits.length === 8) {
    const firstYear = Number(digits.slice(0, 4));
    const lastYear = Number(digits.slice(4, 8));
    if (lastYear >= 1900 && lastYear <= 2100) {
      return `${digits.slice(4, 8)}${digits.slice(2, 4)}${digits.slice(0, 2)}`;
    }
    if (firstYear >= 1900 && firstYear <= 2100) {
      return digits;
    }
  }
  return "";
};

export const isSystemClientRecord = (record: any): boolean => {
  if (!record || typeof record !== "object") return false;
  const id = String(record.id || "").trim().toLowerCase();
  const cpfDigits = String(record.cpf || record?.dados?.cpf || "").replace(/\D/g, "");
  return (
    id === "admin-transactions" ||
    id.startsWith("admin-") ||
    id.startsWith("system-") ||
    cpfDigits === "00000000000" ||
    Boolean(record.isAdminSystemDoc)
  );
};

export const verifyClientSecondFactor = (
  clientRecord: any,
  rawVerification: unknown,
): { ok: true } | { ok: false; status: number; code: string; error: string } => {
  if (isSystemClientRecord(clientRecord)) {
    return {
      ok: false,
      status: 403,
      code: "FORBIDDEN_RECORD",
      error: "Acesso negado.",
    };
  }

  const storedDob = toCanonicalDateYMD(clientRecord?.dataNascimento);
  const storedPhoneDigits = String(clientRecord?.telefone || "").replace(/\D/g, "");
  const hasStoredFactor = Boolean(storedDob) || storedPhoneDigits.length >= 4;

  if (!hasStoredFactor) {
    return {
      ok: false,
      status: 401,
      code: "VERIFICATION_UNAVAILABLE",
      error:
        "Cadastro sem data de nascimento ou telefone válido para confirmação. Solicite atualização ao administrador.",
    };
  }

  const rawStr = String(rawVerification || "").trim();
  const inputDigits = rawStr.replace(/\D/g, "");
  const inputDob = toCanonicalDateYMD(rawStr);

  if (!inputDigits && !inputDob) {
    return {
      ok: false,
      status: 401,
      code: "VERIFICATION_REQUIRED",
      error:
        "Confirme sua data de nascimento (DD/MM/AAAA) ou os 4 últimos dígitos do WhatsApp cadastrado.",
    };
  }

  const matchesDob = Boolean(storedDob && inputDob && safeEqualStr(inputDob, storedDob));
  const matchesPhoneLast4 = Boolean(
    storedPhoneDigits.length >= 4 &&
      inputDigits.length === 4 &&
      safeEqualStr(inputDigits, storedPhoneDigits.slice(-4)),
  );
  const matchesFullPhone = Boolean(
    storedPhoneDigits.length >= 8 &&
      inputDigits.length >= 8 &&
      (safeEqualStr(inputDigits, storedPhoneDigits) ||
        safeEqualStr(inputDigits.slice(-8), storedPhoneDigits.slice(-8))),
  );

  if (matchesDob || matchesPhoneLast4 || matchesFullPhone) {
    return { ok: true };
  }

  return {
    ok: false,
    status: 401,
    code: "VERIFICATION_FAILED",
    error:
      "Dado de confirmação incorreto. Verifique sua data de nascimento ou os 4 últimos dígitos do WhatsApp cadastrado.",
  };
};

export const enforceNonAdminClientUpdateBoundaries = (
  prevClientData: any,
  nextClientData: any,
): void => {
  nextClientData.cpf = prevClientData.cpf;
  if ("observacoesAdmin" in prevClientData) {
    nextClientData.observacoesAdmin = prevClientData.observacoesAdmin;
  } else {
    delete nextClientData.observacoesAdmin;
  }
  if ("fichaVisualizada" in prevClientData) {
    nextClientData.fichaVisualizada = prevClientData.fichaVisualizada;
  } else {
    delete nextClientData.fichaVisualizada;
  }
  if ("historicoExclusoes" in prevClientData) {
    nextClientData.historicoExclusoes = prevClientData.historicoExclusoes;
  } else {
    delete nextClientData.historicoExclusoes;
  }

  const prevSims: any[] = Array.isArray(prevClientData?.simulacoes)
    ? prevClientData.simulacoes
    : prevClientData?.simulacao
      ? [prevClientData.simulacao]
      : [];
  const nextSims: any[] = Array.isArray(nextClientData?.simulacoes)
    ? nextClientData.simulacoes
    : [];

  const prevByKey = new Map<string, any>();
  for (const s of prevSims) {
    if (!s || typeof s !== "object") continue;
    if (s.id) prevByKey.set(`id::${String(s.id)}`, s);
    prevByKey.set(`sig::${String(s.dataCriacao || "")}::${String(s.valorSolicitado || "")}`, s);
  }

  const protectedAdminSimFields = [
    "id",
    "valorSolicitado",
    "valorTotal",
    "valorParcela",
    "qtdParcelas",
    "taxaJuros",
    "taxaAtrasoDia",
    "tipoTaxa",
    "dataCriacao",
    "observacoesAdmin",
    "contratoDigital",
    "congelado",
    "dataCongelamento",
    "valorCongelado",
    "totalAbatido",
    "abatimentos",
    "historicoParcelas",
  ];

  const lockedSims: any[] = [];
  for (let idx = 0; idx < nextSims.length; idx++) {
    const sim = { ...(nextSims[idx] || {}) };
    const prevMatch =
      (sim.id && prevByKey.get(`id::${String(sim.id)}`)) ||
      prevByKey.get(`sig::${String(sim.dataCriacao || "")}::${String(sim.valorSolicitado || "")}`) ||
      (prevSims[idx] && String(prevSims[idx]?.dataCriacao || "") === String(sim.dataCriacao || "")
        ? prevSims[idx]
        : null);

    if (!prevMatch) {
      sim.status = "pendente";
      delete sim.clientAccepted;
      delete sim.observacoesAdmin;
      delete sim.contratoDigital;
      delete sim.congelado;
      delete sim.dataCongelamento;
      delete sim.valorCongelado;
      delete sim.totalAbatido;
      delete sim.abatimentos;
      if (Array.isArray(sim.parcelas)) {
        sim.parcelas = sim.parcelas.map((p: any) => ({
          numero: p?.numero,
          valor: p?.valor,
          dataVencimento: p?.dataVencimento,
          paga: false,
          status: "pendente",
        }));
      }
      lockedSims.push(sim);
      continue;
    }

    for (const field of protectedAdminSimFields) {
      if (field in prevMatch) {
        sim[field] = prevMatch[field];
      } else {
        delete sim[field];
      }
    }

    if (Array.isArray(prevMatch.parcelas)) {
      sim.parcelas = prevMatch.parcelas.map((p: any) => ({ ...p }));
    }

    const prevStatus = String(prevMatch.status || "pendente").toLowerCase().trim();
    const reqStatus = String(sim.status || prevStatus).toLowerCase().trim();

    if (prevStatus === "aprovado" && prevMatch.clientAccepted === "sim") {
      sim.status = prevMatch.status;
      sim.clientAccepted = "sim";
      if ("arquivado" in prevMatch) sim.arquivado = prevMatch.arquivado;
    } else if (prevStatus !== "aprovado" && reqStatus === "aprovado") {
      sim.status = prevMatch.status || "pendente";
      if ("clientAccepted" in prevMatch) sim.clientAccepted = prevMatch.clientAccepted;
      else delete sim.clientAccepted;
    } else if (reqStatus === "cancelado_pelo_cliente" && prevStatus !== "aprovado") {
      sim.status = "cancelado_pelo_cliente";
      sim.arquivado = true;
      sim.clientAccepted = "nao";
    } else if (
      reqStatus === "reprovado" &&
      prevMatch.clientAccepted !== "sim" &&
      (prevStatus === "pendente" || prevStatus === "aprovado")
    ) {
      sim.status = "reprovado";
      sim.arquivado = true;
      sim.clientAccepted = "nao";
    } else {
      sim.status = prevMatch.status || "pendente";
      if (prevStatus === "aprovado" && (sim.clientAccepted === "sim" || sim.clientAccepted === "nao")) {
        // Permitted client decision on an approved proposal
      } else if ("clientAccepted" in prevMatch) {
        sim.clientAccepted = prevMatch.clientAccepted;
      } else {
        delete sim.clientAccepted;
      }
      if ("arquivado" in prevMatch) sim.arquivado = prevMatch.arquivado;
      else delete sim.arquivado;
    }

    lockedSims.push(sim);
  }

  for (const prevSim of prevSims) {
    const stillPresent = lockedSims.some(
      (ls) =>
        (prevSim?.id && ls?.id === prevSim.id) ||
        `${String(ls?.dataCriacao || "")}::${String(ls?.valorSolicitado || "")}` ===
          `${String(prevSim?.dataCriacao || "")}::${String(prevSim?.valorSolicitado || "")}`,
    );
    if (!stillPresent && prevSim) {
      lockedSims.push(prevSim);
    }
  }

  nextClientData.simulacoes = lockedSims;
};
