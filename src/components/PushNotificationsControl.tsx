"use client";

import { Bell, BellOff, BellRing, Send, Smartphone, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";

interface PushStatusResponse {
  configured: boolean;
  publicKey: string | null;
  subscriptionCount: number;
  endpoints: string[];
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function detectDeviceContext() {
  if (typeof window === "undefined") {
    return {
      isIos: false,
      isStandalone: false,
      pushSupported: false,
      permission: "default" as NotificationPermission,
    };
  }

  const ua = window.navigator.userAgent || "";
  const isIos =
    /iphone|ipad|ipod/i.test(ua) ||
    (window.navigator.platform === "MacIntel" &&
      window.navigator.maxTouchPoints > 1);

  const navStandalone = (window.navigator as Navigator & { standalone?: boolean })
    .standalone;
  const isStandalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    navStandalone === true;

  const pushSupported =
    "Notification" in window &&
    "serviceWorker" in navigator &&
    "PushManager" in window;

  const permission =
    "Notification" in window ? Notification.permission : "default";

  return { isIos, isStandalone, pushSupported, permission };
}

export function PushNotificationsControl() {
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<PushStatusResponse | null>(null);
  const [hasBrowserSub, setHasBrowserSub] = useState(false);
  const [currentEndpoint, setCurrentEndpoint] = useState<string | null>(null);
  const [device, setDevice] = useState(() => detectDeviceContext());
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "error";
    text: string;
  } | null>(null);

  const refreshStatus = useCallback(async () => {
    const dev = detectDeviceContext();
    setDevice(dev);

    try {
      const res = await fetch("/api/push/status", { cache: "no-store" });
      if (res.ok) {
        const json: PushStatusResponse = await res.json();
        setStatus(json);
      }
    } catch {
      // Ignore transient network errors when checking push status
    }

    if (dev.pushSupported) {
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        const sub = await reg?.pushManager.getSubscription();
        setHasBrowserSub(Boolean(sub));
        setCurrentEndpoint(sub?.endpoint ?? null);
      } catch {
        setHasBrowserSub(false);
        setCurrentEndpoint(null);
      }
    }
  }, []);

  useEffect(() => {
    setMounted(true);
    refreshStatus();
  }, [refreshStatus]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open]);

  async function handleEnable() {
    setBusy(true);
    setFeedback(null);
    try {
      const dev = detectDeviceContext();
      setDevice(dev);

      if (!dev.pushSupported) {
        throw new Error("Este browser não suporta notificações Web Push.");
      }

      const publicKey =
        process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() ||
        status?.publicKey ||
        null;

      if (!publicKey) {
        throw new Error(
          "Notificações ainda não configuradas no servidor (chaves VAPID)."
        );
      }

      const permission = await Notification.requestPermission();
      setDevice((prev) => ({ ...prev, permission }));
      if (permission !== "granted") {
        throw new Error(
          "Permissão recusada. Podes ativar nas definições do telemóvel."
        );
      }

      const registration = await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        });
      }

      const json = subscription.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
        throw new Error("Subscrição push incompleta gerada pelo browser.");
      }

      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint: json.endpoint,
          keys: {
            p256dh: json.keys.p256dh,
            auth: json.keys.auth,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "Erro ao guardar subscrição.");
      }

      setFeedback({
        type: "ok",
        text: "Notificações ativadas! Receberás um aviso 2h antes do fecho se ainda não submeteres o boletim.",
      });
      await refreshStatus();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Não foi possível ativar as notificações.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleTest() {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/push/test", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "Erro ao enviar notificação de teste.");
      }
      setFeedback({
        type: "ok",
        text: `Notificação de teste enviada para ${data.sentCount} dispositivo(s)!`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Erro ao enviar teste.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleDisable() {
    setBusy(true);
    setFeedback(null);
    try {
      let endpointToDelete = currentEndpoint;
      if (device.pushSupported) {
        const reg = await navigator.serviceWorker.getRegistration();
        const sub = await reg?.pushManager.getSubscription();
        if (sub) {
          endpointToDelete = sub.endpoint;
          await sub.unsubscribe().catch(() => undefined);
        }
      }

      if (endpointToDelete) {
        await fetch("/api/push/unsubscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: endpointToDelete }),
        });
      }

      setFeedback({
        type: "ok",
        text: "Notificações desativadas neste dispositivo.",
      });
      await refreshStatus();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Erro ao desativar.",
      });
    } finally {
      setBusy(false);
    }
  }

  const isActive =
    hasBrowserSub &&
    Boolean(currentEndpoint) &&
    (status?.endpoints.includes(currentEndpoint ?? "") ?? true);
  const needsIosInstall = device.isIos && !device.isStandalone;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          refreshStatus();
        }}
        aria-label="Notificações"
        className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/15 text-white transition hover:bg-white/25"
      >
        {isActive ? (
          <BellRing className="h-4 w-4" />
        ) : (
          <Bell className="h-4 w-4" />
        )}
        {isActive && (
          <span className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-[#4ADE80]" />
        )}
      </button>

      {mounted &&
        open &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Alertas de Fecho"
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm max-h-[85dvh] overflow-y-auto rounded-2xl border border-[#E5E7EB] bg-white text-[#111827] shadow-xl"
            >
              <div className="flex items-center justify-between bg-[#C8102E] px-4 py-3 text-white">
              <div className="flex items-center gap-2">
                <Bell className="h-4 w-4" />
                <h2 className="text-sm font-extrabold">
                  Alertas de Fecho (2h antes)
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Fechar notificações"
                className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/15 text-white hover:bg-white/25"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 p-4">
              <p className="text-xs leading-relaxed text-[#4B5563]">
                Recebe um aviso no telemóvel <strong>2 horas antes</strong> do
                fecho da jornada — apenas se ainda não tiveres submetido o
                boletim.
              </p>

              {status && !status.configured && (
                <div className="rounded-xl border border-[#FDE68A] bg-[#FEF3C7] px-3 py-2.5 text-xs font-medium text-[#92400E]">
                  As chaves VAPID ainda não estão configuradas nas variáveis de
                  ambiente do servidor.
                </div>
              )}

              {needsIosInstall ? (
                <div className="flex items-start gap-2.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#991B1B]">
                  <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-[#C8102E]" />
                  <p className="font-medium leading-relaxed">
                    Para ativar notificações no iPhone, toca em{" "}
                    <strong>Partilhar → Adicionar ao Ecrã Principal</strong> e
                    abre a app pelo ícone.
                  </p>
                </div>
              ) : device.permission === "denied" ? (
                <div className="flex items-start gap-2.5 rounded-xl border border-[#FDE68A] bg-[#FEF3C7] p-3 text-xs text-[#92400E]">
                  <BellOff className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" />
                  <p className="font-medium leading-relaxed">
                    As notificações foram bloqueadas neste navegador. Abre as
                    Definições do telemóvel / site e permite notificações para o
                    Totobola.
                  </p>
                </div>
              ) : !device.pushSupported ? (
                <div className="rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-3 text-xs text-[#6B7280]">
                  Este navegador não suporta notificações Web Push.
                </div>
              ) : isActive ? (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between rounded-xl border border-[#BBF7D0] bg-[#DCFCE7] px-3 py-2.5">
                    <span className="text-xs font-extrabold text-[#15803D]">
                      Notificações ativas neste dispositivo
                    </span>
                    <span className="tabular-nums text-[11px] font-bold text-[#15803D]">
                      {status?.subscriptionCount ?? 1} disp.
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleTest}
                      className="flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[#C8102E] px-3 text-xs font-bold text-white transition hover:bg-[#A30D24] disabled:opacity-60"
                    >
                      <Send className="h-3.5 w-3.5" />
                      {busy ? "A enviar..." : "Enviar Teste"}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleDisable}
                      className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3 text-xs font-bold text-[#4B5563] transition hover:bg-[#F3F4F6] disabled:opacity-60"
                    >
                      <BellOff className="h-3.5 w-3.5" />
                      Desativar
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={busy || status?.configured === false}
                  onClick={handleEnable}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#C8102E] px-4 text-xs font-extrabold text-white shadow-xs transition hover:bg-[#A30D24] disabled:opacity-60"
                >
                  <BellRing className="h-4 w-4" />
                  {busy ? "A ativar..." : "Ativar Notificações"}
                </button>
              )}

              {feedback && (
                <div
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                    feedback.type === "ok"
                      ? "border-[#BBF7D0] bg-[#DCFCE7] text-[#15803D]"
                      : "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]"
                  }`}
                >
                  {feedback.text}
                </div>
              )}
            </div>
          </div>
        </div>,
          document.body
        )}
    </>
  );
}
