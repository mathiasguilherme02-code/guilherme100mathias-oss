import crypto from "crypto";
import type express from "express";

export const ALLOWED_ADMIN_TRANSACTION_TYPES = new Set([
  "aporte",
  "retirada",
  "despesa_prevista",
  "despesa_fixa",
]);

const SAFE_TX_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

export interface AdminTransactionRecord {
  id: string;
  valor: number;
  descricao: string;
  data: string;
  tipo: "aporte" | "retirada" | "despesa_prevista" | "despesa_fixa";
  createdAt?: string;
  updatedAt?: string;
}

export interface AdminTransactionsRouterDeps {
  getDb: () => any;
  requireAdmin: express.RequestHandler;
  doc: (db: any, ...pathSegments: string[]) => any;
  getDoc: (ref: any) => Promise<any>;
  setDoc: (ref: any, data: any, options?: any) => Promise<any>;
  sanitizeForFirestore: (obj: any) => any;
  getMockAdminTransactions: () => AdminTransactionRecord[];
  setMockAdminTransactions: (next: AdminTransactionRecord[]) => void;
  getMockClients: () => any[];
  syncData: () => void;
  broadcastUpdate?: (type: string, payload?: any) => void;
}

function normalizeAdminTxInput(raw: any): {
  ok: true;
  value: Omit<AdminTransactionRecord, "id">;
} | {
  ok: false;
  error: string;
} {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "Dados da movimentação inválidos." };
  }
  const valor = Number(raw.valor);
  if (!Number.isFinite(valor) || valor < 0 || valor > 1_000_000_000) {
    return { ok: false, error: "Informe um valor numérico válido." };
  }
  const descricao = String(raw.descricao || "").trim().slice(0, 300);
  if (!descricao) {
    return { ok: false, error: "Descrição é obrigatória." };
  }
  const tipo = String(raw.tipo || "").trim();
  if (!ALLOWED_ADMIN_TRANSACTION_TYPES.has(tipo)) {
    return { ok: false, error: "Tipo de movimentação inválido." };
  }
  const data = String(raw.data || "").trim().slice(0, 40);
  if (!data || !/^\d{4}-\d{2}-\d{2}/.test(data)) {
    return { ok: false, error: "Data da movimentação inválida (use AAAA-MM-DD)." };
  }
  return {
    ok: true,
    value: {
      valor,
      descricao,
      data,
      tipo: tipo as AdminTransactionRecord["tipo"],
    },
  };
}

function sortTransactions(list: AdminTransactionRecord[]): AdminTransactionRecord[] {
  return [...list].sort((a, b) => String(b.data || "").localeCompare(String(a.data || "")));
}

function extractLegacyRetiradas(legacyDocData: any): AdminTransactionRecord[] {
  if (!legacyDocData || typeof legacyDocData !== "object") return [];
  const rawList = Array.isArray(legacyDocData.retiradas)
    ? legacyDocData.retiradas
    : Array.isArray(legacyDocData.dados?.retiradas)
      ? legacyDocData.dados.retiradas
      : [];
  const result: AdminTransactionRecord[] = [];
  for (const item of rawList) {
    const normalized = normalizeAdminTxInput(item);
    if (!normalized.ok) continue;
    const rawId = String(item?.id || "").trim();
    const id = SAFE_TX_ID_RE.test(rawId) ? rawId : crypto.randomUUID();
    result.push({ id, ...normalized.value });
  }
  return result;
}

