import React, { useCallback, useEffect, useState } from "react";
import {
  Database,
  ExternalLink,
  FileSignature,
  History,
  Loader2,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  Edit2,
} from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "../utils/firestoreBridge";

export interface AuditHistoryEntry {
  id: string;
  type: string;
  category: "pix" | "contract" | "backup" | "danger" | "edit";
  label: string;
  clientId: string;
  clientName: string;
  timestamp: string;
  timestampBR: string;
  summary: string;
  actor: string;
  canRestoreClient: boolean;
}

interface AuditHistoryPanelProps {
  adminToken: string | null;
  clients: any[];
  onOpenClient: (client: any) => void;
  onClientRestored: (restoredClient: any) => void;
}

const CATEGORY_STYLES: Record<
  AuditHistoryEntry["category"],
  { bg: string; text: string; border: string }
> = {
  pix: {
    bg: "bg-amber-100",
    text: "text-amber-900",
    border: "border-amber-200",
  },
  contract: {
    bg: "bg-indigo-100",
    text: "text-indigo-900",
    border: "border-indigo-200",
  },
  backup: {
    bg: "bg-emerald-100",
    text: "text-emerald-900",
    border: "border-emerald-200",
  },
  danger: {
    bg: "bg-rose-100",
    text: "text-rose-900",
    border: "border-rose-200",
  },
  edit: {
    bg: "bg-slate-200",
    text: "text-slate-800",
    border: "border-slate-300",
  },
};

const renderCategoryIcon = (category: AuditHistoryEntry["category"]) => {
  switch (category) {
    case "pix":
      return <Receipt size={13} />;
    case "contract":
      return <FileSignature size={13} />;
    case "backup":
      return <Database size={13} />;
    case "danger":
      return <Trash2 size={13} />;
    default:
      return <Edit2 size={13} />;
  }
};

export const AuditHistoryPanel: React.FC<AuditHistoryPanelProps> = ({
  adminToken,
  clients,
  onOpenClient,
  onClientRestored,
}) => {
  const [entries, setEntries] = useState<AuditHistoryEntry[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [typeFilter, setTypeFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState("");

  const loadEntries = useCallback(async () => {
    if (!adminToken) return;
    setIsLoading(true);
    setErrorMsg("");
    try {
      const qs = new URLSearchParams({
        type: typeFilter,
        search: search.trim(),
        limit: "80",
      });
      const res = await apiFetch(`/api/admin/audit-history?${qs.toString()}`, {
        headers: {
          Authorization: `Bearer ${adminToken}`,
        },
        cache: "no-store",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || "Falha ao carregar auditoria.");
      }
      setEntries(Array.isArray(data.entries) ? data.entries : []);
      setTotalCount(Number(data.totalCount || 0));
    } catch (err: any) {
      setErrorMsg(err?.message || "Erro ao consultar histórico de auditoria.");
    } finally {
      setIsLoading(false);
    }
  }, [adminToken, typeFilter, search]);

  useEffect(() => {
    void loadEntries();
  }, [loadEntries]);

  const handleRestoreDeletedClient = async (entry: AuditHistoryEntry) => {
    if (!adminToken) return;
    setRestoringId(entry.id);
    try {
      const res = await apiFetch(
        `/api/admin/audit-history/${encodeURIComponent(entry.id)}/restore-client`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${adminToken}`,
          },
          cache: "no-store",
        },
      );
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || "Não foi possível restaurar o cliente.");
      }
      toast.success(
        `Cliente ${data.client?.nomeCompleto || entry.clientName || ""} restaurado com sucesso!`,
      );
      if (data.client) {
        onClientRestored(data.client);
      }
      void loadEntries();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao restaurar cliente excluído.");
    } finally {
      setRestoringId(null);
    }
  };

  return (
    <div className="mt-6 bg-slate-50 border border-slate-200 rounded-xl p-5 shadow-sm">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-4">
        <div className="flex items-start gap-2.5">
          <div className="p-2 bg-slate-800 rounded-lg text-yellow-400 shrink-0 mt-0.5">
            <History size={18} />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
              Central de Auditoria e Histórico do Sistema
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">
                <ShieldCheck size={12} />
                {totalCount} registro(s)
              </span>
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Acompanhe conferências PIX, assinaturas de contratos digitais, restaurações de backup, alterações e exclusões com restauração rápida.
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={isLoading}
          onClick={() => void loadEntries()}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 disabled:opacity-60 text-white text-xs font-semibold transition-colors shrink-0 self-start md:self-auto"
        >
          <RefreshCw size={14} className={isLoading ? "animate-spin" : ""} />
          <span>Atualizar Logs</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-4">
        <div className="relative">
          <Search
            size={15}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por cliente, código do contrato ou operador..."
            className="w-full pl-9 pr-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:ring-2 focus:ring-slate-500 outline-none"
          />
        </div>
        <select
          aria-label="Filtrar tipo de evento"
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-700 focus:ring-2 focus:ring-slate-500 outline-none"
        >
          <option value="all">Todas as Ações Registradas</option>
          <option value="DIGITAL_CONTRACT_SIGNED">Contratos Assinados</option>
          <option value="PIX_RECEIPT_REVIEWED">Conferência de Comprovantes PIX</option>
          <option value="client_deleted">Clientes Excluídos</option>
          <option value="simulation_or_note_modified">Empréstimos / Notas Alteradas</option>
          <option value="BACKUP_RESTORE">Restaurações de Backup</option>
        </select>
      </div>

      {errorMsg ? (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
          {errorMsg}
        </div>
      ) : isLoading && entries.length === 0 ? (
        <div className="py-8 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
          <Loader2 size={16} className="animate-spin" />
          Carregando registros de auditoria...
        </div>
      ) : entries.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-6 text-center text-xs text-slate-500">
          Nenhum registro encontrado para este filtro.
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-96 overflow-y-auto">
          {entries.map((entry) => {
            const st = CATEGORY_STYLES[entry.category] || CATEGORY_STYLES.edit;
            const activeClient = entry.clientId
              ? clients.find((c) => c && c.id === entry.clientId)
              : null;

            return (
              <div
                key={entry.id}
                className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-slate-50/80 transition-colors"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold border ${st.bg} ${st.text} ${st.border}`}
                    >
                      {renderCategoryIcon(entry.category)}
                      {entry.label}
                    </span>
                    {entry.clientName && (
                      <span className="text-xs font-bold text-slate-800 truncate">
                        {entry.clientName}
                      </span>
                    )}
                    <span className="text-[11px] text-slate-500 tabular-nums">
                      {entry.timestampBR || entry.timestamp}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 break-words">
                    {entry.summary}
                    {entry.actor ? (
                      <span className="text-slate-400"> · Operador: {entry.actor}</span>
                    ) : null}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {activeClient && (
                    <button
                      type="button"
                      onClick={() => onOpenClient(activeClient)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition-colors"
                    >
                      <ExternalLink size={12} />
                      <span>Abrir Ficha</span>
                    </button>
                  )}
                  {entry.canRestoreClient && (
                    <button
                      type="button"
                      disabled={restoringId === entry.id}
                      onClick={() => void handleRestoreDeletedClient(entry)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold transition-colors"
                    >
                      {restoringId === entry.id ? (
                        <Loader2 size={12} className="animate-spin" />
                      ) : (
                        <RotateCcw size={12} />
                      )}
                      <span>Restaurar Cliente</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
