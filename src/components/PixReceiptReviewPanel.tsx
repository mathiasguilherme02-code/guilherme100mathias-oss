import React, { useState } from "react";
import {
  CheckCircle2,
  Download,
  Eye,
  FileText,
  Loader2,
  Receipt,
  X,
  XCircle,
  AlertTriangle,
  Clock,
} from "lucide-react";

export interface ParcelComprovantePix {
  id?: string;
  status: "em_conferencia" | "aprovado" | "recusado";
  uploadedAt: string;
  fileName: string;
  mimeType: string;
  dataUrl?: string;
  hasFile?: boolean;
  observacaoCliente?: string;
  motivoRecusa?: string;
  reviewedAt?: string;
  valorInformado?: number;
}

export interface PendingPixReceiptItem {
  clientId: string;
  clientName: string;
  clientCpf: string;
  simIndex: number;
  parcelaIndex: number;
  parcelaNumero: number;
  isLembrete: boolean;
  dataVencimento: string;
  valorAtualizado: number;
  comprovante: ParcelComprovantePix;
}

const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);

export async function compressReceiptFileToDataUrl(file: File): Promise<{
  dataUrl: string;
  fileName: string;
  mimeType: string;
}> {
  const mime = (file.type || "").toLowerCase();
  const isPdf = mime === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");

  if (isPdf) {
    if (file.size > 4.5 * 1024 * 1024) {
      throw new Error("PDF muito grande. O limite para comprovante em PDF é 4,5 MB.");
    }
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("Não foi possível ler o arquivo PDF."));
      reader.readAsDataURL(file);
    });
    return {
      dataUrl,
      fileName: file.name || "comprovante_pix.pdf",
      mimeType: "application/pdf",
    };
  }

  if (!ALLOWED_IMAGE_TYPES.has(mime) && !mime.startsWith("image/")) {
    throw new Error("Envie uma foto (JPG, PNG ou WebP) ou arquivo PDF.");
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Não foi possível ler a imagem."));
    reader.readAsDataURL(file);
  });

  // Compress & normalize any photo (including PNG/HEIC/large camera shots) to JPEG <= 1400px
  const compressedDataUrl = await new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 1400;
      let width = img.naturalWidth || img.width;
      let height = img.naturalHeight || img.height;
      if (width > maxDim || height > maxDim) {
        if (width >= height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, width);
      canvas.height = Math.max(1, height);
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("Falha ao processar imagem do comprovante."));
        return;
      }
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL("image/jpeg", 0.8));
    };
    img.onerror = () =>
      reject(new Error("Formato de imagem não suportado. Tente JPG, PNG ou PDF."));
    img.src = rawDataUrl;
  });

  return {
    dataUrl: compressedDataUrl,
    fileName: (file.name || "comprovante_pix").replace(/\.[^.]+$/, "") + ".jpg",
    mimeType: "image/jpeg",
  };
}

export function isSafeDisplayReceiptUrl(url?: string): boolean {
  if (!url || typeof url !== "string") return false;
  const lower = url.trim().toLowerCase();
  return (
    lower.startsWith("data:image/jpeg;base64,") ||
    lower.startsWith("data:image/jpg;base64,") ||
    lower.startsWith("data:image/png;base64,") ||
    lower.startsWith("data:image/webp;base64,") ||
    lower.startsWith("data:application/pdf;base64,")
  );
}

interface QueueBannerProps {
  items: PendingPixReceiptItem[];
  busyKey: string | null;
  formatCurrency: (val: number) => string;
  formatDate: (val: string) => string;
  onOpenClient: (clientId: string) => void;
  onViewReceipt: (item: PendingPixReceiptItem) => void;
  onApproveReceipt: (item: PendingPixReceiptItem) => void;
  onRejectReceipt: (item: PendingPixReceiptItem, motivo: string) => void;
}

