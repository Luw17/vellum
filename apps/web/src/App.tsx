import {
  type ActionDefinition,
  type AdvantageMode,
  type BaseCharacter,
  type ClassDefinition,
  DND5E_BASE_RULESET,
  type Effect,
  type EquipmentItem,
  type ProficiencyLevel,
  type RollResult,
  STARTER_CLASS_CATALOG,
  collectCharacterEffects,
  computeEffectiveCharacter,
  createDemoCharacter,
  evaluateFormula,
  rollActionAttack,
  rollActionDamage,
  rollD20,
  rollSavingThrow,
  rollSkillCheck,
  toggleAttuneItem,
  toggleEquipItem,
} from "@vellum/core";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AccountBar } from "./components/AccountBar.js";
import { ArmorCatalogSection } from "./components/ArmorCatalogSection.js";
import { BuffsPanel } from "./components/BuffsPanel.js";
import { CampaignHub } from "./components/CampaignHub.js";
import { CampaignSettingsPanel } from "./components/CampaignSettingsPanel.js";
import { CombatPanel } from "./components/CombatPanel.js";
import { GmPanel } from "./components/GmPanel.js";
import { InitiativeBanner } from "./components/InitiativeBanner.js";
import { LandingHome } from "./components/LandingHome.js";
import { RollFeedPanel } from "./components/RollFeedPanel.js";
import { SheetPanel } from "./components/SheetPanel.js";
import { StatusHeader } from "./components/StatusHeader.js";
import {
  CrownIcon,
  D20Icon,
  SheetIcon,
  ShieldIcon,
  SparklesIcon,
  SwordIcon,
} from "./components/VellumIcons.js";
import { useAuth } from "./hooks/useAuth.js";
import { useCampaigns } from "./hooks/useCampaigns.js";
import { useItemCatalog } from "./hooks/useItemCatalog.js";
import { useRoomSocket } from "./hooks/useRoomSocket.js";
import type { MainTab, RollFeedEntry } from "./types.js";
import { hapticCritical, hapticTap, hapticTurn } from "./utils/haptics.js";

const PROF_CYCLE: ProficiencyLevel[] = ["none", "half", "proficient", "expertise"];

