"use client";

import { RefreshCw, Sparkles, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  isNewerVersionAvailable,
  shouldRunVersionCheck,
} from "@/lib/domain/app-version";

const LOCAL_APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION || "dev";

export function AppUpdateBanner() {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [updating, setUpdating] = useState(false);
  const lastCheckedAtRef = useRef<number | null>(null);

  const checkForUpdates = useCallback(async (force = false) => {
    const nowMs = Date.now();
    if (!force && !shouldRunVersionCheck(lastCheckedAtRef.current, nowMs)) {
      return;
    }
    lastCheckedAtRef.current = nowMs;

    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      try {
        const registration = await navigator.serviceWorker.getRegistration();
        if (registration) {
          if (registration.waiting) {
            setUpdateAvailable(true);
          }

          registration.addEventListener(
            "updatefound",
            () => {
              const installing = registration.installing;
              if (!installing) return;
              installing.addEventListener("statechange", () => {
                if (
                  installing.state === "installed" &&
                  navigator.serviceWorker.controller
                ) {
                  setUpdateAvailable(true);
                }
              });
            },
            { once: true }
          );

          await registration.update().catch(() => undefined);
          if (registration.waiting) {
            setUpdateAvailable(true);
          }
        }
      } catch {
        // Ignore service worker check errors in unsupported environments
      }
    }

    try {
      const response = await fetch("/api/version", { cache: "no-store" });
      if (!response.ok) return;
      const data = (await response.json()) as { version?: string };
      if (isNewerVersionAvailable(LOCAL_APP_VERSION, data.version)) {
        setUpdateAvailable(true);
      }
    } catch {
      // Ignore transient offline / network failures during version polling
    }
  }, []);

  useEffect(() => {
    void checkForUpdates(true);

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void checkForUpdates(false);
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [checkForUpdates]);

  async function handleUpdateNow() {
    setUpdating(true);

    try {
      if ("serviceWorker" in navigator) {
        const registration = await navigator.serviceWorker.getRegistration();
        if (registration?.waiting) {
          await new Promise<void>((resolve) => {
            let settled = false;
            const finish = () => {
              if (settled) return;
              settled = true;
              resolve();
            };
            navigator.serviceWorker.addEventListener("controllerchange", finish, {
              once: true,
            });
            registration.waiting?.postMessage({ type: "SKIP_WAITING" });
            setTimeout(finish, 600);
          });
        }
      }

      if ("caches" in window) {
        const cacheKeys = await caches.keys();
        await Promise.all(cacheKeys.map((key) => caches.delete(key)));
      }
    } finally {
      window.location.reload();
    }
  }

  if (!updateAvailable || dismissed) {
    return null;
  }

  return (
    <div
      role="status"
      className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2.5 shadow-xs"
    >
      <div className="flex min-w-0 items-center gap-2">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#C8102E] text-white">
          <Sparkles className="h-3.5 w-3.5" />
        </span>
        <p className="truncate text-xs font-bold text-[#991B1B]">
          Nova versão disponível
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={handleUpdateNow}
          disabled={updating}
          className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#C8102E] px-2.5 text-xs font-extrabold text-white transition hover:bg-[#A30D24] disabled:opacity-60"
        >
          <RefreshCw
            className={`h-3 w-3 ${updating ? "animate-spin" : ""}`}
          />
          <span>{updating ? "A atualizar..." : "Atualizar"}</span>
        </button>

        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Fechar aviso de atualização"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-[#991B1B]/70 transition hover:bg-[#FEE2E2] hover:text-[#991B1B]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
