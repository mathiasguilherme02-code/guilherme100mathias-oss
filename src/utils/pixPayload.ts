export type PixKeyType =
  | "auto"
  | "telefone"
  | "cpf_cnpj"
  | "email"
  | "aleatoria";

export interface PixConfig {
  pixKey: string;
  keyType: PixKeyType;
  merchantName: string;
  merchantCity: string;
}

export const DEFAULT_PIX_CONFIG: PixConfig = {
  pixKey: "31972323040",
  keyType: "telefone",
  merchantName: "SILMARA GM EMPRESTIMO",
  merchantCity: "BELO HORIZONTE",
};

const isValidCpfDigits = (digits: string): boolean => {
  if (!/^\d{11}$/.test(digits)) return false;
  if (/^(\d)\1{10}$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += parseInt(digits[i], 10) * (10 - i);
  let rev = 11 - (sum % 11);
  if (rev >= 10) rev = 0;
  if (rev !== parseInt(digits[9], 10)) return false;
  sum = 0;
  for (let i = 0; i < 10; i++) sum += parseInt(digits[i], 10) * (11 - i);
  rev = 11 - (sum % 11);
  if (rev >= 10) rev = 0;
  return rev === parseInt(digits[10], 10);
};

export const normalizePixKey = (
  rawKey: string,
  keyType: PixKeyType = "auto",
): string => {
  const trimmed = String(rawKey || "").trim();
  if (!trimmed) return "";

  if (keyType === "email") return trimmed.toLowerCase();
  if (keyType === "aleatoria") return trimmed.toLowerCase();

  if (keyType === "telefone") {
    if (trimmed.startsWith("+")) {
      return `+${trimmed.slice(1).replace(/\D/g, "")}`;
    }
    const digits = trimmed.replace(/\D/g, "");
    if (!digits) return "";
    return digits.startsWith("55") && digits.length >= 12
      ? `+${digits}`
      : `+55${digits}`;
  }

  if (keyType === "cpf_cnpj") {
    return trimmed.replace(/\D/g, "");
  }

  // auto detection
  if (trimmed.includes("@")) return trimmed.toLowerCase();
  if (
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      trimmed,
    )
  ) {
    return trimmed.toLowerCase();
  }
  if (trimmed.startsWith("+")) {
    return `+${trimmed.slice(1).replace(/\D/g, "")}`;
  }

  const digits = trimmed.replace(/\D/g, "");
  if (digits.length === 14) return digits;
  if (digits.length === 11) {
    if (isValidCpfDigits(digits)) return digits;
    return `+55${digits}`;
  }
  if (digits.length === 10) return `+55${digits}`;
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith("55")) {
    return `+${digits}`;
  }
  return trimmed;
};

const stripAccentsAscii = (value: string): string =>
  String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7E]/g, "")
    .replace(/\s+/g, " ")
    .trim();

const formatTlv = (id: string, value: string): string => {
  const len = String(value.length).padStart(2, "0");
  return `${id}${len}${value}`;
};

export const computeCrc16Ccitt = (payloadWith6304: string): string => {
  let crc = 0xffff;
  for (let i = 0; i < payloadWith6304.length; i++) {
    crc ^= payloadWith6304.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
};

export interface GeneratePixBrCodeParams {
  pixKey: string;
  keyType?: PixKeyType;
  merchantName: string;
  merchantCity: string;
  amount: number;
  txid?: string;
  description?: string;
}

export const generatePixBrCode = (params: GeneratePixBrCodeParams): string => {
  const normalizedKey = normalizePixKey(
    params.pixKey,
    params.keyType || "auto",
  );
  if (!normalizedKey) return "";

  const guiTlv = formatTlv("00", "br.gov.bcb.pix");
  const keyTlv = formatTlv("01", normalizedKey);
  const base26Len = guiTlv.length + keyTlv.length;
  const maxDescLen = Math.max(0, 99 - base26Len - 4);
  const cleanDesc = stripAccentsAscii(params.description || "").slice(
    0,
    maxDescLen,
  );
  const merchantAccountValue =
    cleanDesc.length > 0
      ? `${guiTlv}${keyTlv}${formatTlv("02", cleanDesc)}`
      : `${guiTlv}${keyTlv}`;

  const merchantName = (
    stripAccentsAscii(params.merchantName || "GM EMPRESTIMO").toUpperCase() ||
    "GM EMPRESTIMO"
  ).slice(0, 25);

  const merchantCity = (
    stripAccentsAscii(params.merchantCity || "BELO HORIZONTE").toUpperCase() ||
    "BELO HORIZONTE"
  ).slice(0, 15);

  const safeAmount = Math.max(0, Number(params.amount) || 0);
  const amountTlv =
    safeAmount > 0 ? formatTlv("54", safeAmount.toFixed(2)) : "";

  const rawTxid = stripAccentsAscii(params.txid || "")
    .replace(/[^A-Za-z0-9]/g, "")
    .slice(0, 25);
  const txid = rawTxid || "***";
  const additionalData = formatTlv("62", formatTlv("05", txid));

  const payloadWithoutCrc =
    formatTlv("00", "01") +
    formatTlv("26", merchantAccountValue) +
    formatTlv("52", "0000") +
    formatTlv("53", "986") +
    amountTlv +
    formatTlv("58", "BR") +
    formatTlv("59", merchantName) +
    formatTlv("60", merchantCity) +
    additionalData +
    "6304";

  const crc = computeCrc16Ccitt(payloadWithoutCrc);
  return `${payloadWithoutCrc}${crc}`;
};
