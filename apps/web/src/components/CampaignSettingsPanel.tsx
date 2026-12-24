import type { Campaign } from "@vellum/core";
import { useState } from "react";
import type { PatchCampaignPayload } from "../hooks/useCampaigns.js";
import { Tooltip } from "./Tooltip.js";
import { InfoIcon } from "./VellumIcons.js";

interface CampaignSettingsPanelProps {
  campaign: Campaign;
  isGm: boolean;
  onPatchCampaign: (campaignId: string, patch: PatchCampaignPayload) => Promise<Campaign>;
}

export function CampaignSettingsPanel({
  campaign,
  isGm,
  onPatchCampaign,
}: CampaignSettingsPanelProps) {
  const [copied, setCopied] = useState(false);
  const [skillName, setSkillName] = useState("");
  const [skillAttr, setSkillAttr] = useState("int");
  const [damageTypeName, setDamageTypeName] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);

  const showFeedback = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback((curr) => (curr === msg ? null : curr)), 3500);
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
    await onPatchCampaign(campaign.id, {
      addSkill: { id, name: trimmed, defaultAttribute: skillAttr },
    });
    setSkillName("");
    showFeedback(`Perícia "${trimmed}" adicionada a todas as fichas da campanha.`);
  };

  const handleAddDamageType = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = damageTypeName.trim().toLowerCase();
    if (!trimmed) return;
    await onPatchCampaign(campaign.id, { addDamageType: trimmed });
    setDamageTypeName("");
    showFeedback(`Tipo de dano "${trimmed}" adicionado à campanha.`);
  };

  return (
    <section className="flex flex-col gap-4">
      {feedback && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-200">
          {feedback}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left (5 cols): Campaign Overview, Invite Code & Table Settings */}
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

            <div className="mt-4">
              <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-stone-500">
                Membros ({campaign.members.length})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {campaign.members.map((m) => (
                  <span
                    key={m.userId}
                    className="rounded-full border border-stone-800 bg-stone-950 px-2.5 py-1 text-xs text-stone-300"
                  >
                    {m.displayName}{" "}
                    <span className="text-[10px] text-amber-400">
                      ({m.role === "gm" ? "Mestre" : "Jogador"})
                    </span>
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Table Rules */}
          <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-4">
            <div className="flex items-center gap-1.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-stone-300">
                Regras da Campanha
              </h3>
              <Tooltip content="Alterações feitas pelo Mestre aqui refletem automaticamente em todas as fichas desta campanha.">
                <span className="cursor-help text-stone-500">
                  <InfoIcon />
                </span>
              </Tooltip>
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
                  {isGm ? (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          void onPatchCampaign(campaign.id, {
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
                          void onPatchCampaign(campaign.id, {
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
                  disabled={!isGm}
                  onClick={() =>
                    void onPatchCampaign(campaign.id, {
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
            </div>
          </div>
        </div>

        {/* Right (7 cols): Custom Skills & Damage Types */}
        <div className="flex flex-col gap-4 lg:col-span-7">
          <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-stone-300">
                Perícias da Campanha ({campaign.ruleset.skills.length})
              </h3>
              {!isGm && (
                <span className="text-[11px] text-stone-500">Somente o Mestre pode editar</span>
              )}
            </div>

            {isGm && (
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
              {campaign.ruleset.skills.map((skill) => (
                <span
                  key={skill.id}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-stone-800 bg-stone-950 px-2.5 py-1 text-xs text-stone-200"
                >
                  <span>{skill.name}</span>
                  <span className="font-mono text-[10px] uppercase text-stone-500">
                    {skill.defaultAttribute}
                  </span>
                </span>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-stone-300">
              Tipos de Dano da Campanha ({campaign.ruleset.damageTypes.length})
            </h3>

            {isGm && (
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
                  className="rounded-lg border border-stone-800 bg-stone-950 px-2.5 py-1 font-mono text-[11px] text-stone-300"
                >
                  {dt}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