export const PixReceiptQueueBanner: React.FC<QueueBannerProps> = ({
  items,
  busyKey,
  formatCurrency,
  formatDate,
  onOpenClient,
  onViewReceipt,
  onApproveReceipt,
  onRejectReceipt,
}) => {
  const [rejectingItemKey, setRejectingItemKey] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [expanded, setExpanded] = useState(true);

  if (items.length === 0) return null;

  return (
    <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-4 sm:p-5 mb-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="p-2 bg-amber-200/80 text-amber-900 rounded-xl shrink-0">
            <Receipt size={20} />
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-bold text-amber-950 flex items-center gap-2">
              <span>Comprovantes PIX para Conferir ({items.length})</span>
            </h3>
            <p className="text-xs text-amber-800">
              Clientes enviaram comprovantes pelo portal aguardando conferência e baixa.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="px-3 py-1.5 rounded-lg bg-white hover:bg-amber-100 border border-amber-300 text-amber-900 text-xs font-semibold transition-colors"
        >
          {expanded ? "Recolher fila" : "Exibir fila"}
        </button>
      </div>

      {expanded && (
        <div className="mt-4 space-y-2.5">
          {items.map((item) => {
            const key = `${item.clientId}:${item.simIndex}:${item.parcelaIndex}`;
            const isBusy = busyKey === key;
            const isRejectingThis = rejectingItemKey === key;
            return (
              <div
                key={key}
                className="bg-white border border-amber-200 rounded-xl p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 shadow-xs"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenClient(item.clientId)}
                      className="text-sm font-bold text-slate-900 hover:text-yellow-700 hover:underline text-left truncate"
                    >
                      {item.clientName}
                    </button>
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-amber-100 text-amber-900">
                      {item.isLembrete
                        ? `Lembrete #${item.parcelaNumero}`
                        : `Parcela #${item.parcelaNumero}`}
                    </span>
                    <span className="text-xs font-bold text-emerald-700 tabular-nums">
                      {formatCurrency(item.valorAtualizado)}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
                    <span>CPF: {item.clientCpf}</span>
                    <span>Vencimento: {formatDate(item.dataVencimento)}</span>
                    <span className="inline-flex items-center gap-1 text-slate-500">
                      <Clock size={12} />
                      Enviado em{" "}
                      {new Date(item.comprovante.uploadedAt).toLocaleString("pt-BR")}
                    </span>
                  </div>
                  {item.comprovante.observacaoCliente && (
                    <div className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded px-2 py-1 mt-1">
                      <span className="font-semibold">Obs. do cliente: </span>
                      {item.comprovante.observacaoCliente}
                    </div>
                  )}
                </div>

                {isRejectingThis ? (
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 lg:w-96">
                    <input
                      type="text"
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      placeholder="Motivo (ex.: imagem ilegível, valor divergente)"
                      className="flex-1 px-2.5 py-1.5 text-xs border border-rose-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-400"
                    />
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          onRejectReceipt(
                            item,
                            rejectReason.trim() || "Comprovante não confirmado. Envie novamente.",
                          );
                          setRejectingItemKey(null);
                          setRejectReason("");
                        }}
                        className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-60"
                      >
                        Confirmar recusa
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRejectingItemKey(null);
                          setRejectReason("");
                        }}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onViewReceipt(item)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold transition-colors"
                    >
                      <Eye size={14} className="text-blue-600" />
                      Ver Comprovante
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onApproveReceipt(item)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors disabled:opacity-60"
                    >
                      {isBusy ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <CheckCircle2 size={14} />
                      )}
                      Aprovar e Dar Baixa
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        setRejectingItemKey(key);
                        setRejectReason("");
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold transition-colors"
                    >
                      <XCircle size={14} />
                      Recusar
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

interface ViewerModalProps {
  isOpen: boolean;
  title: string;
  subtitle?: string;
  comprovante: ParcelComprovantePix | null;
  isLoading: boolean;
  isAdminMode?: boolean;
  isActionBusy?: boolean;
  onClose: () => void;
  onApprove?: () => void;
  onReject?: (reason: string) => void;
}

export const PixReceiptViewerModal: React.FC<ViewerModalProps> = ({
  isOpen,
  title,
  subtitle,
  comprovante,
  isLoading,
  isAdminMode = false,
  isActionBusy = false,
  onClose,
  onApprove,
  onReject,
}) => {
  const [showRejectBox, setShowRejectBox] = useState(false);
  const [reason, setReason] = useState("");

  if (!isOpen) return null;

  const safeDataUrl =
    comprovante?.dataUrl && isSafeDisplayReceiptUrl(comprovante.dataUrl)
      ? comprovante.dataUrl
      : "";
  const isPdf =
    safeDataUrl.toLowerCase().startsWith("data:application/pdf") ||
    comprovante?.mimeType?.toLowerCase() === "application/pdf";

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden border border-slate-200">
        <div className="px-5 py-4 bg-slate-800 text-white flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-bold truncate">{title}</h3>
            {subtitle && (
              <p className="text-xs text-slate-300 truncate mt-0.5">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-700 transition-colors shrink-0"
            aria-label="Fechar visualizador"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex-1 space-y-4 bg-slate-50">
          {comprovante && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-white border border-slate-200 rounded-xl p-3">
              <div className="space-y-0.5">
                <div className="font-semibold text-slate-800">
                  Arquivo: {comprovante.fileName}
                </div>
                <div className="text-slate-500 tabular-nums">
                  Enviado em {new Date(comprovante.uploadedAt).toLocaleString("pt-BR")}
                </div>
                {comprovante.observacaoCliente && (
                  <div className="text-slate-700 pt-1">
                    <span className="font-semibold">Obs. do cliente: </span>
                    {comprovante.observacaoCliente}
                  </div>
                )}
                {comprovante.status === "recusado" && comprovante.motivoRecusa && (
                  <div className="text-rose-700 pt-1 font-medium">
                    Motivo da recusa: {comprovante.motivoRecusa}
                  </div>
                )}
              </div>
              <span
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                  comprovante.status === "aprovado"
                    ? "bg-emerald-100 text-emerald-800"
                    : comprovante.status === "recusado"
                      ? "bg-rose-100 text-rose-800"
                      : "bg-amber-100 text-amber-900"
                }`}
              >
                {comprovante.status === "aprovado"
                  ? "Aprovado e Pago"
                  : comprovante.status === "recusado"
                    ? "Recusado"
                    : "Em Conferência"}
              </span>
            </div>
          )}

          {isLoading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2 text-slate-500 text-sm">
              <Loader2 size={28} className="animate-spin text-yellow-500" />
              <span>Carregando comprovante...</span>
            </div>
          ) : !safeDataUrl ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-500 text-sm bg-white border border-slate-200 rounded-xl">
              <AlertTriangle size={28} className="text-amber-500" />
              <span>Arquivo do comprovante indisponível.</span>
            </div>
          ) : isPdf ? (
            <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col items-center gap-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                <FileText size={20} className="text-rose-600" />
                <span>Comprovante em PDF</span>
              </div>
              <iframe
                src={safeDataUrl}
                title="Comprovante PIX PDF"
                className="w-full h-[420px] rounded-lg border border-slate-200"
              />
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl p-3 flex justify-center">
              <img
                src={safeDataUrl}
                alt="Comprovante PIX"
                className="max-h-[58vh] w-auto rounded-lg object-contain"
              />
            </div>
          )}

          {isAdminMode && showRejectBox && onReject && (
            <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 space-y-2">
              <label className="block text-xs font-bold text-rose-900">
                Motivo da recusa (visível ao cliente no portal):
              </label>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Ex.: Imagem cortada, valor divergente ou data incorreta"
                className="w-full px-3 py-2 text-xs border border-rose-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-rose-400"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowRejectBox(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium"
                >
                  Voltar
                </button>
                <button
                  type="button"
                  disabled={isActionBusy}
                  onClick={() =>
                    onReject(
                      reason.trim() || "Comprovante não confirmado. Envie novamente.",
                    )
                  }
                  className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-60"
                >
                  Confirmar Recusa
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            {safeDataUrl && (
              <a
                href={safeDataUrl}
                download={comprovante?.fileName || "comprovante_pix"}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-semibold transition-colors"
              >
                <Download size={14} />
                Baixar Arquivo
              </a>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isAdminMode && comprovante?.status === "em_conferencia" && (
              <>
                {onReject && !showRejectBox && (
                  <button
                    type="button"
                    disabled={isActionBusy}
                    onClick={() => {
                      setReason("");
                      setShowRejectBox(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold transition-colors"
                  >
                    <XCircle size={14} />
                    Recusar
                  </button>
                )}
                {onApprove && (
                  <button
                    type="button"
                    disabled={isActionBusy}
                    onClick={onApprove}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors disabled:opacity-60"
                  >
                    {isActionBusy ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <CheckCircle2 size={14} />
                    )}
                    Aprovar e Dar Baixa
                  </button>
                )}
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-semibold transition-colors"
            >
              Fechar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