export function registerAdminTransactionsRoutes(
  app: express.Express,
  deps: AdminTransactionsRouterDeps,
) {
  const {
    getDb,
    requireAdmin,
    doc,
    getDoc,
    setDoc,
    sanitizeForFirestore,
    getMockAdminTransactions,
    setMockAdminTransactions,
    getMockClients,
    syncData,
    broadcastUpdate,
  } = deps;

  app.get("/api/admin/transactions", requireAdmin, async (_req, res) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    try {
      const db = getDb();
      if (!db) {
        let items = getMockAdminTransactions();
        if (items.length === 0) {
          const legacyClient = getMockClients().find((c) => c?.id === "admin-transactions");
          const migrated = extractLegacyRetiradas(legacyClient);
          if (migrated.length > 0) {
            setMockAdminTransactions(migrated);
            syncData();
            items = migrated;
          }
        }
        return res.json(sortTransactions(items));
      }

      const txSnap = await db.collection("admin_transactions").get();
      const items: AdminTransactionRecord[] = [];
      txSnap.forEach((d: any) => {
        const data = d.data() || {};
        items.push({ ...data, id: String(d.id) });
      });

      // Non-destructive auto-migration from legacy clients/admin-transactions document
      if (items.length === 0) {
        const legacySnap = await getDoc(doc(db, "clients", "admin-transactions"));
        if (legacySnap.exists()) {
          const migrated = extractLegacyRetiradas(legacySnap.data());
          if (migrated.length > 0) {
            const nowISO = new Date().toISOString();
            for (const tx of migrated) {
              const payload: AdminTransactionRecord = {
                ...tx,
                createdAt: nowISO,
                updatedAt: nowISO,
              };
              await setDoc(
                doc(db, "admin_transactions", tx.id),
                sanitizeForFirestore(payload),
              );
              items.push(payload);
            }
          }
        }
      }

      return res.json(sortTransactions(items));
    } catch (error) {
      console.error("Error fetching admin transactions:", error);
      return res.status(500).json({ error: "Falha ao carregar movimentações do caixa" });
    }
  });

  app.post("/api/admin/transactions", requireAdmin, async (req, res) => {
    try {
      const normalized = normalizeAdminTxInput(req.body);
      if (!normalized.ok) {
        return res.status(400).json({ error: normalized.error });
      }
      const requestedId = String(req.body?.id || "").trim();
      const txId = SAFE_TX_ID_RE.test(requestedId) ? requestedId : crypto.randomUUID();
      const nowISO = new Date().toISOString();
      const record: AdminTransactionRecord = {
        id: txId,
        ...normalized.value,
        createdAt: nowISO,
        updatedAt: nowISO,
      };

      const db = getDb();
      if (!db) {
        const next = [...getMockAdminTransactions().filter((t) => t.id !== txId), record];
        setMockAdminTransactions(next);
        syncData();
      } else {
        await setDoc(
          doc(db, "admin_transactions", txId),
          sanitizeForFirestore(record),
        );
      }
      broadcastUpdate?.("UPDATE_ADMIN_TRANSACTIONS", { id: txId });
      return res.status(201).json(record);
    } catch (error) {
      console.error("Error creating admin transaction:", error);
      return res.status(500).json({ error: "Falha ao registrar movimentação" });
    }
  });

  app.put("/api/admin/transactions/:txId", requireAdmin, async (req, res) => {
    try {
      const txId = String(req.params.txId || "").trim();
      if (!SAFE_TX_ID_RE.test(txId)) {
        return res.status(400).json({ error: "ID de movimentação inválido." });
      }
      const normalized = normalizeAdminTxInput(req.body);
      if (!normalized.ok) {
        return res.status(400).json({ error: normalized.error });
      }
      const nowISO = new Date().toISOString();

      const db = getDb();
      if (!db) {
        const current = getMockAdminTransactions();
        const existingIdx = current.findIndex((t) => t.id === txId);
        const existing = existingIdx >= 0 ? current[existingIdx] : undefined;
        const updated: AdminTransactionRecord = {
          id: txId,
          ...normalized.value,
          createdAt: existing?.createdAt || nowISO,
          updatedAt: nowISO,
        };
        const next =
          existingIdx >= 0
            ? current.map((t, i) => (i === existingIdx ? updated : t))
            : [...current, updated];
        setMockAdminTransactions(next);
        syncData();
        broadcastUpdate?.("UPDATE_ADMIN_TRANSACTIONS", { id: txId });
        return res.json(updated);
      }

      const txRef = doc(db, "admin_transactions", txId);
      const snap = await getDoc(txRef);
      const existingData = snap.exists() ? snap.data() || {} : {};
      const updated: AdminTransactionRecord = {
        id: txId,
        ...normalized.value,
        createdAt: existingData.createdAt || nowISO,
        updatedAt: nowISO,
      };
      await setDoc(txRef, sanitizeForFirestore(updated));
      broadcastUpdate?.("UPDATE_ADMIN_TRANSACTIONS", { id: txId });
      return res.json(updated);
    } catch (error) {
      console.error("Error updating admin transaction:", error);
      return res.status(500).json({ error: "Falha ao atualizar movimentação" });
    }
  });

  app.delete("/api/admin/transactions/:txId", requireAdmin, async (req, res) => {
    try {
      const txId = String(req.params.txId || "").trim();
      if (!SAFE_TX_ID_RE.test(txId)) {
        return res.status(400).json({ error: "ID de movimentação inválido." });
      }

      const db = getDb();
      if (!db) {
        const next = getMockAdminTransactions().filter((t) => t.id !== txId);
        setMockAdminTransactions(next);
        syncData();
      } else {
        await db.collection("admin_transactions").doc(txId).delete();
      }
      broadcastUpdate?.("UPDATE_ADMIN_TRANSACTIONS", { id: txId });
      return res.json({ success: true, id: txId });
    } catch (error) {
      console.error("Error deleting admin transaction:", error);
      return res.status(500).json({ error: "Falha ao excluir movimentação" });
    }
  });
}
