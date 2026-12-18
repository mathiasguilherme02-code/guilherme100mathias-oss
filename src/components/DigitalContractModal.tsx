import React, { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Download,
  Eraser,
  FileSignature,
  Loader2,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  exportDigitalContractPDF,
  type DigitalContractData,
} from "../utils/pdfExport";

export interface DigitalContractModalTarget {
  clientId: string;
  clientName: string;
  clientCpf: string;
  clientPhone: string;
  clientAddress: string;
  simIndex: number;
  loanNumber: number;
  loanDate: string;
  prazoLabel: string;
  principalValue: number;
  totalValue: number;
  taxaJurosLabel: string;
  taxaMoraLabel: string;
  parcelas: Array<{
    numero: number;
    dataVencimento: string;
    valor: number;
    paga: boolean;
    statusLabel: string;
  }>;
  contratoDigital?: DigitalContractData | null;
}

interface DigitalContractModalProps {
  target: DigitalContractModalTarget;
  isClientMode: boolean;
  isLoadingSignature?: boolean;
  isSubmitting?: boolean;
  formatCurrency: (val: number) => string;
  formatDate: (val: string) => string;
  onClose: () => void;
  onSignSubmit?: (payload: {
    aceiteTermos: boolean;
    signatureDataUrl?: string;
    assinaturaTexto?: string;
  }) => void;
}

