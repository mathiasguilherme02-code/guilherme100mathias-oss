export type CepLookupStatus =
  | "idle"
  | "loading"
  | "success"
  | "not_found"
  | "error";

export type CepTargetKey =
  | "client"
  | "parente"
  | "atividadeFinanceira"
  | "produto";

export const extractCepDigits = (value: string): string =>
  String(value || "")
    .replace(/\D/g, "")
    .slice(0, 8);

export const formatCepMask = (value: string): string => {
  const digits = extractCepDigits(value);
  if (digits.length > 5) {
    return `${digits.slice(0, 5)}-${digits.slice(5)}`;
  }
  return digits;
};

export const isCompleteCep = (value: string): boolean =>
  extractCepDigits(value).length === 8;
