import type { BaseCharacter, ClassDefinition } from "@vellum/core";
import { useState } from "react";
import type { AccountApiKey, AuthUser } from "../hooks/useAuth.js";

interface AccountBarProps {
  user: AuthUser | null;
  saving: boolean;
  characters: BaseCharacter[];
  apiKeys: AccountApiKey[];
  activeCharacterId: string | null;
  classCatalog: Record<string, ClassDefinition>;
  onLogin: (username: string, password: string) => Promise<void>;
  onRegister: (username: string, password: string, displayName?: string) => Promise<void>;
  onLogout: () => Promise<void>;
  onSelectCharacter: (id: string) => void;
  onCreateCharacter: (options: {
    name: string;
    template: "blank" | "demo";
    classId?: string;
  }) => Promise<BaseCharacter>;
  onDeleteCharacter: (id: string) => Promise<void>;
  onCreateApiKey: (label?: string) => Promise<{ apiKey: AccountApiKey; key: string }>;
  onRevokeApiKey: (id: string) => Promise<void>;
}

export function AccountBar({
  user,
  saving,
  characters,
  apiKeys,
  activeCharacterId,
  classCatalog,
  onLogin,
  onRegister,
  onLogout,
  onSelectCharacter,
  onCreateCharacter,
  onDeleteCharacter,
  onCreateApiKey,
  onRevokeApiKey,
}: AccountBarProps) {
  const [open, setOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // New character form state
  const [newCharName, setNewCharName] = useState("");
  const [newCharClass, setNewCharClass] = useState("fighter");
  const [newCharTemplate, setNewCharTemplate] = useState<"blank" | "demo">("blank");
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (authMode === "login") {
        await onLogin(username, password);
      } else {
        await onRegister(username, password, displayName || undefined);
      }
      setPassword("");
      setOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro de autenticação.");
    } finally {
      setBusy(false);
    }
  };

  const handleCreateChar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCharName.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await onCreateCharacter({
        name: newCharName.trim(),
        template: newCharTemplate,
        classId: newCharClass,
      });
      setNewCharName("");
      setOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao criar ficha.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative">
      <div className="flex items-center gap-1.5">
        {user ? (
          <button
            type="button"
            onClick={() => setOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-700 bg-stone-900 px-2.5 py-1 text-[11px] font-semibold text-stone-200 hover:border-amber-500/50"
          >
            <span className="text-amber-300">@{user.username}</span>
            <span className="hidden text-stone-500 sm:inline">
              • {characters.length} ficha{characters.length === 1 ? "" : "s"}
            </span>
            {saving && <span className="text-[10px] text-emerald-400">salvando…</span>}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setOpen((prev) => !prev)}
            className="rounded-lg border border-stone-700 bg-stone-900 px-2.5 py-1 text-[11px] font-semibold text-stone-200 hover:border-amber-500/50 hover:text-amber-200"
          >
            {open ? "Fechar" : "Entrar / Conta"}
          </button>
        )}
      </div>

      {open && (
        <div className="fixed inset-x-3 top-12 z-40 mx-auto max-w-sm rounded-2xl border border-stone-700 bg-stone-950 p-3.5 shadow-2xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-9 sm:w-80">
          {!user ? (
            <div>
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-stone-900 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode("login");
                    setError(null);
                  }}
                  className={`rounded-lg py-1.5 text-xs font-bold ${
                    authMode === "login" ? "bg-stone-800 text-stone-100" : "text-stone-400"
                  }`}
                >
                  Entrar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode("register");
                    setError(null);
                  }}
                  className={`rounded-lg py-1.5 text-xs font-bold ${
                    authMode === "register" ? "bg-stone-800 text-stone-100" : "text-stone-400"
                  }`}
                >
                  Criar Conta
                </button>
              </div>

              <form onSubmit={handleAuthSubmit} className="mt-3 flex flex-col gap-2">
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Usuário (ex.: luw)"
                  autoComplete="username"
                  required
                  className="rounded-xl border border-stone-800 bg-stone-900 px-3 py-2 text-xs text-stone-100"
                />
                {authMode === "register" && (
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Nome na mesa (opcional)"
                    className="rounded-xl border border-stone-800 bg-stone-900 px-3 py-2 text-xs text-stone-100"
                  />
                )}
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Senha (mín. 4 caracteres)"
                  autoComplete={authMode === "login" ? "current-password" : "new-password"}
                  required
                  className="rounded-xl border border-stone-800 bg-stone-900 px-3 py-2 text-xs text-stone-100"
                />
                {error && <p className="text-xs text-rose-400">{error}</p>}
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-xl bg-amber-500 py-2 text-xs font-bold text-stone-950 hover:bg-amber-400 disabled:opacity-50"
                >
                  {busy ? "Aguarde..." : authMode === "login" ? "Entrar" : "Criar Conta"}
                </button>
              </form>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between border-b border-stone-800 pb-2">
                <div>
                  <div className="text-xs font-bold text-stone-100">{user.displayName}</div>
                  <div className="text-[11px] text-stone-400">@{user.username}</div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void onLogout();
                    setOpen(false);
                  }}
                  className="rounded-lg border border-stone-800 px-2 py-1 text-[11px] text-stone-400 hover:border-rose-500/40 hover:text-rose-300"
                >
                  Sair
                </button>
              </div>

              {/* Character list */}
              <div>
                <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-stone-400">
                  Minhas Fichas
                </div>
                {characters.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-stone-800 p-2.5 text-center text-xs text-stone-500">
                    Nenhuma ficha criada ainda.
                  </p>
                ) : (
                  <div className="flex max-h-40 flex-col gap-1 overflow-y-auto">
                    {characters.map((char) => {
                      const active = char.id === activeCharacterId;
                      return (
                        <div
                          key={char.id}
                          className={`flex items-center justify-between rounded-xl px-2.5 py-1.5 text-xs ${
                            active
                              ? "border border-amber-500/40 bg-amber-500/10 text-amber-200"
                              : "bg-stone-900 text-stone-300 hover:bg-stone-800"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onSelectCharacter(char.id);
                              setOpen(false);
                            }}
                            className="flex-1 truncate text-left font-semibold"
                          >
                            {char.name}
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDeleteCharacter(char.id)}
                            title="Excluir ficha"
                            className="ml-2 text-stone-500 hover:text-rose-400"
                          >
                            ×
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Create new character */}
              <form
                onSubmit={handleCreateChar}
                className="flex flex-col gap-2 border-t border-stone-800 pt-2.5"
              >
                <div className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                  Nova Ficha
                </div>
                <input
                  type="text"
                  value={newCharName}
                  onChange={(e) => setNewCharName(e.target.value)}
                  placeholder="Nome do personagem"
                  required
                  className="rounded-xl border border-stone-800 bg-stone-900 px-2.5 py-1.5 text-xs text-stone-100"
                />
                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    value={newCharTemplate}
                    onChange={(e) => setNewCharTemplate(e.target.value as "blank" | "demo")}
                    className="rounded-xl border border-stone-800 bg-stone-900 px-2 py-1.5 text-xs text-stone-200"
                  >
                    <option value="blank">Em branco (Nv 1)</option>
                    <option value="demo">Modelo Kael (Nv 5)</option>
                  </select>
                  <select
                    value={newCharClass}
                    onChange={(e) => setNewCharClass(e.target.value)}
                    disabled={newCharTemplate === "demo"}
                    className="rounded-xl border border-stone-800 bg-stone-900 px-2 py-1.5 text-xs text-stone-200 disabled:opacity-50"
                  >
                    {Object.values(classCatalog).map((cls) => (
                      <option key={cls.id} value={cls.id}>
                        {cls.name}
                      </option>
                    ))}
                  </select>
                </div>
                {error && <p className="text-xs text-rose-400">{error}</p>}
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-xl bg-amber-500 py-1.5 text-xs font-bold text-stone-950 hover:bg-amber-400 disabled:opacity-50"
                >
                  {busy ? "Criando..." : "+ Criar Ficha"}
                </button>
              </form>

              {/* Personal MCP API Keys */}
              <div className="flex flex-col gap-2 border-t border-stone-800 pt-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                    Chaves MCP (Agente IA)
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      const created = await onCreateApiKey("Antigravity MCP");
                      setRevealedKey(created.key);
                      setCopiedKey(false);
                    }}
                    className="text-[11px] font-semibold text-amber-400 hover:text-amber-300"
                  >
                    + Gerar Chave
                  </button>
                </div>

                {revealedKey && (
                  <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-2 text-[11px]">
                    <p className="font-semibold text-amber-200">
                      Copie agora (não será exibida novamente):
                    </p>
                    <div className="mt-1 flex items-center gap-1.5">
                      <code className="flex-1 truncate rounded bg-stone-950 px-1.5 py-1 font-mono text-[10px] text-amber-300">
                        {revealedKey}
                      </code>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(revealedKey);
                            setCopiedKey(true);
                          } catch {
                            // ignore
                          }
                        }}
                        className="rounded bg-amber-500 px-2 py-1 text-[10px] font-bold text-stone-950"
                      >
                        {copiedKey ? "OK!" : "Copiar"}
                      </button>
                    </div>
                    <p className="mt-1 font-mono text-[10px] text-stone-400">
                      Endpoint: {window.location.origin}/mcp
                    </p>
                  </div>
                )}

                {apiKeys.length > 0 && (
                  <div className="flex flex-col gap-1">
                    {apiKeys.map((k) => (
                      <div
                        key={k.id}
                        className="flex items-center justify-between rounded-lg bg-stone-900 px-2 py-1 text-[11px]"
                      >
                        <span className="truncate font-mono text-stone-300">
                          {k.label} ({k.prefix})
                        </span>
                        <button
                          type="button"
                          onClick={() => void onRevokeApiKey(k.id)}
                          title="Revogar chave"
                          className="ml-2 text-stone-500 hover:text-rose-400"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
