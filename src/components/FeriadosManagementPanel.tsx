import React, { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Calendar,
  CalendarClock,
  CheckCircle2,
  Filter,
  Lock,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Unlock,
} from "lucide-react";
import {
  DEFAULT_FERIADOS_CONFIG,
  FeriadosConfig,
  FeriadoPersonalizadoItem,
  RECURRING_HISTORICAL_DATE_PRESETS,
  addQuickRecurringHistoricalDate,
  calculateQuintoDiaUtilDetails,
  extractMmddFromHolidayData,
  findRecurringHolidayByMmdd,
  formatDayMonthMask,
  formatMmddToBR,
  getDayOfWeekLabelForISO,
  normalizeFeriadosConfig,
  resolveNacionalHolidayISOForYear,
  toggleQuickRecurringHoliday,
} from "../utils/holidays";

export type HolidayDisplayMode = "todos" | "fixos" | "historicas";

interface FeriadosManagementPanelProps {
  feriadosConfig: FeriadosConfig;
  previewYear: number;
  onChangePreviewYear: (year: number) => void;
  onUpdateConfig: (nextConfig: FeriadosConfig) => void;
  onSave: () => void;
  isSaving: boolean;
}

const MONTH_NAMES_SHORT = [
  "Jan",
  "Fev",
  "Mar",
  "Abr",
  "Mai",
  "Jun",
  "Jul",
  "Ago",
  "Set",
  "Out",
  "Nov",
  "Dez",
];

const MONTH_NAMES_FULL = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

