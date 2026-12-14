import React, { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { toast } from "sonner";
import {
  Check,
  Copy,
  Phone,
  QrCode,
  RotateCcw,
  Settings,
  X,
} from "lucide-react";
import {
  DEFAULT_PIX_CONFIG,
  generatePixBrCode,
  normalizePixKey,
  PixConfig,
  PixKeyType,
} from "../utils/pixPayload";
import { normalizeWhatsAppDigitsShared } from "../utils/whatsappReminders";

export type PixQrTone = "overdue" | "today" | "frozen" | "upcoming" | "promise";

export interface PixQrModalTarget {
  clientName: string;
  clientPhone?: string;
  referencia: string;
  dataVencimentoLabel: string;
  diasAtraso: number;
  valor: number;
  txidHint?: string;
  tone?: PixQrTone;
  statusLabel?: string;
  isClientSelfService?: boolean;
}

interface PixQrModalProps {
  target: PixQrModalTarget | null;
  onClose: () => void;
  onCopyText?: (text: string) => Promise<boolean> | boolean;
  initialPixConfig?: Partial<PixConfig> | null;
  onSavePixConfig?: (config: PixConfig) => Promise<boolean | void> | boolean | void;
}

const STORAGE_KEY = "gm_pix_qr_config";

const mergePixConfig = (raw?: Partial<PixConfig> | null): PixConfig => ({
  pixKey: String(raw?.pixKey || DEFAULT_PIX_CONFIG.pixKey),
  keyType: (raw?.keyType as PixKeyType) || DEFAULT_PIX_CONFIG.keyType,
  merchantName: String(raw?.merchantName || DEFAULT_PIX_CONFIG.merchantName),
  merchantCity: String(raw?.merchantCity || DEFAULT_PIX_CONFIG.merchantCity),
});

const loadStoredPixConfig = (initial?: Partial<PixConfig> | null): PixConfig => {
  if (initial?.pixKey || initial?.merchantName) {
    return mergePixConfig(initial);
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PIX_CONFIG;
    return mergePixConfig(JSON.parse(raw));
  } catch {
    return DEFAULT_PIX_CONFIG;
  }
};

const formatBRL = (val: number): string =>
  (Number(val) || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });

