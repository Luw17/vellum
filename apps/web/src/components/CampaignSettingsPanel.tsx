import {
  type Campaign,
  type CampaignMember,
  type CampaignPermissions,
  DND5E_BASE_RULESET,
} from "@vellum/core";
import { useState } from "react";
import type { PatchCampaignPayload } from "../hooks/useCampaigns.js";
import { formatDamageTypePt } from "../i18n.js";
import { Tooltip } from "./Tooltip.js";
import { CrownIcon, InfoIcon, ShieldIcon } from "./VellumIcons.js";

interface CampaignSettingsPanelProps {
  campaign: Campaign;
  currentUserId: string;
  canEditRules: boolean;
  canManageMembers: boolean;
  onPatchCampaign: (campaignId: string, patch: PatchCampaignPayload) => Promise<Campaign>;
}

const PERMISSION_META: Array<{
  key: keyof CampaignPermissions;
  label: string;
  tip: string;
}> = [
  {
    key: "manageRules",
    label: "Regras",
    tip: "Editar limite de sintonização, XP, perícias extras e tipos de dano da campanha",
  },
  {
    key: "manageCombat",
    label: "Combate/NPCs",
    tip: "Iniciar/avançar combate, gerar NPCs e aplicar dano assistido na sessão",
  },
  {
    key: "manageBuffs",
    label: "Buffs",
    tip: "Aplicar ou remover efeitos/condições em fichas de outros jogadores",
  },
  {
    key: "hiddenRolls",
    label: "Rol. Ocultas",
    tip: "Fazer rolagens secretas atrás do escudo do Mestre",
  },
];

function resolveMemberPermissions(member: CampaignMember): CampaignPermissions {
  const isGm = member.role === "gm";
  return {
    manageRules: member.permissions?.manageRules ?? isGm,
    manageCombat: member.permissions?.manageCombat ?? isGm,
    manageBuffs: member.permissions?.manageBuffs ?? isGm,
    hiddenRolls: member.permissions?.hiddenRolls ?? isGm,
  };
}

