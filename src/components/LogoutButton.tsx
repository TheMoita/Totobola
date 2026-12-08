"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function LogoutButton() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function handleLogout() {
    setLoading(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/login");
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleLogout}
      disabled={loading}
      className="rounded-xl border border-gray-700 bg-gray-800/80 px-3.5 py-2 text-xs font-medium text-gray-200 transition hover:border-gray-600 hover:bg-gray-800 disabled:opacity-50"
    >
      {loading ? "A sair..." : "Terminar Sessão"}
    </button>
  );
}
