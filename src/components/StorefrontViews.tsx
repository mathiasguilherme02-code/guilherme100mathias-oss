import React from "react";
import { toast } from "sonner";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Image as ImageIcon,
  Info,
  LayoutDashboard,
  Loader2,
  Maximize,
  Minimize,
  Minus,
  Phone,
  Plus,
  ShoppingCart,
  Trash2,
  User,
  UserPlus,
} from "lucide-react";
import {
  CepLookupStatus,
  CepTargetKey,
  extractCepDigits,
  formatCepMask,
} from "../utils/cepMask";
import { CepLookupStatusBadge } from "./CepLookupStatusBadge";

export interface ProdutoFormData {
  nomeCompleto: string;
  telefone: string;
  cep: string;
  endereco: string;
  numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  estado: string;
}

export interface StorefrontViewsProps {
  view:
    | "produtos"
    | "form_produtos"
    | "client_login_produtos"
    | "produtos_lista"
    | "produto_detalhes"
    | "carrinho";
  setView: (v: any) => void;
  isFullscreen: boolean;
  toggleFullscreen: () => void;
  setShowComoFuncionaEmprestimo: (v: boolean) => void;
  setShowComoFuncionaProdutos: (v: boolean) => void;
  produtoFormData: ProdutoFormData;
  setProdutoFormData: React.Dispatch<React.SetStateAction<ProdutoFormData>>;
  cepLookupStatus: Record<CepTargetKey, CepLookupStatus>;
  setCepLookupStatus: React.Dispatch<
    React.SetStateAction<Record<CepTargetKey, CepLookupStatus>>
  >;
  cepRequestSeqRef: React.MutableRefObject<Record<CepTargetKey, number>>;
  lastFetchedCepRef: React.MutableRefObject<Record<CepTargetKey, string>>;
  setLoadingCep: (v: boolean) => void;
  fetchProdutoAddress: (cep: string) => void;
  clientLoginError: string;
  setClientLoginError: (v: string) => void;
  produtos: any[];
  selectedProduto: any;
  setSelectedProduto: (p: any) => void;
  carrinho: Array<{ produto: any; quantidade: number }>;
  setCarrinho: React.Dispatch<
    React.SetStateAction<Array<{ produto: any; quantidade: number }>>
  >;
  formaPagamentoProduto: string;
  setFormaPagamentoProduto: (v: string) => void;
  formatCurrency: (val: number) => string;
  renderModals: () => React.ReactNode;
}