export function CampaignSettingsPanel({
  campaign,
  currentUserId,
  canEditRules,
  canManageMembers,
  onPatchCampaign,
}: CampaignSettingsPanelProps) {
  const [copied, setCopied] = useState(false);
  const [skillName, setSkillName] = useState("");
  const [skillAttr, setSkillAttr] = useState("int");
  const [damageTypeName, setDamageTypeName] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);
  const [transferTargetId, setTransferTargetId] = useState<string | null>(null);
  const [keepManageRules, setKeepManageRules] = useState(true);
  const isCurrentOwner = currentUserId === campaign.ownerUserId;

  const showFeedback = (msg: string) => {
    setError(null);
    setFeedback(msg);
    setTimeout(() => setFeedback((curr) => (curr === msg ? null : curr)), 3500);
  };

  const runPatch = async (patch: PatchCampaignPayload, successMsg?: string) => {
    setError(null);
    try {
      await onPatchCampaign(campaign.id, patch);
      if (successMsg) showFeedback(successMsg);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao atualizar campanha.");
    }
  };

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(campaign.joinCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore
    }
  };

  const handleAddSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = skillName.trim();
    if (!trimmed) return;
    const id = trimmed
      .toLowerCase()
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .replace(/[^a-z0-9]+/g, "_");
    await runPatch(
      { addSkill: { id, name: trimmed, defaultAttribute: skillAttr } },
      `Perícia "${trimmed}" adicionada a todas as fichas da campanha.`,
    );
    setSkillName("");
  };

  const handleAddDamageType = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = damageTypeName.trim().toLowerCase();
    if (!trimmed) return;
    await runPatch({ addDamageType: trimmed }, `Tipo de dano "${trimmed}" adicionado à campanha.`);
    setDamageTypeName("");
  };

  const handleToggleMemberRole = async (member: CampaignMember) => {
    const nextRole = member.role === "gm" ? "player" : "gm";
    setBusyMemberId(member.userId);
    try {
      await runPatch(
        { updateMember: { userId: member.userId, role: nextRole } },
        nextRole === "gm"
          ? `${member.displayName} foi promovido(a) a Mestre.`
          : `${member.displayName} agora é Jogador.`,
      );
    } finally {
      setBusyMemberId(null);
    }
  };

  const handleTogglePermission = async (member: CampaignMember, key: keyof CampaignPermissions) => {
    const current = resolveMemberPermissions(member);
    setBusyMemberId(member.userId);
    try {
      await runPatch({
        updateMember: {
          userId: member.userId,
          permissions: { [key]: !current[key] },
        },
      });
    } finally {
      setBusyMemberId(null);
    }
  };

  const handleRemoveMember = async (member: CampaignMember) => {
    setBusyMemberId(member.userId);
    try {
      await runPatch(
        { removeMemberUserId: member.userId },
        `${member.displayName} foi removido(a) da campanha.`,
      );
    } finally {
      setBusyMemberId(null);
    }
  };

  return (
    <section className="flex flex-col gap-5">
      {feedback && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-200">
          {feedback}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-200">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left (5 cols): Campaign Overview, Invite Code & Table Rules */}
        <div className="flex flex-col gap-4 lg:col-span-5">
          <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-4">
            <h2 className="font-display text-lg font-bold text-stone-100">{campaign.name}</h2>
            {campaign.description && (
              <p className="mt-1 text-xs text-stone-400">{campaign.description}</p>
            )}

            <div className="mt-3 flex items-center justify-between rounded-xl border border-stone-800 bg-stone-950 px-3 py-2">
              <div>
                <div className="text-[10px] uppercase tracking-wider text-stone-500">
                  Código de Convite da Campanha
                </div>
                <div className="font-mono text-base font-black tracking-widest text-amber-300">
                  {campaign.joinCode}
                </div>
              </div>
              <button
                type="button"
                onClick={handleCopyInvite}
                className="rounded-lg bg-stone-800 px-3 py-1.5 text-xs font-bold text-stone-200 hover:bg-stone-700"
              >
                {copied ? "Copiado!" : "Copiar"}
              </button>
            </div>
          </div>

          {/* Table Rules */}
          <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-stone-300">
                  Regras da Campanha
                </h3>
                <Tooltip content="Alterações feitas aqui refletem automaticamente em todas as fichas desta campanha.">
                  <span className="cursor-help text-stone-500">
                    <InfoIcon />
                  </span>
                </Tooltip>
              </div>
              {!canEditRules && <span className="text-[11px] text-stone-500">Somente leitura</span>}
            </div>

            <div className="mt-3 flex flex-col gap-3">
              <div className="flex items-center justify-between rounded-xl bg-stone-950 px-3 py-2.5">
                <div>
                  <div className="text-xs font-semibold text-stone-200">
                    Limite Padrão de Sintonização
                  </div>
                  <div className="text-[11px] text-stone-500">Padrão D&D 5e: 3 itens</div>
                </div>
                <div className="flex items-center gap-2">
                  {canEditRules ? (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          void runPatch({
                            settings: {
                              defaultMaxAttunements: Math.max(
                                0,
                                campaign.settings.defaultMaxAttunements - 1,
                              ),
                            },
                          })
                        }
                        className="h-7 w-7 rounded-lg bg-stone-800 font-mono text-xs hover:bg-stone-700"
                      >
                        -
                      </button>
                      <span className="w-6 text-center font-mono text-sm font-bold text-amber-300">
                        {campaign.settings.defaultMaxAttunements}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void runPatch({
                            settings: {
                              defaultMaxAttunements: Math.min(
                                10,
                                campaign.settings.defaultMaxAttunements + 1,
                              ),
                            },
                          })
                        }
                        className="h-7 w-7 rounded-lg bg-stone-800 font-mono text-xs hover:bg-stone-700"
                      >
                        +
                      </button>
                    </>
                  ) : (
                    <span className="font-mono text-sm font-bold text-amber-300">
                      {campaign.settings.defaultMaxAttunements}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between rounded-xl bg-stone-950 px-3 py-2.5">
                <div>
                  <div className="text-xs font-semibold text-stone-200">Usar XP nas Fichas</div>
                  <div className="text-[11px] text-stone-500">
                    Desative se a mesa usar progressão por marcos
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!canEditRules}
                  onClick={() =>
                    void runPatch({
                      settings: { useXp: !campaign.settings.useXp },
                    })
                  }
                  className={`rounded-lg px-3 py-1 text-xs font-bold transition disabled:opacity-60 ${
                    campaign.settings.useXp
                      ? "bg-amber-500 text-stone-950"
                      : "bg-stone-800 text-stone-400"
                  }`}
                >
                  {campaign.settings.useXp ? "Ativado" : "Desativado"}
                </button>
              </div>

              <div className="flex flex-col gap-2 rounded-xl bg-stone-950 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="text-xs font-semibold text-stone-200">
                    Bônus de Proficiência (PB)
                  </div>
                  <div className="text-[11px] text-stone-500">
                    Padrão 5e soma todas as classes (
                    <code className="text-amber-300/90">@level</code>
                    ). Em mesas gestalt/paralelas, use a classe mais alta (
                    <code className="text-amber-300/90">@maxClassLevel</code>).
                  </div>
                </div>
                <select
                  disabled={!canEditRules}
                  value={campaign.settings.proficiencyMode ?? "total_level"}
                  onChange={(e) =>
                    void runPatch(
                      {
                        settings: {
                          proficiencyMode: e.target.value as "total_level" | "highest_class",
                        },
                      },
                      e.target.value === "highest_class"
                        ? "PB configurado pela classe mais alta (@maxClassLevel)."
                        : "PB configurado pelo nível total (padrão 5e).",
                    )
                  }
                  className="shrink-0 rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1.5 text-xs font-semibold text-stone-100 disabled:opacity-60"
                >
                  <option value="total_level">Nível Total (Padrão 5e)</option>
                  <option value="highest_class">Classe Mais Alta (@maxClassLevel)</option>
                </select>
              </div>
            </div>
          </div>
        </div>

        {/* Right (7 cols): Players & Permissions + Custom Skills & Damage Types */}
        <div className="flex flex-col gap-4 lg:col-span-7">
          {/* Players & Permissions Management */}
          <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-stone-300">
                  Jogadores & Permissões ({campaign.members.length})
                </h3>
                <Tooltip content="Mestres podem promover outros jogadores a co-Mestre ou conceder permissões específicas (como editar regras ou gerenciar combate).">
                  <span className="cursor-help text-stone-500">
                    <InfoIcon />
                  </span>
                </Tooltip>
              </div>
              {!canManageMembers && (
                <span className="text-[11px] text-stone-500">Somente Mestres gerenciam cargos</span>
              )}
            </div>

            <div className="mt-3 flex flex-col gap-2.5">
              {campaign.members.map((member) => {
                const isOwner = member.userId === campaign.ownerUserId;
                const isSelf = member.userId === currentUserId;
                const isGmRole = member.role === "gm";
                const perms = resolveMemberPermissions(member);
                const editable = canManageMembers && !isOwner;
                const isBusy = busyMemberId === member.userId;

                return (
                  <div
                    key={member.userId}
                    className="flex flex-col gap-2.5 rounded-xl border border-stone-800 bg-stone-950/90 p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            isOwner
                              ? "bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40"
                              : isGmRole
                                ? "bg-amber-500/15 text-amber-300"
                                : "bg-stone-800 text-stone-300"
                          }`}
                        >
                          {isOwner || isGmRole ? (
                            <CrownIcon className="h-3 w-3" />
                          ) : (
                            <ShieldIcon className="h-3 w-3" />
                          )}
                          {isOwner ? "Dono" : isGmRole ? "Mestre" : "Jogador"}
                        </span>
                        <span className="truncate text-sm font-semibold text-stone-100">
                          {member.displayName}
                        </span>
                        <span className="font-mono text-[11px] text-stone-500">
                          @{member.username}
                        </span>
                        {isSelf && (
                          <span className="rounded bg-stone-800 px-1.5 py-0.5 text-[10px] text-stone-400">
                            você
                          </span>
                        )}
                      </div>

                      {editable && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleToggleMemberRole(member)}
                            className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition disabled:opacity-50 ${
                              isGmRole
                                ? "border border-stone-700 bg-stone-900 text-stone-300 hover:border-stone-600"
                                : "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/40 hover:bg-amber-500/25"
                            }`}
                          >
                            {isGmRole ? "Rebaixar p/ Jogador" : "Promover a Mestre"}
                          </button>
                          {isCurrentOwner && !isSelf && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                setTransferTargetId((prev) =>
                                  prev === member.userId ? null : member.userId,
                                )
                              }
                              className="rounded-lg border border-sky-500/35 bg-sky-500/10 px-2.5 py-1 text-[11px] font-bold text-sky-300 hover:bg-sky-500/20 disabled:opacity-50"
                            >
                              Passar Posse
                            </button>
                          )}
                          {!isSelf && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleRemoveMember(member)}
                              className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-[11px] font-semibold text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
                            >
                              Remover
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {isCurrentOwner && transferTargetId === member.userId && (
                      <div className="flex flex-col gap-2 rounded-xl border border-sky-500/35 bg-sky-950/30 p-3 text-xs">
                        <p className="text-stone-200">
                          Transferir a posse da campanha para{" "}
                          <strong className="text-amber-300">{member.displayName}</strong>? Ele(a)
                          será o(a) novo(a) <strong>Dono / Mestre</strong> e você passará a ser{" "}
                          <strong>Jogador</strong> (sem acesso a rolagens ocultas, HP de monstros ou
                          aba Sessão GM).
                        </p>
                        <label className="flex items-center gap-2 text-[11px] text-stone-300">
                          <input
                            type="checkbox"
                            checked={keepManageRules}
                            onChange={(e) => setKeepManageRules(e.target.checked)}
                            className="accent-amber-500"
                          />
                          Manter permissão para editar Regras da Campanha (perícias/tipos de dano —
                          sem spoilers de combate)
                        </label>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setTransferTargetId(null)}
                            className="rounded-lg border border-stone-700 px-3 py-1 text-[11px] font-semibold text-stone-300 hover:bg-stone-800"
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={async () => {
                              setBusyMemberId(member.userId);
                              try {
                                await runPatch(
                                  {
                                    transferOwnerToUserId: member.userId,
                                    keepManageRules,
                                  },
                                  `Posse transferida para ${member.displayName}. Você agora é Jogador nesta campanha.`,
                                );
                                setTransferTargetId(null);
                              } finally {
                                setBusyMemberId(null);
                              }
                            }}
                            className="rounded-lg bg-sky-500 px-3 py-1 text-[11px] font-bold text-stone-950 hover:bg-sky-400 disabled:opacity-50"
                          >
                            Confirmar Transferência
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Granular permissions */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="mr-1 text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                        Permissões:
                      </span>
                      {PERMISSION_META.map((perm) => {
                        const active = isOwner ? true : perms[perm.key];
                        return (
                          <Tooltip key={perm.key} content={perm.tip}>
                            <button
                              type="button"
                              disabled={!editable || isBusy}
                              onClick={() => void handleTogglePermission(member, perm.key)}
                              className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition ${
                                active
                                  ? "border border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                                  : "border border-stone-800 bg-stone-900 text-stone-500"
                              } ${editable ? "cursor-pointer hover:brightness-110" : "cursor-default"}`}
                            >
                              {active ? "✓ " : ""}
                              {perm.label}
                            </button>
                          </Tooltip>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Custom Skills */}
          <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-stone-300">
                Perícias da Campanha ({campaign.ruleset.skills.length})
              </h3>
              {!canEditRules && (
                <span className="text-[11px] text-stone-500">Somente quem edita regras</span>
              )}
            </div>

            {canEditRules && (
              <form onSubmit={handleAddSkill} className="mt-3 flex flex-wrap gap-2">
                <input
                  type="text"
                  value={skillName}
                  onChange={(e) => setSkillName(e.target.value)}
                  placeholder="Nova perícia (ex.: Alquimia, Navegação)"
                  className="flex-1 rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100"
                />
                <select
                  value={skillAttr}
                  onChange={(e) => setSkillAttr(e.target.value)}
                  className="rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 text-xs text-stone-200"
                >
                  {campaign.ruleset.attributes.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.shortName}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  className="rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-stone-950 hover:bg-amber-400"
                >
                  + Adicionar Perícia
                </button>
              </form>
            )}

            <div className="mt-3 flex flex-wrap gap-1.5">
              {campaign.ruleset.skills.map((skill) => {
                const isStandard = DND5E_BASE_RULESET.skills.some((s) => s.id === skill.id);
                return (
                  <span
                    key={skill.id}
                    title={`ID: ${skill.id}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-stone-800 bg-stone-950 px-2.5 py-1 text-xs text-stone-200"
                  >
                    <span>{skill.name}</span>
                    <span className="font-mono text-[10px] uppercase text-stone-500">
                      {skill.defaultAttribute}
                    </span>
                    {!isStandard && canEditRules && (
                      <button
                        type="button"
                        onClick={() =>
                          void onPatchCampaign(campaign.id, { removeSkillId: skill.id })
                        }
                        title={`Remover perícia "${skill.name}" (${skill.id})`}
                        className="ml-0.5 text-stone-500 hover:text-rose-400"
                      >
                        ×
                      </button>
                    )}
                  </span>
                );
              })}
            </div>
          </div>

          {/* Custom Damage Types */}
          <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-stone-300">
              Tipos de Dano da Campanha ({campaign.ruleset.damageTypes.length})
            </h3>

            {canEditRules && (
              <form onSubmit={handleAddDamageType} className="mt-3 flex gap-2">
                <input
                  type="text"
                  value={damageTypeName}
                  onChange={(e) => setDamageTypeName(e.target.value)}
                  placeholder="Novo tipo de dano (ex.: verdadeiro, sangramento)"
                  className="flex-1 rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-xs text-stone-100"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-stone-950 hover:bg-amber-400"
                >
                  + Adicionar
                </button>
              </form>
            )}

            <div className="mt-3 flex flex-wrap gap-1.5">
              {campaign.ruleset.damageTypes.map((dt) => (
                <span
                  key={dt}
                  className="rounded-lg border border-stone-800 bg-stone-950 px-2.5 py-1 text-[11px] font-medium text-stone-300"
                >
                  {formatDamageTypePt(dt)}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
