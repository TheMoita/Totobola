"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await response.json();

      if (!response.ok) {
        setError(data.error ?? "Erro ao iniciar sessão.");
        return;
      }

      router.push("/");
      router.refresh();
    } catch {
      setError("Falha de ligação ao servidor.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center bg-[#F4F5F7] px-4 py-8 safe-top safe-bottom">
      <div className="overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-sm">
        <div className="bg-[#C8102E] px-6 py-6 text-center text-white">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/icons/icon-192.png"
            alt="Totobola"
            width={80}
            height={80}
            className="mx-auto mb-3 h-20 w-20 rounded-2xl object-cover shadow-md ring-2 ring-white/25"
          />
          <h1 className="text-xl font-bold tracking-tight">Totobola</h1>
          <p className="mt-1 text-xs text-white/85">
            Entra na tua conta para preencher o boletim
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          <div>
            <label
              htmlFor="email"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#6B7280]"
            >
              Email
            </label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nome@exemplo.pt"
              className="w-full rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 py-3 text-base text-[#111827] placeholder-[#9CA3AF] focus:border-[#C8102E] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="password"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#6B7280]"
            >
              Palavra-passe
            </label>
            <input
              id="password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 py-3 text-base text-[#111827] placeholder-[#9CA3AF] focus:border-[#C8102E] focus:bg-white focus:outline-none"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-sm font-medium text-[#991B1B]">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="h-12 w-full rounded-xl bg-[#C8102E] px-4 text-sm font-bold text-white shadow-sm transition hover:bg-[#A30D24] active:bg-[#A30D24] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? "A entrar..." : "Entrar"}
          </button>

          <p className="pt-1 text-center text-sm text-[#6B7280]">
            Ainda não tens conta?{" "}
            <Link
              href="/register"
              className="font-semibold text-[#C8102E] hover:text-[#A30D24]"
            >
              Criar conta com convite
            </Link>
          </p>
        </form>
      </div>
    </main>
  );
}