function formatNow(): string {
  return new Date().toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function App() {
  const auth = useAuth();
  const campaigns = useCampaigns(auth.token);
  const itemCatalog = useItemCatalog(auth.token);

  const [activeTab, setActiveTab] = useState<MainTab>("sheet");
  const [feedDrawerOpen, setFeedDrawerOpen] = useState(false);

  // Quick onboarding form when logged in with 0 characters in the active campaign
  const [firstCharName, setFirstCharName] = useState("");
  const [firstCharClass, setFirstCharClass] = useState("fighter");
  const [firstCharTemplate, setFirstCharTemplate] = useState<"blank" | "demo">("blank");

  const activeCampaign = campaigns.activeCampaign;
  const myCampaignMember = activeCampaign?.members.find((m) => m.userId === auth.user?.id);
  const campaignRole: "gm" | "player" = myCampaignMember?.role ?? "player";
  const isCampaignGm = campaignRole === "gm";
  const canEditCampaignRules = isCampaignGm || Boolean(myCampaignMember?.permissions?.manageRules);

  // Characters scoped to the active campaign
  const campaignCharacters = useMemo(() => {
    if (!activeCampaign) return [];
    return auth.characters.filter((c) => c.campaignId === activeCampaign.id || !c.campaignId);
  }, [auth.characters, activeCampaign]);

  const activeCampaignChar =
    campaignCharacters.find((c) => c.id === auth.activeCharacterId) ??
    campaignCharacters[0] ??
    null;

  const fallbackDemo = useMemo(() => createDemoCharacter(), []);
  const character = activeCampaignChar ?? fallbackDemo;

  // Regra 80/20 state
  const [advantage, setAdvantage] = useState<AdvantageMode>("normal");
  const [situationalFormula, setSituationalFormula] = useState("");
  const [critDamageMode, setCritDamageMode] = useState(false);
  const [hiddenRollMode, setHiddenRollMode] = useState(false);

  // Isolated feed state + toast for last roll when drawer is closed
  const [feed, setFeed] = useState<RollFeedEntry[]>([]);
  const [toastRoll, setToastRoll] = useState<RollFeedEntry | null>(null);

  const showRollToast = useCallback((entry: RollFeedEntry) => {
    setToastRoll(entry);
    setTimeout(() => {
      setToastRoll((curr) => (curr?.id === entry.id ? null : curr));
    }, 4500);
  }, []);

  const handleRemoteCharacterUpdate = useCallback(
    (updated: BaseCharacter) => {
      if (auth.user && activeCampaignChar?.id === updated.id) {
        auth.saveCharacterDebounced(updated);
      }
    },
    [auth.user, activeCampaignChar?.id, auth.saveCharacterDebounced],
  );

  const handleRemoteHpDelta = useCallback(
    (_characterId: string, current: number, temp: number) => {
      if (auth.user && activeCampaignChar) {
        auth.saveCharacterDebounced({
          ...activeCampaignChar,
          hp: { ...activeCampaignChar.hp, current, temp },
        });
      }
    },
    [auth.user, activeCampaignChar, auth.saveCharacterDebounced],
  );

  const handleRoomFeedEvent = useCallback(
    (event: RollFeedEntry) => {
      setFeed((prev) => [event, ...prev.slice(0, 99)]);
      if (event.kind === "roll") {
        showRollToast(event);
        if (event.result?.isCritical) {
          hapticCritical();
          if (event.subtitle === "Ataque") {
            setCritDamageMode(true);
          }
        }
      }
    },
    [showRollToast],
  );

  const handleRoomFeedSnapshot = useCallback((events: RollFeedEntry[]) => {
    setFeed(events);
  }, []);

  const room = useRoomSocket({
    character,
    onRemoteCharacterUpdate: handleRemoteCharacterUpdate,
    onRemoteHpDelta: handleRemoteHpDelta,
    onFeedEvent: handleRoomFeedEvent,
    onFeedSnapshot: handleRoomFeedSnapshot,
  });

  const isGmInSession = room.isConnected ? room.session?.role === "gm" : isCampaignGm;
  const activeRuleset = activeCampaign?.ruleset ?? DND5E_BASE_RULESET;
  const effectiveCatalog =
    activeCampaign?.classCatalog ?? room.roomClassCatalog ?? STARTER_CLASS_CATALOG;
  const showXp = activeCampaign?.settings.useXp ?? true;

  const activeTurnActorId = room.combat.active
    ? room.combat.entries[room.combat.turnIndex]?.characterId
    : undefined;

  useEffect(() => {
    if (activeTurnActorId && activeTurnActorId === character.id) {
      hapticTurn();
    }
  }, [activeTurnActorId, character.id]);

  useEffect(() => {
    if (!isGmInSession) {
      setHiddenRollMode(false);
      if (activeTab === "gm") setActiveTab("combat");
    }
  }, [isGmInSession, activeTab]);

  // Close feed drawer with Escape key
  useEffect(() => {
    if (!feedDrawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFeedDrawerOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [feedDrawerOpen]);

  const effective = useMemo(
    () =>
      computeEffectiveCharacter(activeRuleset, character, {
        classCatalog: effectiveCatalog,
        defaultMaxAttunements: activeCampaign?.settings.defaultMaxAttunements ?? 3,
      }),
    [activeRuleset, character, effectiveCatalog, activeCampaign?.settings.defaultMaxAttunements],
  );

  const allEffects = useMemo(
    () => collectCharacterEffects(character, effectiveCatalog),
    [character, effectiveCatalog],
  );

  const activeBuffCount = character.activeEffects.filter((e) => e.enabled).length;

  const updateCharacterAndSync = (updater: (prev: BaseCharacter) => BaseCharacter) => {
    if (!activeCampaignChar) return;
    const next = updater(activeCampaignChar);
    auth.saveCharacterDebounced(next);
    if (room.isConnected) {
      room.syncCharacter(next);
    }
  };

  const pushLocalRoll = (title: string, result: RollResult, subtitle?: string) => {
    const entry: RollFeedEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: formatNow(),
      kind: "roll",
      senderName: character.name,
      title,
      subtitle,
      result,
    };
    setFeed((prev) => [entry, ...prev.slice(0, 49)]);
    showRollToast(entry);
  };

  const getSituational = () => ({
    formula: situationalFormula.trim() || undefined,
    advantage,
  });

  const handleAdjustHp = (delta: number) => {
    if (!activeCampaignChar) return;
    const nextCurrent = Math.max(
      0,
      Math.min(effective.hp.max, activeCampaignChar.hp.current + delta),
    );
    const nextChar = {
      ...activeCampaignChar,
      hp: { ...activeCampaignChar.hp, current: nextCurrent },
    };
    auth.saveCharacterDebounced(nextChar);
    if (room.isConnected) {
      room.sendHpDelta(activeCampaignChar.id, nextCurrent, activeCampaignChar.hp.temp);
    }
  };

  const handleAdjustTempHp = (value: number) => {
    if (!activeCampaignChar) return;
    const nextTemp = Math.max(0, value);
    const nextChar = { ...activeCampaignChar, hp: { ...activeCampaignChar.hp, temp: nextTemp } };
    auth.saveCharacterDebounced(nextChar);
    if (room.isConnected) {
      room.sendHpDelta(activeCampaignChar.id, activeCampaignChar.hp.current, nextTemp);
    }
  };

  const handleUpdateXp = (nextXp: number) => {
    updateCharacterAndSync((prev) => ({ ...prev, xp: Math.max(0, nextXp) }));
  };

  const handleRest = (type: "short_rest" | "long_rest") => {
    updateCharacterAndSync((prev) => ({
      ...prev,
      hp: type === "long_rest" ? { ...prev.hp, current: effective.hp.max } : prev.hp,
      resources: prev.resources.map((res) => {
        const shouldReset =
          type === "long_rest"
            ? res.resetOn === "short_rest" || res.resetOn === "long_rest"
            : res.resetOn === "short_rest";
        if (!shouldReset) return res;
        const max = effective.resources[res.id]?.max ?? res.current;
        return { ...res, current: max };
      }),
    }));
  };

  const handleToggleResourcePip = (resourceId: string, nextCurrent: number) => {
    updateCharacterAndSync((prev) => ({
      ...prev,
      resources: prev.resources.map((res) =>
        res.id === resourceId ? { ...res, current: nextCurrent } : res,
      ),
    }));
  };

  const handleUpdateAttributeBase = (attributeId: string, value: number) => {
    updateCharacterAndSync((prev) => ({
      ...prev,
      attributes: { ...prev.attributes, [attributeId]: value },
    }));
  };

  const handleCycleSkillProficiency = (skillId: string) => {
    updateCharacterAndSync((prev) => {
      const current = prev.skills[skillId] ?? "none";
      const next = PROF_CYCLE[(PROF_CYCLE.indexOf(current) + 1) % PROF_CYCLE.length] ?? "none";
      return { ...prev, skills: { ...prev.skills, [skillId]: next } };
    });
  };

  const handleChangeClassLevel = (classId: string, delta: number) => {
    updateCharacterAndSync((prev) => {
      const updated = prev.classes
        .map((c) => (c.classId === classId ? { ...c, level: c.level + delta } : c))
        .filter((c) => c.level > 0);
      return updated.length > 0 ? { ...prev, classes: updated } : prev;
    });
  };

  const handleAddClassToCharacter = (classId: string) => {
    updateCharacterAndSync((prev) => ({
      ...prev,
      classes: [...prev.classes, { classId, level: 1 }],
    }));
  };

  const handleCreateCustomClass = (classDef: ClassDefinition) => {
    if (activeCampaign && canEditCampaignRules) {
      void campaigns.patchCampaign(activeCampaign.id, { upsertClass: classDef });
    }
    updateCharacterAndSync((prev) => ({
      ...prev,
      classes: prev.classes.some((c) => c.classId === classDef.id)
        ? prev.classes
        : [...prev.classes, { classId: classDef.id, level: 1 }],
    }));
  };

  const handleToggleEffect = (effectId: string) => {
    updateCharacterAndSync((prev) => ({
      ...prev,
      activeEffects: prev.activeEffects.map((e) =>
        e.id === effectId ? { ...e, enabled: !e.enabled } : e,
      ),
    }));
  };

  const handleRemoveEffect = (effectId: string) => {
    updateCharacterAndSync((prev) => ({
      ...prev,
      activeEffects: prev.activeEffects.filter((e) => e.id !== effectId),
    }));
  };

  const handleAddEffect = (effect: Effect) => {
    updateCharacterAndSync((prev) => ({
      ...prev,
      activeEffects: [effect, ...prev.activeEffects],
    }));
  };

  const handleToggleEquipment = (itemId: string) => {
    updateCharacterAndSync((prev) => ({
      ...prev,
      equipment: toggleEquipItem(prev.equipment ?? [], itemId),
    }));
  };

  const handleToggleAttunement = (itemId: string): string | null => {
    const res = toggleAttuneItem(character.equipment ?? [], itemId, effective.attunement.max);
    if (res.error === "attunement_limit_reached") {
      return `Limite de sintonização atingido (${effective.attunement.used}/${effective.attunement.max}). Desintonize outro item ou ajuste o limite.`;
    }
    updateCharacterAndSync((prev) => ({
      ...prev,
      equipment: toggleAttuneItem(prev.equipment ?? [], itemId, effective.attunement.max).equipment,
    }));
    return null;
  };

  const handleUpdateMaxAttunements = (nextMax: number) => {
    updateCharacterAndSync((prev) => ({
      ...prev,
      maxAttunements: Math.max(1, Math.min(10, nextMax)),
    }));
  };

  const handleRemoveEquipment = (itemId: string) => {
    updateCharacterAndSync((prev) => ({
      ...prev,
      equipment: (prev.equipment ?? []).filter((item) => item.id !== itemId),
    }));
  };

  const handleAddEquipment = (item: EquipmentItem, equipImmediately = false) => {
    updateCharacterAndSync((prev) => {
      let next = [item, ...(prev.equipment ?? [])];
      if (equipImmediately) {
        next = toggleEquipItem(next, item.id);
      }
      return { ...prev, equipment: next };
    });
  };

  // Roll handlers
  const handleRollAttack = (action: ActionDefinition) => {
    hapticTap();
    if (room.isConnected) {
      room.sendRollRequest({
        characterId: character.id,
        kind: "action_attack",
        targetId: action.id,
        hidden: isGmInSession && hiddenRollMode,
        situational: getSituational(),
      });
      return;
    }

    const result = rollActionAttack(effective, character, action, {
      classCatalog: effectiveCatalog,
      situational: getSituational(),
    });
    if (result.isCritical) {
      hapticCritical();
      setCritDamageMode(true);
    }
    pushLocalRoll(action.name, result, "Ataque");
  };

  const handleRollDamage = (action: ActionDefinition) => {
    hapticTap();
    const isCrit = critDamageMode;
    setCritDamageMode(false);
    if (room.isConnected) {
      room.sendRollRequest({
        characterId: character.id,
        kind: "action_damage",
        targetId: action.id,
        isCritical: isCrit,
        hidden: isGmInSession && hiddenRollMode,
        situational: situationalFormula.trim() ? { formula: situationalFormula.trim() } : undefined,
      });
      return;
    }

    const result = rollActionDamage(effective, character, action, {
      classCatalog: effectiveCatalog,
      isCritical: isCrit,
      situational: situationalFormula.trim() ? { formula: situationalFormula.trim() } : undefined,
    });
    pushLocalRoll(action.name, result, `Dano (${action.damageType ?? "físico"})`);
  };

  const handleRollAttribute = (attributeId: string) => {
    hapticTap();
    if (room.isConnected) {
      room.sendRollRequest({
        characterId: character.id,
        kind: "attribute",
        targetId: attributeId,
        hidden: isGmInSession && hiddenRollMode,
        situational: getSituational(),
      });
      return;
    }

    const attrDef = activeRuleset.attributes.find((a) => a.id === attributeId);
    const mod = effective.attributes[attributeId]?.mod ?? 0;
    const result = rollD20({
      label: `Teste de ${attrDef?.name ?? attributeId}`,
      target: "roll:check",
      baseBonusFormula: String(mod),
      tags: ["check", `attr:${attributeId}`],
      effects: allEffects,
      context: effective.variables,
      situational: getSituational(),
    });
    pushLocalRoll(`Teste: ${attrDef?.name ?? attributeId}`, result);
  };

  const handleRollSave = (attributeId: string) => {
    hapticTap();
    if (room.isConnected) {
      room.sendRollRequest({
        characterId: character.id,
        kind: "save",
        targetId: attributeId,
        hidden: isGmInSession && hiddenRollMode,
        situational: getSituational(),
      });
      return;
    }

    const attrDef = activeRuleset.attributes.find((a) => a.id === attributeId);
    const result = rollSavingThrow(effective, allEffects, attributeId, {
      situational: getSituational(),
    });
    pushLocalRoll(`Salvaguarda: ${attrDef?.shortName ?? attributeId}`, result);
  };

  const handleRollSkill = (skillId: string) => {
    hapticTap();
    if (room.isConnected) {
      room.sendRollRequest({
        characterId: character.id,
        kind: "skill",
        targetId: skillId,
        hidden: isGmInSession && hiddenRollMode,
        situational: getSituational(),
      });
      return;
    }

    const skillDef = activeRuleset.skills.find((s) => s.id === skillId);
    const result = rollSkillCheck(effective, allEffects, skillId, {
      situational: getSituational(),
    });
    pushLocalRoll(skillDef?.name ?? skillId, result, "Perícia");
  };

  const handleRollInitiative = () => {
    hapticTap();
    if (room.isConnected) {
      room.sendRollRequest({
        characterId: character.id,
        kind: "initiative",
        hidden: isGmInSession && hiddenRollMode,
        situational: getSituational(),
      });
      return;
    }

    const result = rollD20({
      label: "Iniciativa",
      target: "roll:initiative",
      baseBonusFormula: String(effective.combat.initiative),
      tags: ["initiative", "check"],
      effects: allEffects,
      context: effective.variables,
      situational: getSituational(),
    });
    pushLocalRoll("Iniciativa", result);
  };

  const handleRollCustomFormula = (expression: string) => {
    hapticTap();
    if (room.isConnected) {
      room.sendRollRequest({
        characterId: character.id,
        kind: "formula",
        expression,
        hidden: isGmInSession && hiddenRollMode,
      });
      return;
    }

    const evaluated = evaluateFormula(expression, { context: effective.variables });
    pushLocalRoll("Rolagem Livre", {
      total: Math.floor(evaluated.total),
      expression: evaluated.expression,
      tags: ["custom"],
      dice: evaluated.dice,
      steps: [
        {
          source: "custom",
          label: evaluated.resolvedExpression,
          phase: "base",
          formula: evaluated.expression,
          value: evaluated.total,
          applied: true,
          dice: evaluated.dice.length > 0 ? evaluated.dice : undefined,
        },
      ],
      isCritical: false,
      isFumble: false,
    });
  };

  const lastRoll = feed.find((item) => item.kind === "roll");

  // Screen 1: Loading
  if (auth.loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-stone-950 text-sm text-stone-400">
        Carregando Vellum…
      </div>
    );
  }

  // Screen 2: Unauthenticated Home
  if (!auth.user) {
    return <LandingHome onLogin={auth.login} onRegister={auth.register} />;
  }

  // Screen 3: Campaign Hub (select, create, or join a Campaign)
  if (!activeCampaign) {
    return (
      <CampaignHub
        user={auth.user}
        campaigns={campaigns.campaigns}
        loading={campaigns.loading}
        onSelectCampaign={campaigns.selectCampaign}
        onCreateCampaign={campaigns.createCampaign}
        onJoinCampaign={campaigns.joinCampaign}
        onLogout={auth.logout}
      />
    );
  }

  const onlineSessionCount = room.participants.filter((p) => p.online).length;

  const navTabs: Array<{ id: MainTab; label: string; badge?: number; icon: React.ReactNode }> = [
    { id: "sheet", label: "Ficha", icon: <SheetIcon className="h-4 w-4" /> },
    { id: "combat", label: "Combate", icon: <SwordIcon className="h-4 w-4" /> },
    {
      id: "equipment",
      label: "Equipamentos",
      badge: (character.equipment ?? []).filter((e) => e.equipped).length,
      icon: <ShieldIcon className="h-4 w-4" />,
    },
    {
      id: "buffs",
      label: "Buffs",
      badge: activeBuffCount,
      icon: <SparklesIcon className="h-4 w-4" />,
    },
    {
      id: "campaign",
      label: "Campanha",
      icon: <D20Icon className="h-4 w-4" />,
    },
    ...(isGmInSession && room.isConnected
      ? [{ id: "gm" as const, label: "Sessão (GM)", icon: <CrownIcon className="h-4 w-4" /> }]
      : []),
  ];

  const handleToggleLiveSession = async () => {
    if (room.isConnected) {
      room.leaveRoom();
      return;
    }
    await room.joinRoom(
      activeCampaign.sessionRoomCode,
      auth.user?.displayName ?? "Jogador",
      campaignRole,
    );
  };

  return (
    <div className="flex min-h-dvh flex-col bg-stone-950 text-stone-100">
      {/* Top Campaign & Live Session Bar */}
      <div className="border-b border-stone-800/80 bg-stone-900/60">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-3 py-1.5 sm:px-5">
          <div className="flex min-w-0 items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => {
                if (room.isConnected) room.leaveRoom();
                campaigns.exitCampaign();
              }}
              className="rounded-lg border border-stone-800 bg-stone-950 px-2 py-1 text-[11px] font-semibold text-stone-300 hover:border-amber-500/40 hover:text-amber-200"
            >
              ← Campanhas
            </button>
            <span className="truncate font-bold text-stone-100">{activeCampaign.name}</span>
            <span className="hidden rounded-full bg-stone-800 px-2 py-0.5 text-[10px] font-semibold text-amber-300 sm:inline">
              {isCampaignGm ? "Mestre" : "Jogador"}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {/* 1-Click Live Session Room button */}
            <button
              type="button"
              onClick={() => void handleToggleLiveSession()}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                room.isConnected
                  ? "border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-rose-500/15 hover:text-rose-300"
                  : "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/40 hover:bg-amber-500/25"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  room.isConnected ? "bg-emerald-400" : "bg-amber-400"
                }`}
              />
              {room.isConnected
                ? `Sessão ao Vivo (${onlineSessionCount} online)`
                : "Entrar na Sessão ao Vivo"}
            </button>

            <AccountBar
              user={auth.user}
              saving={auth.saving}
              characters={campaignCharacters}
              apiKeys={auth.apiKeys}
              activeCharacterId={activeCampaignChar?.id ?? null}
              classCatalog={effectiveCatalog}
              onLogin={auth.login}
              onRegister={auth.register}
              onLogout={async () => {
                if (room.isConnected) room.leaveRoom();
                campaigns.exitCampaign();
                await auth.logout();
              }}
              onSelectCharacter={(id) => {
                auth.selectCharacter(id);
                const found = campaignCharacters.find((c) => c.id === id);
                if (found && room.isConnected) room.syncCharacter(found);
              }}
              onCreateCharacter={async (opts) => {
                const created = await auth.createCharacter({
                  ...opts,
                  campaignId: activeCampaign.id,
                });
                if (room.isConnected) room.syncCharacter(created);
                return created;
              }}
              onDeleteCharacter={auth.deleteCharacter}
              onCreateApiKey={auth.createApiKey}
              onRevokeApiKey={auth.revokeApiKey}
            />
          </div>
        </div>
      </div>

      <InitiativeBanner
        combat={room.combat}
        activeCharacterId={character.id}
        isGm={isGmInSession}
        onNextTurn={room.gmNextTurn}
        onEndCombat={room.gmEndCombat}
      />

      {/* If user has 0 characters in this campaign AND is not on Campaign/GM tab */}
      {!activeCampaignChar && activeTab !== "campaign" && activeTab !== "gm" ? (
        <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10">
          <div className="rounded-2xl border border-stone-800 bg-stone-900/80 p-6 shadow-xl">
            <p className="text-xs font-bold uppercase tracking-wider text-amber-400">
              {activeCampaign.name}
            </p>
            <h1 className="font-display mt-1 text-2xl font-bold text-stone-100">
              Crie sua ficha nesta campanha
            </h1>
            <p className="mt-1 text-xs text-stone-400">
              Sua ficha já herda automaticamente as regras da mesa (sintonização máx.{" "}
              {activeCampaign.settings.defaultMaxAttunements}, perícias extras e classes).
            </p>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!firstCharName.trim()) return;
                const created = await auth.createCharacter({
                  campaignId: activeCampaign.id,
                  name: firstCharName.trim(),
                  template: firstCharTemplate,
                  classId: firstCharClass,
                });
                if (room.isConnected) room.syncCharacter(created);
                setFirstCharName("");
              }}
              className="mt-4 flex flex-col gap-2.5"
            >
              <input
                type="text"
                value={firstCharName}
                onChange={(e) => setFirstCharName(e.target.value)}
                placeholder="Nome do personagem"
                required
                className="rounded-xl border border-stone-800 bg-stone-950 px-3 py-2 text-sm text-stone-100"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={firstCharTemplate}
                  onChange={(e) => setFirstCharTemplate(e.target.value as "blank" | "demo")}
                  className="rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 text-xs text-stone-200"
                >
                  <option value="blank">Ficha em branco (Nv 1)</option>
                  <option value="demo">Modelo Kael (Nv 5)</option>
                </select>
                <select
                  value={firstCharClass}
                  onChange={(e) => setFirstCharClass(e.target.value)}
                  disabled={firstCharTemplate === "demo"}
                  className="rounded-xl border border-stone-800 bg-stone-950 px-2.5 py-2 text-xs text-stone-200 disabled:opacity-50"
                >
                  {Object.values(effectiveCatalog).map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                className="mt-1 rounded-xl bg-amber-500 py-2.5 text-sm font-bold text-stone-950 hover:bg-amber-400"
              >
                Criar Ficha na Campanha
              </button>
              {isCampaignGm && (
                <button
                  type="button"
                  onClick={() => setActiveTab("campaign")}
                  className="rounded-xl border border-stone-700 bg-stone-950 py-2 text-xs font-semibold text-stone-300 hover:text-amber-200"
                >
                  Ir para Regras da Campanha (Mestre)
                </button>
              )}
            </form>
          </div>
        </main>
      ) : (
        <>
          {activeCampaignChar && (
            <StatusHeader
              effective={effective}
              xp={character.xp}
              showXp={showXp}
              classCatalog={effectiveCatalog}
              activeBuffCount={activeBuffCount}
              feedCount={feed.length}
              lastRollTotal={lastRoll?.result?.total}
              onAdjustHp={handleAdjustHp}
              onAdjustTempHp={handleAdjustTempHp}
              onUpdateXp={handleUpdateXp}
              onRest={handleRest}
              onOpenFeedDrawer={() => setFeedDrawerOpen(true)}
            />
          )}

          {/* Desktop Horizontal Navigation Bar */}
          <nav className="hidden border-b border-stone-800/80 bg-stone-950/90 lg:block">
            <div className="mx-auto flex max-w-7xl items-center gap-1.5 px-5 py-2">
              {navTabs.map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
                      active
                        ? "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/40"
                        : "text-stone-400 hover:bg-stone-900 hover:text-stone-100"
                    }`}
                  >
                    {tab.icon}
                    <span>{tab.label}</span>
                    {tab.badge !== undefined && tab.badge > 0 && (
                      <span className="rounded-md bg-stone-900 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                        {tab.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </nav>

          {/* Full-width spacious workspace for the active tab */}
          <main className="mx-auto w-full max-w-7xl flex-1 px-3 pb-24 pt-4 sm:px-5 lg:pb-10">
            {activeTab === "sheet" && (
              <SheetPanel
                ruleset={activeRuleset}
                base={character}
                effective={effective}
                showXp={showXp}
                classCatalog={effectiveCatalog}
                onRollAttribute={handleRollAttribute}
                onRollSave={handleRollSave}
                onRollSkill={handleRollSkill}
                onUpdateAttributeBase={handleUpdateAttributeBase}
                onUpdateXp={handleUpdateXp}
                onCycleSkillProficiency={handleCycleSkillProficiency}
                onChangeClassLevel={handleChangeClassLevel}
                onAddClassToCharacter={handleAddClassToCharacter}
                onCreateCustomClass={handleCreateCustomClass}
              />
            )}

            {activeTab === "combat" && (
              <CombatPanel
                effective={effective}
                actions={character.actions ?? []}
                advantage={advantage}
                situationalFormula={situationalFormula}
                critDamageMode={critDamageMode}
                onChangeAdvantage={setAdvantage}
                onChangeSituational={setSituationalFormula}
                onToggleCritDamage={() => setCritDamageMode((prev) => !prev)}
                onRollAttack={handleRollAttack}
                onRollDamage={handleRollDamage}
                onRollInitiative={handleRollInitiative}
                onRollSkill={handleRollSkill}
                onToggleResourcePip={handleToggleResourcePip}
              />
            )}

            {activeTab === "equipment" && (
              <ArmorCatalogSection
                equipment={character.equipment ?? []}
                catalogItems={itemCatalog.items}
                strScore={effective.attributes.str?.score ?? 10}
                attunement={effective.attunement}
                currentUsername={auth.user?.username}
                onToggleEquipment={handleToggleEquipment}
                onToggleAttunement={handleToggleAttunement}
                onUpdateMaxAttunements={handleUpdateMaxAttunements}
                onRemoveEquipment={handleRemoveEquipment}
                onAddEquipment={handleAddEquipment}
                onCreateCatalogItem={itemCatalog.createItem}
                onDeleteCatalogItem={itemCatalog.deleteItem}
              />
            )}

            {activeTab === "buffs" && (
              <BuffsPanel
                effects={character.activeEffects}
                onToggleEffect={handleToggleEffect}
                onRemoveEffect={handleRemoveEffect}
                onAddEffect={handleAddEffect}
              />
            )}

            {activeTab === "campaign" && (
              <CampaignSettingsPanel
                campaign={activeCampaign}
                currentUserId={auth.user.id}
                canEditRules={canEditCampaignRules}
                canManageMembers={isCampaignGm}
                onPatchCampaign={campaigns.patchCampaign}
              />
            )}

            {activeTab === "gm" && isGmInSession && room.isConnected && (
              <GmPanel
                participants={room.participants}
                characters={room.roomCharacters}
                npcIds={room.npcIds}
                combat={room.combat}
                classCatalog={effectiveCatalog}
                hiddenRollMode={hiddenRollMode}
                onToggleHiddenRollMode={() => setHiddenRollMode((prev) => !prev)}
                onToggleEffect={room.gmToggleEffect}
                onAddEffect={room.gmAddEffect}
                onRemoveEffect={room.gmRemoveEffect}
                onStartCombat={room.gmStartCombat}
                onEndCombat={room.gmEndCombat}
                onNextTurn={room.gmNextTurn}
                onSpawnNpc={room.gmSpawnNpc}
                onRemoveNpc={room.gmRemoveNpc}
                onApplyDamage={room.gmApplyDamage}
              />
            )}
          </main>

          {/* Floating Toast for latest roll when Drawer is closed */}
          {toastRoll?.result && !feedDrawerOpen && (
            <button
              type="button"
              onClick={() => {
                setToastRoll(null);
                setFeedDrawerOpen(true);
              }}
              className="fixed bottom-20 right-4 z-30 flex items-center gap-3 rounded-2xl border border-amber-500/50 bg-stone-900/95 px-4 py-3 text-left shadow-2xl backdrop-blur transition hover:border-amber-400 lg:bottom-5"
            >
              <D20Icon className="h-5 w-5 text-amber-400" />
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-stone-400">
                  {toastRoll.senderName} • {toastRoll.title}
                </div>
                <div className="text-xs text-amber-300">Clique para ver breakdown</div>
              </div>
              <div className="font-mono text-2xl font-black text-stone-50">
                {toastRoll.result.total}
              </div>
            </button>
          )}

          {/* Slide-over Side Drawer for Roll Feed & Room Chat */}
          {feedDrawerOpen && (
            <div className="fixed inset-0 z-40 flex justify-end">
              <button
                type="button"
                aria-label="Fechar painel de rolagens"
                onClick={() => setFeedDrawerOpen(false)}
                className="fixed inset-0 bg-black/60 backdrop-blur-[2px]"
              />
              <aside className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-stone-800 bg-stone-950 p-4 shadow-2xl">
                <div className="mb-3 flex items-center justify-between border-b border-stone-800 pb-3">
                  <div className="flex items-center gap-2">
                    <D20Icon className="h-5 w-5 text-amber-400" />
                    <h2 className="font-display text-sm font-bold uppercase tracking-wider text-stone-100">
                      {room.isConnected ? "Sessão & Rolagens" : "Histórico de Rolagens"}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFeedDrawerOpen(false)}
                    className="rounded-lg border border-stone-800 bg-stone-900 px-2.5 py-1 text-xs font-semibold text-stone-300 hover:bg-stone-800"
                  >
                    Fechar (Esc)
                  </button>
                </div>
                <div className="min-h-0 flex-1">
                  <RollFeedPanel
                    entries={feed}
                    isRoomConnected={room.isConnected}
                    hiddenRollMode={hiddenRollMode}
                    onRollFormula={handleRollCustomFormula}
                    onSendChat={room.sendChatMessage}
                    onClearFeed={() => setFeed([])}
                  />
                </div>
              </aside>
            </div>
          )}

          {/* Mobile Bottom Navigation Bar */}
          <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-stone-800 bg-stone-950/95 px-1.5 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur lg:hidden">
            <div className="mx-auto flex max-w-lg items-center justify-around gap-1">
              {navTabs.map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex flex-1 flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[10px] font-bold transition ${
                      active
                        ? "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/40"
                        : "text-stone-400 hover:text-stone-200"
                    }`}
                  >
                    {tab.icon}
                    <span className="truncate">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </nav>
        </>
      )}
    </div>
  );
}
