import type express from "express";

export interface PushRouterDeps {
  getDb: () => any;
  requireAdmin: express.RequestHandler;
  doc: (db: any, ...pathSegments: string[]) => any;
  setDoc: (ref: any, data: any, options?: any) => Promise<any>;
  sanitizeForFirestore: (obj: any) => any;
  getMockSettings: () => any;
  setMockSettings: (next: any) => void;
  syncData: () => void;
  invalidateSettingsCache: () => void;
  broadcastUpdate: (type: string, payload?: any) => void;
  ensureVapidKeys: () => Promise<{ publicKey: string; privateKey: string; subject: string }>;
  loadServerSettings: () => Promise<any>;
  loadPushSubscriptionsFromStore: () => Promise<any[]>;
  upsertPushSubscriptionToStore: (subscription: any, deviceLabel: string) => Promise<any>;
  deletePushSubscriptionFromStore: (opts: { id?: string; endpoint?: string }) => Promise<void>;
  normalizeQuietHoursConfig: (raw: any) => any;
  normalizeBusinessHoursConfig: (raw: any) => any;
  normalizePushConfig: (raw: any) => any;
  isTimeInQuietWindow: (cfg: any, hhmm: string) => boolean;
  isWithinBusinessHours: (cfg: any, hhmm: string, dayOfWeek: number) => boolean;
  getBrazilTimeHHMM: () => string;
  getBrazilDayOfWeek: () => number;
  getBrazilTodayISO: () => string;
  sendAdminWebPushNotification: (
    payload: any,
    onlyEndpoint?: string,
    opts?: { bypassQuietHours?: boolean; bypassBusinessHours?: boolean },
  ) => Promise<any>;
  runPaymentReminderPushCheck: (opts: {
    trigger: "automatic" | "manual" | "schedule";
    dateISO?: string;
    force?: boolean;
    bypassBusinessHours?: boolean;
  }) => Promise<any>;
}