export const PixQrModal: React.FC<PixQrModalProps> = ({
  target,
  onClose,
  onCopyText,
  initialPixConfig,
  onSavePixConfig,
}) => {
  const [pixConfig, setPixConfig] = useState<PixConfig>(() =>
    loadStoredPixConfig(initialPixConfig),
  );
  const [amountInput, setAmountInput] = useState<string>("");
  const [showSettings, setShowSettings] = useState(false);
  const [savingPixConfig, setSavingPixConfig] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (initialPixConfig && (initialPixConfig.pixKey || initialPixConfig.merchantName)) {
      setPixConfig(mergePixConfig(initialPixConfig));
    }
  }, [
    initialPixConfig?.pixKey,
    initialPixConfig?.keyType,
    initialPixConfig?.merchantName,
    initialPixConfig?.merchantCity,
  ]);

  useEffect(() => {
    if (target) {
      setAmountInput((Number(target.valor) || 0).toFixed(2));
      setCopied(false);
      if (target.isClientSelfService) {
        setShowSettings(false);
      }
    }
  }, [target]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(pixConfig));
    } catch {}
  }, [pixConfig]);

  const parsedAmount = useMemo(() => {
    const cleaned = String(amountInput || "").replace(",", ".");
    const num = parseFloat(cleaned);
    return Number.isFinite(num) && num > 0 ? Math.round(num * 100) / 100 : 0;
  }, [amountInput]);

  const brCode = useMemo(() => {
    if (!target) return "";
    return generatePixBrCode({
      pixKey: pixConfig.pixKey,
      keyType: pixConfig.keyType,
      merchantName: pixConfig.merchantName,
      merchantCity: pixConfig.merchantCity,
      amount: parsedAmount,
      txid: target.txidHint || "GMEMPRESTIMO",
      description: `${target.referencia} - ${target.clientName}`.slice(0, 40),
    });
  }, [target, pixConfig, parsedAmount]);

  useEffect(() => {
    let active = true;
    if (!brCode) {
      setQrDataUrl("");
      return;
    }
    QRCode.toDataURL(brCode, {
      width: 240,
      margin: 2,
      errorCorrectionLevel: "M",
      color: {
        dark: "#0f172a",
        light: "#ffffff",
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl("");
      });
    return () => {
      active = false;
    };
  }, [brCode]);

  if (!target) return null;

  const normalizedKeyDisplay = normalizePixKey(
    pixConfig.pixKey,
    pixConfig.keyType,
  );

  const handleCopyPix = async () => {
    if (!brCode) {
      toast.error("Configure uma chave Pix válida para gerar o código.");
      return;
    }
    try {
      let ok = false;
      if (onCopyText) {
        ok = Boolean(await onCopyText(brCode));
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(brCode);
        ok = true;
      }
      if (!ok) {
        const ta = document.createElement("textarea");
        ta.value = brCode;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand("copy");
        document.body.removeChild(ta);
      }
      if (ok) {
        setCopied(true);
        toast.success("Código Pix copia-e-cola copiado!");
        setTimeout(() => setCopied(false), 2500);
      } else {
        toast.error("Não foi possível copiar automaticamente.");
      }
    } catch {
      toast.error("Não foi possível copiar o código Pix.");
    }
  };

  const resolvedTone: PixQrTone =
    target.tone ?? (target.diasAtraso > 0 ? "overdue" : "upcoming");

  const statusText =
    target.statusLabel ||
    (target.diasAtraso > 0
      ? `Em atraso há ${target.diasAtraso} ${target.diasAtraso === 1 ? "dia" : "dias"}`
      : "Em aberto para pagamento");

  const toneStyles: Record<
    PixQrTone,
    { banner: string; heading: string; sub: string; inputBorder: string }
  > = {
    overdue: {
      banner: "bg-rose-50 border-rose-200",
      heading: "text-rose-700",
      sub: "text-rose-600",
      inputBorder: "border-rose-300",
    },
    today: {
      banner: "bg-amber-50 border-amber-200",
      heading: "text-amber-800",
      sub: "text-amber-700",
      inputBorder: "border-amber-300",
    },
    frozen: {
      banner: "bg-blue-50 border-blue-200",
      heading: "text-blue-800",
      sub: "text-blue-700",
      inputBorder: "border-blue-300",
    },
    promise: {
      banner: "bg-sky-50 border-sky-200",
      heading: "text-sky-800",
      sub: "text-sky-700",
      inputBorder: "border-sky-300",
    },
    upcoming: {
      banner: "bg-emerald-50 border-emerald-200",
      heading: "text-emerald-800",
      sub: "text-emerald-700",
      inputBorder: "border-emerald-300",
    },
  };
  const toneStyle = toneStyles[resolvedTone];

  const isClientSelfService = Boolean(target.isClientSelfService);
  const waDigits = isClientSelfService
    ? ""
    : normalizeWhatsAppDigitsShared(target.clientPhone);
  const waMsg = brCode
    ? `Olá ${target.clientName.split(" ")[0]}, segue o código Pix copia-e-cola referente a ${target.referencia} no valor de ${formatBRL(parsedAmount)}:\n\n${brCode}`
    : "";
  const waHref =
    !isClientSelfService && waDigits
      ? `https://wa.me/${waDigits}?text=${encodeURIComponent(waMsg)}`
      : "";

  return (
    <div
      data-testid="pix-qr-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden my-auto">
        <div className="bg-slate-900 text-white px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
              <QrCode size={20} />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold truncate">
                Pix Copia-e-Cola &amp; QR Code
              </h3>
              <p className="text-xs text-slate-300 truncate">
                {target.clientName} · {target.referencia}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar modal Pix"
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className={`${toneStyle.banner} border rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3`}>
            <div>
              <p className={`text-xs font-semibold ${toneStyle.heading}`}>
                Vencimento: {target.dataVencimentoLabel}
              </p>
              <p className={`text-xs ${toneStyle.sub}`}>
                {statusText}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <label className="text-xs font-semibold text-slate-700">
                Valor (R$):
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                data-testid="pix-amount-input"
                className={`w-28 px-2.5 py-1.5 text-sm font-bold text-slate-900 bg-white border ${toneStyle.inputBorder} rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none text-right tabular-nums`}
              />
              {Math.abs(parsedAmount - target.valor) > 0.009 && (
                <button
                  type="button"
                  onClick={() =>
                    setAmountInput((Number(target.valor) || 0).toFixed(2))
                  }
                  title="Restaurar valor atualizado da parcela"
                  className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 hover:text-slate-900"
                >
                  <RotateCcw size={14} />
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-col items-center justify-center bg-slate-50 border border-slate-200 rounded-xl p-4">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`QR Code Pix de ${formatBRL(parsedAmount)}`}
                data-testid="pix-qr-image"
                className="w-48 h-48 rounded-lg border border-slate-200 bg-white p-1.5 shadow-xs"
              />
            ) : (
              <div className="w-48 h-48 rounded-lg border border-dashed border-slate-300 flex items-center justify-center text-xs text-slate-500 text-center px-4">
                Informe uma chave Pix válida para gerar o QR Code
              </div>
            )}
            <p className="text-xs text-slate-600 mt-2.5 text-center">
              Valor do Pix:{" "}
              <strong className="text-slate-900 tabular-nums">
                {formatBRL(parsedAmount)}
              </strong>{" "}
              · Chave:{" "}
              <strong className="text-slate-800">
                {normalizedKeyDisplay || "Não configurada"}
              </strong>
            </p>
            {isClientSelfService && pixConfig.merchantName && (
              <p className="text-[11px] text-slate-500 mt-0.5 text-center">
                Favorecido: <strong className="text-slate-700">{pixConfig.merchantName}</strong>
              </p>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Código Pix Copia-e-Cola
              </label>
              {!isClientSelfService && (
                <button
                  type="button"
                  onClick={() => setShowSettings((prev) => !prev)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-800"
                >
                  <Settings size={13} />
                  <span>
                    {showSettings ? "Ocultar chave Pix" : "Configurar chave Pix"}
                  </span>
                </button>
              )}
            </div>
            <textarea
              readOnly
              rows={3}
              value={brCode}
              data-testid="pix-brcode-textarea"
              onClick={(e) => (e.target as HTMLTextAreaElement).select()}
              className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-300 rounded-xl text-slate-800 focus:ring-2 focus:ring-emerald-500 outline-none resize-none break-all"
            />
          </div>

          {!isClientSelfService && showSettings && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700">
                  Dados da Chave Pix Recebedora
                </span>
                <button
                  type="button"
                  onClick={() => setPixConfig(DEFAULT_PIX_CONFIG)}
                  className="text-[11px] font-medium text-slate-600 hover:text-slate-900 underline"
                >
                  Restaurar padrão
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Tipo de Chave
                  </label>
                  <select
                    value={pixConfig.keyType}
                    onChange={(e) =>
                      setPixConfig((prev) => ({
                        ...prev,
                        keyType: e.target.value as PixKeyType,
                      }))
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="telefone">Telefone (+55)</option>
                    <option value="cpf_cnpj">CPF / CNPJ</option>
                    <option value="email">E-mail</option>
                    <option value="aleatoria">Chave Aleatória</option>
                    <option value="auto">Automático</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Chave Pix
                  </label>
                  <input
                    type="text"
                    value={pixConfig.pixKey}
                    onChange={(e) =>
                      setPixConfig((prev) => ({
                        ...prev,
                        pixKey: e.target.value,
                      }))
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg outline-none focus:ring-2 focus:ring-emerald-500"
                    placeholder="Ex: 31972323040"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Nome do Recebedor
                  </label>
                  <input
                    type="text"
                    maxLength={25}
                    value={pixConfig.merchantName}
                    onChange={(e) =>
                      setPixConfig((prev) => ({
                        ...prev,
                        merchantName: e.target.value,
                      }))
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Cidade
                  </label>
                  <input
                    type="text"
                    maxLength={15}
                    value={pixConfig.merchantCity}
                    onChange={(e) =>
                      setPixConfig((prev) => ({
                        ...prev,
                        merchantCity: e.target.value,
                      }))
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>
              {onSavePixConfig && (
                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    disabled={savingPixConfig}
                    onClick={async () => {
                      setSavingPixConfig(true);
                      try {
                        await onSavePixConfig(pixConfig);
                      } finally {
                        setSavingPixConfig(false);
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-white text-[11px] font-semibold transition-colors"
                  >
                    {savingPixConfig ? "Salvando..." : "Salvar Chave Pix"}
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
            {waHref && (
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold transition-colors"
              >
                <Phone size={14} />
                <span>Enviar via WhatsApp</span>
              </a>
            )}
            <button
              type="button"
              onClick={handleCopyPix}
              data-testid="copy-pix-brcode-btn"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition-colors"
            >
              {copied ? <Check size={15} /> : <Copy size={15} />}
              <span>{copied ? "Copiado!" : "Copiar Código Pix"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
