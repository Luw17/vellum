import { useState } from "react";
import { D20Icon, MobileRuneIcon, SparklesShieldIcon } from "./VellumIcons.js";
import { VellumLogo } from "./VellumLogo.js";

interface LandingHomeProps {
  onLogin: (username: string, password: string) => Promise<void>;
  onRegister: (username: string, password: string, displayName?: string) => Promise<void>;
}

export function LandingHome({ onLogin, onRegister }: LandingHomeProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === "login") {
        await onLogin(username, password);
      } else {
        await onRegister(username, password, displayName || undefined);
      }
      setPassword("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao autenticar.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative flex min-h-dvh flex-col justify-between overflow-hidden bg-stone-950 text-stone-100">
      {/* Subtle warm radial glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-32 left-1/2 h-96 w-[38rem] -translate-x-1/2 rounded-full bg-amber-500/10 blur-3xl"
      />

      <header className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-5">
        <VellumLogo size="md" />
        <span className="rounded-full border border-stone-800 bg-stone-900/80 px-3 py-1 text-[11px] font-medium text-stone-400">
          Mobile-First • D&D 5e Extensível
        </span>
      </header>

      <main className="relative z-10 mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 items-center gap-10 px-5 py-6 lg:grid-cols-12 lg:py-12">
        {/* Hero copy */}
        <div className="flex flex-col gap-5 lg:col-span-7">
          <div className="inline-flex w-fit items-center gap-2 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-300">
            Mesa de RPG leve, modular e em tempo real
          </div>

          <h1 className="font-display text-3xl font-bold leading-tight tracking-tight text-stone-50 sm:text-5xl">
            Suas fichas, suas regras,{" "}
            <span className="bg-gradient-to-r from-amber-300 to-orange-400 bg-clip-text text-transparent">
              sem peso na mesa.
            </span>
          </h1>

          <p className="max-w-xl text-sm leading-relaxed text-stone-400 sm:text-base">
            O <strong className="text-stone-200">Vellum</strong> combina um motor de regras
            personalizável com salas leves em tempo real — pensado desde o primeiro dia para rodar
            liso tanto no computador quanto para quem joga 100% pelo celular.
          </p>

          <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-3">
            <div className="rounded-2xl border border-stone-800/90 bg-stone-900/60 p-3.5">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                <SparklesShieldIcon className="h-4 w-4 shrink-0 text-amber-400" />
                <span>Motor Data-Driven</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-stone-400">
                Pipeline de buffs, tags, multiclasse e fórmulas com breakdown transparente.
              </p>
            </div>
            <div className="rounded-2xl border border-stone-800/90 bg-stone-900/60 p-3.5">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                <D20Icon className="h-4 w-4 shrink-0 text-amber-400" />
                <span>Salas em Tempo Real</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-stone-400">
                Rolagens autoritativas, tracker de iniciativa, NPCs e Visão do Mestre.
              </p>
            </div>
            <div className="rounded-2xl border border-stone-800/90 bg-stone-900/60 p-3.5">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                <MobileRuneIcon className="h-4 w-4 shrink-0 text-amber-400" />
                <span>Feito para o Celular</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-stone-400">
                Rolagem em 1 toque, ajuste rápido 80/20 e tráfego leve por deltas.
              </p>
            </div>
          </div>
        </div>

        {/* Auth Card */}
        <div className="lg:col-span-5">
          <div className="mx-auto w-full max-w-md rounded-3xl border border-stone-800 bg-stone-900/80 p-6 shadow-2xl backdrop-blur">
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-stone-950 p-1">
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setError(null);
                }}
                className={`rounded-lg py-2 text-xs font-bold transition ${
                  mode === "login"
                    ? "bg-stone-800 text-stone-100"
                    : "text-stone-400 hover:text-stone-200"
                }`}
              >
                Entrar
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("register");
                  setError(null);
                }}
                className={`rounded-lg py-2 text-xs font-bold transition ${
                  mode === "register"
                    ? "bg-stone-800 text-stone-100"
                    : "text-stone-400 hover:text-stone-200"
                }`}
              >
                Criar Conta
              </button>
            </div>

            <div className="mt-4">
              <h2 className="text-lg font-bold text-stone-100">
                {mode === "login" ? "Acesse suas fichas" : "Comece sua jornada"}
              </h2>
              <p className="mt-0.5 text-xs text-stone-400">
                {mode === "login"
                  ? "Entre com seu usuário para sincronizar suas fichas no PC e no celular."
                  : "Crie sua conta em segundos e monte seus personagens personalizados."}
              </p>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-3">
              <div>
                <label
                  htmlFor="home-username"
                  className="mb-1 block text-xs font-medium text-stone-300"
                >
                  Usuário
                </label>
                <input
                  id="home-username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="ex.: luw"
                  autoComplete="username"
                  required
                  className="w-full rounded-xl border border-stone-800 bg-stone-950 px-3.5 py-2.5 text-sm text-stone-100 placeholder:text-stone-600 focus:border-amber-500/60 focus:outline-none"
                />
              </div>

              {mode === "register" && (
                <div>
                  <label
                    htmlFor="home-displayname"
                    className="mb-1 block text-xs font-medium text-stone-300"
                  >
                    Nome de exibição <span className="text-stone-500">(opcional)</span>
                  </label>
                  <input
                    id="home-displayname"
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Como o grupo te chama"
                    className="w-full rounded-xl border border-stone-800 bg-stone-950 px-3.5 py-2.5 text-sm text-stone-100 placeholder:text-stone-600 focus:border-amber-500/60 focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="home-password"
                  className="mb-1 block text-xs font-medium text-stone-300"
                >
                  Senha
                </label>
                <input
                  id="home-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo 4 caracteres"
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  required
                  className="w-full rounded-xl border border-stone-800 bg-stone-950 px-3.5 py-2.5 text-sm text-stone-100 placeholder:text-stone-600 focus:border-amber-500/60 focus:outline-none"
                />
              </div>

              {error && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="mt-1 rounded-xl bg-amber-500 py-3 text-sm font-bold text-stone-950 shadow-lg shadow-amber-500/15 transition hover:bg-amber-400 disabled:opacity-50"
              >
                {busy
                  ? "Aguarde..."
                  : mode === "login"
                    ? "Entrar no Vellum"
                    : "Criar Conta e Começar"}
              </button>
            </form>
          </div>
        </div>
      </main>

      <footer className="relative z-10 mx-auto w-full max-w-6xl px-5 py-4 text-center text-[11px] text-stone-600">
        Vellum Tabletop Engine • Motor TypeScript compartilhado
      </footer>
    </div>
  );
}
