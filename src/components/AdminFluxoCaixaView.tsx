import React, { Suspense, lazy } from "react";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Clock,
  CreditCard,
  Download,
  Edit2,
  Landmark,
  Plus,
  Printer,
  RefreshCw,
  Trash2,
  TrendingUp,
} from "lucide-react";

const DelinquencyEvolutionChart = lazy(() =>
  import("./DelinquencyEvolutionChart").then((m) => ({
    default: m.DelinquencyEvolutionChart,
  })),
);

export interface AdminFluxoCaixaViewProps {
  clients: any[];
  taxaAtrasoDia: any;
  fluxoTypeFilter: string;
  setFluxoTypeFilter: (value: string) => void;
  fluxoMonth: string;
  setFluxoMonth: (value: string) => void;
  fluxoYear: string;
  setFluxoYear: (value: string) => void;
  fluxoFilter: string;
  safeStorageSet: (key: string, value: string) => void;
  saldo: number;
  monthEntradas: number;
  monthPendentes: number;
  monthInadimplencia: number;
  monthSaidas: number;
  monthRetiradas: number;
  monthDespesasPrevistas: number;
  monthRenegociados: number;
  newRetirada: {
    valor: string;
    descricao: string;
    data: string;
    tipo: string;
  };
  setNewRetirada: (next: {
    valor: string;
    descricao: string;
    data: string;
    tipo: string;
  }) => void;
  handleAddRetirada: (e: React.FormEvent) => void;
  handleExportFluxoPDF: () => void;
  handleEditFluxoItem: (item: any) => void;
  handleDeleteFluxoItem: (item: any) => void;
  transactionsWithBalance: any[];
  formatCurrency: (val: number) => string;
  formatDate: (dateStr: string) => string;
}