export function registerPushRoutes(app: express.Express, deps: PushRouterDeps) {
  const {
    getDb,
    requireAdmin,
    doc,
    setDoc,
    sanitizeForFirestore,
    getMockSettings,
    setMockSettings,
    syncData,
    invalidateSettingsCache,
    broadcastUpdate,
    ensureVapidKeys,
    loadServerSettings,
    loadPushSubscriptionsFromStore,
    upsertPushSubscriptionToStore,
    deletePushSubscriptionFromStore,
    normalizeQuietHoursConfig,
    normalizeBusinessHoursConfig,
    normalizePushConfig,
    isTimeInQuietWindow,
    isWithinBusinessHours,
    getBrazilTimeHHMM,
    getBrazilDayOfWeek,
    getBrazilTodayISO,
    sendAdminWebPushNotification,
    runPaymentReminderPushCheck,
  } = deps;

  app.get("/api/push/status", requireAdmin, async (_req, res) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    try {
      const vapid = await ensureVapidKeys();
      const settings = await loadServerSettings();
      const subs = await loadPushSubscriptionsFromStore();
      const quietHoursConfig = normalizeQuietHoursConfig(settings.quietHoursConfig);
      const businessHoursConfig = normalizeBusinessHoursConfig(settings.businessHoursConfig);
      const nowHHMM = getBrazilTimeHHMM();
      const dayOfWeek = getBrazilDayOfWeek();
      res.json({
        supported: true,
        publicKey: vapid.publicKey,
        config: normalizePushConfig(settings.pushConfig),
        quietHoursConfig,
        quietHoursActive: isTimeInQuietWindow(quietHoursConfig, nowHHMM),
        businessHoursConfig,
        businessHoursOpen: isWithinBusinessHours(businessHoursConfig, nowHHMM, dayOfWeek),
        subscriptionCount: subs.length,
        subscriptions: subs.map((s) => ({
          id: s.id,
          endpoint: s.endpoint,
          deviceLabel: s.deviceLabel,
          createdAt: s.createdAt,
          lastSuccessAt: s.lastSuccessAt,
        })),
      });
    } catch (error: any) {
      console.error("Error fetching push status:", error);
      res.status(500).json({ error: "Falha ao carregar status das notificações push" });
    }
  });

  app.post("/api/push/subscribe", requireAdmin, async (req, res) => {
    try {
      const { subscription, deviceLabel } = req.body || {};
      let isValidEndpoint = false;
      if (subscription && typeof subscription.endpoint === "string") {
        try {
          const parsedEndpoint = new URL(subscription.endpoint);
          isValidEndpoint = parsedEndpoint.protocol === "https:" || parsedEndpoint.protocol === "http:";
        } catch {
          isValidEndpoint = false;
        }
      }
      if (
        !subscription ||
        !isValidEndpoint ||
        !subscription.keys?.p256dh ||
        !subscription.keys?.auth
      ) {
        return res.status(400).json({ error: "Assinatura Web Push inválida." });
      }
      const saved = await upsertPushSubscriptionToStore(subscription, String(deviceLabel || "Navegador"));
      res.json({
        success: true,
        subscription: {
          id: saved.id,
          endpoint: saved.endpoint,
          deviceLabel: saved.deviceLabel,
          createdAt: saved.createdAt,
          lastSuccessAt: saved.lastSuccessAt,
        },
      });
    } catch (error: any) {
      console.error("Error saving push subscription:", error);
      res.status(500).json({ error: "Falha ao registrar dispositivo para notificações push" });
    }
  });

  app.delete("/api/push/subscribe", requireAdmin, async (req, res) => {
    try {
      const endpoint = typeof req.body?.endpoint === "string"
        ? req.body.endpoint
        : typeof req.query?.endpoint === "string"
          ? req.query.endpoint
          : undefined;
      const id = typeof req.body?.id === "string"
        ? req.body.id
        : typeof req.query?.id === "string"
          ? req.query.id
          : undefined;

      await deletePushSubscriptionFromStore({ id, endpoint });
      res.json({ success: true });
    } catch (error: any) {
      console.error("Error deleting push subscription:", error);
      res.status(500).json({ error: "Falha ao remover dispositivo push" });
    }
  });

  app.put("/api/push/config", requireAdmin, async (req, res) => {
    try {
      const currentSettings = await loadServerSettings();
      const merged = normalizePushConfig({
        ...currentSettings.pushConfig,
        ...(req.body || {}),
        lastReminderPushDate: currentSettings.pushConfig?.lastReminderPushDate || "",
        lastReminderPushAt: currentSettings.pushConfig?.lastReminderPushAt || "",
        lastDataUpdatePushDate: currentSettings.pushConfig?.lastDataUpdatePushDate || "",
        lastAlertDispatchDates: {
          ...(currentSettings.pushConfig?.lastAlertDispatchDates || {}),
        },
      });
      const db = getDb();
      if (!db) {
        setMockSettings({ ...(getMockSettings() || {}), pushConfig: merged });
        syncData();
      } else {
        await setDoc(
          doc(db, "admin_settings", "1"),
          sanitizeForFirestore({ pushConfig: merged }),
          { merge: true },
        );
        invalidateSettingsCache();
      }
      broadcastUpdate("UPDATE_SETTINGS");
      res.json({ success: true, config: merged });
    } catch (error: any) {
      console.error("Error updating push config:", error);
      res.status(500).json({ error: "Falha ao salvar preferências de push" });
    }
  });

  app.post("/api/push/test", requireAdmin, async (req, res) => {
    try {
      const onlyEndpoint = typeof req.body?.endpoint === "string" ? req.body.endpoint : undefined;
      const scenario = req.body?.scenario === "new_client" ? "new_client" : "general";

      const settings = await loadServerSettings();
      const quietHoursActive = isTimeInQuietWindow(
        normalizeQuietHoursConfig(settings.quietHoursConfig),
        getBrazilTimeHHMM(),
      );
      const bypassQuietHours = req.body?.bypassQuietHours !== false;

      if (scenario === "new_client") {
        const sampleName =
          typeof req.body?.clientName === "string" && req.body.clientName.trim()
            ? req.body.clientName.trim()
            : "Cliente Exemplo (Teste)";
        const sampleCpf =
          typeof req.body?.cpf === "string" && req.body.cpf.trim()
            ? req.body.cpf.trim()
            : "123.456.789-00";
        const sampleVal = Number(req.body?.valorSolicitado);
        const valorLabel =
          Number.isFinite(sampleVal) && sampleVal > 0
            ? ` • Valor: R$ ${sampleVal.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
            : " • Valor: R$ 1.500,00";

        const result = await sendAdminWebPushNotification(
          {
            title: "📋 Novo Cadastro Recebido! (Teste)",
            body: `${sampleName} • CPF: ${sampleCpf}${valorLabel}`,
            tag: `gm-push-test-new-client-${Date.now()}`,
            type: "new_client",
            tab: "clientes",
            url: "/?view=admin&tab=clientes",
            requireInteraction: true,
          },
          onlyEndpoint,
          { bypassQuietHours, bypassBusinessHours: true },
        );
        return res.json({ success: true, scenario, quietHoursActive, ...result });
      }

      const result = await sendAdminWebPushNotification(
        {
          title: "🔔 Notificação Push Ativa — GM-Empréstimo",
          body: "Teste concluído! Você receberá novos cadastros e lembretes de pagamento em tempo real, mesmo em segundo plano.",
          tag: `gm-push-test-${Date.now()}`,
          type: "test",
          tab: "configuracoes",
          url: "/?view=admin&tab=configuracoes",
          requireInteraction: false,
        },
        onlyEndpoint,
        { bypassQuietHours, bypassBusinessHours: true },
      );
      res.json({ success: true, scenario, quietHoursActive, ...result });
    } catch (error: any) {
      console.error("Error sending test push:", error);
      res.status(500).json({ error: error?.message || "Falha ao enviar notificação push de teste" });
    }
  });

  app.post("/api/push/send-reminders-now", requireAdmin, async (req, res) => {
    try {
      const force = Boolean(req.body?.force);
      const bypassBusinessHours = Boolean(req.body?.bypassBusinessHours);
      const result = await runPaymentReminderPushCheck({
        trigger: "manual",
        dateISO: getBrazilTodayISO(),
        force,
        bypassBusinessHours,
      });
      if ((result as any).blockedByBusinessHours) {
        return res.status(409).json({
          success: false,
          error: (result as any).businessHoursReason || "Disparo bloqueado fora do horário comercial.",
          ...result,
        });
      }
      res.json({ success: true, ...result });
    } catch (error: any) {
      console.error("Error triggering payment reminder push:", error);
      res.status(500).json({ error: error?.message || "Falha ao disparar lembretes push" });
    }
  });

  app.all("/api/push/send-reminders-now", (_req, res) => {
    res.status(405).json({ error: "Método não permitido. Utilize POST para disparar lembretes." });
  });
}
