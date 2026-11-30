import React, { useState } from "react";
import {
  Bell,
  BellOff,
  BellRing,
  CalendarDays,
  CheckCircle2,
  Clock,
  Send,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  AlertTriangle,
  Save,
  RefreshCw,
  ShieldCheck,
  UserPlus,
  Moon,
  Pin,
} from "lucide-react";
import {
  BrowserPushDiagnostics,
  PUSH_ALERT_TYPE_METADATA,
  PushAlertPreferenceItem,
  PushAlertTypeKey,
  PushDeviceSummary,
  PushNotificationConfig,
  PushPreferredScheduleConfig,
  QuietHoursConfig,
  getBrazilDayOfWeek,
  getEffectiveAlertPreferredTime,
  isTimeInQuietWindow,
  isWithinPushPreferredSchedule,
  normalizePushConfig,
  updatePushAlertPreference,
} from "../utils/pushNotifications";
import {
  BusinessHoursConfig,
  shouldBlockByBusinessHours,
} from "../utils/businessHours";
import { getBrazilTimeHHMM } from "../utils/whatsappReminders";

interface PushNotificationPanelProps {
  pushSupported: boolean;
  permissionState: NotificationPermission | "unsupported";
  browserDiagnostics: BrowserPushDiagnostics | null;
  isVerifyingPermission: boolean;
  isSubscribedThisDevice: boolean;
  isBusy: boolean;
  isSavingConfig: boolean;
  isSendingTest: boolean;
  isSendingNewClientTest: boolean;
  isSendingReminders: boolean;
  lastNewClientTestResult: {
    sent: number;
    total: number;
    failed: number;
    at: string;
  } | null;
  pushConfig: PushNotificationConfig;
  quietHoursConfig?: QuietHoursConfig;
  businessHoursConfig?: BusinessHoursConfig;
  devices: PushDeviceSummary[];
  currentEndpoint: string | null;
  onUpdateConfig: (patch: Partial<PushNotificationConfig>) => void;
  onToggleNewClientsPush: (enabled: boolean) => void;
  onSaveConfig: () => void;
  onVerifyPermission: () => void;
  onSubscribeDevice: () => void;
  onUnsubscribeDevice: () => void;
  onSendTestPush: () => void;
  onSendTestNewClientPush: (sample?: {
    clientName?: string;
    valorSolicitado?: string;
  }) => void;
  onSendRemindersNow: () => void;
  onRemoveDevice: (device: PushDeviceSummary) => void;
  onRefreshStatus: () => void;
}

const WEEKDAY_LABELS: Array<{ day: number; short: string; full: string }> = [
  { day: 0, short: "Dom", full: "Domingo" },
  { day: 1, short: "Seg", full: "Segunda-feira" },
  { day: 2, short: "Ter", full: "Terça-feira" },
  { day: 3, short: "Qua", full: "Quarta-feira" },
  { day: 4, short: "Qui", full: "Quinta-feira" },
  { day: 5, short: "Sex", full: "Sexta-feira" },
  { day: 6, short: "Sáb", full: "Sábado" },
];

