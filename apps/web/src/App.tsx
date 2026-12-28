import {
  type ActionDefinition,
  type AdvantageMode,
  type BaseCharacter,
  type CatalogRace,
  type CharacterClassCollectionState,
  type CharacterFeat,
  type CharacterNote,
  type CharacterProficiencies,
  type CharacterSpell,
  type ClassDefinition,
  type CompanionEntry,
  type CurrencyWallet,
  DND5E_BASE_RULESET,
  type Effect,
  type EquipmentItem,
  type InventoryItem,
  type ProficiencyLevel,
  type ResourceState,
  type RollResult,
  STARTER_CLASS_CATALOG,
  type SpellcastingConfig,
  type ToolProficiencyEntry,
  addCollectionDose,
  applyCastSpellState,
  applyRaceToCharacter,
  applyRestToClassCollections,
  applyRestToResources,
  applyRestToSpellEffects,
  catalogSpellToCharacterSpell,
  clearSpellConcentration,
  collectCharacterActions,
  collectCharacterEffects,
  computeEffectiveCharacter,
  consumeCollectionDose,
  consumeSpellSlot,
  createDemoCharacter,
  endSpellEffect,
  evaluateFormula,
  fixedHitDieGain,
  getAvailableClassCollections,
  getAvailableRollTables,
  isHealingAction,
  restoreSpellSlotsOnRest,
  rollActionAttack,
  rollActionDamage,
  rollD20,
  rollFormulaExpression,
  rollHitDieValue,
  rollSavingThrow,
  rollSkillCheck,
  rollSpellAttack,
  rollSpellDamageOrHeal,
  rollToolCheck,
  syncCharacterWithClasses,
  syncHpLevelGains,
  syncItemGrantedSpells,
  toggleAttuneItem,
  toggleEquipItem,
} from "@vellum/core";
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccountBar } from "./components/AccountBar.js";
import { BuffsPanel } from "./components/BuffsPanel.js";
import { CalculatorModal } from "./components/CalculatorModal.js";
import { CampaignHub } from "./components/CampaignHub.js";
import { CampaignSettingsPanel } from "./components/CampaignSettingsPanel.js";
import { ClassDiceModal } from "./components/ClassDiceModal.js";
import { CombatPanel, type DamageRollOverrides } from "./components/CombatPanel.js";
import { ErrorBoundary } from "./components/ErrorBoundary.js";
import { HpManagerModal } from "./components/HpManagerModal.js";
import { InitiativeBanner } from "./components/InitiativeBanner.js";
import { LandingHome } from "./components/LandingHome.js";
import { RollFeedContainer } from "./components/RollFeedContainer.js";
import { SheetPanel } from "./components/SheetPanel.js";
import { StatusHeader } from "./components/StatusHeader.js";
import { formatDamageTypePt } from "./i18n.js";

