import crypto from "crypto";
import type express from "express";

export interface ProdutosRouterDeps {
  getDb: () => any;
  getStorage: () => any;
  clearStorage: () => void;
  requireAdmin: express.RequestHandler;
  collection: (db: any, ...pathSegments: string[]) => any;
  doc: (db: any, ...pathSegments: string[]) => any;
  setDoc: (ref: any, data: any, options?: any) => Promise<any>;
  addDoc: (ref: any, data: any) => Promise<any>;
  updateDoc: (ref: any, data: any) => Promise<any>;
  ref: (storage: any, path: string) => any;
  uploadString: (fileRef: any, dataString: string, format: string) => Promise<any>;
  getDownloadURL: (fileRef: any) => Promise<string>;
  getMockProdutos: () => any[];
  setMockProdutos: (next: any[]) => void;
  syncData: () => void;
  fetchPublicFirestoreProdutosRest: () => Promise<any[] | null>;
  getCachedProdutos: () => {
    list: any[] | null;
    lastKnown: any[] | null;
    lastFetchTime: number;
    ttlMs: number;
  };
  setCachedProdutos: (list: any[], now: number) => void;
  invalidateProdutosCache: () => void;
}

export function registerProdutosRoutes(app: express.Express, deps: ProdutosRouterDeps) {
  const {
    getDb,
    getStorage,
    clearStorage,
    requireAdmin,
    collection,
    doc,
    setDoc,
    addDoc,
    updateDoc,
    ref,
    uploadString,
    getDownloadURL,
    getMockProdutos,
    setMockProdutos,
    syncData,
    fetchPublicFirestoreProdutosRest,
    getCachedProdutos,
    setCachedProdutos,
    invalidateProdutosCache,
  } = deps;

  app.get("/api/produtos", async (req, res) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    try {
      const forceFresh = req.query.fresh === "1" || req.query.fresh === "true";
      const now = Date.now();
      const cache = getCachedProdutos();
      if (!forceFresh && cache.list && now - cache.lastFetchTime < cache.ttlMs) {
        return res.json(cache.list);
      }
      const db = getDb();
      if (!db) {
        const restProdutos = await fetchPublicFirestoreProdutosRest();
        const resultProdutos = restProdutos || getMockProdutos();
        setCachedProdutos(resultProdutos, now);
        return res.json(resultProdutos);
      }
      const querySnapshot = await db.collection("produtos").get();
      let produtos = querySnapshot.docs.map((d: any) => ({ ...d.data(), id: d.id }));
      if (db?.isCloudSql && produtos.length === 0) {
        const restProdutos = await fetchPublicFirestoreProdutosRest();
        if (Array.isArray(restProdutos) && restProdutos.length > 0) {
          const seeded: any[] = [];
          for (const item of restProdutos) {
            const itemId = String(item.id || crypto.randomUUID());
            const payload = {
              nome: String(item.nome || ""),
              descricao: String(item.descricao || ""),
              preco: String(item.preco ?? ""),
              precoOferta: String(item.precoOferta ?? ""),
              imagemUrl: String(item.imagemUrl || ""),
            };
            await setDoc(doc(db, "produtos", itemId), payload).catch(() => {});
            seeded.push({ id: itemId, ...payload });
          }
          if (seeded.length > 0) {
            produtos = seeded;
          }
        }
      }
      setCachedProdutos(produtos, now);
      res.json(produtos);
    } catch (error) {
      console.error("Error fetching produtos:", error);
      const cache = getCachedProdutos();
      if (cache.lastKnown) {
        return res.json(cache.lastKnown);
      }
      const mockList = getMockProdutos();
      if (Array.isArray(mockList) && mockList.length > 0) {
        return res.json(mockList);
      }
      res.status(500).json({ error: "Falha ao buscar produtos" });
    }
  });

  app.post("/api/produtos", requireAdmin, async (req, res) => {
    try {
      const produto = { ...(req.body || {}) };
      const db = getDb();

      if (!db) {
        const p = { id: Date.now().toString(), ...produto };
        setMockProdutos([...getMockProdutos(), p]);
        syncData();
        invalidateProdutosCache();
        return res.json(p);
      }

      const storage = getStorage();
      if (storage && produto.imagemUrl && produto.imagemUrl.startsWith("data:")) {
        try {
          const fileRef = ref(storage, `produtos/${Date.now()}_imagem`);
          await uploadString(fileRef, produto.imagemUrl, "data_url");
          produto.imagemUrl = await getDownloadURL(fileRef);
        } catch (e: any) {
          if (e?.code === 404 || String(e?.message || "").includes("does not exist")) {
            clearStorage();
          } else {
            console.warn("Storage upload skipped for produto image:", e?.message || e);
          }
        }
      }

      const docRef = await addDoc(collection(db, "produtos"), produto);
      invalidateProdutosCache();
      res.json({ id: docRef.id, ...produto });
    } catch (error) {
      console.error("Error adding produto:", error);
      res.status(500).json({ error: "Falha ao adicionar produto" });
    }
  });

  app.put("/api/produtos/:id", requireAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      if (!id || typeof id !== "string" || id.includes("/") || id.length > 128) {
        return res.status(400).json({ error: "ID de produto inválido" });
      }
      const produto = { ...(req.body || {}) };
      const db = getDb();

      if (!db) {
        const list = [...getMockProdutos()];
        const idx = list.findIndex((p) => p.id === id);
        if (idx === -1) {
          return res.status(404).json({ error: "Produto não encontrado" });
        }
        list[idx] = { ...list[idx], ...produto, id };
        setMockProdutos(list);
        syncData();
        invalidateProdutosCache();
        return res.json(list[idx]);
      }

      const storage = getStorage();
      if (storage && produto.imagemUrl && produto.imagemUrl.startsWith("data:")) {
        try {
          const fileRef = ref(storage, `produtos/${Date.now()}_imagem`);
          await uploadString(fileRef, produto.imagemUrl, "data_url");
          produto.imagemUrl = await getDownloadURL(fileRef);
        } catch (e: any) {
          if (e?.code === 404 || String(e?.message || "").includes("does not exist")) {
            clearStorage();
          } else {
            console.warn("Storage upload skipped for produto image:", e?.message || e);
          }
        }
      }

      await updateDoc(doc(db, "produtos", id), produto);
      invalidateProdutosCache();
      res.json({ id, ...produto });
    } catch (error) {
      console.error("Error updating produto:", error);
      res.status(500).json({ error: "Falha ao atualizar produto" });
    }
  });

  app.delete("/api/produtos/:id", requireAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      if (!id || typeof id !== "string" || id.includes("/") || id.length > 128) {
        return res.status(400).json({ error: "ID de produto inválido" });
      }
      const db = getDb();
      if (!db) {
        setMockProdutos(getMockProdutos().filter((p) => p.id !== id));
        syncData();
        invalidateProdutosCache();
        return res.json({ success: true });
      }
      await db.collection("produtos").doc(id).delete();
      invalidateProdutosCache();
      res.json({ success: true });
    } catch (error) {
      console.error("Error deleting produto:", error);
      res.status(500).json({ error: "Falha ao excluir produto" });
    }
  });
}