export const PushNotificationPanel: React.FC<PushNotificationPanelProps> = ({
  pushSupported,
  permissionState,
  browserDiagnostics,
  isVerifyingPermission,
  isSubscribedThisDevice,
  isBusy,
  isSavingConfig,
  isSendingTest,
  isSendingNewClientTest,
  isSendingReminders,
  lastNewClientTestResult,
  pushConfig,
  quietHoursConfig,
  businessHoursConfig,
  devices,
  currentEndpoint,
  onUpdateConfig,
  onToggleNewClientsPush,
  onSaveConfig,
  onVerifyPermission,
  onSubscribeDevice,
  onUnsubscribeDevice,
  onSendTestPush,
  onSendTestNewClientPush,
  onSendRemindersNow,
  onRemoveDevice,
  onRefreshStatus,
}) => {
  const [testClientName, setTestClientName] = useState("João Silva (Teste)");
  const [testClientValue, setTestClientValue] = useState("1500");

  const normalizedConfig = normalizePushConfig(pushConfig);
  const nowHHMM = getBrazilTimeHHMM();
  const todayDow = getBrazilDayOfWeek();
  const insidePreferredSchedule = isWithinPushPreferredSchedule(
    normalizedConfig,
    nowHHMM,
    todayDow,
  );

  const isInIframe =
    typeof window !== "undefined" && window.self !== window.top;

  const effectivePermission: NotificationPermission | "unsupported" =
    browserDiagnostics?.permission || permissionState;

  const permissionLabelMap: Record<string, string> = {
    granted: "Permitida (granted)",
    denied: "Bloqueada (denied)",
    default: "Não solicitada (default)",
    unsupported: "Não suportada neste navegador",
  };

  const permissionBadgeClass =
    effectivePermission === "granted"
      ? "bg-emerald-100 text-emerald-800 border-emerald-200"
      : effectivePermission === "denied" || effectivePermission === "unsupported"
        ? "bg-red-100 text-red-800 border-red-200"
        : "bg-amber-100 text-amber-800 border-amber-200";

  const updatePreferredSchedule = (
    patch: Partial<PushPreferredScheduleConfig>,
  ) => {
    onUpdateConfig({
      preferredSchedule: {
        ...normalizedConfig.preferredSchedule,
        ...patch,
      },
    });
  };

  const toggleAllowedDay = (day: number) => {
    const current = normalizedConfig.preferredSchedule.allowedDays;
    const exists = current.includes(day);
    const nextDays = exists
      ? current.filter((d) => d !== day)
      : [...current, day].sort((a, b) => a - b);
    updatePreferredSchedule({ allowedDays: nextDays });
  };

  const handleAlertPrefPatch = (
    key: PushAlertTypeKey,
    patch: Partial<PushAlertPreferenceItem>,
  ) => {
    if (key === "new_client" && patch.enabled !== undefined && Object.keys(patch).length === 1) {
      onToggleNewClientsPush(patch.enabled);
      return;
    }
    const next = updatePushAlertPreference(normalizedConfig, key, patch);
    onUpdateConfig(next);
  };

  const handleEnableAllAlerts = () => {
    let next = normalizedConfig;
    for (const meta of PUSH_ALERT_TYPE_METADATA) {
      next = updatePushAlertPreference(next, meta.key, { enabled: true });
    }
    onUpdateConfig(next);
  };

  const handleUseGlobalScheduleForAll = () => {
    let next = normalizedConfig;
    for (const meta of PUSH_ALERT_TYPE_METADATA) {
      if (meta.supportsScheduledTime) {
        next = updatePushAlertPreference(next, meta.key, {
          useCustomTime: false,
          preferredTime: normalizedConfig.horarioLembretePush,
        });
      }
    }
    onUpdateConfig(next);
  };

  const activeAlertCount = PUSH_ALERT_TYPE_METADATA.filter(
    (meta) => normalizedConfig.alertPreferences[meta.key].enabled,
  ).length;

  return (
    <div
      className="mt-6 pt-6 border-t border-slate-200"
      data-testid="push-notification-panel"
    >
      <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-bold text-slate-800 flex items-center gap-2">
              <BellRing size={18} className="text-yellow-600" />
              Notificações Push no Navegador (Service Worker — Segundo Plano)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Configure horários preferenciais de recebimento e personalize
              individualmente cada tipo de alerta Push em segundo plano.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-300 bg-white cursor-pointer select-none">
              <input
                type="checkbox"
                checked={normalizedConfig.enabled}
                onChange={(e) => onUpdateConfig({ enabled: e.target.checked })}
                className="rounded border-slate-300 text-yellow-600 focus:ring-yellow-500"
              />
              <span
                className={`text-xs font-bold ${
                  normalizedConfig.enabled
                    ? "text-emerald-700"
                    : "text-slate-600"
                }`}
              >
                {normalizedConfig.enabled
                  ? "Envio Push Ativo"
                  : "Envio Push Pausado"}
              </span>
            </label>

            <button
              type="button"
              onClick={onRefreshStatus}
              disabled={isBusy}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors"
              title="Atualizar status e dispositivos"
            >
              <RefreshCw size={13} className={isBusy ? "animate-spin" : ""} />
              Atualizar
            </button>

            <button
              type="button"
              data-testid="save-push-preferences-btn"
              disabled={isSavingConfig}
              onClick={onSaveConfig}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors"
            >
              <Save size={14} />
              {isSavingConfig ? "Salvando..." : "Salvar Preferências Push"}
            </button>
          </div>
        </div>

        {quietHoursConfig?.enabled &&
          isTimeInQuietWindow(quietHoursConfig, nowHHMM) && (
            <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-900">
              <Moon size={16} className="text-indigo-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold">
                  Janela de silêncio ativa agora ({quietHoursConfig.startTime} às{" "}
                  {quietHoursConfig.endTime}):
                </span>{" "}
                as notificações push automáticas e alertas sonoros estão
                temporariamente suprimidos. Os botões de teste manual continuam
                funcionando normalmente.
              </div>
            </div>
          )}

        {(() => {
          const bhCheck = shouldBlockByBusinessHours(
            businessHoursConfig,
            "notification",
            nowHHMM,
            todayDow,
          );
          if (!bhCheck.blocked) return null;
          return (
            <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
              <Clock size={16} className="text-amber-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold">
                  Fora do Horário Comercial ({bhCheck.status.windowLabel} · {bhCheck.status.daysSummary}):
                </span>{" "}
                o disparo de notificações push e lembretes está bloqueado fora do expediente configurado. Os testes manuais de diagnóstico permanecem liberados.
              </div>
            </div>
          );
        })()}

        {/* Diagnóstico e Verificação de Permissões do Navegador */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <ShieldCheck size={15} className="text-slate-700" />
                  Permissões e Estado deste Navegador
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md border text-[11px] font-semibold ${permissionBadgeClass}`}
                >
                  {effectivePermission === "granted" ? (
                    <CheckCircle2 size={12} />
                  ) : effectivePermission === "denied" ||
                    effectivePermission === "unsupported" ? (
                    <AlertTriangle size={12} />
                  ) : (
                    <Bell size={12} />
                  )}
                  {permissionLabelMap[effectivePermission] || effectivePermission}
                </span>
                <span className="text-[11px] text-slate-500 tabular-nums">
                  ({devices.length} dispositivo(s) conectado(s))
                </span>
              </div>

              {browserDiagnostics?.checkedAt && (
                <p className="text-[11px] text-slate-500 tabular-nums">
                  Última verificação:{" "}
                  {new Date(browserDiagnostics.checkedAt).toLocaleTimeString(
                    "pt-BR",
                  )}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                id="btn-verify-push-permission"
                type="button"
                disabled={isVerifyingPermission}
                onClick={onVerifyPermission}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 disabled:opacity-50 rounded-lg transition-colors"
                title="Verificar permissão de notificações, Service Worker e inscrição Push no navegador"
              >
                <ShieldCheck
                  size={14}
                  className={isVerifyingPermission ? "animate-pulse" : ""}
                />
                {isVerifyingPermission
                  ? "Verificando..."
                  : "Verificar Permissão"}
              </button>

              {pushSupported && !isSubscribedThisDevice && (
                <button
                  type="button"
                  disabled={isBusy || effectivePermission === "denied"}
                  onClick={onSubscribeDevice}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-slate-900 bg-yellow-400 hover:bg-yellow-500 disabled:opacity-50 rounded-lg shadow-xs transition-colors"
                >
                  <BellRing size={14} />
                  {isBusy ? "Ativando..." : "Ativar Push neste Dispositivo"}
                </button>
              )}

              {isSubscribedThisDevice && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onUnsubscribeDevice}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors"
                >
                  <BellOff size={14} />
                  Desativar aqui
                </button>
              )}

              <button
                type="button"
                disabled={isSendingTest || devices.length === 0}
                onClick={onSendTestPush}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg transition-colors"
                title="Enviar notificação push geral para os dispositivos conectados"
              >
                <Send size={13} />
                {isSendingTest ? "Enviando..." : "Testar Push Geral"}
              </button>

              <button
                type="button"
                disabled={isSendingReminders || devices.length === 0}
                onClick={onSendRemindersNow}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-100 hover:bg-emerald-200 disabled:opacity-50 rounded-lg transition-colors"
                title="Avaliar cobranças pendentes de hoje e enviar push agora"
              >
                <Clock size={13} />
                {isSendingReminders ? "Enviando..." : "Disparar Lembretes Agora"}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-[11px] font-medium text-slate-500">
                Permissão Notification API
              </div>
              <div className="text-xs font-bold text-slate-800 mt-0.5">
                {effectivePermission === "granted"
                  ? "Concedida"
                  : effectivePermission === "denied"
                    ? "Bloqueada pelo usuário"
                    : effectivePermission === "default"
                      ? "Aguardando autorização"
                      : "Não suportada"}
              </div>
            </div>

            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-[11px] font-medium text-slate-500">
                Service Worker (Segundo Plano)
              </div>
              <div className="text-xs font-bold text-slate-800 mt-0.5">
                {!browserDiagnostics?.serviceWorkerSupported && !pushSupported
                  ? "Indisponível"
                  : browserDiagnostics?.serviceWorkerActive
                    ? "Ativo e pronto"
                    : browserDiagnostics?.serviceWorkerRegistered
                      ? "Registrado (ativando)"
                      : "Não registrado"}
              </div>
            </div>

            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-[11px] font-medium text-slate-500">
                Inscrição Push deste Navegador
              </div>
              <div className="text-xs font-bold text-slate-800 mt-0.5">
                {isSubscribedThisDevice
                  ? "Ativa e sincronizada"
                  : "Não inscrito"}
              </div>
            </div>
          </div>

          {effectivePermission === "denied" && (
            <p className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              As notificações estão bloqueadas nas configurações deste
              navegador. Clique no cadeado na barra de endereço, altere{" "}
              <strong>Notificações</strong> para &ldquo;Permitir&rdquo; e
              clique em <strong>Verificar Permissão</strong>.
            </p>
          )}
          {isInIframe && !isSubscribedThisDevice && (
            <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              Dica: em visualizações incorporadas (iframe), alguns navegadores
              bloqueiam o pedido de permissão. Caso o botão não solicite
              permissão, abra o painel em uma nova aba ou instale o aplicativo.
            </p>
          )}
        </div>

        {/* Painel Detalhado de Horários Preferenciais e Tipos de Alerta */}
        <div
          className="bg-white border border-slate-200 rounded-xl p-4 space-y-4"
          data-testid="push-preferred-schedule-section"
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                <SlidersHorizontal size={14} className="text-indigo-600" />
                Horários Preferenciais e Dias de Disparo Push
              </h4>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Defina a janela de horários e os dias da semana preferenciais
                para envio automático, além do horário padrão dos lembretes.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border ${
                  !normalizedConfig.preferredSchedule.enabled
                    ? "bg-slate-100 text-slate-700 border-slate-200"
                    : insidePreferredSchedule
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : "bg-amber-50 text-amber-800 border-amber-200"
                }`}
              >
                {!normalizedConfig.preferredSchedule.enabled
                  ? "Janela livre (sem restrição)"
                  : insidePreferredSchedule
                    ? "Dentro do horário preferencial agora"
                    : "Fora do horário/dia preferencial"}
              </span>

              <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer select-none">
                <input
                  type="checkbox"
                  data-testid="push-preferred-window-toggle"
                  checked={normalizedConfig.preferredSchedule.enabled}
                  onChange={(e) =>
                    updatePreferredSchedule({ enabled: e.target.checked })
                  }
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span className="text-xs font-semibold text-slate-800">
                  Restringir ao horário preferencial
                </span>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Faixa de horário preferencial + horário padrão */}
            <div className="lg:col-span-5 p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label
                    htmlFor="push-preferred-start"
                    className="block text-[11px] font-semibold text-slate-600 mb-1"
                  >
                    Início Preferencial
                  </label>
                  <input
                    id="push-preferred-start"
                    data-testid="push-preferred-start"
                    type="time"
                    value={normalizedConfig.preferredSchedule.startTime}
                    onChange={(e) =>
                      updatePreferredSchedule({ startTime: e.target.value })
                    }
                    className="w-full px-2.5 py-1.5 text-xs font-bold text-slate-800 bg-white border border-slate-300 rounded-lg outline-none focus:ring-2 focus:ring-indigo-500 tabular-nums"
                  />
                </div>
                <div>
                  <label
                    htmlFor="push-preferred-end"
                    className="block text-[11px] font-semibold text-slate-600 mb-1"
                  >
                    Término Preferencial
                  </label>
                  <input
                    id="push-preferred-end"
                    data-testid="push-preferred-end"
                    type="time"
                    value={normalizedConfig.preferredSchedule.endTime}
                    onChange={(e) =>
                      updatePreferredSchedule({ endTime: e.target.value })
                    }
                    className="w-full px-2.5 py-1.5 text-xs font-bold text-slate-800 bg-white border border-slate-300 rounded-lg outline-none focus:ring-2 focus:ring-indigo-500 tabular-nums"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-semibold text-slate-500 uppercase mr-1">
                  Atalhos:
                </span>
                {[
                  { label: "08:00–18:00", start: "08:00", end: "18:00" },
                  { label: "07:00–21:00", start: "07:00", end: "21:00" },
                  { label: "08:00–12:00", start: "08:00", end: "12:00" },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() =>
                      updatePreferredSchedule({
                        enabled: true,
                        startTime: preset.start,
                        endTime: preset.end,
                      })
                    }
                    className="px-2 py-1 text-[11px] font-semibold text-slate-700 bg-white hover:bg-indigo-50 hover:text-indigo-700 border border-slate-200 rounded-md transition-colors tabular-nums"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-2">
                <div>
                  <label
                    htmlFor="push-global-default-time"
                    className="block text-[11px] font-bold text-slate-700"
                  >
                    Horário Padrão dos Lembretes Diários
                  </label>
                  <span className="text-[10px] text-slate-500">
                    Usado pelos alertas que seguem o horário padrão
                  </span>
                </div>
                <input
                  id="push-global-default-time"
                  data-testid="push-global-default-time"
                  type="time"
                  value={normalizedConfig.horarioLembretePush}
                  onChange={(e) =>
                    onUpdateConfig({ horarioLembretePush: e.target.value })
                  }
                  className="px-2.5 py-1.5 text-xs font-bold text-slate-800 bg-white border border-slate-300 rounded-lg outline-none focus:ring-2 focus:ring-indigo-500 tabular-nums"
                />
              </div>
            </div>

            {/* Dias da semana permitidos */}
            <div className="lg:col-span-7 p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <CalendarDays size={14} className="text-indigo-600" />
                  <span className="text-xs font-bold text-slate-800">
                    Dias Preferenciais para Disparo Automático
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      updatePreferredSchedule({ allowedDays: [1, 2, 3, 4, 5] })
                    }
                    className="px-2 py-1 text-[10px] font-semibold bg-white border border-slate-200 rounded hover:bg-slate-100 text-slate-700"
                  >
                    Seg–Sex
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updatePreferredSchedule({
                        allowedDays: [1, 2, 3, 4, 5, 6],
                      })
                    }
                    className="px-2 py-1 text-[10px] font-semibold bg-white border border-slate-200 rounded hover:bg-slate-100 text-slate-700"
                  >
                    Seg–Sáb
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updatePreferredSchedule({
                        allowedDays: [0, 1, 2, 3, 4, 5, 6],
                      })
                    }
                    className="px-2 py-1 text-[10px] font-semibold bg-white border border-slate-200 rounded hover:bg-slate-100 text-slate-700"
                  >
                    Todos
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-1.5">
                {WEEKDAY_LABELS.map((item) => {
                  const selected =
                    normalizedConfig.preferredSchedule.allowedDays.includes(
                      item.day,
                    );
                  return (
                    <button
                      key={item.day}
                      type="button"
                      data-testid={`push-day-${item.day}`}
                      title={item.full}
                      onClick={() => toggleAllowedDay(item.day)}
                      className={`py-2 rounded-lg border text-xs font-bold transition-colors ${
                        selected
                          ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                          : "bg-white text-slate-500 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {item.short}
                    </button>
                  );
                })}
              </div>

              <p className="text-[11px] text-slate-500 leading-relaxed">
                Quando a restrição está ativada, alertas marcados para{" "}
                <strong>respeitar a janela preferencial</strong> aguardam o
                próximo horário/dia permitido antes de enviar notificações em
                segundo plano.
              </p>
            </div>
          </div>
        </div>

        {/* Matriz Detalhada por Tipo de Alerta + Dispositivos */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          {/* Coluna Esquerda: Tipos de Alerta Configuráveis Individualmente */}
          <div
            className="xl:col-span-8 bg-white border border-slate-200 rounded-xl p-4 space-y-3"
            data-testid="push-alert-types-section"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
              <div>
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  Tipos de Alerta Push ({activeAlertCount}/
                  {PUSH_ALERT_TYPE_METADATA.length} ativos)
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Personalize horário de envio, prioridade na tela e vínculo com
                  a janela preferencial para cada tipo de alerta.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleEnableAllAlerts}
                  className="px-2.5 py-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md transition-colors"
                >
                  Ativar Todos
                </button>
                <button
                  type="button"
                  onClick={handleUseGlobalScheduleForAll}
                  className="px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-md transition-colors"
                >
                  Unificar Horários ({normalizedConfig.horarioLembretePush})
                </button>
              </div>
            </div>

            <div className="space-y-3">
              {PUSH_ALERT_TYPE_METADATA.map((meta) => {
                const pref = normalizedConfig.alertPreferences[meta.key];
                const effectiveTime = getEffectiveAlertPreferredTime(
                  normalizedConfig,
                  meta.key,
                );
                const isNewClient = meta.key === "new_client";
                const isRecadastro = meta.key === "recadastro_cliente";

                return (
                  <div
                    key={meta.key}
                    data-testid={`push-alert-card-${meta.key}`}
                    className={`p-3.5 rounded-xl border transition-colors space-y-3 ${
                      pref.enabled
                        ? isNewClient
                          ? "bg-yellow-50/50 border-yellow-300"
                          : isRecadastro
                            ? "bg-indigo-50/40 border-indigo-200"
                            : "bg-slate-50/80 border-slate-200"
                        : "bg-slate-50/40 border-slate-200 opacity-75"
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                      <label className="flex items-start gap-2.5 cursor-pointer flex-1 min-w-0">
                        <input
                          id={isNewClient ? "toggle-push-new-clients" : undefined}
                          data-testid={`push-alert-toggle-${meta.key}`}
                          type="checkbox"
                          checked={pref.enabled}
                          onChange={(e) =>
                            handleAlertPrefPatch(meta.key, {
                              enabled: e.target.checked,
                            })
                          }
                          className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold text-slate-900">
                              {meta.label}
                            </span>
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-white border border-slate-200 text-slate-600">
                              {meta.category}
                            </span>
                            {meta.supportsScheduledTime && pref.enabled && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-indigo-100 text-indigo-800 tabular-nums">
                                Disparo: {effectiveTime}
                                {pref.useCustomTime ? " (Individual)" : " (Padrão)"}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                            {meta.description}
                          </p>
                        </div>
                      </label>

                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold border self-start shrink-0 ${
                          normalizedConfig.enabled && pref.enabled
                            ? "bg-emerald-100 text-emerald-800 border-emerald-200"
                            : "bg-slate-100 text-slate-600 border-slate-200"
                        }`}
                      >
                        {normalizedConfig.enabled && pref.enabled
                          ? "Ativo"
                          : "Pausado"}
                      </span>
                    </div>

                    {/* Controles Individuais por Tipo */}
                    <div className="flex flex-wrap items-center gap-3 pl-6 pt-2 border-t border-slate-200/70">
                      {meta.supportsScheduledTime && (
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            aria-label={`Modo de horário para ${meta.label}`}
                            data-testid={`push-alert-mode-${meta.key}`}
                            value={pref.useCustomTime ? "custom" : "global"}
                            onChange={(e) =>
                              handleAlertPrefPatch(meta.key, {
                                useCustomTime: e.target.value === "custom",
                                preferredTime:
                                  e.target.value === "custom"
                                    ? pref.preferredTime ||
                                      normalizedConfig.horarioLembretePush
                                    : normalizedConfig.horarioLembretePush,
                              })
                            }
                            className="px-2 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 rounded-md outline-none"
                          >
                            <option value="global">
                              Horário Padrão (
                              {normalizedConfig.horarioLembretePush})
                            </option>
                            <option value="custom">Horário Individual</option>
                          </select>

                          <input
                            aria-label={`Horário preferencial de ${meta.label}`}
                            data-testid={`push-alert-time-${meta.key}`}
                            type="time"
                            value={
                              pref.useCustomTime
                                ? pref.preferredTime
                                : normalizedConfig.horarioLembretePush
                            }
                            onChange={(e) =>
                              handleAlertPrefPatch(meta.key, {
                                useCustomTime: true,
                                preferredTime: e.target.value,
                              })
                            }
                            className="px-2 py-1 text-xs font-bold text-slate-800 bg-white border border-slate-300 rounded-md outline-none tabular-nums"
                          />
                        </div>
                      )}

                      {isRecadastro && (
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] text-slate-600">
                            Ciclo:
                          </span>
                          <input
                            aria-label="Intervalo em meses para atualização cadastral"
                            data-testid="push-recadastro-months"
                            type="number"
                            min={1}
                            max={24}
                            value={normalizedConfig.clientDataUpdateMonths}
                            onChange={(e) => {
                              const val = Math.min(
                                24,
                                Math.max(
                                  1,
                                  parseInt(e.target.value || "3", 10) || 3,
                                ),
                              );
                              onUpdateConfig({ clientDataUpdateMonths: val });
                            }}
                            className="w-12 px-1.5 py-0.5 text-xs font-bold text-slate-800 bg-white border border-slate-300 rounded outline-none tabular-nums text-center"
                          />
                          <span className="text-[11px] text-slate-600">
                            mês(es)
                          </span>
                        </div>
                      )}

                      <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          data-testid={`push-alert-window-${meta.key}`}
                          checked={pref.respectPreferredWindow}
                          onChange={(e) =>
                            handleAlertPrefPatch(meta.key, {
                              respectPreferredWindow: e.target.checked,
                            })
                          }
                          className="rounded border-slate-300 text-indigo-600"
                        />
                        <span>Respeitar janela preferencial</span>
                      </label>

                      <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          data-testid={`push-alert-persistent-${meta.key}`}
                          checked={pref.requireInteraction}
                          onChange={(e) =>
                            handleAlertPrefPatch(meta.key, {
                              requireInteraction: e.target.checked,
                            })
                          }
                          className="rounded border-slate-300 text-amber-600"
                        />
                        <Pin size={11} className="text-slate-500" />
                        <span>Fixar na tela</span>
                      </label>
                    </div>

                    {/* Teste dedicado de Novo Cadastro */}
                    {isNewClient && (
                      <div className="pl-6 pt-2.5 border-t border-yellow-200/80 space-y-2">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                              Nome no teste de cadastro
                            </label>
                            <input
                              type="text"
                              value={testClientName}
                              onChange={(e) => setTestClientName(e.target.value)}
                              placeholder="Ex: João Silva (Teste)"
                              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-yellow-500 outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                              Valor simulado (R$)
                            </label>
                            <input
                              type="number"
                              min="1"
                              value={testClientValue}
                              onChange={(e) =>
                                setTestClientValue(e.target.value)
                              }
                              placeholder="1500"
                              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-yellow-500 outline-none tabular-nums"
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <button
                            id="btn-test-new-client-push"
                            type="button"
                            disabled={
                              isSendingNewClientTest || devices.length === 0
                            }
                            onClick={() =>
                              onSendTestNewClientPush({
                                clientName: testClientName,
                                valorSolicitado: testClientValue,
                              })
                            }
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-slate-900 bg-yellow-400 hover:bg-yellow-500 disabled:opacity-50 rounded-lg transition-colors shadow-xs"
                          >
                            <UserPlus size={13} />
                            {isSendingNewClientTest
                              ? "Enviando teste..."
                              : "Testar Notificação de Novo Cadastro"}
                          </button>

                          {devices.length === 0 && (
                            <span className="text-[11px] text-amber-800 font-medium">
                              Ative o Push neste dispositivo para enviar o teste.
                            </span>
                          )}
                        </div>

                        {lastNewClientTestResult && (
                          <p className="text-[11px] text-slate-600 tabular-nums">
                            Último teste de cadastro às{" "}
                            <strong>
                              {new Date(
                                lastNewClientTestResult.at,
                              ).toLocaleTimeString("pt-BR")}
                            </strong>
                            : {lastNewClientTestResult.sent} de{" "}
                            {lastNewClientTestResult.total} dispositivo(s)
                            notificado(s)
                            {lastNewClientTestResult.failed > 0
                              ? ` (${lastNewClientTestResult.failed} falha(s))`
                              : ""}
                            .
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {normalizedConfig.lastReminderPushAt && (
              <p className="text-[11px] text-slate-500 pt-1 tabular-nums">
                Último disparo de lembretes automáticos:{" "}
                {new Date(normalizedConfig.lastReminderPushAt).toLocaleString(
                  "pt-BR",
                )}
              </p>
            )}
          </div>

          {/* Coluna Direita: Dispositivos Inscritos */}
          <div className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
              <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                <Smartphone size={14} className="text-slate-600" />
                Dispositivos Registrados ({devices.length})
              </h4>
            </div>

            {devices.length === 0 ? (
              <div className="p-6 border border-dashed border-slate-200 rounded-xl text-center text-xs text-slate-500">
                Nenhum navegador registrado ainda. Clique em &ldquo;Ativar Push
                neste Dispositivo&rdquo; acima para começar a receber
                notificações em segundo plano.
              </div>
            ) : (
              <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                {devices.map((dev) => {
                  const isCurrent =
                    Boolean(currentEndpoint) &&
                    dev.endpoint === currentEndpoint;
                  return (
                    <div
                      key={dev.id}
                      className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs ${
                        isCurrent
                          ? "bg-emerald-50/70 border-emerald-200"
                          : "bg-slate-50 border-slate-200"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-800 truncate">
                            {dev.deviceLabel}
                          </span>
                          {isCurrent && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800">
                              Este dispositivo
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate tabular-nums">
                          Ativado em{" "}
                          {new Date(dev.createdAt).toLocaleDateString("pt-BR")}
                          {dev.lastSuccessAt
                            ? ` • Último envio: ${new Date(
                                dev.lastSuccessAt,
                              ).toLocaleTimeString("pt-BR", {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}`
                            : ""}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemoveDevice(dev)}
                        className="p-1.5 text-red-500 hover:bg-red-50 rounded-md transition-colors shrink-0"
                        title="Remover dispositivo"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