export const DigitalContractModal: React.FC<DigitalContractModalProps> = ({
  target,
  isClientMode,
  isLoadingSignature = false,
  isSubmitting = false,
  formatCurrency,
  formatDate,
  onClose,
  onSignSubmit,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const [hasStroke, setHasStroke] = useState(false);
  const [aceiteTermos, setAceiteTermos] = useState(false);
  const [assinaturaTexto, setAssinaturaTexto] = useState(target.clientName || "");
  const [validationError, setValidationError] = useState("");

  const isSigned = Boolean(target.contratoDigital?.assinado);

  useEffect(() => {
    setValidationError("");
    setHasStroke(false);
    setAceiteTermos(false);
    setAssinaturaTexto(target.clientName || "");
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }, [target.clientId, target.simIndex, isSigned, target.clientName]);

  const getPointerCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    canvas.setPointerCapture(e.pointerId);
    const { x, y } = getPointerCoords(e);
    isDrawingRef.current = true;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#0f172a";
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const { x, y } = getPointerCoords(e);
    ctx.lineTo(x, y);
    ctx.stroke();
    if (!hasStroke) setHasStroke(true);
  };

  const handlePointerUp = () => {
    isDrawingRef.current = false;
  };

  const handleClearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    setHasStroke(false);
  };

  const handleConfirmSign = () => {
    if (!aceiteTermos) {
      setValidationError(
        "Marque a caixa confirmando que leu e concorda com as condições acima.",
      );
      return;
    }
    const cleanText = assinaturaTexto.trim();
    if (!hasStroke && cleanText.length < 3) {
      setValidationError(
        "Desenhe sua assinatura no quadro abaixo ou digite seu nome completo.",
      );
      return;
    }
    setValidationError("");
    const signatureDataUrl =
      hasStroke && canvasRef.current
        ? canvasRef.current.toDataURL("image/png")
        : undefined;
    onSignSubmit?.({
      aceiteTermos: true,
      ...(signatureDataUrl ? { signatureDataUrl } : {}),
      ...(cleanText ? { assinaturaTexto: cleanText } : {}),
    });
  };

  const safeSigImg =
    target.contratoDigital?.signatureDataUrl &&
    target.contratoDigital.signatureDataUrl
      .toLowerCase()
      .startsWith("data:image/png;base64,")
      ? target.contratoDigital.signatureDataUrl
      : "";

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full max-h-[92vh] flex flex-col overflow-hidden border border-slate-200">
        <div className="px-5 py-4 bg-slate-800 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 bg-yellow-400/20 text-yellow-300 rounded-xl shrink-0">
              <FileSignature size={20} />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold truncate">
                Nota Promissória e Contrato Digital — #{target.loanNumber}
              </h3>
              <p className="text-xs text-slate-300 truncate">
                {target.clientName} · CPF {target.clientCpf}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-700 transition-colors shrink-0"
            aria-label="Fechar contrato"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-4 bg-slate-50">
          {/* Resumo financeiro */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Resumo das Condições Aprovadas
              </span>
              {isSigned ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">
                  <ShieldCheck size={14} />
                  Assinado Digitalmente
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-900">
                  Aguardando Assinatura
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-100">
                <div className="text-slate-500">Valor Liberado</div>
                <div className="font-bold text-slate-900 text-sm tabular-nums mt-0.5">
                  {formatCurrency(target.principalValue)}
                </div>
              </div>
              <div className="p-2.5 bg-yellow-50 rounded-lg border border-yellow-200">
                <div className="text-yellow-800">Total a Pagar</div>
                <div className="font-bold text-yellow-900 text-sm tabular-nums mt-0.5">
                  {formatCurrency(target.totalValue)}
                </div>
              </div>
              <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-100">
                <div className="text-slate-500">Plano / Juros</div>
                <div className="font-semibold text-slate-800 mt-0.5">
                  {target.prazoLabel} ({target.taxaJurosLabel})
                </div>
              </div>
              <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-100">
                <div className="text-slate-500">Mora em Atraso</div>
                <div className="font-semibold text-slate-800 mt-0.5">
                  {target.taxaMoraLabel}
                </div>
              </div>
            </div>

            <div className="text-xs text-slate-600 space-y-1.5 bg-slate-50 p-3 rounded-lg border border-slate-200 leading-relaxed">
              <p>
                <strong>1.</strong> Pelo presente instrumento com força de{" "}
                <strong>Nota Promissória</strong>, o(a) emitente{" "}
                <strong>{target.clientName}</strong> (CPF{" "}
                <strong>{target.clientCpf}</strong>) reconhece dever e compromete-se a pagar à credora <strong>GM-EMPRÉSTIMO</strong> o montante de{" "}
                <strong>{formatCurrency(target.totalValue)}</strong> nas datas abaixo.
              </p>
              <p>
                <strong>2.</strong> Em caso de atraso no pagamento de qualquer parcela, incidirão juros diários de mora ({target.taxaMoraLabel}) até a efetiva quitação ou acordo de congelamento.
              </p>
              <p>
                <strong>3.</strong> O aceite eletrônico com assinatura digital e registro de data/hora formaliza a concordância integral com este contrato.
              </p>
            </div>

            {/* Tabela de parcelas */}
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-800 text-white">
                  <tr>
                    <th className="py-2 px-3">Parcela</th>
                    <th className="py-2 px-3">Vencimento</th>
                    <th className="py-2 px-3 text-right">Valor</th>
                    <th className="py-2 px-3">Situação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {target.parcelas.map((p) => (
                    <tr key={p.numero}>
                      <td className="py-2 px-3 font-semibold text-slate-800">
                        Parcela #{p.numero}
                      </td>
                      <td className="py-2 px-3 text-slate-600 tabular-nums">
                        {formatDate(p.dataVencimento)}
                      </td>
                      <td className="py-2 px-3 text-right font-bold text-slate-800 tabular-nums">
                        {formatCurrency(p.valor)}
                      </td>
                      <td className="py-2 px-3 text-slate-600">{p.statusLabel}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Área de assinatura ou assinatura registrada */}
          {isSigned ? (
            <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-emerald-900 font-bold text-sm">
                  <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
                  <span>Contrato Assinado e Registrado na Ficha</span>
                </div>
                {target.contratoDigital?.codigoAutenticacao && (
                  <span className="text-[11px] font-mono bg-white border border-emerald-200 px-2.5 py-0.5 rounded text-emerald-800">
                    Código: {target.contratoDigital.codigoAutenticacao}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-emerald-950">
                <div>
                  <span className="text-emerald-700">Signatário:</span>{" "}
                  <strong>
                    {target.contratoDigital?.nomeSignatario || target.clientName}
                  </strong>
                </div>
                <div className="tabular-nums">
                  <span className="text-emerald-700">Data/Hora:</span>{" "}
                  <strong>{target.contratoDigital?.assinadoEmBR || "-"}</strong>
                </div>
              </div>

              {isLoadingSignature ? (
                <div className="py-4 flex items-center gap-2 text-xs text-emerald-800">
                  <Loader2 size={15} className="animate-spin" />
                  <span>Carregando imagem da assinatura...</span>
                </div>
              ) : safeSigImg ? (
                <div className="bg-white border border-emerald-200 rounded-lg p-3 inline-block">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400 mb-1">
                    Assinatura capturada
                  </div>
                  <img
                    src={safeSigImg}
                    alt="Assinatura digital do cliente"
                    className="h-24 w-auto object-contain"
                  />
                </div>
              ) : (
                target.contratoDigital?.assinaturaTexto && (
                  <div className="bg-white border border-emerald-200 rounded-lg px-4 py-2 inline-block italic text-base font-semibold text-slate-800">
                    /s/ {target.contratoDigital.assinaturaTexto}
                  </div>
                )
              )}
            </div>
          ) : isClientMode || onSignSubmit ? (
            <div className="bg-white border-2 border-emerald-300 rounded-xl p-4 space-y-3">
              <div className="text-sm font-bold text-slate-800 flex items-center gap-2">
                <FileSignature size={17} className="text-emerald-600" />
                <span>
                  {isClientMode
                    ? "Assine na tela para aceitar o empréstimo"
                    : "Registrar assinatura digital do cliente"}
                </span>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-medium text-slate-600">
                    Desenhe sua assinatura com o dedo (celular) ou mouse:
                  </span>
                  <button
                    type="button"
                    onClick={handleClearCanvas}
                    className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900 font-semibold px-2 py-1 rounded bg-slate-100 hover:bg-slate-200"
                  >
                    <Eraser size={13} />
                    Limpar
                  </button>
                </div>
                <canvas
                  ref={canvasRef}
                  width={620}
                  height={160}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerLeave={handlePointerUp}
                  className="w-full h-36 bg-white border-2 border-dashed border-slate-300 rounded-xl cursor-crosshair touch-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Nome completo do signatário:
                </label>
                <input
                  type="text"
                  value={assinaturaTexto}
                  onChange={(e) => setAssinaturaTexto(e.target.value)}
                  placeholder="Digite seu nome completo"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-400"
                />
              </div>

              <label className="flex items-start gap-2.5 p-2.5 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer text-xs text-slate-800">
                <input
                  type="checkbox"
                  checked={aceiteTermos}
                  onChange={(e) => setAceiteTermos(e.target.checked)}
                  className="mt-0.5 rounded text-emerald-600"
                />
                <span>
                  Li e concordo integralmente com o resumo das parcelas, taxas de juros e vencimentos desta Nota Promissória / Contrato.
                </span>
              </label>

              {validationError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
                  {validationError}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleConfirmSign}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold shadow-sm transition-colors disabled:opacity-60"
                >
                  {isSubmitting ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : (
                    <CheckCircle2 size={16} />
                  )}
                  <span>
                    {isSubmitting
                      ? "Registrando assinatura..."
                      : "Assinar e Aceitar Empréstimo"}
                  </span>
                </button>
              </div>
            </div>
          ) : null}
        </div>

        <div className="px-5 py-3.5 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() =>
              exportDigitalContractPDF({
                clientName: target.clientName,
                clientCpf: target.clientCpf,
                clientPhone: target.clientPhone,
                clientAddress: target.clientAddress,
                loanNumber: target.loanNumber,
                loanDate: target.loanDate,
                prazoLabel: target.prazoLabel,
                principalValue: target.principalValue,
                totalValue: target.totalValue,
                taxaJurosLabel: target.taxaJurosLabel,
                taxaMoraLabel: target.taxaMoraLabel,
                parcelas: target.parcelas,
                contratoDigital: target.contratoDigital,
                formatCurrency,
                formatDate,
              })
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold transition-colors"
          >
            <Download size={14} />
            Baixar PDF do Contrato / Promissória
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition-colors"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};
