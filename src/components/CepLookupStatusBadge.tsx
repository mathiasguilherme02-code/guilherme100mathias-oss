import React from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Loader2,
} from "lucide-react";
import { CepLookupStatus } from "../utils/cepMask";

interface CepLookupStatusBadgeProps {
  status: CepLookupStatus;
}

export const CepLookupStatusBadge: React.FC<CepLookupStatusBadgeProps> = ({
  status,
}) => {
  if (status === "idle") return null;

  if (status === "loading") {
    return (
      <div
        role="status"
        aria-live="polite"
        data-cep-status="loading"
        className="mt-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-800 shadow-2xs"
      >
        <div className="flex items-center gap-1.5">
          <Loader2 size={14} className="animate-spin text-amber-600 shrink-0" />
          <span>Buscando endereço pelo CEP...</span>
        </div>
        <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-amber-200/80">
          <div className="h-full w-2/3 animate-pulse rounded-full bg-amber-500" />
        </div>
      </div>
    );
  }

  if (status === "success") {
    return (
      <div
        role="status"
        aria-live="polite"
        data-cep-status="success"
        className="mt-1.5 flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700"
      >
        <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
        <span>Endereço preenchido automaticamente</span>
      </div>
    );
  }

  if (status === "not_found") {
    return (
      <div
        role="status"
        aria-live="polite"
        data-cep-status="not_found"
        className="mt-1.5 flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700"
      >
        <AlertCircle size={14} className="text-rose-600 shrink-0" />
        <span>CEP não encontrado. Preencha o endereço manualmente.</span>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      data-cep-status="error"
      className="mt-1.5 flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800"
    >
      <AlertTriangle size={14} className="text-amber-600 shrink-0" />
      <span>Erro ao consultar CEP. Preencha o endereço manualmente.</span>
    </div>
  );
};
