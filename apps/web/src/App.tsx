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
  toggleEquipItem,
} from "@vellum/core";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AccountBar } from "./components/AccountBar.js";
import { BuffsEquipmentPanel } from "./components/BuffsEquipmentPanel.js";
import { CombatPanel } from "./components/CombatPanel.js";
import { GmPanel } from "./components/GmPanel.js";
import { InitiativeBanner } from "./components/InitiativeBanner.js";
import { LandingHome } from "./components/LandingHome.js";
import { RollFeedPanel } from "./components/RollFeedPanel.js";
import { RoomBarModal } from "./components/RoomBarModal.js";
import { SheetPanel } from "./components/SheetPanel.js";
import { StatusHeader } from "./components/StatusHeader.js";
import { useAuth } from "./hooks/useAuth.js";
import { useItemCatalog } from "./hooks/useItemCatalog.js";
import { useRoomSocket } from "./hooks/useRoomSocket.js";
import type { MobileTab, RollFeedEntry } from "./types.js";
import { hapticCritical, hapticTap, hapticTurn } from "./utils/haptics.js";

const STORAGE_KEY_CHAR = "vellum:v1:character";
const STORAGE_KEY_CLASSES = "vellum:v1:classes";

const PROF_CYCLE: ProficiencyLevel[] = ["none", "half", "proficient", "expertise"];

function loadSavedCharacter(): BaseCharacter {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_CHAR);
    if (raw) return JSON.parse(raw) as BaseCharacter;
  } catch {
    // fallback to demo character
  }
  return createDemoCharacter();
}

function loadSavedClasses(): Record<string, ClassDefinition> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_CLASSES);
    if (raw) return JSON.parse(raw) as Record<string, ClassDefinition>;
  } catch {
    // fallback to starter catalog
  }
  return STARTER_CLASS_CATALOG;
}

