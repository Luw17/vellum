import { useState } from "react";
import type { RoomSession } from "../hooks/useRoomSocket.js";
import type { ParticipantRole, RoomParticipant } from "../types.js";

interface RoomBarModalProps {
  session: RoomSession | null;
  status: "disconnected" | "connecting" | "connected";
  error: string | null;
  participants: RoomParticipant[];
  defaultUserName?: string;
  accountSlot?: React.ReactNode;
  onCreateRoom: (roomName: string, userName: string) => Promise<void>;
  onJoinRoom: (code: string, userName: string, role: ParticipantRole) => Promise<void>;
  onLeaveRoom: () => void;
}

export function RoomBarModal({
  session,
  status,
  error,
  participants,
  defaultUserName,
  accountSlot,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
}: RoomBarModalProps) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"join" | "create">("create");
  const [roomName, setRoomName] = useState("Mesa de Sábado");
  const [roomCode, setRoomCode] = useState("");
  const [userName, setUserName] = useState(defaultUserName ?? "");
  const [role, setRole] = useState<ParticipantRole>("player");
  const [localError, setLocalError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const onlineCount = participants.filter((p) => p.online).length;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setLocalError(null);
    try {
      await onCreateRoom(roomName, userName || defaultUserName || "Mestre");
      setOpen(false);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Erro ao criar sala");
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomCode.trim()) return;
    setBusy(true);
    setLocalError(null);
    try {
      await onJoinRoom(roomCode, userName || defaultUserName || "Jogador", role);
      setOpen(false);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Erro ao entrar na sala");
    } finally {
      setBusy(false);
    }
  };

  const handleCopyCode = async () => {
    if (!session) return;
    try {
      await navigator.clipboard.writeText(session.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard may be blocked in non-HTTPS contexts
    }
  };

  return (
    <div className="border-b border-stone-800/80 bg-stone-900/50">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-1.5 sm:px-4">
        {session ? (
          <div className="flex min-w-0 items-center gap-2 text-xs">
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${
                status === "connected" ? "bg-emerald-400" : "bg-amber-400 animate-pulse"
              }`}
            />
            <span className="truncate font-semibold text-stone-200">{session.roomName}</span>
            <button
              type="button"
              onClick={handleCopyCode}
              className="rounded bg-stone-800 px-1.5 py-0.5 font-mono text-[11px] font-bold text-amber-300 hover:bg-stone-700"
              title="Copiar código da sala"
            >
              {copied ? "Copiado!" : session.code}
            </button>
            <span className="hidden text-stone-400 sm:inline">
              • {onlineCount} online • {session.role === "gm" ? "Mestre" : "Jogador"}
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-xs text-stone-400">
            <span className="h-2 w-2 rounded-full bg-stone-600" />
            <span>Modo Solo (local)</span>
          </div>
        )}

        <div className="flex shrink-0 items-center gap-1.5">
          {accountSlot}
          {session ? (
            <button
              type="button"
              onClick={onLeaveRoom}
              className="rounded-lg border border-stone-800 bg-stone-900 px-2 py-1 text-[11px] text-stone-300 hover:border-rose-500/40 hover:text-rose-300"
            >
              Sair da Sala
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setOpen((prev) => !prev)}
              className="rounded-lg bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-300 ring-1 ring-amber-500/40 hover:bg-amber-500/25"
            >
              {open ? "Fechar" : "Conectar Sala"}
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="mx-auto max-w-7xl px-3 pb-1.5 text-xs text-rose-400 sm:px-4">{error}</div>
      )}

      {open && !session && (
        <div className="mx-auto max-w-7xl px-3 pb-3 sm:px-4">
          <div className="max-w-md rounded-2xl border border-stone-800 bg-stone-950 p-3">
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-stone-900 p-1">
              <button
                type="button"
                onClick={() => setMode("create")}
                className={`rounded-lg py-1.5 text-xs font-bold ${
                  mode === "create" ? "bg-stone-800 text-stone-100" : "text-stone-400"
                }`}
              >
                Criar Sala (Mestre)
              </button>
              <button
                type="button"
                onClick={() => setMode("join")}
                className={`rounded-lg py-1.5 text-xs font-bold ${
                  mode === "join" ? "bg-stone-800 text-stone-100" : "text-stone-400"
                }`}
              >
                Entrar com Código
              </button>
            </div>

            {mode === "create" ? (
              <form onSubmit={handleCreate} className="mt-3 flex flex-col gap-2">
                <input
                  type="text"
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  placeholder="Nome da mesa"
                  className="rounded-xl border border-stone-800 bg-stone-900 px-3 py-2 text-xs text-stone-100"
                />
                <input
                  type="text"
                  value={userName}
                  onChange={(e) => setUserName(e.target.value)}
                  placeholder="Seu nome (ex.: Mestre)"
                  className="rounded-xl border border-stone-800 bg-stone-900 px-3 py-2 text-xs text-stone-100"
                />
                {localError && <p className="text-xs text-rose-400">{localError}</p>}
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-xl bg-amber-500 py-2 text-xs font-bold text-stone-950 hover:bg-amber-400 disabled:opacity-50"
                >
                  {busy ? "Criando..." : "Criar Sala e Conectar"}
                </button>
              </form>
            ) : (
              <form onSubmit={handleJoin} className="mt-3 flex flex-col gap-2">
                <input
                  type="text"
                  value={roomCode}
                  onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                  placeholder="Código da sala (ex.: K7M9P2)"
                  maxLength={8}
                  className="rounded-xl border border-stone-800 bg-stone-900 px-3 py-2 font-mono text-xs uppercase text-stone-100"
                />
                <input
                  type="text"
                  value={userName}
                  onChange={(e) => setUserName(e.target.value)}
                  placeholder="Seu nome"
                  className="rounded-xl border border-stone-800 bg-stone-900 px-3 py-2 text-xs text-stone-100"
                />
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setRole("player")}
                    className={`rounded-xl border py-1.5 text-xs font-semibold ${
                      role === "player"
                        ? "border-amber-500/50 bg-amber-500/15 text-amber-300"
                        : "border-stone-800 bg-stone-900 text-stone-400"
                    }`}
                  >
                    Jogador
                  </button>
                  <button
                    type="button"
                    onClick={() => setRole("gm")}
                    className={`rounded-xl border py-1.5 text-xs font-semibold ${
                      role === "gm"
                        ? "border-amber-500/50 bg-amber-500/15 text-amber-300"
                        : "border-stone-800 bg-stone-900 text-stone-400"
                    }`}
                  >
                    Mestre
                  </button>
                </div>
                {localError && <p className="text-xs text-rose-400">{localError}</p>}
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-xl bg-amber-500 py-2 text-xs font-bold text-stone-950 hover:bg-amber-400 disabled:opacity-50"
                >
                  {busy ? "Conectando..." : "Entrar na Sala"}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