const ArmorCatalogSection = lazy(() =>
  import("./components/ArmorCatalogSection.js").then((m) => ({ default: m.ArmorCatalogSection })),
);
const CampaignTablePanel = lazy(() =>
  import("./components/CampaignTablePanel.js").then((m) => ({ default: m.CampaignTablePanel })),
);
const ClassCollectionsPanel = lazy(() =>
  import("./components/ClassCollectionsPanel.js").then((m) => ({
    default: m.ClassCollectionsPanel,
  })),
);
const ClassesPanel = lazy(() =>
  import("./components/ClassesPanel.js").then((m) => ({ default: m.ClassesPanel })),
);
const FeatsPanel = lazy(() =>
  import("./components/FeatsPanel.js").then((m) => ({ default: m.FeatsPanel })),
);
const GmPanel = lazy(() => import("./components/GmPanel.js").then((m) => ({ default: m.GmPanel })));
const InventoryPanel = lazy(() =>
  import("./components/InventoryPanel.js").then((m) => ({ default: m.InventoryPanel })),
);
const ProficienciesPanel = lazy(() =>
  import("./components/ProficienciesPanel.js").then((m) => ({ default: m.ProficienciesPanel })),
);
const RacesPanel = lazy(() =>
  import("./components/RacesPanel.js").then((m) => ({ default: m.RacesPanel })),
);
const SpellsPanel = lazy(() =>
  import("./components/SpellsPanel.js").then((m) => ({ default: m.SpellsPanel })),
);
import {
  CrownIcon,
  D20Icon,
  SheetIcon,
  ShieldIcon,
  SparklesIcon,
  SwordIcon,
} from "./components/VellumIcons.js";
import { useAuth } from "./hooks/useAuth.js";
import { type InspectedCharacterPayload, useCampaignHubData } from "./hooks/useCampaignHubData.js";
import { useCampaigns } from "./hooks/useCampaigns.js";
import { useClassCatalog } from "./hooks/useClassCatalog.js";
import { useFeatCatalog } from "./hooks/useFeatCatalog.js";
import { useItemCatalog } from "./hooks/useItemCatalog.js";
import { useMonsterCatalog } from "./hooks/useMonsterCatalog.js";
import { useRaceCatalog } from "./hooks/useRaceCatalog.js";
import { useRoomSocket } from "./hooks/useRoomSocket.js";
import { useSpellCatalog } from "./hooks/useSpellCatalog.js";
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
  const spellCatalog = useSpellCatalog(auth.token);
  const featCatalog = useFeatCatalog(auth.token);
  const raceCatalog = useRaceCatalog(auth.token);
  const classCatalog = useClassCatalog(auth.token);
  const monsterCatalog = useMonsterCatalog(auth.token);

  const [activeTab, setActiveTab] = useState<MainTab>("sheet");
  const [sheetSubTab, setSheetSubTab] = useState<
    "core" | "classes" | "race" | "feats" | "proficiencies"
  >("core");
  const [equipSubTab, setEquipSubTab] = useState<"gear" | "bag" | "companions" | "notes">("gear");
  const [campaignSettingsOpen, setCampaignSettingsOpen] = useState(false);
  const [hpModalOpen, setHpModalOpen] = useState(false);
  const [classDiceModalOpen, setClassDiceModalOpen] = useState(false);
  const [calcOpen, setCalcOpen] = useState(false);
  const [feedDrawerOpen, setFeedDrawerOpen] = useState(false);
  const [inspectedCharacter, setInspectedCharacter] = useState<InspectedCharacterPayload | null>(
    null,
  );

  // Quick onboarding form when logged in with 0 characters in the active campaign
  const [firstCharName, setFirstCharName] = useState("");

  const activeCampaign = campaigns.activeCampaign;
  const hubData = useCampaignHubData(auth.token, activeCampaign?.id ?? null);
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

  const activeInspected =
    inspectedCharacter && inspectedCharacter.character.campaignId === activeCampaign?.id
      ? inspectedCharacter
      : null;
  const isReadOnly = Boolean(activeInspected);
  const fallbackDemo = useMemo(() => createDemoCharacter(), []);
  const character = activeInspected?.character ?? activeCampaignChar ?? fallbackDemo;

  // Regra 80/20 state
  const [advantage, setAdvantage] = useState<AdvantageMode>("normal");
  const [situationalAttack, setSituationalAttack] = useState("");
  const [situationalDamage, setSituationalDamage] = useState("");
  const [critMultiplier, setCritMultiplier] = useState<1 | 2 | 3>(1);
  const [maximizeDice, setMaximizeDice] = useState(false);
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
            setCritMultiplier(2);
          }
        }
      }
    },
    [showRollToast],
  );

  const handleRoomFeedSnapshot = useCallback((events: RollFeedEntry[]) => {
    setFeed(events);
  }, []);

  const lastScopeRefreshRef = useRef<Record<string, number>>({});
  const refreshScope = useCallback(
    (scope: string, minIntervalMs = 400) => {
      const now = Date.now();
      const last = lastScopeRefreshRef.current[scope] ?? 0;
      if (now - last < minIntervalMs) return;
      lastScopeRefreshRef.current[scope] = now;

      switch (scope) {
        case "notes":
          void hubData.refreshNotes();
          break;
        case "characters":
          void hubData.refreshCharacters();
          void auth.refreshCharacters();
          break;
        case "campaign":
          void campaigns.refresh();
          break;
        case "items":
          void itemCatalog.refresh();
          break;
        case "spells":
          void spellCatalog.refresh();
          break;
        case "classes":
          void classCatalog.refresh();
          break;
        case "races":
          void raceCatalog.refresh();
          break;
        case "feats":
          void featCatalog.refresh();
          break;
        case "monsters":
          void monsterCatalog.refresh();
          break;
      }
    },
    [
      hubData.refreshNotes,
      hubData.refreshCharacters,
      auth.refreshCharacters,
      campaigns.refresh,
      itemCatalog.refresh,
      spellCatalog.refresh,
      classCatalog.refresh,
      raceCatalog.refresh,
      featCatalog.refresh,
      monsterCatalog.refresh,
    ],
  );

  const handleRoomInvalidate = useCallback(
    (scope: string) => {
      refreshScope(scope, 400);
    },
    [refreshScope],
  );

  const refreshActiveTabScopes = useCallback(
    (minIntervalMs: number) => {
      if (!auth.token) return;
      switch (activeTab) {
        case "table":
          refreshScope("notes", minIntervalMs);
          refreshScope("characters", minIntervalMs);
          refreshScope("campaign", minIntervalMs);
          break;
        case "equipment":
          refreshScope("items", minIntervalMs);
          break;
        case "spells":
          refreshScope("spells", minIntervalMs);
          break;
        case "collections":
          refreshScope("classes", minIntervalMs);
          refreshScope("spells", minIntervalMs);
          break;
        case "gm":
          refreshScope("monsters", minIntervalMs);
          refreshScope("campaign", minIntervalMs);
          break;
        case "sheet":
          if (sheetSubTab === "classes") refreshScope("classes", minIntervalMs);
          else if (sheetSubTab === "race") refreshScope("races", minIntervalMs);
          else if (sheetSubTab === "feats") refreshScope("feats", minIntervalMs);
          else refreshScope("campaign", minIntervalMs);
          break;
      }
    },
    [auth.token, activeTab, sheetSubTab, refreshScope],
  );

  useEffect(() => {
    refreshActiveTabScopes(5_000);
  }, [refreshActiveTabScopes]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        refreshActiveTabScopes(5_000);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [refreshActiveTabScopes]);

  const room = useRoomSocket({
    character,
    onRemoteCharacterUpdate: handleRemoteCharacterUpdate,
    onRemoteHpDelta: handleRemoteHpDelta,
    onFeedEvent: handleRoomFeedEvent,
    onFeedSnapshot: handleRoomFeedSnapshot,
    onInvalidate: handleRoomInvalidate,
  });

  const isGmInSession = room.isConnected ? room.session?.role === "gm" : isCampaignGm;
  const activeRuleset = useMemo(() => {
    const base = activeCampaign?.ruleset ?? DND5E_BASE_RULESET;
    const extraFromSettings = (
      activeCampaign?.settings as
        | {
            extraSkills?: Array<{
              id: string;
              name?: string;
              defaultAttribute?: string;
              ability?: string;
            }>;
          }
        | undefined
    )?.extraSkills;
    const mergedSkills = base.skills.map((s) => ({
      ...s,
      defaultAttribute: (s.defaultAttribute ?? "cha").toLowerCase(),
    }));
    for (const sk of extraFromSettings ?? []) {
      if (sk?.id && !mergedSkills.some((s) => s.id === sk.id)) {
        const skNameNorm = (sk.name || sk.id).trim().toLowerCase();
        const sameNameIdx = mergedSkills.findIndex(
          (s) => s.name.trim().toLowerCase() === skNameNorm,
        );
        const normalizedSk = {
          id: sk.id,
          name: sk.name || sk.id,
          defaultAttribute: (sk.defaultAttribute ?? sk.ability ?? "cha").toLowerCase(),
        };
        if (sameNameIdx >= 0) {
          // Prefer the ID that actually has proficiency set on the current character
          const existingId = mergedSkills[sameNameIdx]?.id;
          const existingHasProf = Boolean(
            existingId && character.skills[existingId] && character.skills[existingId] !== "none",
          );
          const extraHasProf = Boolean(
            character.skills[sk.id] && character.skills[sk.id] !== "none",
          );
          if (extraHasProf && !existingHasProf) {
            mergedSkills[sameNameIdx] = normalizedSk;
          }
        } else {
          mergedSkills.push(normalizedSk);
        }
      }
    }
    return { ...base, skills: mergedSkills };
  }, [activeCampaign?.ruleset, activeCampaign?.settings, character.skills]);
  const effectiveCatalog = useMemo(() => {
    const merged: Record<string, ClassDefinition> = {
      ...STARTER_CLASS_CATALOG,
      ...(room.roomClassCatalog ?? {}),
      ...(activeCampaign?.classCatalog ?? {}),
    };
    for (const cls of classCatalog.classes) {
      merged[cls.id] = cls;
    }
    return merged;
  }, [room.roomClassCatalog, activeCampaign?.classCatalog, classCatalog.classes]);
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

  // Auto-refresh global items/spells catalogs if empty when opening their tabs
  useEffect(() => {
    if (activeTab === "equipment" && itemCatalog.items.length === 0 && !itemCatalog.loading) {
      void itemCatalog.refresh();
    }
    if (activeTab === "spells" && spellCatalog.spells.length === 0 && !spellCatalog.loading) {
      void spellCatalog.refresh();
    }
    if (
      activeTab === "sheet" &&
      sheetSubTab === "feats" &&
      featCatalog.feats.length === 0 &&
      !featCatalog.loading
    ) {
      void featCatalog.refresh();
    }
    if (
      activeTab === "sheet" &&
      sheetSubTab === "race" &&
      raceCatalog.races.length === 0 &&
      !raceCatalog.loading
    ) {
      void raceCatalog.refresh();
    }
    if (
      activeTab === "sheet" &&
      sheetSubTab === "classes" &&
      classCatalog.classes.length === 0 &&
      !classCatalog.loading
    ) {
      void classCatalog.refresh();
    }
  }, [
    activeTab,
    sheetSubTab,
    itemCatalog.items.length,
    itemCatalog.loading,
    itemCatalog.refresh,
    spellCatalog.spells.length,
    spellCatalog.loading,
    spellCatalog.refresh,
    featCatalog.feats.length,
    featCatalog.loading,
    featCatalog.refresh,
    raceCatalog.races.length,
    raceCatalog.loading,
    raceCatalog.refresh,
    classCatalog.classes.length,
    classCatalog.loading,
    classCatalog.refresh,
  ]);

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
        proficiencyMode: activeCampaign?.settings.proficiencyMode,
      }),
    [
      activeRuleset,
      character,
      effectiveCatalog,
      activeCampaign?.settings.defaultMaxAttunements,
      activeCampaign?.settings.proficiencyMode,
    ],
  );

  const allEffects = useMemo(
    () => collectCharacterEffects(character, effectiveCatalog),
    [character, effectiveCatalog],
  );

  const combatActions = useMemo(
    () => collectCharacterActions(character, effectiveCatalog),
    [character, effectiveCatalog],
  );
  const availableCollections = useMemo(
    () => getAvailableClassCollections(character, effectiveCatalog, spellCatalog.spells),
    [character, effectiveCatalog, spellCatalog.spells],
  );
  const availableRollTables = useMemo(
    () => getAvailableRollTables(character, effectiveCatalog),
    [character, effectiveCatalog],
  );

  const activeBuffCount = character.activeEffects.filter((e) => e.enabled).length;

  const updateCharacterAndSync = (updater: (prev: BaseCharacter) => BaseCharacter) => {
    if (isReadOnly || !activeCampaignChar) return;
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
    formula: situationalAttack.trim() || undefined,
    advantage,
  });

  const handleAdjustHp = (delta: number) => {
    if (isReadOnly || !activeCampaignChar) return;
    let nextTemp = activeCampaignChar.hp.temp;
    let nextCurrent = activeCampaignChar.hp.current;
    if (delta < 0) {
      const dmg = Math.abs(delta);
      const absorbed = Math.min(nextTemp, dmg);
      nextTemp -= absorbed;
      nextCurrent = Math.max(0, nextCurrent - (dmg - absorbed));
    } else {
      nextCurrent = Math.min(effective.hp.max, nextCurrent + delta);
    }
    const nextChar = {
      ...activeCampaignChar,
      hp: { ...activeCampaignChar.hp, current: nextCurrent, temp: nextTemp },
    };
    auth.saveCharacterDebounced(nextChar);
    if (room.isConnected) {
      room.sendHpDelta(activeCampaignChar.id, nextCurrent, nextTemp);
    }
  };

  const handleUpdateHpConfig = (nextHp: BaseCharacter["hp"]) => {
    updateCharacterAndSync((prev) => ({ ...prev, hp: nextHp }));
  };

  const handleAdjustTempHp = (value: number) => {
    if (isReadOnly || !activeCampaignChar) return;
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
    const restResult = applyRestToResources(
      character.resources,
      effective.resources,
      type,
      effective.variables,
    );
    updateCharacterAndSync((prev) => {
      const rested = applyRestToSpellEffects(prev, type);
      return {
        ...rested,
        hp: type === "long_rest" ? { ...rested.hp, current: effective.hp.max } : rested.hp,
        spellcasting: rested.spellcasting
          ? restoreSpellSlotsOnRest(rested.spellcasting, type)
          : rested.spellcasting,
        classCollections: applyRestToClassCollections(rested, effectiveCatalog, type),
        resources: restResult.resources,
      };
    });

    if (restResult.recharged.length > 0) {
      const summary = restResult.recharged
        .map((r) => `${r.name}: ${r.before}→${r.after}${r.formula ? ` (${r.formula})` : ""}`)
        .join(" • ");
      const entry: RollFeedEntry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: formatNow(),
        kind: "system",
        senderName: character.name,
        message: `${type === "long_rest" ? "Descanso Longo" : "Descanso Curto"}: ${summary}`,
      };
      setFeed((prev) => [entry, ...prev.slice(0, 49)]);
    }
  };

  const handleToggleResourcePip = (resourceId: string, nextCurrent: number) => {
    updateCharacterAndSync((prev) => ({
      ...prev,
      resources: prev.resources.map((res) =>
        res.id === resourceId ? { ...res, current: nextCurrent } : res,
      ),
    }));
  };

  const handleAddResource = (resource: ResourceState) => {
    updateCharacterAndSync((prev) => ({
      ...prev,
      resources: [...prev.resources, resource],
    }));
  };

  const handleRemoveResource = (resourceId: string) => {
    updateCharacterAndSync((prev) => ({
      ...prev,
      resources: prev.resources.filter((r) => r.id !== resourceId),
    }));
  };

  // Inventory, Currency, Companions & Notes handlers
  const handleUpdateCurrency = (next: CurrencyWallet) => {
    updateCharacterAndSync((prev) => ({ ...prev, currency: next }));
  };

  const handleAddInventoryItem = (item: InventoryItem) => {
    updateCharacterAndSync((prev) => ({
      ...prev,
      inventory: [item, ...(prev.inventory ?? [])],
    }));
  };

  const handleAdjustInventoryQty = (itemId: string, delta: number) => {
    updateCharacterAndSync((prev) => ({
      ...prev,
      inventory: (prev.inventory ?? []).map((i) =>
        i.id === itemId ? { ...i, quantity: Math.max(0, i.quantity + delta) } : i,
      ),
    }));
  };

  const handleRemoveInventoryItem = (itemId: string) => {
    updateCharacterAndSync((prev) => ({
      ...prev,
      inventory: (prev.inventory ?? []).filter((i) => i.id !== itemId),
    }));
  };

  const handleUseInventoryItemRoll = (item: InventoryItem) => {
    if (!item.rollFormula || item.quantity <= 0) return;
    handleAdjustInventoryQty(item.id, -1);
    hapticTap();
    const subtitle = item.damageType
      ? `Item (${formatDamageTypePt(item.damageType)})`
      : "Consumível";
    if (room.isConnected) {
      room.sendRollRequest({
        characterId: character.id,
        kind: "formula",
        expression: item.rollFormula,
        title: item.name,
        subtitle,
        hidden: isGmInSession && hiddenRollMode,
      });
      return;
    }
    const evaluated = evaluateFormula(item.rollFormula, {
      context: effective.variables,
      diceVars: effective.diceVars,
    });
    pushLocalRoll(
      item.name,
      {
        total: Math.floor(evaluated.total),
        expression: evaluated.expression,
        tags: ["consumable", item.category],
        dice: evaluated.dice,
        steps: [
          {
            source: "inventory",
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
      },
      subtitle,
    );
  };

  const handleAddCompanion = (comp: CompanionEntry) => {
    updateCharacterAndSync((prev) => ({
      ...prev,
      companions: [comp, ...(prev.companions ?? [])],
    }));
  };

  const handleUpdateCompanionStatus = (id: string, status: CompanionEntry["status"]) => {
    updateCharacterAndSync((prev) => ({
      ...prev,
      companions: (prev.companions ?? []).map((c) => (c.id === id ? { ...c, status } : c)),
    }));
  };

  const handleRemoveCompanion = (id: string) => {
    updateCharacterAndSync((prev) => ({
      ...prev,
      companions: (prev.companions ?? []).filter((c) => c.id !== id),
    }));
  };

  const handleUpsertNote = (note: CharacterNote) => {
    updateCharacterAndSync((prev) => ({
      ...prev,
      notes: [note, ...(prev.notes ?? []).filter((n) => n.id !== note.id)],
    }));
  };

  const handleRemoveNote = (id: string) => {
    updateCharacterAndSync((prev) => ({
      ...prev,
      notes: (prev.notes ?? []).filter((n) => n.id !== id),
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
      if (updated.length === 0) {
        return {
          ...prev,
          classes: [],
          hp: {
            ...prev.hp,
            current: 0,
            maxBase: 0,
            levelGains: [],
          },
        };
      }

      const mode = prev.hp.mode ?? "manual";
      const hitDie = effectiveCatalog[classId]?.hitDie ?? 8;
      const conMod = effective.attributes.con?.mod ?? 0;

      if (mode === "fixed" || mode === "rolled") {
        const nextGains = syncHpLevelGains(updated, prev.hp.levelGains, effectiveCatalog, {
          rollNewLevels: mode === "rolled",
        });
        const hpGain =
          delta > 0
            ? Math.max(
                1,
                (mode === "rolled"
                  ? (nextGains[nextGains.length - 1]?.roll ?? rollHitDieValue(hitDie))
                  : fixedHitDieGain(hitDie)) + conMod,
              )
            : 0;
        return syncCharacterWithClasses(
          {
            ...prev,
            classes: updated,
            hp: {
              ...prev.hp,
              levelGains: nextGains,
              current: Math.max(0, prev.hp.current + hpGain),
            },
          },
          effectiveCatalog,
        );
      }

      // Manual mode: also bump maxBase by fixed average when leveling up so players aren't stuck
      const manualDelta = delta > 0 ? Math.max(1, fixedHitDieGain(hitDie) + conMod) : 0;
      return syncCharacterWithClasses(
        {
          ...prev,
          classes: updated,
          hp: {
            ...prev.hp,
            maxBase: Math.max(1, prev.hp.maxBase + manualDelta),
            current: Math.max(0, prev.hp.current + manualDelta),
          },
        },
        effectiveCatalog,
      );
    });
  };

  const handleAddClassToCharacter = (classId: string) => {
    updateCharacterAndSync((prev) => {
      if (prev.classes.some((c) => c.classId === classId)) return prev;
      const isFirstClass = prev.classes.length === 0;
      const updated = [...prev.classes, { classId, level: 1 }];
      const mode = prev.hp.mode ?? "fixed";
      const hitDie = effectiveCatalog[classId]?.hitDie ?? 8;
      const conMod = effective.attributes.con?.mod ?? 0;

      if (mode === "fixed" || mode === "rolled") {
        const nextGains = syncHpLevelGains(updated, prev.hp.levelGains, effectiveCatalog, {
          rollNewLevels: mode === "rolled",
        });
        const hpGain = isFirstClass
          ? Math.max(1, hitDie + conMod)
          : Math.max(
              1,
              (mode === "rolled"
                ? (nextGains[nextGains.length - 1]?.roll ?? rollHitDieValue(hitDie))
                : fixedHitDieGain(hitDie)) + conMod,
            );
        return syncCharacterWithClasses(
          {
            ...prev,
            classes: updated,
            hp: {
              ...prev.hp,
              levelGains: nextGains,
              current: isFirstClass ? hpGain : prev.hp.current + hpGain,
            },
          },
          effectiveCatalog,
        );
      }

      const manualDelta = isFirstClass
        ? Math.max(1, hitDie + conMod)
        : Math.max(1, fixedHitDieGain(hitDie) + conMod);
      return syncCharacterWithClasses(
        {
          ...prev,
          classes: updated,
          hp: {
            ...prev.hp,
            maxBase: isFirstClass ? manualDelta : Math.max(1, prev.hp.maxBase + manualDelta),
            current: isFirstClass ? manualDelta : prev.hp.current + manualDelta,
          },
        },
        effectiveCatalog,
      );
    });
  };

  const handleSelectSubclass = (classId: string, subclassId: string | undefined) => {
    updateCharacterAndSync((prev) =>
      syncCharacterWithClasses(
        {
          ...prev,
          classes: prev.classes.map((c) => (c.classId === classId ? { ...c, subclassId } : c)),
        },
        effectiveCatalog,
      ),
    );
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
    updateCharacterAndSync((prev) =>
      syncItemGrantedSpells(
        {
          ...prev,
          equipment: toggleEquipItem(prev.equipment ?? [], itemId),
        },
        spellCatalog.spells,
      ),
    );
  };

  const handleToggleAttunement = (itemId: string): string | null => {
    const res = toggleAttuneItem(character.equipment ?? [], itemId, effective.attunement.max);
    if (res.error === "attunement_limit_reached") {
      return `Limite de sintonização atingido (${effective.attunement.used}/${effective.attunement.max}). Desintonize outro item ou ajuste o limite.`;
    }
    updateCharacterAndSync((prev) =>
      syncItemGrantedSpells(
        {
          ...prev,
          equipment: toggleAttuneItem(prev.equipment ?? [], itemId, effective.attunement.max)
            .equipment,
        },
        spellCatalog.spells,
      ),
    );
    return null;
  };

  const handleUpdateMaxAttunements = (nextMax: number) => {
    updateCharacterAndSync((prev) => ({
      ...prev,
      maxAttunements: Math.max(1, Math.min(10, nextMax)),
    }));
  };

  const handleRemoveEquipment = (itemId: string) => {
    updateCharacterAndSync((prev) =>
      syncItemGrantedSpells(
        {
          ...prev,
          equipment: (prev.equipment ?? []).filter((item) => item.id !== itemId),
        },
        spellCatalog.spells,
      ),
    );
  };

  const handleAddEquipment = (item: EquipmentItem, equipImmediately = false) => {
    updateCharacterAndSync((prev) => {
      let next = [item, ...(prev.equipment ?? [])];
      if (equipImmediately) {
        next = toggleEquipItem(next, item.id);
      }
      return syncItemGrantedSpells({ ...prev, equipment: next }, spellCatalog.spells);
    });
  };

  // Race handlers
  const handleSelectRace = (
    race: CatalogRace,
    choices?: { selectedAbilities?: string[]; selectedSpellIds?: string[] },
  ): string | null => {
    const prevSpellIds = new Set((character.spells ?? []).map((s) => s.catalogSpellId));
    const prevResIds = new Set((character.resources ?? []).map((r) => r.id));

    const preview = applyRaceToCharacter(character, race, {
      catalogSpells: spellCatalog.spells,
      selectedAbilities: choices?.selectedAbilities,
      selectedSpellIds: choices?.selectedSpellIds,
    });
    const addedSpells = (preview.spells ?? [])
      .filter((s) => s.catalogSpellId && !prevSpellIds.has(s.catalogSpellId))
      .map((s) => s.name);
    const addedResources = (preview.resources ?? [])
      .filter((r) => !prevResIds.has(r.id))
      .map((r) => r.name);

    updateCharacterAndSync((prev) =>
      applyRaceToCharacter(prev, race, {
        catalogSpells: spellCatalog.spells,
        selectedAbilities: choices?.selectedAbilities,
        selectedSpellIds: choices?.selectedSpellIds,
      }),
    );

    const extras: string[] = [];
    if (addedSpells.length > 0) extras.push(`magias: ${addedSpells.join(", ")}`);
    if (addedResources.length > 0) extras.push(`recursos: ${addedResources.join(", ")}`);
    return extras.length > 0
      ? `Raça "${race.name}" aplicada (${extras.join(" • ")}).`
      : `Raça "${race.name}" aplicada à ficha.`;
  };

  const handleToggleRaceTrait = (traitId: string) => {
    updateCharacterAndSync((prev) => ({
      ...prev,
      raceTraits: (prev.raceTraits ?? []).map((t) =>
        t.id === traitId ? { ...t, enabled: t.enabled === false } : t,
      ),
    }));
  };

  // Feat handlers (integrates with stats, HP, resources, and granted spells!)
  const handleAddFeat = (feat: CharacterFeat): string | null => {
    const addedSpellNames: string[] = [];
    let addedResourceName: string | null = null;

    updateCharacterAndSync((prev) => {
      const nextFeats = [feat, ...(prev.feats ?? [])];
      let nextSpells = prev.spells ?? [];
      let nextSpellcasting = prev.spellcasting;
      let nextResources = prev.resources;

      if (feat.grantedSpellIds && feat.grantedSpellIds.length > 0) {
        if (!nextSpellcasting) {
          nextSpellcasting = { ability: "cha", slots: [] };
        }
        for (const spellId of feat.grantedSpellIds) {
          const alreadyHas = nextSpells.some((s) => s.catalogSpellId === spellId);
          if (alreadyHas) continue;
          const catalogMatch = spellCatalog.spells.find((s) => s.id === spellId);
          if (catalogMatch) {
            const charSpell = catalogSpellToCharacterSpell(catalogMatch, { prepared: true });
            charSpell.alwaysPrepared = true;
            nextSpells = [charSpell, ...nextSpells];
            addedSpellNames.push(catalogMatch.name);
          }
        }
      }

      if (feat.grantedResource) {
        const resDef = feat.grantedResource;
        if (!nextResources.some((r) => r.id === resDef.id)) {
          const initialMax = Number.parseInt(resDef.maxFormula, 10) || 1;
          nextResources = [
            ...nextResources,
            {
              id: resDef.id,
              name: resDef.name,
              current: initialMax,
              maxFormula: resDef.maxFormula,
              resetOn: resDef.resetOn,
            },
          ];
          addedResourceName = resDef.name;
        }
      }

      return {
        ...prev,
        feats: nextFeats,
        spells: nextSpells,
        spellcasting: nextSpellcasting,
        resources: nextResources,
      };
    });

    const extras: string[] = [];
    if (addedSpellNames.length > 0) {
      extras.push(`magias adicionadas ao Grimório: ${addedSpellNames.join(", ")}`);
    }
    if (addedResourceName) {
      extras.push(`recurso "${addedResourceName}" adicionado`);
    }
    return extras.length > 0 ? `Talento "${feat.name}" ativado (${extras.join(" • ")}).` : null;
  };

  const handleToggleFeat = (featId: string) => {
    updateCharacterAndSync((prev) => ({
      ...prev,
      feats: (prev.feats ?? []).map((f) => (f.id === featId ? { ...f, enabled: !f.enabled } : f)),
    }));
  };

  const handleRemoveFeat = (featId: string) => {
    updateCharacterAndSync((prev) => ({
      ...prev,
      feats: (prev.feats ?? []).filter((f) => f.id !== featId),
    }));
  };

  // Proficiencies & Tools handlers
  const handleUpdateProficiencies = (next: CharacterProficiencies) => {
    updateCharacterAndSync((prev) => ({ ...prev, proficiencies: next }));
  };

  const handleRollTool = (tool: ToolProficiencyEntry, attributeOverride?: string) => {
    hapticTap();
    const subtitle = `Ferramenta (${(attributeOverride ?? tool.defaultAttribute).toUpperCase()})`;
    if (room.isConnected) {
      room.sendRollRequest({
        characterId: character.id,
        kind: "tool",
        targetId: tool.id,
        attributeOverride,
        title: tool.name,
        subtitle,
        hidden: isGmInSession && hiddenRollMode,
        situational: getSituational(),
      });
      return;
    }
    const result = rollToolCheck(effective, allEffects, tool, {
      attributeOverride,
      situational: getSituational(),
    });
    pushLocalRoll(tool.name, result, subtitle);
  };

  // Spell handlers
  const handleUpdateSpellcasting = (config: SpellcastingConfig) => {
    updateCharacterAndSync((prev) => ({ ...prev, spellcasting: config }));
  };

  const handleAddSpell = (spell: CharacterSpell) => {
    updateCharacterAndSync((prev) => ({
      ...prev,
      spells: [spell, ...(prev.spells ?? [])],
    }));
  };

  const handleRemoveSpell = (spellId: string) => {
    updateCharacterAndSync((prev) => ({
      ...prev,
      spells: (prev.spells ?? []).filter((s) => s.id !== spellId),
      concentratingOn: prev.concentratingOn?.spellId === spellId ? undefined : prev.concentratingOn,
    }));
  };

  const handleToggleSpellPrepared = (spellId: string) => {
    updateCharacterAndSync((prev) => ({
      ...prev,
      spells: (prev.spells ?? []).map((s) =>
        s.id === spellId ? { ...s, prepared: !s.prepared } : s,
      ),
    }));
  };

  const handleUpdateSpell = (updatedSpell: CharacterSpell) => {
    updateCharacterAndSync((prev) => ({
      ...prev,
      spells: (prev.spells ?? []).map((s) => (s.id === updatedSpell.id ? updatedSpell : s)),
    }));
  };

  const handleClearConcentration = () => {
    updateCharacterAndSync((prev) => clearSpellConcentration(prev));
  };

  const handleEndSpellEffect = (spell: CharacterSpell) => {
    updateCharacterAndSync((prev) => endSpellEffect(prev, spell));
  };

  const handleCastSpell = (
    spell: CharacterSpell,
    options: {
      castLevel: number;
      usePact?: boolean;
      asRitual?: boolean;
      rollMode?: "cast" | "damage";
    },
  ) => {
    hapticTap();
    const isDamageOnly = options.rollMode === "damage";

    if (!isDamageOnly) {
      updateCharacterAndSync((prev) => applyCastSpellState(prev, spell, options));
    }

    const castTag =
      spell.level === 0
        ? "Truque"
        : options.asRitual
          ? "Ritual"
          : options.usePact
            ? `Pacto ${options.castLevel}º`
            : `${options.castLevel}º Círculo`;

    if (
      isDamageOnly ||
      (spell.actionKind === "save" && spell.damageFormula) ||
      spell.actionKind === "heal"
    ) {
      const isCrit = critMultiplier > 1;
      setCritMultiplier(1);
      const subtitle =
        spell.actionKind === "heal"
          ? `Cura • ${castTag}`
          : `Dano (${spell.damageType ? formatDamageTypePt(spell.damageType) : "Mágico"}) • ${castTag}`;
      if (room.isConnected) {
        room.sendRollRequest({
          characterId: character.id,
          kind: "spell_damage",
          targetId: spell.id,
          castLevel: options.castLevel,
          addProficiencyToDamage: spell.addProficiencyToDamage,
          isCritical: isCrit,
          title: spell.name,
          subtitle,
          hidden: isGmInSession && hiddenRollMode,
          situational: situationalDamage.trim() ? { formula: situationalDamage.trim() } : undefined,
        });
        return;
      }
      const result = rollSpellDamageOrHeal(effective, spell, {
        castLevel: options.castLevel,
        isCritical: isCrit,
        addProficiencyToDamage: spell.addProficiencyToDamage,
        effects: allEffects,
        situational: situationalDamage.trim() ? { formula: situationalDamage.trim() } : undefined,
      });
      pushLocalRoll(spell.name, result, subtitle);
      return;
    }

    if (spell.actionKind === "attack") {
      const subtitle = `Ataque Mágico • ${castTag}`;
      if (room.isConnected) {
        room.sendRollRequest({
          characterId: character.id,
          kind: "spell_attack",
          targetId: spell.id,
          castLevel: options.castLevel,
          useProficiency: spell.useProficiencyOnAttack,
          title: spell.name,
          subtitle,
          hidden: isGmInSession && hiddenRollMode,
          situational: getSituational(),
        });
        return;
      }
      const result = rollSpellAttack(effective, spell, {
        castLevel: options.castLevel,
        useProficiency: spell.useProficiencyOnAttack,
        effects: allEffects,
        situational: getSituational(),
      });
      if (result.isCritical) {
        hapticCritical();
        setCritMultiplier(2);
      }
      pushLocalRoll(spell.name, result, subtitle);
      return;
    }

    // Utility or Buff spell: log to room chat or local feed
    const castMessage = `${character.name} conjurou ${spell.name} (${castTag})${
      spell.concentration ? " [Concentração]" : ""
    }${spell.effect ? " — efeito ativado na ficha." : "."}`;
    if (room.isConnected) {
      room.sendChatMessage(castMessage);
      return;
    }
    const entry: RollFeedEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: formatNow(),
      kind: "system",
      senderName: character.name,
      message: castMessage,
    };
    setFeed((prev) => [entry, ...prev.slice(0, 49)]);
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
      setCritMultiplier(2);
    }
    pushLocalRoll(action.name, result, "Ataque");
  };

  const handleRollDamage = (action: ActionDefinition, overrides?: DamageRollOverrides) => {
    hapticTap();
    const healing = isHealingAction(action);
    const isCrit = !healing && critMultiplier > 1;
    const mult = isCrit ? critMultiplier : 1;
    const maxDice = maximizeDice;
    if (isCrit) setCritMultiplier(1);
    setMaximizeDice(false);
    if (room.isConnected) {
      room.sendRollRequest({
        characterId: character.id,
        kind: "action_damage",
        targetId: action.id,
        isCritical: isCrit,
        criticalDiceMultiplier: isCrit ? mult : undefined,
        maximizeDice: maxDice || undefined,
        hidden: isGmInSession && hiddenRollMode,
        damageTypeOverride: healing ? undefined : overrides?.damageTypeOverride,
        extraDamageParts: healing ? undefined : overrides?.extraParts,
        situational: situationalDamage.trim() ? { formula: situationalDamage.trim() } : undefined,
      });
      return;
    }

    const result = rollActionDamage(effective, character, action, {
      classCatalog: effectiveCatalog,
      isCritical: isCrit,
      criticalDiceMultiplier: isCrit ? mult : undefined,
      maximizeDice: maxDice || undefined,
      damageTypeOverride: healing ? undefined : overrides?.damageTypeOverride,
      extraParts: healing ? undefined : overrides?.extraParts,
      situational: situationalDamage.trim() ? { formula: situationalDamage.trim() } : undefined,
    });
    pushLocalRoll(
      action.name,
      result,
      healing
        ? `Cura${maxDice ? " • Máx" : ""}`
        : `Dano (${formatDamageTypePt(overrides?.damageTypeOverride || action.damageType) || "Físico"})${maxDice ? " • Máx" : ""}`,
    );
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

    const evaluated = rollFormulaExpression(expression, {
      context: effective.variables,
      diceVars: effective.diceVars,
    });
    pushLocalRoll(
      evaluated.expression,
      evaluated,
      evaluated.batchResults ? `${evaluated.batchResults.length} rolagens` : undefined,
    );
  };

  const handleUpdateClassCollection = (
    collectionId: string,
    nextState: CharacterClassCollectionState,
  ) => {
    updateCharacterAndSync((prev) => ({
      ...prev,
      classCollections: {
        ...(prev.classCollections ?? {}),
        [collectionId]: nextState,
      },
    }));
  };

  const handleRollCollectionEntry = (
    title: string,
    formula: string,
    subtitle: string,
    resourceId?: string,
  ) => {
    if (resourceId) {
      const res = character.resources.find((r) => r.id === resourceId);
      if (res && res.current > 0) {
        handleToggleResourcePip(resourceId, res.current - 1);
      }
    }
    hapticTap();
    if (room.isConnected) {
      room.sendRollRequest({
        characterId: character.id,
        kind: "formula",
        expression: formula,
        title,
        subtitle,
        hidden: isGmInSession && hiddenRollMode,
      });
      return;
    }
    const evaluated = evaluateFormula(formula, {
      context: effective.variables,
      diceVars: effective.diceVars,
    });
    pushLocalRoll(
      title,
      {
        total: Math.floor(evaluated.total),
        expression: evaluated.expression,
        tags: ["collection"],
        dice: evaluated.dice,
        steps: [
          {
            source: "collection",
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
      },
      subtitle,
    );
  };

  const handleUpdateClassDiceOverrides = (next: Record<string, string>) => {
    updateCharacterAndSync((prev) => ({
      ...prev,
      classDiceOverrides: next,
    }));
  };

  const handleRollClassDie = (name: string, die: string) => {
    handleRollCollectionEntry(name, die, "Dado de Classe");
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
        onSelectCampaign={(id) => {
          setCampaignSettingsOpen(false);
          campaigns.selectCampaign(id);
        }}
        onOpenCampaignSettings={(id) => {
          campaigns.selectCampaign(id);
          setCampaignSettingsOpen(true);
        }}
        onCreateCampaign={async (input) => {
          const created = await campaigns.createCampaign(input);
          setCampaignSettingsOpen(true);
          return created;
        }}
        onJoinCampaign={async (code) => {
          const joined = await campaigns.joinCampaign(code);
          setCampaignSettingsOpen(false);
          return joined;
        }}
        onLogout={auth.logout}
      />
    );
  }

  // Screen 4: Dedicated Campaign Settings Screen (separated from character sheet)
  if (campaignSettingsOpen) {
    return (
      <div className="flex min-h-dvh flex-col bg-stone-950 text-stone-100">
        <header className="border-b border-stone-800 bg-stone-950/95">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => setCampaignSettingsOpen(false)}
                className="rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-bold text-stone-950 transition hover:bg-amber-400"
              >
                ← Ir para a Ficha
              </button>
              <button
                type="button"
                onClick={() => {
                  if (room.isConnected) room.leaveRoom();
                  setCampaignSettingsOpen(false);
                  campaigns.exitCampaign();
                }}
                className="rounded-xl border border-stone-800 bg-stone-900 px-3 py-1.5 text-xs font-semibold text-stone-300 transition hover:border-amber-500/40 hover:text-amber-200"
              >
                Todas as Campanhas
              </button>
            </div>

            <div className="flex items-center gap-2">
              <span className="font-display text-sm font-bold text-stone-100">
                {activeCampaign.name}
              </span>
              <span className="rounded-full bg-stone-800 px-2.5 py-0.5 text-[10px] font-bold text-amber-300">
                {isCampaignGm ? "Mestre" : "Jogador"}
              </span>
            </div>
          </div>
        </header>

        <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
              Configurações da Campanha
            </p>
            <h1 className="font-display mt-0.5 text-2xl font-bold text-stone-50">
              {activeCampaign.name}
            </h1>
            <p className="mt-1 text-xs text-stone-400">
              Gerencie as regras da mesa, perícias extras, tipos de dano e permissões dos jogadores.
            </p>
          </div>

          <CampaignSettingsPanel
            campaign={activeCampaign}
            currentUserId={auth.user.id}
            canEditRules={canEditCampaignRules}
            canManageMembers={isCampaignGm}
            onPatchCampaign={campaigns.patchCampaign}
          />
        </main>
      </div>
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
      id: "spells",
      label: "Magias",
      badge: (character.spells ?? []).length,
      icon: <SparklesIcon className="h-4 w-4" />,
    },
    ...(availableCollections.length > 0 || availableRollTables.length > 0
      ? [
          {
            id: "collections" as const,
            label: "Coleções",
            badge: availableCollections.length + availableRollTables.length,
            icon: <SheetIcon className="h-4 w-4" />,
          },
        ]
      : []),
    {
      id: "buffs",
      label: "Buffs",
      badge: activeBuffCount,
      icon: <D20Icon className="h-4 w-4" />,
    },
    {
      id: "table",
      label: "Mesa",
      badge: hubData.tableCharacters.length,
      icon: <ShieldIcon className="h-4 w-4" />,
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
            <button
              type="button"
              onClick={() => setCampaignSettingsOpen(true)}
              className="rounded-lg border border-stone-800 bg-stone-950 px-2.5 py-1 text-[11px] font-semibold text-stone-300 transition hover:border-amber-500/40 hover:text-amber-200"
            >
              Configurações
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setCalcOpen((prev) => !prev)}
              title="Abrir calculadora flutuante"
              className={`rounded-lg px-2 py-1 text-[11px] font-bold transition ${
                calcOpen
                  ? "bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40"
                  : "border border-stone-800 bg-stone-950 text-stone-300 hover:border-amber-500/40 hover:text-amber-200"
              }`}
            >
              🧮 Calc
            </button>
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
        characters={room.roomCharacters}
        activeCharacterId={character.id}
        isGm={isGmInSession}
        onNextTurn={room.gmNextTurn}
        onEndCombat={room.gmEndCombat}
        onSetInitiative={room.gmSetInitiative}
      />

      {/* If user has 0 characters in this campaign AND is not inspecting or on Table/GM tab */}
      {!activeCampaignChar && !activeInspected && activeTab !== "gm" && activeTab !== "table" ? (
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
                  template: "blank",
                });
                if (room.isConnected) room.syncCharacter(created);
                void hubData.refreshCharacters();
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
              <button
                type="submit"
                className="mt-1 rounded-xl bg-amber-500 py-2.5 text-sm font-bold text-stone-950 hover:bg-amber-400"
              >
                Criar Ficha na Campanha
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("table")}
                className="rounded-xl border border-sky-500/40 bg-sky-500/10 py-2 text-xs font-bold text-sky-200 hover:bg-sky-500/20"
              >
                Abrir Mesa (Fichas & Anotações)
              </button>
              {isCampaignGm && (
                <button
                  type="button"
                  onClick={() => setCampaignSettingsOpen(true)}
                  className="rounded-xl border border-stone-700 bg-stone-950 py-2 text-xs font-semibold text-stone-300 hover:text-amber-200"
                >
                  Configurações da Campanha (Mestre)
                </button>
              )}
            </form>
          </div>
        </main>
      ) : (
        <>
          {activeInspected && (
            <div className="border-b border-sky-500/40 bg-sky-950/70">
              <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs sm:px-5">
                <div className="flex items-center gap-2 text-sky-100">
                  <span className="rounded-full bg-sky-500/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-sky-300">
                    👁️ Somente Leitura
                  </span>
                  <span>
                    Visualizando ficha de{" "}
                    <strong className="text-white">
                      {activeInspected.owner.displayName} (@{activeInspected.owner.username})
                    </strong>
                    {activeInspected.owner.role === "gm" ? " • Mestre" : ""}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setInspectedCharacter(null);
                    if (!activeCampaignChar) setActiveTab("table");
                  }}
                  className="rounded-lg bg-sky-500 px-3 py-1 text-[11px] font-bold text-stone-950 hover:bg-sky-400"
                >
                  {activeCampaignChar ? "← Voltar para minha ficha" : "← Voltar para a Mesa"}
                </button>
              </div>
            </div>
          )}

          {(activeCampaignChar || activeInspected) && (
            <StatusHeader
              effective={effective}
              avatarUrl={character.avatarUrl}
              raceName={character.raceName}
              xp={character.xp}
              showXp={showXp}
              classCatalog={effectiveCatalog}
              activeBuffCount={activeBuffCount}
              feedCount={feed.length}
              lastRollTotal={lastRoll?.result?.total}
              onAdjustHp={handleAdjustHp}
              onAdjustTempHp={handleAdjustTempHp}
              onOpenHpManager={() => setHpModalOpen(true)}
              onUpdateXp={handleUpdateXp}
              onUpdateAvatarUrl={(nextUrl) =>
                updateCharacterAndSync((prev) => ({ ...prev, avatarUrl: nextUrl }))
              }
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
            <ErrorBoundary key={activeTab} sectionLabel={activeTab}>
              <Suspense
                fallback={
                  <div className="rounded-2xl border border-stone-800 bg-stone-900/50 p-8 text-center text-xs text-stone-400">
                    Carregando módulo...
                  </div>
                }
              >
                {activeTab === "sheet" && (
                  <div className="flex flex-col gap-4">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSheetSubTab("core")}
                        className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                          sheetSubTab === "core"
                            ? "bg-stone-800 text-amber-300 ring-1 ring-amber-500/30"
                            : "bg-stone-900/60 text-stone-400 hover:text-stone-200"
                        }`}
                      >
                        Atributos & Perícias
                      </button>
                      <button
                        type="button"
                        onClick={() => setSheetSubTab("classes")}
                        className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                          sheetSubTab === "classes"
                            ? "bg-stone-800 text-amber-300 ring-1 ring-amber-500/30"
                            : "bg-stone-900/60 text-stone-400 hover:text-stone-200"
                        }`}
                      >
                        <span>Classes & Subclasses</span>
                        <span className="rounded bg-stone-950 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                          Nv {effective.level}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSheetSubTab("race")}
                        className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                          sheetSubTab === "race"
                            ? "bg-stone-800 text-amber-300 ring-1 ring-amber-500/30"
                            : "bg-stone-900/60 text-stone-400 hover:text-stone-200"
                        }`}
                      >
                        <span>Raça / Espécie</span>
                        {character.raceName && (
                          <span className="rounded bg-stone-950 px-1.5 py-0.5 text-[10px] text-amber-300">
                            {character.raceName}
                          </span>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setSheetSubTab("feats")}
                        className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                          sheetSubTab === "feats"
                            ? "bg-stone-800 text-amber-300 ring-1 ring-amber-500/30"
                            : "bg-stone-900/60 text-stone-400 hover:text-stone-200"
                        }`}
                      >
                        <span>Talentos</span>
                        {(character.feats ?? []).length > 0 && (
                          <span className="rounded bg-stone-950 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                            {(character.feats ?? []).length}
                          </span>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setSheetSubTab("proficiencies")}
                        className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                          sheetSubTab === "proficiencies"
                            ? "bg-stone-800 text-amber-300 ring-1 ring-amber-500/30"
                            : "bg-stone-900/60 text-stone-400 hover:text-stone-200"
                        }`}
                      >
                        <span>Proficiências & Ferramentas</span>
                      </button>
                      {availableCollections.length === 0 && (
                        <button
                          type="button"
                          onClick={() => setClassDiceModalOpen(true)}
                          className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-stone-800 bg-stone-900/70 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:border-amber-500/40"
                        >
                          <span>🎲 Dados de Classe</span>
                          {(effective.classDice ?? []).length > 0 && (
                            <span className="rounded bg-stone-950 px-1.5 py-0.5 font-mono text-[10px]">
                              {(effective.classDice ?? []).length}
                            </span>
                          )}
                        </button>
                      )}
                    </div>

                    {sheetSubTab === "core" ? (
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
                        onOpenClassesTab={() => setSheetSubTab("classes")}
                      />
                    ) : sheetSubTab === "classes" ? (
                      <ClassesPanel
                        ruleset={activeRuleset}
                        base={character}
                        catalogClasses={classCatalog.classes}
                        classMap={effectiveCatalog}
                        currentUsername={auth.user?.username}
                        onChangeClassLevel={handleChangeClassLevel}
                        onAddClass={handleAddClassToCharacter}
                        onSelectSubclass={handleSelectSubclass}
                        onCreateCatalogClass={classCatalog.createClass}
                        onDeleteCatalogClass={classCatalog.deleteClass}
                      />
                    ) : sheetSubTab === "race" ? (
                      <RacesPanel
                        ruleset={activeRuleset}
                        base={character}
                        catalogRaces={raceCatalog.races}
                        catalogSpells={spellCatalog.spells}
                        currentUsername={auth.user?.username}
                        onSelectRace={handleSelectRace}
                        onToggleRaceTrait={handleToggleRaceTrait}
                        onCreateCatalogRace={raceCatalog.createRace}
                        onDeleteCatalogRace={raceCatalog.deleteRace}
                      />
                    ) : sheetSubTab === "feats" ? (
                      <FeatsPanel
                        feats={character.feats ?? []}
                        catalogFeats={featCatalog.feats}
                        catalogSpells={spellCatalog.spells}
                        currentUsername={auth.user?.username}
                        onAddFeat={handleAddFeat}
                        onToggleFeat={handleToggleFeat}
                        onRemoveFeat={handleRemoveFeat}
                        onCreateCatalogFeat={featCatalog.createFeat}
                        onDeleteCatalogFeat={featCatalog.deleteFeat}
                      />
                    ) : (
                      <ProficienciesPanel
                        ruleset={activeRuleset}
                        effective={effective}
                        proficiencies={character.proficiencies}
                        onUpdateProficiencies={handleUpdateProficiencies}
                        onRollTool={handleRollTool}
                      />
                    )}
                  </div>
                )}

                {activeTab === "combat" && (
                  <CombatPanel
                    effective={effective}
                    actions={combatActions}
                    editableActionIds={new Set((character.actions ?? []).map((a) => a.id))}
                    equipment={character.equipment}
                    activeEffects={character.activeEffects}
                    allEffects={allEffects}
                    feats={character.feats}
                    damageTypes={activeRuleset.damageTypes}
                    advantage={advantage}
                    situationalAttack={situationalAttack}
                    situationalDamage={situationalDamage}
                    critMultiplier={critMultiplier}
                    maximizeDice={maximizeDice}
                    onChangeAdvantage={setAdvantage}
                    onChangeSituationalAttack={setSituationalAttack}
                    onChangeSituationalDamage={setSituationalDamage}
                    onChangeCritMultiplier={setCritMultiplier}
                    onToggleMaximizeDice={() => setMaximizeDice((prev) => !prev)}
                    onToggleEffect={handleToggleEffect}
                    onToggleFeat={handleToggleFeat}
                    onRollAttack={handleRollAttack}
                    onRollDamage={handleRollDamage}
                    onSaveAction={(saved) =>
                      updateCharacterAndSync((prev) => {
                        const list = prev.actions ?? [];
                        const exists = list.some((a) => a.id === saved.id);
                        return {
                          ...prev,
                          actions: exists
                            ? list.map((a) => (a.id === saved.id ? saved : a))
                            : [...list, saved],
                        };
                      })
                    }
                    onDeleteAction={(actionId) =>
                      updateCharacterAndSync((prev) => ({
                        ...prev,
                        actions: (prev.actions ?? []).filter((a) => a.id !== actionId),
                      }))
                    }
                    onRollInitiative={handleRollInitiative}
                    onRollSkill={handleRollSkill}
                    onToggleResourcePip={handleToggleResourcePip}
                    onAddResource={handleAddResource}
                    onRemoveResource={handleRemoveResource}
                  />
                )}

                {activeTab === "equipment" && (
                  <div className="flex flex-col gap-4">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { id: "gear", label: "Equipamentos & Database" },
                          {
                            id: "bag",
                            label: `Mochila & Moedas${(character.inventory ?? []).length ? ` (${(character.inventory ?? []).length})` : ""}`,
                          },
                          {
                            id: "companions",
                            label: `Companheiros${(character.companions ?? []).length ? ` (${(character.companions ?? []).length})` : ""}`,
                          },
                          {
                            id: "notes",
                            label: `Caderno & Receitas${(character.notes ?? []).length ? ` (${(character.notes ?? []).length})` : ""}`,
                          },
                        ] as const
                      ).map((sub) => (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={() => setEquipSubTab(sub.id)}
                          className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                            equipSubTab === sub.id
                              ? "bg-stone-800 text-amber-300 ring-1 ring-amber-500/30"
                              : "bg-stone-900/60 text-stone-400 hover:text-stone-200"
                          }`}
                        >
                          {sub.label}
                        </button>
                      ))}
                    </div>

                    {equipSubTab === "gear" ? (
                      <ArmorCatalogSection
                        equipment={character.equipment ?? []}
                        catalogItems={itemCatalog.items}
                        catalogSpells={spellCatalog.spells}
                        damageTypes={activeRuleset.damageTypes}
                        strScore={effective.attributes.str?.score ?? 10}
                        attunement={effective.attunement}
                        proficiencies={character.proficiencies}
                        currentUsername={auth.user?.username}
                        onToggleEquipment={handleToggleEquipment}
                        onToggleAttunement={handleToggleAttunement}
                        onUpdateMaxAttunements={handleUpdateMaxAttunements}
                        onRemoveEquipment={handleRemoveEquipment}
                        onUpdateEquipment={(updatedItem) => {
                          updateCharacterAndSync((prev) => {
                            const nextEq = (prev.equipment ?? []).map((eq) =>
                              eq.id === updatedItem.id ? updatedItem : eq,
                            );
                            return syncItemGrantedSpells(
                              { ...prev, equipment: nextEq },
                              spellCatalog.spells,
                            );
                          });
                        }}
                        onAddEquipment={handleAddEquipment}
                        onCreateCatalogItem={itemCatalog.createItem}
                        onDeleteCatalogItem={itemCatalog.deleteItem}
                      />
                    ) : (
                      <InventoryPanel
                        mode={equipSubTab}
                        inventory={character.inventory ?? []}
                        currency={character.currency}
                        companions={character.companions ?? []}
                        notes={character.notes ?? []}
                        onUpdateCurrency={handleUpdateCurrency}
                        onAddInventoryItem={handleAddInventoryItem}
                        onAdjustInventoryQty={handleAdjustInventoryQty}
                        onRemoveInventoryItem={handleRemoveInventoryItem}
                        onUseInventoryItemRoll={handleUseInventoryItemRoll}
                        onAddCompanion={handleAddCompanion}
                        onUpdateCompanionStatus={handleUpdateCompanionStatus}
                        onRemoveCompanion={handleRemoveCompanion}
                        onUpsertNote={handleUpsertNote}
                        onRemoveNote={handleRemoveNote}
                      />
                    )}
                  </div>
                )}

                {activeTab === "spells" && (
                  <SpellsPanel
                    ruleset={activeRuleset}
                    base={character}
                    effective={effective}
                    catalogSpells={spellCatalog.spells}
                    classCatalog={effectiveCatalog}
                    currentUsername={auth.user?.username}
                    onUpdateSpellcasting={handleUpdateSpellcasting}
                    onAddSpell={handleAddSpell}
                    onRemoveSpell={handleRemoveSpell}
                    onTogglePrepared={handleToggleSpellPrepared}
                    onUpdateSpell={handleUpdateSpell}
                    onClearConcentration={handleClearConcentration}
                    onEndSpellEffect={handleEndSpellEffect}
                    onCastSpell={handleCastSpell}
                    onCreateCatalogSpell={spellCatalog.createSpell}
                    onDeleteCatalogSpell={spellCatalog.deleteSpell}
                  />
                )}

                {activeTab === "collections" && (
                  <ClassCollectionsPanel
                    base={character}
                    effective={effective}
                    classCatalog={effectiveCatalog}
                    catalogSpells={spellCatalog.spells}
                    onUpdateCollectionState={handleUpdateClassCollection}
                    onRollEntry={handleRollCollectionEntry}
                    onPrepareDose={({ collectionId, entryId, level, costSource, resourceId }) => {
                      updateCharacterAndSync((prev) => {
                        let nextSpellcasting = prev.spellcasting;
                        let nextResources = prev.resources;

                        if (costSource === "spell_slot" && level !== undefined && level > 0) {
                          if (!prev.spellcasting) return prev;
                          const slot = prev.spellcasting.slots.find((s) => s.level === level);
                          if (!slot || slot.current <= 0) return prev;
                          nextSpellcasting = consumeSpellSlot(prev.spellcasting, level, false);
                        } else if (costSource === "resource" && resourceId) {
                          const res = prev.resources.find((r) => r.id === resourceId);
                          if (!res || res.current <= 0) return prev;
                          nextResources = prev.resources.map((r) =>
                            r.id === resourceId ? { ...r, current: Math.max(0, r.current - 1) } : r,
                          );
                        }

                        const prevCol = prev.classCollections?.[collectionId] ?? {
                          knownIds: [],
                          activeIds: [],
                          targetEquipmentByEntryId: {},
                          customEntries: [],
                        };
                        const nextKnown = prevCol.knownIds.includes(entryId)
                          ? prevCol.knownIds
                          : [...prevCol.knownIds, entryId];

                        return {
                          ...prev,
                          spellcasting: nextSpellcasting,
                          resources: nextResources,
                          classCollections: {
                            ...(prev.classCollections ?? {}),
                            [collectionId]: {
                              ...prevCol,
                              knownIds: nextKnown,
                              doses: addCollectionDose(prevCol.doses, entryId, level, 1),
                            },
                          },
                        };
                      });
                    }}
                    onRefundDose={({ collectionId, entryId, level, costSource, resourceId }) => {
                      updateCharacterAndSync((prev) => {
                        const prevCol = prev.classCollections?.[collectionId];
                        if (!prevCol) return prev;
                        const existingDose = (prevCol.doses ?? []).find(
                          (d) => d.entryId === entryId && d.level === level && d.count > 0,
                        );
                        if (!existingDose) return prev;

                        let nextSpellcasting = prev.spellcasting;
                        let nextResources = prev.resources;

                        if (
                          costSource === "spell_slot" &&
                          level !== undefined &&
                          level > 0 &&
                          prev.spellcasting
                        ) {
                          nextSpellcasting = {
                            ...prev.spellcasting,
                            slots: prev.spellcasting.slots.map((s) =>
                              s.level === level
                                ? { ...s, current: Math.min(s.max, s.current + 1) }
                                : s,
                            ),
                          };
                        } else if (costSource === "resource" && resourceId) {
                          const maxRes = effective.resources[resourceId]?.max;
                          nextResources = prev.resources.map((r) =>
                            r.id === resourceId
                              ? {
                                  ...r,
                                  current:
                                    maxRes !== undefined
                                      ? Math.min(maxRes, r.current + 1)
                                      : r.current + 1,
                                }
                              : r,
                          );
                        }

                        return {
                          ...prev,
                          spellcasting: nextSpellcasting,
                          resources: nextResources,
                          classCollections: {
                            ...(prev.classCollections ?? {}),
                            [collectionId]: {
                              ...prevCol,
                              doses: consumeCollectionDose(prevCol.doses, entryId, level, 1),
                            },
                          },
                        };
                      });
                    }}
                    onSendRollTableResult={(_title, summaryText) => {
                      if (room.isConnected) {
                        room.sendChatMessage(summaryText);
                        return;
                      }
                      const entry: RollFeedEntry = {
                        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                        timestamp: formatNow(),
                        kind: "system",
                        senderName: character.name,
                        message: summaryText,
                      };
                      setFeed((prev) => [entry, ...prev.slice(0, 49)]);
                    }}
                    onSaveRollTableToInventory={handleAddInventoryItem}
                    onOpenClassDiceModal={() => setClassDiceModalOpen(true)}
                  />
                )}

                {activeTab === "buffs" && (
                  <BuffsPanel
                    effects={character.activeEffects}
                    damageTypes={activeRuleset.damageTypes}
                    onToggleEffect={handleToggleEffect}
                    onRemoveEffect={handleRemoveEffect}
                    onAddEffect={handleAddEffect}
                  />
                )}

                {activeTab === "table" && (
                  <CampaignTablePanel
                    campaign={activeCampaign}
                    currentUserId={auth.user.id}
                    isGm={isCampaignGm}
                    classCatalog={effectiveCatalog}
                    tableCharacters={hubData.tableCharacters}
                    loadingCharacters={hubData.loadingCharacters}
                    notes={hubData.notes}
                    loadingNotes={hubData.loadingNotes}
                    activeCharacterId={activeCampaignChar?.id ?? null}
                    inspectedCharacterId={activeInspected?.character.id ?? null}
                    onRefreshCharacters={hubData.refreshCharacters}
                    onOpenOwnCharacter={(charId) => {
                      setInspectedCharacter(null);
                      auth.selectCharacter(charId);
                      setActiveTab("sheet");
                    }}
                    onInspectCharacter={async (charId) => {
                      const payload = await hubData.fetchCampaignCharacter(charId);
                      if (payload.isOwner) {
                        setInspectedCharacter(null);
                        auth.selectCharacter(charId);
                      } else {
                        setInspectedCharacter(payload);
                      }
                      setActiveTab("sheet");
                    }}
                    onToggleCharacterVisibility={(charId, nextVisibility) => {
                      const ownChar = auth.characters.find((c) => c.id === charId);
                      if (!ownChar) return;
                      const updated = { ...ownChar, visibility: nextVisibility };
                      auth.saveCharacterDebounced(updated);
                      if (room.isConnected && activeCampaignChar?.id === charId) {
                        room.syncCharacter(updated);
                      }
                      setTimeout(() => void hubData.refreshCharacters(), 450);
                    }}
                    onTransferCharacter={async (charId, target) => {
                      await auth.transferCharacter(charId, target);
                      await hubData.refreshCharacters();
                    }}
                    onCreateNote={hubData.createNote}
                    onUpdateNote={hubData.updateNote}
                    onDeleteNote={hubData.deleteNote}
                  />
                )}

                {activeTab === "gm" && isGmInSession && room.isConnected && (
                  <GmPanel
                    participants={room.participants}
                    characters={room.roomCharacters}
                    npcIds={room.npcIds}
                    combat={room.combat}
                    ruleset={activeRuleset}
                    proficiencyMode={activeCampaign?.settings.proficiencyMode}
                    classCatalog={effectiveCatalog}
                    catalogMonsters={monsterCatalog.monsters}
                    currentUsername={auth.user?.username}
                    hiddenRollMode={hiddenRollMode}
                    onToggleHiddenRollMode={() => setHiddenRollMode((prev) => !prev)}
                    onToggleEffect={room.gmToggleEffect}
                    onAddEffect={room.gmAddEffect}
                    onRemoveEffect={room.gmRemoveEffect}
                    onStartCombat={room.gmStartCombat}
                    onEndCombat={room.gmEndCombat}
                    onNextTurn={room.gmNextTurn}
                    onSpawnNpc={room.gmSpawnNpc}
                    onCreateCatalogMonster={monsterCatalog.createMonster}
                    onDeleteCatalogMonster={monsterCatalog.deleteMonster}
                    onRollNpcAction={(npcCharId, actionId, kind) => {
                      room.sendRollRequest({
                        characterId: npcCharId,
                        kind: kind === "attack" ? "action_attack" : "action_damage",
                        targetId: actionId,
                        hidden: hiddenRollMode,
                      });
                    }}
                    onRemoveNpc={room.gmRemoveNpc}
                    onRemoveCharacter={room.gmRemoveCharacter}
                    onPruneInactiveCharacters={room.gmPruneInactiveCharacters}
                    onSetInitiative={room.gmSetInitiative}
                    onRollInitiativeFor={room.gmRollInitiativeFor}
                    onApplyDamage={room.gmApplyDamage}
                  />
                )}
              </Suspense>
            </ErrorBoundary>
          </main>

          {/* HP Manager Modal */}
          {hpModalOpen && activeCampaignChar && (
            <HpManagerModal
              base={character}
              effective={effective}
              classCatalog={effectiveCatalog}
              onClose={() => setHpModalOpen(false)}
              onUpdateHp={handleUpdateHpConfig}
            />
          )}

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

          {/* Roll Feed & Room Chat (Side Drawer or Floating Resizable Window) */}
          <RollFeedContainer
            open={feedDrawerOpen}
            onClose={() => setFeedDrawerOpen(false)}
            entries={feed}
            isRoomConnected={room.isConnected}
            isGmInSession={isGmInSession}
            hiddenRollMode={hiddenRollMode}
            onToggleHiddenRoll={() => setHiddenRollMode((prev) => !prev)}
            onRollFormula={handleRollCustomFormula}
            onSendChat={room.sendChatMessage}
            onClearFeed={() => setFeed([])}
          />

          <ClassDiceModal
            open={classDiceModalOpen}
            classDice={effective.classDice ?? []}
            overrides={character.classDiceOverrides ?? {}}
            onClose={() => setClassDiceModalOpen(false)}
            onUpdateOverrides={handleUpdateClassDiceOverrides}
            onRollDie={handleRollClassDie}
          />

          <CalculatorModal open={calcOpen} onClose={() => setCalcOpen(false)} />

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