export const StorefrontViews: React.FC<StorefrontViewsProps> = ({
  view,
  setView,
  isFullscreen,
  toggleFullscreen,
  setShowComoFuncionaEmprestimo,
  setShowComoFuncionaProdutos,
  produtoFormData,
  setProdutoFormData,
  cepLookupStatus,
  setCepLookupStatus,
  cepRequestSeqRef,
  lastFetchedCepRef,
  setLoadingCep,
  fetchProdutoAddress,
  clientLoginError,
  setClientLoginError,
  produtos,
  selectedProduto,
  setSelectedProduto,
  carrinho,
  setCarrinho,
  formaPagamentoProduto,
  setFormaPagamentoProduto,
  formatCurrency,
  renderModals,
}) => {
  if (view === "produtos") {
    return (
      <div className="min-h-screen bg-slate-50 py-6 sm:py-10 px-4 sm:px-6 lg:px-8 font-sans">
        <div className="max-w-[95%] mx-auto flex flex-wrap items-center justify-between gap-2 mb-6">
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setView("welcome")}
              className="flex items-center gap-2 bg-white text-slate-800 border border-slate-300 px-3 py-2 rounded-lg hover:bg-slate-50 transition-colors shadow-sm text-sm font-medium"
              title="Voltar"
            >
              <ArrowLeft size={16} />
              Voltar
            </button>
            <button
              onClick={toggleFullscreen}
              className="flex items-center gap-2 bg-white text-slate-800 border border-slate-300 px-3 sm:px-4 py-2 rounded-lg hover:bg-slate-50 transition-colors shadow-sm text-sm font-medium"
              title="Alternar Tela Cheia"
            >
              {isFullscreen ? <Minimize size={16} /> : <Maximize size={16} />}
              {isFullscreen ? "Sair da Tela Cheia" : "Tela Cheia"}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setShowComoFuncionaEmprestimo(true)}
              className="flex items-center gap-2 bg-yellow-500 text-slate-900 px-3 sm:px-4 py-2 rounded-lg hover:bg-yellow-600 transition-colors shadow-sm text-xs sm:text-sm font-semibold"
            >
              <Info size={16} />
              Como funciona empréstimo
            </button>

            <button
              onClick={() => setShowComoFuncionaProdutos(true)}
              className="flex items-center gap-2 bg-yellow-500 text-slate-900 px-3 sm:px-4 py-2 rounded-lg hover:bg-yellow-600 transition-colors shadow-sm text-xs sm:text-sm font-semibold"
            >
              <Info size={16} />
              Como funciona produtos
            </button>

            <a
              href="https://wa.me/5531972323040"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 bg-yellow-500 text-slate-900 px-3 sm:px-4 py-2 rounded-lg hover:bg-yellow-600 transition-colors shadow-sm text-xs sm:text-sm font-semibold"
            >
              <Phone size={16} />
              Fale conosco
            </a>
            <button
              onClick={() => {
                setView("form_produtos");
              }}
              className="flex items-center gap-2 bg-yellow-500 text-slate-900 px-3 sm:px-4 py-2 rounded-lg hover:bg-yellow-600 transition-colors shadow-sm text-xs sm:text-sm font-semibold"
            >
              <UserPlus size={16} />
              Cadastro de Clientes
            </button>
            <button
              onClick={() => setView("client_login_produtos")}
              className="flex items-center gap-2 bg-yellow-500 text-slate-900 px-3 sm:px-4 py-2 rounded-lg hover:bg-yellow-600 transition-colors shadow-sm text-xs sm:text-sm font-semibold"
            >
              <User size={16} />
              Já sou cliente
            </button>
            <button
              onClick={() => setView("admin_login")}
              className="flex items-center gap-2 bg-yellow-500 text-slate-900 px-3 sm:px-4 py-2 rounded-lg hover:bg-yellow-600 transition-colors shadow-sm text-xs sm:text-sm font-semibold"
            >
              <LayoutDashboard size={16} />
              Acesso Admin
            </button>
          </div>
        </div>
        <div className="max-w-[95%] mx-auto bg-white rounded-2xl shadow-xl overflow-hidden">
          <div className="bg-white px-8 py-10 border-b-4 border-yellow-500 flex flex-col items-center text-center">
            <div className="mb-4 flex flex-col items-center justify-center">
              <div
                className="text-6xl font-black text-yellow-500 tracking-tighter leading-none flex items-center"
                style={{ fontFamily: "Impact, sans-serif" }}
              >
                <span>G</span>
                <span className="-ml-1">M</span>
              </div>
              <div
                className="text-2xl font-light text-yellow-500 tracking-widest mt-1"
                style={{ fontFamily: "Arial, sans-serif" }}
              >
                Produtos
              </div>
            </div>
            <h1 className="text-2xl font-bold text-slate-800 mb-2 mt-4">
              Selecione abaixo qual produto gostaria de saber mais informações:
            </h1>
          </div>
          <div className="p-8 space-y-8 flex flex-col items-center justify-center min-h-[300px]">
            <button
              onClick={() => setView("produtos_lista")}
              className="px-10 py-5 bg-yellow-500 text-slate-900 text-2xl font-bold rounded-xl shadow-lg hover:bg-yellow-600 transition-all hover:scale-105 flex items-center gap-3"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="28"
                height="28"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
                <path d="M3 6h18" />
                <path d="M16 10a4 4 0 0 1-8 0" />
              </svg>
              Produtos
            </button>
          </div>
        </div>

        {renderModals()}
      </div>
    );
  }

  if (view === "form_produtos") {
    return (
      <div className="min-h-screen bg-slate-50 py-12 px-4 sm:px-6 lg:px-8 font-sans relative">
        <button
          onClick={() => setView("produtos")}
          className="absolute top-4 left-4 flex items-center gap-2 bg-white border border-slate-300 text-slate-700 px-4 py-2 rounded-lg hover:bg-slate-50 transition-colors shadow-sm"
        >
          <ArrowLeft size={18} />
          Voltar
        </button>
        <div className="max-w-2xl mx-auto bg-white rounded-2xl shadow-xl overflow-hidden mt-8">
          <div className="bg-white px-8 py-8 border-b-4 border-yellow-500 flex flex-col items-center text-center">
            <div className="mb-4 w-16 h-16 bg-yellow-100 text-yellow-600 rounded-full flex items-center justify-center">
              <UserPlus size={32} />
            </div>
            <h1 className="text-2xl font-bold text-slate-800 mb-2">
              Cadastro de Interesse em Produtos
            </h1>
            <p className="text-slate-500 text-sm max-w-md">
              Preencha o formulário abaixo para registrar seu interesse em
              nossos produtos.
            </p>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              toast.success(
                "Cadastro realizado com sucesso! Em breve entraremos em contato.",
              );
              setView("produtos");
            }}
            className="p-8 space-y-6"
          >
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">
                Nome completo <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={produtoFormData.nomeCompleto}
                onChange={(e) =>
                  setProdutoFormData({
                    ...produtoFormData,
                    nomeCompleto: e.target.value,
                  })
                }
                className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-yellow-500 focus:border-yellow-500 transition-colors outline-none"
                placeholder="Digite seu nome completo"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">
                Telefone / WhatsApp <span className="text-red-500">*</span>
              </label>
              <input
                type="tel"
                required
                value={produtoFormData.telefone}
                onChange={(e) => {
                  let v = e.target.value.replace(/\D/g, "");
                  if (v.length > 11) v = v.slice(0, 11);
                  if (v.length > 2) v = `(${v.slice(0, 2)}) ${v.slice(2)}`;
                  if (v.length > 9) v = `${v.slice(0, 10)}-${v.slice(10)}`;
                  setProdutoFormData({ ...produtoFormData, telefone: v });
                }}
                className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-yellow-500 focus:border-yellow-500 transition-colors outline-none"
                placeholder="(00) 00000-0000"
              />
            </div>

            <div className="space-y-4">
              <h3 className="text-lg font-bold text-slate-800 border-b pb-2">
                Endereço
              </h3>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">
                  CEP <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={9}
                    required
                    value={formatCepMask(produtoFormData.cep)}
                    onChange={(e) => {
                      const masked = formatCepMask(e.target.value);
                      const cleanCep = extractCepDigits(masked);
                      setProdutoFormData({ ...produtoFormData, cep: masked });
                      if (cleanCep.length === 8) {
                        if (lastFetchedCepRef.current.produto !== cleanCep) {
                          fetchProdutoAddress(masked);
                        }
                      } else {
                        cepRequestSeqRef.current.produto += 1;
                        lastFetchedCepRef.current.produto = "";
                        setLoadingCep(false);
                        setCepLookupStatus((prev) =>
                          prev.produto === "idle"
                            ? prev
                            : { ...prev, produto: "idle" },
                        );
                      }
                    }}
                    onBlur={(e) => fetchProdutoAddress(e.target.value)}
                    className={`w-full px-4 py-3 border rounded-xl transition-all outline-none ${
                      cepLookupStatus.produto === "loading"
                        ? "bg-amber-50/50 border-amber-400 ring-2 ring-amber-200 pr-28"
                        : cepLookupStatus.produto === "success"
                          ? "bg-emerald-50/20 border-emerald-400 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 pr-10"
                          : cepLookupStatus.produto === "not_found" ||
                              cepLookupStatus.produto === "error"
                            ? "bg-rose-50/20 border-rose-400 focus:ring-2 focus:ring-rose-500 focus:border-rose-500 pr-10"
                            : "bg-slate-50 border-slate-200 focus:ring-2 focus:ring-yellow-500 focus:border-yellow-500"
                    }`}
                    placeholder="00000-000"
                  />
                  {cepLookupStatus.produto === "loading" && (
                    <div className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                      <Loader2 size={14} className="animate-spin text-amber-600" />
                      <span>Buscando...</span>
                    </div>
                  )}
                  {cepLookupStatus.produto === "success" && (
                    <CheckCircle2
                      size={18}
                      className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-emerald-600"
                    />
                  )}
                  {(cepLookupStatus.produto === "not_found" ||
                    cepLookupStatus.produto === "error") && (
                    <AlertCircle
                      size={18}
                      className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-rose-500"
                    />
                  )}
                </div>
                <CepLookupStatusBadge status={cepLookupStatus.produto} />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-slate-700 mb-2">
                    Endereço <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={produtoFormData.endereco}
                    onChange={(e) =>
                      setProdutoFormData({
                        ...produtoFormData,
                        endereco: e.target.value,
                      })
                    }
                    className={`w-full px-4 py-3 border rounded-xl focus:ring-2 focus:ring-yellow-500 focus:border-yellow-500 transition-colors outline-none ${
                      cepLookupStatus.produto === "loading"
                        ? "animate-pulse bg-amber-50/60 border-amber-300"
                        : "bg-slate-50 border-slate-200"
                    }`}
                    placeholder={
                      cepLookupStatus.produto === "loading"
                        ? "Buscando endereço..."
                        : "Rua, Avenida, etc."
                    }
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">
                    Número <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={produtoFormData.numero}
                    onChange={(e) =>
                      setProdutoFormData({
                        ...produtoFormData,
                        numero: e.target.value,
                      })
                    }
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-yellow-500 focus:border-yellow-500 transition-colors outline-none"
                    placeholder="Nº"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">
                    Complemento
                  </label>
                  <input
                    type="text"
                    value={produtoFormData.complemento}
                    onChange={(e) =>
                      setProdutoFormData({
                        ...produtoFormData,
                        complemento: e.target.value,
                      })
                    }
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-yellow-500 focus:border-yellow-500 transition-colors outline-none"
                    placeholder="Apto, Sala, Casa 2"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">
                    Bairro <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={produtoFormData.bairro}
                    onChange={(e) =>
                      setProdutoFormData({
                        ...produtoFormData,
                        bairro: e.target.value,
                      })
                    }
                    className={`w-full px-4 py-3 border rounded-xl focus:ring-2 focus:ring-yellow-500 focus:border-yellow-500 transition-colors outline-none ${
                      cepLookupStatus.produto === "loading"
                        ? "animate-pulse bg-amber-50/60 border-amber-300"
                        : "bg-slate-50 border-slate-200"
                    }`}
                    placeholder={
                      cepLookupStatus.produto === "loading"
                        ? "Buscando..."
                        : "Bairro"
                    }
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-slate-700 mb-2">
                    Cidade <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={produtoFormData.cidade}
                    onChange={(e) =>
                      setProdutoFormData({
                        ...produtoFormData,
                        cidade: e.target.value,
                      })
                    }
                    className={`w-full px-4 py-3 border rounded-xl focus:ring-2 focus:ring-yellow-500 focus:border-yellow-500 transition-colors outline-none ${
                      cepLookupStatus.produto === "loading"
                        ? "animate-pulse bg-amber-50/60 border-amber-300"
                        : "bg-slate-50 border-slate-200"
                    }`}
                    placeholder={
                      cepLookupStatus.produto === "loading"
                        ? "Buscando..."
                        : "Cidade"
                    }
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">
                    Estado (UF) <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={2}
                    value={produtoFormData.estado}
                    onChange={(e) =>
                      setProdutoFormData({
                        ...produtoFormData,
                        estado: e.target.value.toUpperCase(),
                      })
                    }
                    className={`w-full px-4 py-3 border rounded-xl focus:ring-2 focus:ring-yellow-500 focus:border-yellow-500 transition-colors outline-none uppercase ${
                      cepLookupStatus.produto === "loading"
                        ? "animate-pulse bg-amber-50/60 border-amber-300"
                        : "bg-slate-50 border-slate-200"
                    }`}
                    placeholder={
                      cepLookupStatus.produto === "loading" ? "..." : "UF"
                    }
                  />
                </div>
              </div>
            </div>

            <div className="pt-6">
              <button
                type="submit"
                className="w-full bg-yellow-500 text-slate-900 py-4 px-6 rounded-xl font-bold text-lg hover:bg-yellow-600 transition-colors shadow-lg flex items-center justify-center gap-2"
              >
                Concluir Cadastro
                <CheckCircle2 size={24} />
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  if (view === "client_login_produtos") {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8 font-sans relative">
        <button
          onClick={() => setView("produtos")}
          className="absolute top-4 left-4 flex items-center gap-2 bg-white border border-slate-300 text-slate-700 px-4 py-2 rounded-lg hover:bg-slate-50 transition-colors shadow-sm"
        >
          <ArrowLeft size={18} />
          Voltar
        </button>
        <div className="max-w-md w-full space-y-8 bg-white p-10 rounded-2xl shadow-xl">
          <div className="text-center">
            <h2 className="text-3xl font-bold text-slate-800 mb-2">
              Área do Cliente
            </h2>
            <p className="text-slate-500">Acesse com seu número de telefone</p>
          </div>
          <form
            className="mt-8 space-y-6"
            onSubmit={(e) => {
              e.preventDefault();
              const phone = (
                e.currentTarget.elements.namedItem(
                  "telefone",
                ) as HTMLInputElement
              ).value;
              if (!phone) {
                setClientLoginError("Por favor, insira seu telefone.");
                return;
              }
              if (carrinho.length > 0) {
                toast.success(
                  `Pedido finalizado com sucesso! Forma de Pagamento: ${formaPagamentoProduto === "dinheiro" ? "Dinheiro" : formaPagamentoProduto === "pix" ? "Pix" : formaPagamentoProduto === "debito" ? "Cartão de Débito" : "Cartão de Crédito"}. Entraremos em contato via WhatsApp.`,
                );
                setCarrinho([]);
                setFormaPagamentoProduto("");
              } else {
                toast.success("Login realizado com sucesso!");
              }
              setView("produtos_lista");
            }}
          >
            <div>
              <label
                htmlFor="telefone"
                className="block text-sm font-medium text-slate-700 mb-2"
              >
                Telefone / WhatsApp
              </label>
              <input
                id="telefone"
                name="telefone"
                type="tel"
                required
                className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-yellow-500 focus:border-yellow-500 transition-colors outline-none"
                placeholder="(00) 00000-0000"
                onChange={(e) => {
                  let v = e.target.value.replace(/\D/g, "");
                  if (v.length > 11) v = v.slice(0, 11);
                  if (v.length > 2) v = `(${v.slice(0, 2)}) ${v.slice(2)}`;
                  if (v.length > 9) v = `${v.slice(0, 10)}-${v.slice(10)}`;
                  e.target.value = v;
                }}
              />
            </div>
            {clientLoginError && (
              <div className="bg-red-50 text-red-600 p-4 rounded-xl text-sm flex items-center gap-2">
                <AlertCircle size={16} />
                {clientLoginError}
              </div>
            )}
            <button
              type="submit"
              className="w-full flex justify-center items-center gap-2 bg-yellow-500 text-slate-900 py-4 px-4 rounded-xl font-bold text-lg hover:bg-yellow-600 transition-colors shadow-lg hover:shadow-xl"
            >
              Acessar minha conta
              <ArrowRight size={20} />
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (view === "produtos_lista") {
    const numItensCarrinho = carrinho.reduce(
      (acc, item) => acc + item.quantidade,
      0,
    );

    return (
      <div className="min-h-screen bg-slate-50 flex flex-col font-sans relative">
        <div className="bg-white shadow-sm p-4 flex items-center gap-4 border-b-4 border-yellow-500 justify-between">
          <div className="flex items-center gap-4">
            <button
              onClick={() => setView("produtos")}
              className="text-slate-500 hover:text-slate-700 p-2 rounded-full hover:bg-slate-100 transition-colors"
            >
              <ArrowLeft size={24} />
            </button>
            <h1 className="text-xl font-bold text-slate-800">Produtos</h1>
          </div>
          {numItensCarrinho > 0 && (
            <button
              onClick={() => setView("carrinho")}
              className="relative p-2 bg-yellow-100 text-yellow-700 rounded-full hover:bg-yellow-200 transition-colors"
            >
              <ShoppingCart size={24} />
              <span className="absolute -top-1 -right-1 bg-red-500 text-white text-xs font-bold w-5 h-5 flex items-center justify-center rounded-full">
                {numItensCarrinho}
              </span>
            </button>
          )}
        </div>
        <div className="flex-1 p-6 max-w-7xl mx-auto w-full">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
            {produtos.map((p) => (
              <div
                key={p.id}
                className="bg-white rounded-2xl shadow-sm hover:shadow-md transition-shadow border border-slate-100 overflow-hidden cursor-pointer flex flex-col"
                onClick={() => {
                  setSelectedProduto(p);
                  setView("produto_detalhes");
                }}
              >
                {p.imagemUrl ? (
                  <img
                    src={p.imagemUrl}
                    alt={p.nome}
                    className="w-full h-48 object-cover"
                  />
                ) : (
                  <div className="w-full h-48 bg-slate-200 flex items-center justify-center text-slate-400">
                    <ImageIcon size={48} />
                  </div>
                )}
                <div className="p-4 flex flex-col flex-1">
                  <h3 className="font-bold text-lg text-slate-800 mb-1">
                    {p.nome}
                  </h3>
                  <p className="text-slate-500 text-sm mb-4 line-clamp-2">
                    {p.descricao}
                  </p>
                  <div className="mt-auto">
                    {p.precoOferta ? (
                      <div className="flex flex-col">
                        <span className="text-slate-400 text-sm line-through">
                          {formatCurrency(parseFloat(p.preco))}
                        </span>
                        <span className="text-green-600 font-bold text-lg">
                          {formatCurrency(parseFloat(p.precoOferta))}
                        </span>
                      </div>
                    ) : (
                      <span className="text-slate-800 font-bold text-lg">
                        {formatCurrency(parseFloat(p.preco))}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            ))}
            {produtos.length === 0 && (
              <div className="col-span-full py-12 text-center text-slate-500">
                Nenhum produto cadastrado no momento.
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (view === "produto_detalhes" && selectedProduto) {
    const preco = parseFloat(selectedProduto.preco);
    const precoOferta = selectedProduto.precoOferta
      ? parseFloat(selectedProduto.precoOferta)
      : null;

    return (
      <div className="min-h-screen bg-slate-50 flex flex-col font-sans relative">
        <div className="bg-white shadow-sm p-4 flex items-center gap-4 border-b-4 border-yellow-500">
          <button
            onClick={() => setView("produtos_lista")}
            className="text-slate-500 hover:text-slate-700 p-2 rounded-full hover:bg-slate-100 transition-colors"
          >
            <ArrowLeft size={24} />
          </button>
          <h1 className="text-xl font-bold text-slate-800">
            Detalhes do Produto
          </h1>
        </div>
        <div className="flex-1 p-6 max-w-4xl mx-auto w-full">
          <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden flex flex-col md:flex-row">
            <div className="md:w-1/2">
              {selectedProduto.imagemUrl ? (
                <img
                  src={selectedProduto.imagemUrl}
                  alt={selectedProduto.nome}
                  className="w-full h-full object-cover min-h-[300px]"
                />
              ) : (
                <div className="w-full h-full min-h-[300px] bg-slate-200 flex items-center justify-center text-slate-400">
                  <ImageIcon size={64} />
                </div>
              )}
            </div>
            <div className="p-8 md:w-1/2 flex flex-col">
              <h2 className="text-3xl font-black text-slate-800 mb-4">
                {selectedProduto.nome}
              </h2>
              <p className="text-slate-600 mb-6 text-lg">
                {selectedProduto.descricao}
              </p>

              <div className="mb-8">
                {precoOferta ? (
                  <div className="flex flex-col">
                    <span className="text-slate-400 text-lg line-through">
                      De: {formatCurrency(preco)}
                    </span>
                    <span className="text-green-600 font-bold text-4xl">
                      Por: {formatCurrency(precoOferta)}
                    </span>
                  </div>
                ) : (
                  <span className="text-slate-800 font-bold text-4xl">
                    {formatCurrency(preco)}
                  </span>
                )}
              </div>

              <div className="mt-auto space-y-4">
                <button
                  onClick={() => {
                    const existingItem = carrinho.find(
                      (i) => i.produto.id === selectedProduto.id,
                    );
                    if (existingItem) {
                      setCarrinho(
                        carrinho.map((i) =>
                          i.produto.id === selectedProduto.id
                            ? { ...i, quantidade: i.quantidade + 1 }
                            : i,
                        ),
                      );
                    } else {
                      setCarrinho([
                        ...carrinho,
                        { produto: selectedProduto, quantidade: 1 },
                      ]);
                    }
                    toast.success("Produto adicionado ao carrinho!");
                  }}
                  className="w-full py-4 bg-slate-800 hover:bg-slate-900 text-white rounded-xl font-bold text-lg transition-colors flex justify-center items-center gap-2 shadow-lg"
                >
                  <ShoppingCart size={20} />
                  Adicionar ao Carrinho
                </button>

                <div className="flex gap-4 pt-4 border-t border-slate-100">
                  <button
                    onClick={() => {
                      setView("client_login_produtos");
                    }}
                    className="flex-1 py-3 bg-white border-2 border-yellow-500 text-yellow-600 hover:bg-yellow-50 rounded-xl font-bold transition-colors shadow-sm flex items-center justify-center gap-2"
                  >
                    <User size={18} />
                    Já sou cliente
                  </button>
                  <button
                    onClick={() => {
                      setView("form_produtos");
                    }}
                    className="flex-1 py-3 bg-yellow-500 hover:bg-yellow-600 text-slate-900 rounded-xl font-bold transition-colors shadow-md flex items-center justify-center gap-2"
                  >
                    <UserPlus size={18} />
                    Cadastro
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (view === "carrinho") {
    const totalCarrinho = carrinho.reduce(
      (acc, item) =>
        acc +
        parseFloat(item.produto.precoOferta || item.produto.preco) *
          item.quantidade,
      0,
    );

    return (
      <div className="min-h-screen bg-slate-50 flex flex-col font-sans relative">
        <div className="bg-white shadow-sm p-4 flex items-center gap-4 border-b-4 border-yellow-500">
          <button
            onClick={() => setView("produtos_lista")}
            className="text-slate-500 hover:text-slate-700 p-2 rounded-full hover:bg-slate-100 transition-colors"
          >
            <ArrowLeft size={24} />
          </button>
          <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
            <ShoppingCart size={24} />
            Meu Carrinho
          </h1>
        </div>
        <div className="flex-1 p-6 max-w-3xl mx-auto w-full">
          {carrinho.length === 0 ? (
            <div className="text-center py-20 flex flex-col items-center">
              <ShoppingCart size={64} className="text-slate-300 mb-4" />
              <h2 className="text-2xl font-bold text-slate-700 mb-2">
                Seu carrinho está vazio
              </h2>
              <p className="text-slate-500 mb-8">
                Navegue pelos nossos produtos e adicione itens ao carrinho.
              </p>
              <button
                onClick={() => setView("produtos_lista")}
                className="px-8 py-3 bg-yellow-500 text-slate-900 font-bold rounded-xl hover:bg-yellow-600 transition-colors shadow-md"
              >
                Voltar aos Produtos
              </button>
            </div>
          ) : (
            <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
              <ul className="divide-y divide-slate-100">
                {carrinho.map((item, index) => {
                  const precoReal = parseFloat(
                    item.produto.precoOferta || item.produto.preco,
                  );
                  return (
                    <li
                      key={index}
                      className="p-4 sm:p-6 flex items-center gap-4 sm:gap-6"
                    >
                      <div className="w-20 h-20 sm:w-24 sm:h-24 shrink-0 rounded-lg overflow-hidden bg-slate-100 border border-slate-200">
                        {item.produto.imagemUrl ? (
                          <img
                            src={item.produto.imagemUrl}
                            alt={item.produto.nome}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-slate-400">
                            <ImageIcon size={24} />
                          </div>
                        )}
                      </div>
                      <div className="flex-1">
                        <h3 className="font-bold text-slate-800 text-lg mb-1">
                          {item.produto.nome}
                        </h3>
                        <p className="text-slate-500 text-sm">
                          {formatCurrency(precoReal)} unid.
                        </p>
                        {item.quantidade > 1 && (
                          <p className="text-yellow-600 font-bold mt-1">
                            Subtotal:{" "}
                            {formatCurrency(precoReal * item.quantidade)}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        <button
                          onClick={() => {
                            if (item.quantidade > 1) {
                              setCarrinho(
                                carrinho.map((c, i) =>
                                  i === index
                                    ? { ...c, quantidade: c.quantidade - 1 }
                                    : c,
                                ),
                              );
                            } else {
                              setCarrinho(
                                carrinho.filter((c, i) => i !== index),
                              );
                            }
                          }}
                          className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-600 hover:bg-slate-200 transition-colors"
                        >
                          <Minus size={16} />
                        </button>
                        <span className="font-bold text-slate-800 w-4 text-center">
                          {item.quantidade}
                        </span>
                        <button
                          onClick={() => {
                            setCarrinho(
                              carrinho.map((c, i) =>
                                i === index
                                  ? { ...c, quantidade: c.quantidade + 1 }
                                  : c,
                              ),
                            );
                          }}
                          className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-600 hover:bg-slate-200 transition-colors"
                        >
                          <Plus size={16} />
                        </button>
                        <button
                          onClick={() => {
                            setCarrinho(carrinho.filter((c, i) => i !== index));
                            toast.info("Produto removido do carrinho");
                          }}
                          className="w-8 h-8 rounded-full text-red-500 hover:bg-red-50 flex items-center justify-center transition-colors ml-2"
                        >
                          <Trash2 size={18} />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
              <div className="p-6 bg-slate-50 border-t border-slate-100">
                <div className="mb-6">
                  <label className="block text-slate-700 font-bold mb-2">
                    Forma de Pagamento:
                  </label>
                  <select
                    value={formaPagamentoProduto}
                    onChange={(e) => setFormaPagamentoProduto(e.target.value)}
                    className="w-full p-3 border border-slate-300 rounded-lg focus:ring-2 focus:ring-yellow-500 outline-none"
                  >
                    <option value="">Selecione uma forma de pagamento</option>
                    <option value="dinheiro">Dinheiro</option>
                    <option value="pix">Pix</option>
                    <option value="debito">Cartão de Débito</option>
                    <option value="credito">Cartão de Crédito</option>
                  </select>
                </div>
                <div className="flex justify-between items-center mb-6">
                  <span className="text-slate-600 font-medium text-lg">
                    Total do Pedido:
                  </span>
                  <span className="text-3xl font-black text-slate-800">
                    {formatCurrency(totalCarrinho)}
                  </span>
                </div>
                <div className="flex flex-col sm:flex-row gap-4">
                  <button
                    onClick={() => {
                      if (!formaPagamentoProduto) {
                        toast.error(
                          "Por favor, selecione uma forma de pagamento antes de continuar.",
                        );
                        return;
                      }
                      setView("client_login_produtos");
                    }}
                    className="flex-1 py-4 bg-white border-2 border-yellow-500 text-yellow-600 hover:bg-yellow-50 rounded-xl font-bold transition-colors shadow-sm flex items-center justify-center gap-2 text-lg"
                  >
                    <User size={20} />
                    Já sou cliente
                  </button>
                  <button
                    onClick={() => {
                      if (!formaPagamentoProduto) {
                        toast.error(
                          "Por favor, selecione uma forma de pagamento antes de continuar.",
                        );
                        return;
                      }
                      setView("form_produtos");
                    }}
                    className="flex-1 py-4 bg-yellow-500 hover:bg-yellow-600 text-slate-900 rounded-xl font-bold transition-colors shadow-md flex items-center justify-center gap-2 text-lg"
                  >
                    <UserPlus size={20} />
                    Quero me Cadastrar
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return null;
};