function formatNow(): string {
  return new Date().toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function App() {
  const auth = useAuth();
  const itemCatalog = useItemCatalog(auth.token);
  const [localCharacter, setLocalCharacter] = useState<BaseCharacter>(loadSavedCharacter);
  const [classCatalog, setClassCatalog] =
    useState<Record<string, ClassDefinition>>(loadSavedClasses);
  const [mobileTab, setMobileTab] = useState<MobileTab>("combat");
  const [desktopLeftTab, setDesktopLeftTab] = useState<"sheet" | "buffs" | "gm">("sheet");

  // Quick onboarding form when logged in with 0 characters
  const [firstCharName, setFirstCharName] = useState("");
  const [firstCharClass, setFirstCharClass] = useState("fighter");
  const [firstCharTemplate, setFirstCharTemplate] = useState<"blank" | "demo">("blank");

  const character = auth.user ? (auth.activeCharacter ?? localCharacter) : localCharacter;

  // Regra 80/20 state
  const [advantage, setAdvantage] = useState<AdvantageMode>("normal");
  const [situationalFormula, setSituationalFormula] = useState("");
  const [critDamageMode, setCritDamageMode] = useState(false);
  const [hiddenRollMode, setHiddenRollMode] = useState(false);

  // Isolated feed state
  const [feed, setFeed] = useState<RollFeedEntry[]>([]);

  const handleRemoteCharacterUpdate = useCallback(
    (updated: BaseCharacter) => {
      if (auth.user && auth.activeCharacter?.id === updated.id) {
        auth.saveCharacterDebounced(updated);
      } else {
        setLocalCharacter(updated);
      }
    },
    [auth.user, auth.activeCharacter?.id, auth.saveCharacterDebounced],
  );

  const handleRemoteHpDelta = useCallback(
    (_characterId: string, current: number, temp: number) => {
      if (auth.user && auth.activeCharacter) {
        auth.saveCharacterDebounced({
          ...auth.activeCharacter,
          hp: { ...auth.activeCharacter.hp, current, temp },
        });
      } else {
        setLocalCharacter((prev) => ({
          ...prev,
          hp: { ...prev.hp, current, temp },
        }));
      }
    },
    [auth.user, auth.activeCharacter, auth.saveCharacterDebounced],
  );

  const handleRoomFeedEvent = useCallback((event: RollFeedEntry) => {
    setFeed((prev) => [event, ...prev.slice(0, 99)]);
    if (event.kind === "roll" && event.result?.isCritical) {
      hapticCritical();
      if (event.subtitle === "Ataque") {
        setCritDamageMode(true);
      }
    }
  }, []);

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

  const isGm = room.session?.role === "gm";
  const effectiveCatalog = room.roomClassCatalog ?? classCatalog;

  const activeTurnActorId = room.combat.active
    ? room.combat.entries[room.combat.turnIndex]?.characterId
    : undefined;

  useEffect(() => {
    if (activeTurnActorId && activeTurnActorId === character.id) {
      hapticTurn();
    }
  }, [activeTurnActorId, character.id]);

  useEffect(() => {
    if (!isGm) {
      setHiddenRollMode(false);
      if (desktopLeftTab === "gm") setDesktopLeftTab("sheet");
      if (mobileTab === "gm") setMobileTab("combat");
    }
  }, [isGm, desktopLeftTab, mobileTab]);

  useEffect(() => {
    if (auth.user) return;
    try {
      localStorage.setItem(STORAGE_KEY_CHAR, JSON.stringify(localCharacter));
    } catch {
      // ignore quota errors
    }
  }, [auth.user, localCharacter]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_CLASSES, JSON.stringify(classCatalog));
    } catch {
      // ignore quota errors
    }
  }, [classCatalog]);

  const effective = useMemo(
    () =>
      computeEffectiveCharacter(DND5E_BASE_RULESET, character, { classCatalog: effectiveCatalog }),
    [character, effectiveCatalog],
  );

  const allEffects = useMemo(
    () => collectCharacterEffects(character, effectiveCatalog),
    [character, effectiveCatalog],
  );

  const activeBuffCount = character.activeEffects.filter((e) => e.enabled).length;

  const updateCharacterAndSync = (updater: (prev: BaseCharacter) => BaseCharacter) => {
    if (auth.user && auth.activeCharacter) {
      const next = updater(auth.activeCharacter);
      auth.saveCharacterDebounced(next);
      if (room.isConnected) {
        room.syncCharacter(next);
      }
      return;
    }

    setLocalCharacter((prev) => {
      const next = updater(prev);
      if (room.isConnected) {
        room.syncCharacter(next);
      }
      return next;
    });
  };

  const pushLocalRoll = (title: string, result: RollResult, subtitle?: string) => {
    setFeed((prev) => [
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: formatNow(),
        kind: "roll",
        senderName: character.name,
        title,
        subtitle,
        result,
      },
      ...prev.slice(0, 49),
    ]);
  };

  const getSituational = () => ({
    formula: situationalFormula.trim() || undefined,
    advantage,
  });

  // HP uses lightweight delta event when connected to a room
  const handleAdjustHp = (delta: number) => {
    const nextCurrent = Math.max(0, Math.min(effective.hp.max, character.hp.current + delta));
    const nextChar = { ...character, hp: { ...character.hp, current: nextCurrent } };
    if (auth.user && auth.activeCharacter) {
      auth.saveCharacterDebounced(nextChar);
    } else {
      setLocalCharacter(nextChar);
    }
    if (room.isConnected) {
      room.sendHpDelta(character.id, nextCurrent, character.hp.temp);
    }
  };

  const handleAdjustTempHp = (value: number) => {
    const nextTemp = Math.max(0, value);
    const nextChar = { ...character, hp: { ...character.hp, temp: nextTemp } };
    if (auth.user && auth.activeCharacter) {
      auth.saveCharacterDebounced(nextChar);
    } else {
      setLocalCharacter(nextChar);
    }
    if (room.isConnected) {
      room.sendHpDelta(character.id, character.hp.current, nextTemp);
    }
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

  const handleResetDemo = () => {
    const fresh = createDemoCharacter();
    if (auth.user && auth.activeCharacter) {
      const resetCopy = { ...fresh, id: auth.activeCharacter.id, name: auth.activeCharacter.name };
      auth.saveCharacterDebounced(resetCopy);
      if (room.isConnected) room.syncCharacter(resetCopy);
    } else {
      setLocalCharacter(fresh);
      if (room.isConnected) room.syncCharacter(fresh);
      else setFeed([]);
    }
    setClassCatalog(STARTER_CLASS_CATALOG);
    setAdvantage("normal");
    setSituationalFormula("");
    setCritDamageMode(false);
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
    setClassCatalog((prev) => ({ ...prev, [classDef.id]: classDef }));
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

  // Roll handlers: authoritative on server when in a room, local fallback in solo mode
  const handleRollAttack = (action: ActionDefinition) => {
    hapticTap();
    if (room.isConnected) {
      room.sendRollRequest({
        characterId: character.id,
        kind: "action_attack",
        targetId: action.id,
        hidden: isGm && hiddenRollMode,
        situational: getSituational(),
      });
      return;
    }

    const result = rollActionAttack(effective, character, action, {
      classCatalog: effectiveCatalog,
      situational: getSituational(),
    });
    if (result.isCritical) setCritDamageMode(true);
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
        hidden: isGm && hiddenRollMode,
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
    if (room.isConnected) {
      room.sendRollRequest({
        characterId: character.id,
        kind: "attribute",
        targetId: attributeId,
        hidden: isGm && hiddenRollMode,
        situational: getSituational(),
      });
      return;
    }

    const attrDef = DND5E_BASE_RULESET.attributes.find((a) => a.id === attributeId);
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
    if (room.isConnected) {
      room.sendRollRequest({
        characterId: character.id,
        kind: "save",
        targetId: attributeId,
        hidden: isGm && hiddenRollMode,
        situational: getSituational(),
      });
      return;
    }

    const attrDef = DND5E_BASE_RULESET.attributes.find((a) => a.id === attributeId);
    const result = rollSavingThrow(effective, allEffects, attributeId, {
      situational: getSituational(),
    });
    pushLocalRoll(`Salvaguarda: ${attrDef?.shortName ?? attributeId}`, result);
  };

  const handleRollSkill = (skillId: string) => {
    if (room.isConnected) {
      room.sendRollRequest({
        characterId: character.id,
        kind: "skill",
        targetId: skillId,
        hidden: isGm && hiddenRollMode,
        situational: getSituational(),
      });
      return;
    }

    const skillDef = DND5E_BASE_RULESET.skills.find((s) => s.id === skillId);
    const result = rollSkillCheck(effective, allEffects, skillId, {
      situational: getSituational(),
    });
    pushLocalRoll(skillDef?.name ?? skillId, result, "Perícia");
  };

  const handleRollInitiative = () => {
    if (room.isConnected) {
      room.sendRollRequest({
        characterId: character.id,
        kind: "initiative",
        hidden: isGm && hiddenRollMode,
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
    if (room.isConnected) {
      room.sendRollRequest({
        characterId: character.id,
        kind: "formula",
        expression,
        hidden: isGm && hiddenRollMode,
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

  if (auth.loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-stone-950 text-sm text-stone-400">
        Carregando Vellum…
      </div>
    );
  }

  if (!auth.user) {
    return <LandingHome onLogin={auth.login} onRegister={auth.register} />;
  }

  return (
    <div className="flex min-h-dvh flex-col bg-stone-950 text-stone-100">
      <RoomBarModal
        session={room.session}
        status={room.status}
        error={room.error}
        participants={room.participants}
        defaultUserName={auth.user?.displayName}
        accountSlot={
          <AccountBar
            user={auth.user}
            saving={auth.saving}
            characters={auth.characters}
            apiKeys={auth.apiKeys}
            activeCharacterId={auth.activeCharacterId}
            classCatalog={effectiveCatalog}
            onLogin={auth.login}
            onRegister={auth.register}
            onLogout={auth.logout}
            onSelectCharacter={(id) => {
              auth.selectCharacter(id);
              const found = auth.characters.find((c) => c.id === id);
              if (found && room.isConnected) room.syncCharacter(found);
            }}
            onCreateCharacter={async (opts) => {
              const created = await auth.createCharacter(opts);
              if (room.isConnected) room.syncCharacter(created);
              return created;
            }}
            onDeleteCharacter={auth.deleteCharacter}
            onCreateApiKey={auth.createApiKey}
            onRevokeApiKey={auth.revokeApiKey}
          />
        }
        onCreateRoom={room.createRoom}
        onJoinRoom={room.joinRoom}
        onLeaveRoom={room.leaveRoom}
      />

      <InitiativeBanner
        combat={room.combat}
        activeCharacterId={character.id}
        isGm={isGm}
        onNextTurn={room.gmNextTurn}
        onEndCombat={room.gmEndCombat}
      />

      {auth.user && !auth.loading && auth.characters.length === 0 ? (
        <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10">
          <div className="rounded-2xl border border-stone-800 bg-stone-900/80 p-5">
            <p className="text-xs font-bold uppercase tracking-wider text-amber-400">
              Bem-vindo, {auth.user.displayName}!
            </p>
            <h1 className="mt-1 text-xl font-bold text-stone-100">Crie sua primeira ficha</h1>
            <p className="mt-1 text-xs text-stone-400">
              Suas fichas ficam salvas na sua conta e acessíveis no PC ou celular.
            </p>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!firstCharName.trim()) return;
                const created = await auth.createCharacter({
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
                Criar Ficha e Começar
              </button>
            </form>
          </div>
        </main>
      ) : (
        <>
          <StatusHeader
            effective={effective}
            classCatalog={effectiveCatalog}
            activeBuffCount={activeBuffCount}
            onAdjustHp={handleAdjustHp}
            onAdjustTempHp={handleAdjustTempHp}
            onRest={handleRest}
            onResetDemo={handleResetDemo}
          />

          {/* Mobile quick toast of last roll when not on Feed tab */}
          {lastRoll?.result && mobileTab !== "feed" && (
            <button
              type="button"
              onClick={() => setMobileTab("feed")}
              className="mx-3 mt-2 flex items-center justify-between rounded-xl border border-stone-800 bg-stone-900/90 px-3 py-2 text-left lg:hidden"
            >
              <span className="truncate text-xs text-stone-300">
                Última ({lastRoll.senderName ?? character.name}):{" "}
                <strong className="text-stone-100">{lastRoll.title}</strong>
              </span>
              <span className="ml-2 font-mono text-base font-black text-amber-300">
                {lastRoll.result.total}
              </span>
            </button>
          )}

          {/* Main content: 1 column on Mobile (tabs), 3 columns on Desktop */}
          <main className="mx-auto w-full max-w-7xl flex-1 px-3 pb-24 pt-3 sm:px-4 lg:pb-6">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              {/* Column 1 (Desktop): Sheet + Buffs + GM switcher */}
              <div className="hidden lg:col-span-4 lg:flex lg:flex-col lg:gap-3">
                <div
                  className={`grid gap-1 rounded-xl border border-stone-800 bg-stone-900 p-1 ${
                    isGm ? "grid-cols-3" : "grid-cols-2"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setDesktopLeftTab("sheet")}
                    className={`rounded-lg py-1.5 text-xs font-bold transition ${
                      desktopLeftTab === "sheet"
                        ? "bg-stone-800 text-stone-100"
                        : "text-stone-400 hover:text-stone-200"
                    }`}
                  >
                    Ficha
                  </button>
                  <button
                    type="button"
                    onClick={() => setDesktopLeftTab("buffs")}
                    className={`rounded-lg py-1.5 text-xs font-bold transition ${
                      desktopLeftTab === "buffs"
                        ? "bg-stone-800 text-stone-100"
                        : "text-stone-400 hover:text-stone-200"
                    }`}
                  >
                    Buffs ({activeBuffCount})
                  </button>
                  {isGm && (
                    <button
                      type="button"
                      onClick={() => setDesktopLeftTab("gm")}
                      className={`rounded-lg py-1.5 text-xs font-bold transition ${
                        desktopLeftTab === "gm"
                          ? "bg-amber-500/20 text-amber-300"
                          : "text-stone-400 hover:text-amber-200"
                      }`}
                    >
                      Mestre
                    </button>
                  )}
                </div>

                {desktopLeftTab === "sheet" && (
                  <SheetPanel
                    ruleset={DND5E_BASE_RULESET}
                    base={character}
                    effective={effective}
                    classCatalog={effectiveCatalog}
                    onRollAttribute={handleRollAttribute}
                    onRollSave={handleRollSave}
                    onRollSkill={handleRollSkill}
                    onUpdateAttributeBase={handleUpdateAttributeBase}
                    onCycleSkillProficiency={handleCycleSkillProficiency}
                    onChangeClassLevel={handleChangeClassLevel}
                    onAddClassToCharacter={handleAddClassToCharacter}
                    onCreateCustomClass={handleCreateCustomClass}
                  />
                )}
                {desktopLeftTab === "buffs" && (
                  <BuffsEquipmentPanel
                    effects={character.activeEffects}
                    equipment={character.equipment ?? []}
                    catalogItems={itemCatalog.items}
                    strScore={effective.attributes.str?.score ?? 10}
                    currentUsername={auth.user?.username}
                    onToggleEffect={handleToggleEffect}
                    onRemoveEffect={handleRemoveEffect}
                    onAddEffect={handleAddEffect}
                    onToggleEquipment={handleToggleEquipment}
                    onRemoveEquipment={handleRemoveEquipment}
                    onAddEquipment={handleAddEquipment}
                    onCreateCatalogItem={itemCatalog.createItem}
                    onDeleteCatalogItem={itemCatalog.deleteItem}
                  />
                )}
                {desktopLeftTab === "gm" && isGm && (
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
              </div>

              {/* Column 2 (Desktop): Combat / Mobile active tab */}
              <div className="lg:col-span-4">
                <div className="hidden lg:block">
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
                </div>

                {/* Mobile views */}
                <div className="lg:hidden">
                  {mobileTab === "combat" && (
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
                  {mobileTab === "sheet" && (
                    <SheetPanel
                      ruleset={DND5E_BASE_RULESET}
                      base={character}
                      effective={effective}
                      classCatalog={effectiveCatalog}
                      onRollAttribute={handleRollAttribute}
                      onRollSave={handleRollSave}
                      onRollSkill={handleRollSkill}
                      onUpdateAttributeBase={handleUpdateAttributeBase}
                      onCycleSkillProficiency={handleCycleSkillProficiency}
                      onChangeClassLevel={handleChangeClassLevel}
                      onAddClassToCharacter={handleAddClassToCharacter}
                      onCreateCustomClass={handleCreateCustomClass}
                    />
                  )}
                  {mobileTab === "buffs" && (
                    <BuffsEquipmentPanel
                      effects={character.activeEffects}
                      equipment={character.equipment ?? []}
                      catalogItems={itemCatalog.items}
                      strScore={effective.attributes.str?.score ?? 10}
                      currentUsername={auth.user?.username}
                      onToggleEffect={handleToggleEffect}
                      onRemoveEffect={handleRemoveEffect}
                      onAddEffect={handleAddEffect}
                      onToggleEquipment={handleToggleEquipment}
                      onRemoveEquipment={handleRemoveEquipment}
                      onAddEquipment={handleAddEquipment}
                      onCreateCatalogItem={itemCatalog.createItem}
                      onDeleteCatalogItem={itemCatalog.deleteItem}
                    />
                  )}
                  {mobileTab === "feed" && (
                    <RollFeedPanel
                      entries={feed}
                      isRoomConnected={room.isConnected}
                      hiddenRollMode={hiddenRollMode}
                      onRollFormula={handleRollCustomFormula}
                      onSendChat={room.sendChatMessage}
                      onClearFeed={() => setFeed([])}
                    />
                  )}
                  {mobileTab === "gm" && isGm && (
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
                </div>
              </div>

              {/* Column 3 (Desktop): Roll Feed / Room Chat */}
              <div className="hidden lg:col-span-4 lg:block">
                <RollFeedPanel
                  entries={feed}
                  isRoomConnected={room.isConnected}
                  hiddenRollMode={hiddenRollMode}
                  onRollFormula={handleRollCustomFormula}
                  onSendChat={room.sendChatMessage}
                  onClearFeed={() => setFeed([])}
                />
              </div>
            </div>
          </main>

          {/* Mobile Bottom Navigation Bar */}
          <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-stone-800 bg-stone-950/95 px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur lg:hidden">
            <div className={`mx-auto grid max-w-md gap-1 ${isGm ? "grid-cols-5" : "grid-cols-4"}`}>
              {(
                [
                  { id: "combat", label: "Combate" },
                  { id: "sheet", label: "Ficha" },
                  { id: "buffs", label: `Buffs (${activeBuffCount})` },
                  { id: "feed", label: `Sala (${feed.length})` },
                  ...(isGm ? ([{ id: "gm", label: "Mestre" }] as const) : []),
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMobileTab(tab.id)}
                  className={`rounded-xl py-2 text-xs font-bold transition ${
                    mobileTab === tab.id
                      ? "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/40"
                      : "text-stone-400 hover:text-stone-200"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </nav>
        </>
      )}
    </div>
  );
}
