"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

const AVATAR_COLORS = [
  { label: "Vermelho", hex: "#C8102E" },
  { label: "Azul", hex: "#1D4ED8" },
  { label: "Verde", hex: "#15803D" },
];

export default function RegisterPage() {
  const router = useRouter();
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [avatarColor, setAvatarColor] = useState(AVATAR_COLORS[0].hex);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName,
          email,
          password,
          inviteCode,
          avatarColor,
        }),
      });
      const data = await response.json();

      if (!response.ok) {
        setError(data.error ?? "Erro ao criar conta.");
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
          <h1 className="text-xl font-bold tracking-tight">
            Totobola • Registo
          </h1>
          <p className="mt-1 text-xs text-white/85">
            Apenas para os 3 jogadores do campeonato
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          <div>
            <label
              htmlFor="displayName"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#6B7280]"
            >
              Nome de Jogador
            </label>
            <input
              id="displayName"
              type="text"
              required
              minLength={2}
              maxLength={30}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Ex.: Afonso"
              className="w-full rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 py-3 text-base text-[#111827] placeholder-[#9CA3AF] focus:border-[#C8102E] focus:bg-white focus:outline-none"
            />
          </div>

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
              minLength={8}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Mínimo 8 caracteres"
              className="w-full rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 py-3 text-base text-[#111827] placeholder-[#9CA3AF] focus:border-[#C8102E] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="inviteCode"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#6B7280]"
            >
              Código de Convite
            </label>
            <input
              id="inviteCode"
              type="text"
              required
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value)}
              placeholder="Código partilhado do grupo"
              className="w-full rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 py-3 text-base text-[#111827] placeholder-[#9CA3AF] focus:border-[#C8102E] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#6B7280]">
              Cor do Avatar
            </span>
            <div className="flex gap-2">
              {AVATAR_COLORS.map((color) => (
                <button
                  key={color.hex}
                  type="button"
                  onClick={() => setAvatarColor(color.hex)}
                  className={`flex-1 rounded-xl border px-2.5 py-2.5 text-xs font-semibold transition ${
                    avatarColor === color.hex
                      ? "border-[#C8102E] bg-[#FEF2F2] text-[#C8102E]"
                      : "border-[#E5E7EB] bg-[#F9FAFB] text-[#4B5563]"
                  }`}
                >
                  <span
                    className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full align-middle"
                    style={{ backgroundColor: color.hex }}
                  />
                  {color.label}
                </button>
              ))}
            </div>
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
            {loading ? "A criar conta..." : "Criar Conta"}
          </button>

          <p className="pt-1 text-center text-sm text-[#6B7280]">
            Já tens conta?{" "}
            <Link
              href="/login"
              className="font-semibold text-[#C8102E] hover:text-[#A30D24]"
            >
              Iniciar sessão
            </Link>
          </p>
        </form>
      </div>
    </main>
  );
}
