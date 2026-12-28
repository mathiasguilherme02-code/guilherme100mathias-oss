export type AdminTransactionType =
  | "aporte"
  | "retirada"
  | "despesa_prevista"
  | "despesa_fixa";

export interface AdminTransactionItem {
  id: string;
  valor: number;
  descricao: string;
  data: string;
  tipo: AdminTransactionType | string;
  createdAt?: string;
  updatedAt?: string;
}

export async function fetchAdminTransactionsApi(
  token: string,
): Promise<AdminTransactionItem[]> {
  if (!token) return [];
  const res = await fetch(`/api/admin/transactions?_t=${Date.now()}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`Falha ao carregar movimentações (${res.status})`);
  }
  const data = await res.json();
  return Array.isArray(data) ? data : [];
}

export async function createAdminTransactionApi(
  token: string,
  payload: Omit<AdminTransactionItem, "id" | "createdAt" | "updatedAt">,
): Promise<AdminTransactionItem> {
  const res = await fetch("/api/admin/transactions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    cache: "no-store",
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(errText || `Falha ao registrar movimentação (${res.status})`);
  }
  return res.json();
}

export async function updateAdminTransactionApi(
  token: string,
  txId: string,
  payload: Omit<AdminTransactionItem, "id" | "createdAt" | "updatedAt">,
): Promise<AdminTransactionItem> {
  const res = await fetch(`/api/admin/transactions/${encodeURIComponent(txId)}`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    cache: "no-store",
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(errText || `Falha ao atualizar movimentação (${res.status})`);
  }
  return res.json();
}

export async function deleteAdminTransactionApi(
  token: string,
  txId: string,
): Promise<void> {
  const res = await fetch(`/api/admin/transactions/${encodeURIComponent(txId)}`, {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${token}`,
    },
    cache: "no-store",
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(errText || `Falha ao excluir movimentação (${res.status})`);
  }
}