export const AdminFluxoCaixaView: React.FC<AdminFluxoCaixaViewProps> = ({
  clients,
  taxaAtrasoDia,
  fluxoTypeFilter,
  setFluxoTypeFilter,
  fluxoMonth,
  setFluxoMonth,
  fluxoYear,
  setFluxoYear,
  fluxoFilter,
  safeStorageSet,
  saldo,
  monthEntradas,
  monthPendentes,
  monthInadimplencia,
  monthSaidas,
  monthRetiradas,
  monthDespesasPrevistas,
  monthRenegociados,
  newRetirada,
  setNewRetirada,
  handleAddRetirada,
  handleExportFluxoPDF,
  handleEditFluxoItem,
  handleDeleteFluxoItem,
  transactionsWithBalance,
  formatCurrency,
  formatDate,
}) => {
  const filteredTransactions = transactionsWithBalance.filter(
    (t: any) =>
      (t.data || "").startsWith(fluxoFilter) &&
      (fluxoTypeFilter === "all" || t.tipo === fluxoTypeFilter),
  );

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl shadow-xl p-6 mb-8">
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-xl font-bold text-slate-800 flex items-center gap-2">
            <TrendingUp size={24} className="text-yellow-500" />
            Fluxo de Caixa
          </h2>
          <div className="flex flex-wrap gap-2 print:hidden">
            <button
              type="button"
              onClick={handleExportFluxoPDF}
              className="bg-slate-800 hover:bg-slate-700 text-white px-3.5 py-2 rounded-lg transition-colors flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0"
              title="Exportar resumo financeiro mensal para PDF"
            >
              <Download size={16} />
              Exportar PDF
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="bg-yellow-100 text-yellow-700 p-2 rounded-lg hover:bg-yellow-200 transition-colors flex items-center justify-center shrink-0"
              title="Imprimir"
            >
              <Printer size={20} />
            </button>
            <select
              value={fluxoTypeFilter}
              onChange={(e) => {
                setFluxoTypeFilter(e.target.value);
                try {
                  safeStorageSet("gm_fluxo_type_filter", e.target.value);
                } catch {}
              }}
              className="px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-yellow-500 outline-none bg-white"
            >
              <option value="all">Todos os Tipos</option>
              <option value="entrada">Entradas Efetivadas</option>
              <option value="entrada_prevista">Entradas Pendentes</option>
              <option value="saida">Saídas (Empréstimos)</option>
              <option value="renegociado">Renegociados</option>
              <option value="retirada">Despesas Efetivadas</option>
              <option value="despesa_prevista">Despesas Previstas</option>
              <option value="aporte">Aportes</option>
            </select>
            <select
              value={fluxoMonth}
              onChange={(e) => {
                setFluxoMonth(e.target.value);
                try {
                  safeStorageSet("gm_fluxo_month", e.target.value);
                } catch {}
              }}
              className="px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-yellow-500 outline-none bg-white"
            >
              <option value="all">Ano Todo</option>
              <option value="01">Janeiro</option>
              <option value="02">Fevereiro</option>
              <option value="03">Março</option>
              <option value="04">Abril</option>
              <option value="05">Maio</option>
              <option value="06">Junho</option>
              <option value="07">Julho</option>
              <option value="08">Agosto</option>
              <option value="09">Setembro</option>
              <option value="10">Outubro</option>
              <option value="11">Novembro</option>
              <option value="12">Dezembro</option>
            </select>
            <select
              value={fluxoYear}
              onChange={(e) => {
                setFluxoYear(e.target.value);
                try {
                  safeStorageSet("gm_fluxo_year", e.target.value);
                } catch {}
              }}
              className="px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-yellow-500 outline-none bg-white"
            >
              {Array.from(
                { length: 11 },
                (_, i) => new Date().getFullYear() - 5 + i,
              ).map((year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Fundo de Caixa - Destaque */}
        <div className="mb-6">
          <div
            className={`border p-6 rounded-2xl flex flex-col justify-center items-center text-center shadow-sm ${saldo >= 0 ? "bg-gradient-to-br from-blue-50 to-indigo-50 border-blue-200" : "bg-gradient-to-br from-rose-50 to-red-50 border-rose-200"}`}
          >
            <div className="flex items-center gap-2 mb-2">
              <Landmark
                size={24}
                className={saldo >= 0 ? "text-blue-600" : "text-rose-600"}
              />
              <p
                className={`text-sm font-bold uppercase tracking-widest ${saldo >= 0 ? "text-blue-600" : "text-rose-600"}`}
              >
                Fundo de Caixa (Disponível no Período)
              </p>
            </div>
            <p
              className={`text-4xl font-black ${saldo >= 0 ? "text-blue-700" : "text-rose-700"}`}
            >
              {formatCurrency(saldo)}
            </p>
            <p
              className={`text-xs mt-2 font-medium ${saldo >= 0 ? "text-blue-500" : "text-rose-500"}`}
            >
              Saldo estrito do período selecionado (Aportes + Entradas - Saídas -
              Retiradas Efetivadas)
            </p>
          </div>
        </div>

        {/* Outras Métricas */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
          <div className="bg-green-50 border border-green-100 p-5 rounded-xl flex flex-col justify-between shadow-sm">
            <div className="flex items-center gap-2 mb-3">
              <ArrowUpRight size={20} className="text-green-600" />
              <p className="text-xs font-bold text-green-600 uppercase tracking-wider">
                Entradas Efetivadas
              </p>
            </div>
            <p className="text-2xl font-black text-green-700">
              {formatCurrency(monthEntradas)}
            </p>
          </div>

          <div className="bg-yellow-50 border border-yellow-100 p-5 rounded-xl flex flex-col justify-between shadow-sm">
            <div className="flex items-center gap-2 mb-3">
              <Clock size={20} className="text-yellow-600" />
              <p className="text-xs font-bold text-yellow-600 uppercase tracking-wider">
                Entradas Pendentes
              </p>
            </div>
            <p className="text-2xl font-black text-yellow-700">
              {formatCurrency(monthPendentes)}
            </p>
          </div>

          <div className="bg-rose-50 border border-rose-200 p-5 rounded-xl flex flex-col justify-between shadow-sm">
            <div className="flex items-center gap-2 mb-3">
              <AlertTriangle size={20} className="text-rose-600" />
              <p className="text-xs font-bold text-rose-600 uppercase tracking-wider">
                Inadimplências
              </p>
            </div>
            <p className="text-2xl font-black text-rose-700">
              {formatCurrency(monthInadimplencia)}
            </p>
          </div>

          <div className="bg-red-50 border border-red-100 p-5 rounded-xl flex flex-col justify-between shadow-sm">
            <div className="flex items-center gap-2 mb-3">
              <ArrowDownRight size={20} className="text-red-600" />
              <p className="text-xs font-bold text-red-600 uppercase tracking-wider">
                Saídas de Empréstimos
              </p>
            </div>
            <p className="text-2xl font-black text-red-700">
              {formatCurrency(monthSaidas)}
            </p>
          </div>

          <div className="bg-orange-50 border border-orange-100 p-5 rounded-xl flex flex-col justify-between shadow-sm">
            <div className="flex items-center gap-2 mb-3">
              <CreditCard size={20} className="text-orange-600" />
              <p className="text-xs font-bold text-orange-600 uppercase tracking-wider">
                Despesas Efetivadas
              </p>
            </div>
            <p className="text-2xl font-black text-orange-700">
              {formatCurrency(monthRetiradas)}
            </p>
          </div>

          <div className="bg-slate-50 border border-slate-200 p-5 rounded-xl flex flex-col justify-between shadow-sm">
            <div className="flex items-center gap-2 mb-3">
              <Clock size={20} className="text-slate-600" />
              <p className="text-xs font-bold text-slate-600 uppercase tracking-wider">
                Despesas Previstas
              </p>
            </div>
            <p className="text-2xl font-black text-slate-700">
              {formatCurrency(monthDespesasPrevistas)}
            </p>
          </div>

          <div className="md:col-span-3 bg-indigo-50 border border-indigo-200 p-4 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-sm">
            <div className="flex items-center gap-2">
              <RefreshCw size={20} className="text-indigo-600" />
              <div>
                <p className="text-xs font-bold text-indigo-700 uppercase tracking-wider">
                  Renegociados / Abater
                </p>
                <p className="text-xs text-indigo-600">
                  Dívidas renegociadas ou para abater no período (não computadas
                  como saída de caixa)
                </p>
              </div>
            </div>
            <p className="text-2xl font-black text-indigo-700">
              {formatCurrency(monthRenegociados)}
            </p>
          </div>
        </div>

        <div className="border-t pt-6 print:hidden">
          <h3 className="text-lg font-bold text-slate-800 mb-4">
            Registrar Movimentação (Admin)
          </h3>
          <form
            onSubmit={handleAddRetirada}
            className="flex flex-wrap gap-4 items-end"
          >
            <div className="w-48">
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Tipo
              </label>
              <select
                value={newRetirada.tipo}
                onChange={(e) =>
                  setNewRetirada({
                    ...newRetirada,
                    tipo: e.target.value,
                  })
                }
                className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-yellow-500 outline-none bg-white"
              >
                <option value="retirada">Despesa Efetivada</option>
                <option value="despesa_prevista">Despesa Prevista</option>
                <option value="despesa_fixa">Despesa Fixa</option>
                <option value="aporte">Aporte (Entrada)</option>
              </select>
            </div>
            <div className="flex-1 min-w-[200px]">
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Descrição
              </label>
              <input
                type="text"
                value={newRetirada.descricao}
                onChange={(e) =>
                  setNewRetirada({
                    ...newRetirada,
                    descricao: e.target.value,
                  })
                }
                placeholder={
                  newRetirada.tipo === "aporte"
                    ? "Ex: Investimento inicial, Aporte dos sócios..."
                    : "Ex: Pagamento de contas, Retirada de lucro..."
                }
                className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-yellow-500 outline-none"
                required
              />
            </div>
            <div className="w-40">
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Valor (R$)
              </label>
              <input
                type="number"
                step="0.01"
                value={newRetirada.valor}
                onChange={(e) =>
                  setNewRetirada({
                    ...newRetirada,
                    valor: e.target.value,
                  })
                }
                className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-yellow-500 outline-none"
                required
              />
            </div>
            <div className="w-40">
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Data
              </label>
              <input
                type="date"
                value={newRetirada.data}
                onChange={(e) =>
                  setNewRetirada({
                    ...newRetirada,
                    data: e.target.value,
                  })
                }
                className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-yellow-500 outline-none"
                required
              />
            </div>
            <button
              type="submit"
              className={`flex items-center gap-2 text-white px-6 py-2 rounded-lg transition-colors font-medium h-[42px] ${newRetirada.tipo === "aporte" ? "bg-emerald-600 hover:bg-emerald-700" : "bg-slate-800 hover:bg-slate-700"}`}
            >
              <Plus size={20} />
              Registrar
            </button>
          </form>
        </div>
      </div>

      <Suspense
        fallback={
          <div className="py-6 text-center text-xs text-slate-400">
            Carregando gráfico...
          </div>
        }
      >
        <DelinquencyEvolutionChart
          clients={clients}
          taxaAtrasoDia={taxaAtrasoDia}
        />
      </Suspense>

      <div className="bg-white rounded-2xl shadow-xl p-6">
        <h3 className="text-lg font-bold text-slate-800 mb-4">
          Histórico de Movimentações (
          {fluxoMonth === "all" ? fluxoYear : `${fluxoMonth}/${fluxoYear}`})
        </h3>
        {filteredTransactions.length > 0 ? (
          <div className="space-y-6">
            {Object.entries(
              [...filteredTransactions]
                .sort((a: any, b: any) => {
                  const dateA = new Date(a.data).getTime();
                  const dateB = new Date(b.data).getTime();
                  if (dateA !== dateB) return dateA - dateB;
                  const descA = a.descricao || "";
                  const descB = b.descricao || "";
                  return descA.localeCompare(descB);
                })
                .reduce((acc: any, t: any) => {
                  const dateKey = (t.data || "").split("T")[0];
                  if (!acc[dateKey]) acc[dateKey] = [];
                  acc[dateKey].push(t);
                  return acc;
                }, {}),
            )
              .sort(
                ([dateA], [dateB]) =>
                  new Date(dateA).getTime() - new Date(dateB).getTime(),
              )
              .map(([date, transactions]: [string, any]) => (
                <div
                  key={date}
                  className="border border-slate-200 rounded-xl overflow-hidden shadow-sm mb-6 last:mb-0"
                >
                  <div className="bg-slate-100 px-4 py-2 border-b border-slate-200 font-bold text-slate-700">
                    {formatDate(date)}
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-xs">
                          <th className="py-2 px-4 font-semibold text-slate-600">
                            Tipo
                          </th>
                          <th className="py-2 px-4 font-semibold text-slate-600">
                            Descrição Detalhada
                          </th>
                          <th className="py-2 px-4 font-semibold text-slate-600 text-right">
                            Valor
                          </th>
                          <th className="py-2 px-4 font-semibold text-slate-600 text-right">
                            Saldo
                          </th>
                          <th className="py-2 px-4 font-semibold text-slate-600 text-center print:hidden">
                            Ações
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {transactions.map((t: any, idx: number) => (
                          <tr
                            key={t.id || idx}
                            className="border-b border-slate-100 hover:bg-slate-50 transition-colors"
                          >
                            <td className="py-3 px-4">
                              <span
                                className={`px-2 py-1 rounded-full text-[10px] uppercase tracking-wider font-bold ${
                                  t.tipo === "aporte"
                                    ? "bg-emerald-100 text-emerald-700"
                                    : t.tipo === "entrada"
                                      ? "bg-green-100 text-green-700"
                                      : t.tipo === "entrada_prevista"
                                        ? "bg-yellow-100 text-yellow-700"
                                        : t.tipo === "saida"
                                          ? "bg-red-100 text-red-700"
                                          : t.tipo === "renegociado"
                                            ? "bg-indigo-100 text-indigo-700"
                                            : t.tipo === "despesa_fixa"
                                              ? "bg-purple-100 text-purple-700"
                                              : "bg-orange-100 text-orange-700"
                                }`}
                              >
                                {t.tipo === "aporte"
                                  ? "Aporte"
                                  : t.tipo === "entrada"
                                    ? "Entrada"
                                    : t.tipo === "entrada_prevista"
                                      ? "Previsto"
                                      : t.tipo === "saida"
                                        ? "Saída"
                                        : t.tipo === "renegociado"
                                          ? "Renegociado"
                                          : t.tipo === "despesa_fixa"
                                            ? "Despesa Fixa"
                                            : "Retirada"}
                              </span>
                            </td>
                            <td className="py-3 px-4">
                              <div className="text-slate-800 font-semibold">
                                {t.descricao}
                              </div>
                              <div className="text-xs text-slate-500">
                                {t.detalhes}
                              </div>
                            </td>
                            <td
                              className={`py-3 px-4 text-right font-bold ${["aporte", "entrada", "entrada_prevista"].includes(t.tipo) ? "text-emerald-600" : t.tipo === "renegociado" ? "text-indigo-600" : "text-rose-600"}`}
                            >
                              {[
                                "aporte",
                                "entrada",
                                "entrada_prevista",
                              ].includes(t.tipo)
                                ? "+ "
                                : t.tipo === "renegociado"
                                  ? ""
                                  : "- "}
                              {formatCurrency(t.valor)}
                            </td>
                            <td className="py-3 px-4 text-right font-medium text-slate-600 bg-slate-50/50">
                              {t.tipo === "entrada_prevista" ||
                              t.tipo === "renegociado"
                                ? "-"
                                : formatCurrency(t.saldoApos)}
                            </td>
                            <td className="py-3 px-4 print:hidden">
                              {t.tipo !== "entrada_prevista" && (
                                <div className="flex justify-center gap-2">
                                  <button
                                    onClick={() => handleEditFluxoItem(t)}
                                    className="p-1.5 text-slate-400 hover:text-blue-600 transition-colors"
                                    title="Editar / Corrigir"
                                  >
                                    <Edit2 size={16} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteFluxoItem(t)}
                                    className="p-1.5 text-slate-400 hover:text-red-600 transition-colors"
                                    title="Excluir Lançamento"
                                  >
                                    <Trash2 size={16} />
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
          </div>
        ) : (
          <p className="text-slate-500 text-center py-4">
            Nenhuma movimentação registrada neste ano.
          </p>
        )}
      </div>
    </div>
  );
};