export const FeriadosManagementPanel: React.FC<FeriadosManagementPanelProps> = ({
  feriadosConfig,
  previewYear,
  onChangePreviewYear,
  onUpdateConfig,
  onSave,
  isSaving,
}) => {
  const [displayMode, setDisplayMode] = useState<HolidayDisplayMode>("todos");
  const [fixedStatusFilter, setFixedStatusFilter] = useState<
    "all" | "active" | "inactive"
  >("all");
  const [fixedSearch, setFixedSearch] = useState("");

  // Standard custom holiday form (full date YYYY-MM-DD)
  const [newHolidayName, setNewHolidayName] = useState("");
  const [newHolidayDate, setNewHolidayDate] = useState("");
  const [newHolidayRecorrente, setNewHolidayRecorrente] = useState(true);

  // Quick recurring historical date form (DD/MM without needing year)
  const [quickHistName, setQuickHistName] = useState("");
  const [quickHistDdmm, setQuickHistDdmm] = useState("");

  const feriadosCfg = useMemo(
    () => normalizeFeriadosConfig(feriadosConfig),
    [feriadosConfig],
  );

  const patchConfig = (patch: Partial<FeriadosConfig>) => {
    const nextCfg = normalizeFeriadosConfig({
      ...feriadosCfg,
      ...patch,
    });
    onUpdateConfig(nextCfg);
  };

  const handleToggleNacional = (id: string) => {
    patchConfig({
      nacionais: feriadosCfg.nacionais.map((n) =>
        n.id === id ? { ...n, ativo: !n.ativo } : n,
      ),
    });
  };

  const handleAddCustomHoliday = () => {
    const trimmedName = newHolidayName.trim();
    if (!trimmedName) {
      toast.error("Informe o nome do feriado.");
      return;
    }
    if (!newHolidayDate) {
      toast.error("Selecione a data do feriado.");
      return;
    }
    const newItem: FeriadoPersonalizadoItem = {
      id: `feriado-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      nome: trimmedName,
      data: newHolidayDate,
      recorrenteAnual: newHolidayRecorrente,
      ativo: true,
    };
    patchConfig({
      personalizados: [...feriadosCfg.personalizados, newItem],
    });
    setNewHolidayName("");
    setNewHolidayDate("");
    toast.success(
      "Feriado personalizado adicionado! Clique em Salvar Feriados para confirmar.",
    );
  };

  const handleToggleCustomHoliday = (id: string) => {
    patchConfig({
      personalizados: feriadosCfg.personalizados.map((c) =>
        c.id === id ? { ...c, ativo: !c.ativo } : c,
      ),
    });
  };

  const handleDeleteCustomHoliday = (id: string) => {
    patchConfig({
      personalizados: feriadosCfg.personalizados.filter((c) => c.id !== id),
    });
    toast.info("Feriado removido. Clique em Salvar Feriados para confirmar.");
  };

  const handleQuickToggleHistoricalPreset = (preset: {
    nome: string;
    mmdd: string;
  }) => {
    const { nextConfig, action } = toggleQuickRecurringHoliday(
      feriadosCfg,
      preset,
    );
    onUpdateConfig(nextConfig);
    const brDate = formatMmddToBR(preset.mmdd);
    if (action === "unblocked") {
      toast.info(
        `Bloqueio anual de ${preset.nome} (${brDate}) pausado. Clique em Salvar Feriados para confirmar.`,
      );
    } else {
      toast.success(
        `Data histórica ${preset.nome} (${brDate}) bloqueada todo ano! Clique em Salvar Feriados para confirmar.`,
      );
    }
  };

  const handleQuickAddRecurringHistorical = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const res = addQuickRecurringHistoricalDate(feriadosCfg, {
      nome: quickHistName,
      ddmm: quickHistDdmm,
    });
    if (res.error) {
      toast.error(res.error);
      return;
    }
    onUpdateConfig(res.nextConfig);
    const brDate = res.addedOrUpdated
      ? formatMmddToBR(extractMmddFromHolidayData(res.addedOrUpdated.data))
      : quickHistDdmm;
    toast.success(
      `Data histórica "${res.addedOrUpdated?.nome}" (${brDate}) bloqueada todos os anos!`,
    );
    setQuickHistName("");
    setQuickHistDdmm("");
  };

  const fixedNationalHolidays = useMemo(
    () => feriadosCfg.nacionais.filter((n) => n.tipo === "fixo"),
    [feriadosCfg.nacionais],
  );

  const movableNationalCount = useMemo(
    () => feriadosCfg.nacionais.filter((n) => n.tipo === "movel").length,
    [feriadosCfg.nacionais],
  );

  const filteredFixedNational = useMemo(() => {
    const q = fixedSearch.trim().toLowerCase();
    return fixedNationalHolidays.filter((item) => {
      if (fixedStatusFilter === "active" && !item.ativo) return false;
      if (fixedStatusFilter === "inactive" && item.ativo) return false;
      if (!q) return true;
      const brDate = item.mmdd ? formatMmddToBR(item.mmdd) : "";
      return (
        item.nome.toLowerCase().includes(q) || brDate.toLowerCase().includes(q)
      );
    });
  }, [fixedNationalHolidays, fixedStatusFilter, fixedSearch]);

  const recurringCustomHolidays = useMemo(
    () => feriadosCfg.personalizados.filter((c) => c.recorrenteAnual),
    [feriadosCfg.personalizados],
  );

  const activeRecurringCount = useMemo(
    () => recurringCustomHolidays.filter((c) => c.ativo).length,
    [recurringCustomHolidays],
  );

  const activeFixedCount = useMemo(
    () => fixedNationalHolidays.filter((n) => n.ativo).length,
    [fixedNationalHolidays],
  );

  return (
    <div
      className="bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-5"
      data-testid="feriados-management-panel"
    >
      {/* Header Principal */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-800 flex items-center gap-2">
            <Calendar size={19} className="text-indigo-600" />
            Gerenciamento de Feriados e 5º Dia Útil
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Gerencie os feriados nacionais (fixos e móveis), visualize apenas
            datas fixas ou faça bloqueio rápido de datas históricas
            recorrentes. A função <strong>5º dia útil</strong> considera todas
            as datas ativas automaticamente.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5">
            <span className="text-[11px] font-medium text-slate-600">
              Ano ref.:
            </span>
            <select
              aria-label="Ano de referência para feriados"
              value={previewYear}
              onChange={(e) => onChangePreviewYear(Number(e.target.value))}
              className="text-xs font-bold text-slate-800 bg-transparent outline-none tabular-nums"
            >
              {[2024, 2025, 2026, 2027, 2028, 2029, 2030].map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => {
              patchConfig({
                nacionais: DEFAULT_FERIADOS_CONFIG.nacionais.map((f) => ({
                  ...f,
                })),
              });
              toast.info("Feriados nacionais restaurados para o padrão.");
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors"
          >
            <RotateCcw size={13} />
            Restaurar Nacionais
          </button>

          <button
            type="button"
            disabled={isSaving}
            onClick={onSave}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 rounded-lg transition-colors"
          >
            <Save size={14} />
            {isSaving ? "Salvando..." : "Salvar Feriados"}
          </button>
        </div>
      </div>

      {/* Seletor de Modo de Exibição */}
      <div className="bg-white border border-slate-200 rounded-xl p-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2 px-2">
          <Filter size={14} className="text-indigo-600 shrink-0" />
          <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
            Modo de Exibição:
          </span>
        </div>
        <div
          className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 flex-1 max-w-3xl"
          role="tablist"
          aria-label="Modo de exibição de feriados"
        >
          <button
            type="button"
            role="tab"
            aria-selected={displayMode === "todos"}
            data-testid="holiday-mode-todos"
            onClick={() => setDisplayMode("todos")}
            className={`px-3 py-2 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 border ${
              displayMode === "todos"
                ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
            }`}
          >
            <Calendar size={14} />
            <span>Visão Geral</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={displayMode === "fixos"}
            data-testid="holiday-mode-fixos"
            onClick={() => setDisplayMode("fixos")}
            className={`px-3 py-2 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 border ${
              displayMode === "fixos"
                ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
            }`}
          >
            <CalendarClock size={14} />
            <span>Feriados Nacionais Fixos ({fixedNationalHolidays.length})</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={displayMode === "historicas"}
            data-testid="holiday-mode-historicas"
            onClick={() => setDisplayMode("historicas")}
            className={`px-3 py-2 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 border ${
              displayMode === "historicas"
                ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
            }`}
          >
            <Lock size={14} />
            <span>
              Datas Históricas Recorrentes ({activeRecurringCount})
            </span>
          </button>
        </div>
      </div>

      {/* MODO 1: VISÃO GERAL */}
      {displayMode === "todos" && (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Coluna 1: Feriados Nacionais */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col">
              <div className="flex items-center justify-between gap-2 pb-2.5 mb-3 border-b border-slate-100">
                <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                  Feriados Nacionais (
                  {feriadosCfg.nacionais.filter((n) => n.ativo).length}/
                  {feriadosCfg.nacionais.length} ativos)
                </h4>
                <span className="text-[11px] text-slate-500">
                  Fixos e móveis ({previewYear})
                </span>
              </div>
              <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                {feriadosCfg.nacionais.map((nat) => {
                  const resolvedIso = resolveNacionalHolidayISOForYear(
                    nat,
                    previewYear,
                  );
                  const dateLabel = resolvedIso
                    ? resolvedIso.split("-").reverse().join("/")
                    : nat.mmdd || "-";
                  return (
                    <label
                      key={nat.id}
                      className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border cursor-pointer transition-colors ${
                        nat.ativo
                          ? "bg-indigo-50/50 border-indigo-200 text-slate-800"
                          : "bg-slate-50 border-slate-200 text-slate-400"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={nat.ativo}
                          onChange={() => handleToggleNacional(nat.id)}
                          className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">
                            {nat.nome}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                            nat.tipo === "movel"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {nat.tipo === "movel" ? "Móvel" : "Fixo"}
                        </span>
                        <span className="text-xs font-bold tabular-nums text-slate-700">
                          {dateLabel}
                        </span>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Coluna 2: Feriados Personalizados */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                  <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                    Feriados Personalizados ({feriadosCfg.personalizados.length}
                    )
                  </h4>
                  <span className="text-[11px] text-slate-500">
                    Municipais, estaduais ou recessos
                  </span>
                </div>

                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Nome do Feriado
                      </label>
                      <input
                        type="text"
                        value={newHolidayName}
                        onChange={(e) => setNewHolidayName(e.target.value)}
                        placeholder="Ex: Aniversário da Cidade"
                        className="w-full px-3 py-1.5 text-xs text-slate-800 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Data
                      </label>
                      <input
                        type="date"
                        value={newHolidayDate}
                        onChange={(e) => setNewHolidayDate(e.target.value)}
                        className="w-full px-3 py-1.5 text-xs text-slate-800 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none tabular-nums"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={newHolidayRecorrente}
                        onChange={(e) =>
                          setNewHolidayRecorrente(e.target.checked)
                        }
                        className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      Repetir todo ano nesta data
                    </label>
                    <button
                      type="button"
                      onClick={handleAddCustomHoliday}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors"
                    >
                      <Plus size={14} />
                      Adicionar Feriado
                    </button>
                  </div>
                </div>

                {feriadosCfg.personalizados.length > 0 ? (
                  <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                    {feriadosCfg.personalizados.map((cust) => {
                      const dateDisplay = cust.recorrenteAnual
                        ? cust.data.split("-").slice(1).reverse().join("/")
                        : cust.data.split("-").reverse().join("/");
                      return (
                        <div
                          key={cust.id}
                          className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border transition-colors ${
                            cust.ativo
                              ? "bg-emerald-50/50 border-emerald-200 text-slate-800"
                              : "bg-slate-50 border-slate-200 text-slate-400"
                          }`}
                        >
                          <label className="flex items-center gap-2.5 min-w-0 cursor-pointer flex-1">
                            <input
                              type="checkbox"
                              checked={cust.ativo}
                              onChange={() =>
                                handleToggleCustomHoliday(cust.id)
                              }
                              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 shrink-0"
                            />
                            <span className="text-xs font-semibold truncate">
                              {cust.nome}
                            </span>
                          </label>
                          <div className="flex items-center gap-2 shrink-0">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                cust.recorrenteAnual
                                  ? "bg-indigo-100 text-indigo-800"
                                  : "bg-slate-100 text-slate-600"
                              }`}
                            >
                              {cust.recorrenteAnual ? "Anual" : "Pontual"}
                            </span>
                            <span className="text-xs font-bold tabular-nums">
                              {dateDisplay}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                handleDeleteCustomHoliday(cust.id)
                              }
                              className="p-1 text-red-500 hover:bg-red-50 rounded transition-colors"
                              title="Excluir feriado"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="p-4 border border-dashed border-slate-200 rounded-xl text-center text-xs text-slate-500">
                    Nenhum feriado personalizado cadastrado. Utilize os campos
                    acima ou o modo Datas Históricas Recorrentes para bloquear
                    datas.
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Barra Compacta de Bloqueio Rápido na Visão Geral */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles size={15} className="text-amber-600 shrink-0" />
                <div>
                  <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                    Bloqueio Rápido de Datas Históricas Recorrentes
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    Clique em uma data para bloquear ou desbloquear todo ano no
                    calendário útil.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDisplayMode("historicas")}
                className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 self-start sm:self-center"
              >
                Abrir painel completo de datas históricas →
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {RECURRING_HISTORICAL_DATE_PRESETS.slice(0, 6).map((preset) => {
                const existing = findRecurringHolidayByMmdd(
                  feriadosCfg.personalizados,
                  preset.mmdd,
                );
                const isBlocked = Boolean(existing?.ativo);
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`quick-preset-${preset.mmdd}`}
                    onClick={() => handleQuickToggleHistoricalPreset(preset)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                      isBlocked
                        ? "bg-emerald-50 border-emerald-300 text-emerald-800"
                        : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-indigo-50 hover:border-indigo-200"
                    }`}
                  >
                    {isBlocked ? (
                      <Lock size={12} className="text-emerald-600 shrink-0" />
                    ) : (
                      <Plus size={12} className="text-indigo-600 shrink-0" />
                    )}
                    <span className="font-bold tabular-nums">
                      {formatMmddToBR(preset.mmdd)}
                    </span>
                    <span>{preset.nome}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}

      {/* MODO 2: FERIADOS NACIONAIS FIXOS */}
      {displayMode === "fixos" && (
        <div
          className="bg-white border border-slate-200 rounded-xl p-4 space-y-4"
          data-testid="fixed-national-holidays-view"
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <h4 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                <CalendarClock size={16} className="text-indigo-600" />
                Feriados Nacionais de Data Fixa ({activeFixedCount}/
                {fixedNationalHolidays.length} ativos)
              </h4>
              <p className="text-xs text-slate-500 mt-0.5">
                Exibindo exclusivamente os {fixedNationalHolidays.length}{" "}
                feriados nacionais com dia e mês fixos todos os anos (
                {movableNationalCount} feriados móveis ocultos neste modo).
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={fixedSearch}
                onChange={(e) => setFixedSearch(e.target.value)}
                placeholder="Filtrar feriado fixo ou DD/MM..."
                className="px-3 py-1.5 text-xs text-slate-800 bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none w-48"
              />
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                {(
                  [
                    { key: "all", label: "Todos" },
                    { key: "active", label: "Ativos" },
                    { key: "inactive", label: "Inativos" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setFixedStatusFilter(opt.key)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                      fixedStatusFilter === opt.key
                        ? "bg-white text-indigo-700 shadow-xs"
                        : "text-slate-600 hover:text-slate-800"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {filteredFixedNational.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredFixedNational.map((nat) => {
                const resolvedIso = resolveNacionalHolidayISOForYear(
                  nat,
                  previewYear,
                );
                const brMmdd = nat.mmdd
                  ? formatMmddToBR(nat.mmdd)
                  : resolvedIso.split("-").reverse().slice(0, 2).join("/");
                const monthIndex = nat.mmdd
                  ? Number(nat.mmdd.split("-")[0]) - 1
                  : -1;
                const monthLabel =
                  monthIndex >= 0 ? MONTH_NAMES_FULL[monthIndex] : "";
                const weekday = getDayOfWeekLabelForISO(resolvedIso);
                const isWeekend =
                  weekday === "Sábado" || weekday === "Domingo";

                return (
                  <div
                    key={nat.id}
                    data-testid={`fixed-holiday-card-${nat.id}`}
                    className={`p-3.5 rounded-xl border transition-all flex flex-col justify-between gap-3 ${
                      nat.ativo
                        ? "bg-indigo-50/40 border-indigo-200"
                        : "bg-slate-50 border-slate-200 opacity-75"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded-md bg-indigo-600 text-white text-xs font-bold tabular-nums">
                            {brMmdd}
                          </span>
                          <span className="text-[11px] font-semibold text-slate-500">
                            {monthLabel}
                          </span>
                        </div>
                        <h5 className="text-xs font-bold text-slate-800 leading-snug pt-0.5">
                          {nat.nome}
                        </h5>
                      </div>
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700 shrink-0">
                        Fixo Anual
                      </span>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-slate-200/70">
                      <div className="text-[11px] text-slate-600">
                        <span className="font-medium">{previewYear}:</span>{" "}
                        <span
                          className={`font-semibold ${
                            isWeekend ? "text-slate-500" : "text-indigo-700"
                          }`}
                        >
                          {weekday}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleToggleNacional(nat.id)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors border ${
                          nat.ativo
                            ? "bg-emerald-50 border-emerald-300 text-emerald-700 hover:bg-emerald-100"
                            : "bg-white border-slate-300 text-slate-600 hover:bg-slate-100"
                        }`}
                      >
                        {nat.ativo ? (
                          <>
                            <CheckCircle2 size={12} />
                            Ativo
                          </>
                        ) : (
                          <>
                            <Unlock size={12} />
                            Desativado
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-6 border border-dashed border-slate-200 rounded-xl text-center text-xs text-slate-500">
              Nenhum feriado nacional fixo encontrado com o filtro atual.
            </div>
          )}
        </div>
      )}

      {/* MODO 3: DATAS HISTÓRICAS RECORRENTES (BLOQUEIO RÁPIDO) */}
      {displayMode === "historicas" && (
        <div
          className="space-y-4"
          data-testid="recurring-historical-dates-view"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Bloqueio Rápido via Catálogo de Datas Históricas */}
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                <div>
                  <h4 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                    <Sparkles size={15} className="text-amber-600" />
                    Atalhos de Bloqueio Rápido (Datas Históricas)
                  </h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Ative com 1 clique para bloquear automaticamente todos os
                    anos no cálculo de dias úteis.
                  </p>
                </div>
                <span className="text-[11px] font-semibold text-indigo-700 bg-indigo-50 px-2 py-1 rounded-md">
                  Recorrência Anual
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {RECURRING_HISTORICAL_DATE_PRESETS.map((preset) => {
                  const existing = findRecurringHolidayByMmdd(
                    feriadosCfg.personalizados,
                    preset.mmdd,
                  );
                  const isBlocked = Boolean(existing?.ativo);
                  const yearIso = `${previewYear}-${preset.mmdd}`;
                  const weekday = getDayOfWeekLabelForISO(yearIso);

                  return (
                    <div
                      key={preset.id}
                      data-testid={`historical-preset-card-${preset.mmdd}`}
                      className={`p-3 rounded-xl border flex items-center justify-between gap-2.5 transition-colors ${
                        isBlocked
                          ? "bg-emerald-50/70 border-emerald-300"
                          : "bg-slate-50 border-slate-200"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="px-1.5 py-0.5 rounded bg-slate-800 text-white text-[11px] font-bold tabular-nums">
                            {formatMmddToBR(preset.mmdd)}
                          </span>
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600">
                            {preset.categoria}
                          </span>
                        </div>
                        <div className="text-xs font-bold text-slate-800 truncate mt-1">
                          {preset.nome}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {previewYear}: {weekday}
                        </div>
                      </div>

                      <button
                        type="button"
                        data-testid={`quick-block-btn-${preset.mmdd}`}
                        onClick={() =>
                          handleQuickToggleHistoricalPreset(preset)
                        }
                        className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors ${
                          isBlocked
                            ? "bg-emerald-600 text-white hover:bg-emerald-700"
                            : "bg-indigo-600 text-white hover:bg-indigo-700"
                        }`}
                      >
                        {isBlocked ? (
                          <>
                            <Lock size={12} />
                            Bloqueada
                          </>
                        ) : (
                          <>
                            <Plus size={12} />
                            Bloquear
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Cadastro Rápido DD/MM + Lista de Datas Históricas Bloqueadas */}
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-4 flex flex-col gap-4">
              <div>
                <h4 className="text-sm font-bold text-slate-800 flex items-center gap-2 pb-2 border-b border-slate-100">
                  <Lock size={15} className="text-indigo-600" />
                  Bloqueio Rápido Personalizado (DD/MM)
                </h4>
                <form
                  onSubmit={handleQuickAddRecurringHistorical}
                  className="mt-3 p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5"
                >
                  <div>
                    <label
                      htmlFor="quick-hist-name"
                      className="block text-[11px] font-semibold text-slate-600 mb-1"
                    >
                      Nome da Data Histórica / Comemorativa
                    </label>
                    <input
                      id="quick-hist-name"
                      type="text"
                      value={quickHistName}
                      onChange={(e) => setQuickHistName(e.target.value)}
                      placeholder="Ex: Emancipação Política do Município"
                      className="w-full px-3 py-1.5 text-xs text-slate-800 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none"
                    />
                  </div>
                  <div className="flex items-end gap-2">
                    <div className="w-32">
                      <label
                        htmlFor="quick-hist-ddmm"
                        className="block text-[11px] font-semibold text-slate-600 mb-1"
                      >
                        Dia / Mês
                      </label>
                      <input
                        id="quick-hist-ddmm"
                        type="text"
                        inputMode="numeric"
                        maxLength={5}
                        value={quickHistDdmm}
                        onChange={(e) =>
                          setQuickHistDdmm(formatDayMonthMask(e.target.value))
                        }
                        placeholder="DD/MM"
                        className="w-full px-3 py-1.5 text-xs font-bold text-slate-800 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none tabular-nums"
                      />
                    </div>
                    <button
                      type="submit"
                      data-testid="submit-quick-historical-date"
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors h-[30px]"
                    >
                      <Lock size={13} />
                      Bloquear Todo Ano
                    </button>
                  </div>
                </form>
              </div>

              <div className="flex-1 flex flex-col min-h-0">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <h5 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                    Datas Recorrentes Cadastradas (
                    {recurringCustomHolidays.length})
                  </h5>
                  <span className="text-[11px] text-slate-500">
                    {activeRecurringCount} ativas
                  </span>
                </div>

                {recurringCustomHolidays.length > 0 ? (
                  <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1 mt-2">
                    {recurringCustomHolidays.map((cust) => {
                      const mmdd = extractMmddFromHolidayData(cust.data);
                      const dateDisplay = formatMmddToBR(mmdd);
                      const weekday = mmdd
                        ? getDayOfWeekLabelForISO(`${previewYear}-${mmdd}`)
                        : "";
                      return (
                        <div
                          key={cust.id}
                          data-testid={`recurring-item-${mmdd}`}
                          className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border transition-colors ${
                            cust.ativo
                              ? "bg-emerald-50/60 border-emerald-200 text-slate-800"
                              : "bg-slate-50 border-slate-200 text-slate-400"
                          }`}
                        >
                          <label className="flex items-center gap-2.5 min-w-0 cursor-pointer flex-1">
                            <input
                              type="checkbox"
                              checked={cust.ativo}
                              onChange={() =>
                                handleToggleCustomHoliday(cust.id)
                              }
                              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-semibold truncate">
                                {cust.nome}
                              </div>
                              {weekday && (
                                <div className="text-[10px] text-slate-500">
                                  {previewYear}: {weekday}
                                </div>
                              )}
                            </div>
                          </label>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[10px] font-semibold">
                              Todo ano
                            </span>
                            <span className="text-xs font-bold tabular-nums">
                              {dateDisplay}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                handleDeleteCustomHoliday(cust.id)
                              }
                              className="p-1 text-red-500 hover:bg-red-50 rounded transition-colors"
                              title="Excluir data recorrente"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="p-4 mt-2 border border-dashed border-slate-200 rounded-xl text-center text-xs text-slate-500">
                    Nenhuma data histórica recorrente bloqueada ainda. Clique em
                    um atalho ao lado ou cadastre um DD/MM acima.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Pré-visualização ao vivo do 5º dia útil por mês */}
      <div className="bg-white border border-slate-200 rounded-xl p-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
          <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
            Prévia Automática do 5º Dia Útil em {previewYear}
          </h4>
          <span className="text-[11px] text-slate-500">
            Meses destacados em azul tiveram feriado em dia útil entre o 1º e o
            5º dia útil
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2">
          {MONTH_NAMES_SHORT.map((mName, mIdx) => {
            const info = calculateQuintoDiaUtilDetails(
              previewYear,
              mIdx,
              feriadosCfg,
            );
            const hasSkipped = info.skippedHolidays.length > 0;
            const shortDay = info.iso
              .split("-")
              .reverse()
              .slice(0, 2)
              .join("/");
            return (
              <div
                key={mName}
                title={
                  hasSkipped
                    ? `Feriado(s) considerado(s): ${info.skippedHolidays.map((h) => h.nome).join(", ")}`
                    : undefined
                }
                className={`p-2 rounded-lg border text-xs ${
                  hasSkipped
                    ? "bg-indigo-50/70 border-indigo-200"
                    : "bg-slate-50 border-slate-200"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-700">{mName}</span>
                  <span className="font-bold text-slate-900 tabular-nums">
                    {shortDay}
                  </span>
                </div>
                <div className="text-[10px] text-slate-500 truncate mt-0.5">
                  {info.diaSemana}
                </div>
                {hasSkipped && (
                  <div className="text-[10px] font-semibold text-indigo-700 truncate mt-0.5">
                    ★ {info.skippedHolidays[0].nome}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
