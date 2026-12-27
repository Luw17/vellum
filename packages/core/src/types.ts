export type ProficiencyLevel = "none" | "half" | "proficient" | "expertise";

export type ResourceResetRule = "short_rest" | "long_rest" | "turn" | "manual";

export type ModifierPhase = "base" | "flat" | "mult" | "override";

export type OverrideOp = "set" | "min" | "max";

export type StackingMode = "stack" | "highest" | "charges";

export type DurationType = "permanent" | "scene" | "rounds" | "turns" | "concentration";

export type AdvantageMode = "normal" | "advantage" | "disadvantage";

export type DamageDefenseKind = "resistance" | "vulnerability" | "immunity" | "flatReduction";

export interface AttributeDefinition {
  id: string;
  name: string;
  shortName: string;
  modifierFormula: string;
}

export interface SkillDefinition {
  id: string;
  name: string;
  defaultAttribute: string;
}

export interface Ruleset {
  id: string;
  name: string;
  attributes: AttributeDefinition[];
  skills: SkillDefinition[];
  damageTypes: string[];
  proficiencyBonusFormula: string;
  defaultAcFormula: string;
  defaultInitiativeFormula: string;
  defaultSpeed: number;
}

export interface CharacterClassEntry {
  classId: string;
  level: number;
  subclassId?: string;
}

export interface SubclassDefinition {
  id: string;
  name: string;
  description?: string;
}

export interface ClassResourceDefinition {
  id: string;
  name: string;
  minLevel: number;
  maxFormula: string;
  resetOn: ResourceResetRule;
  subclassId?: string;
  /** Alias for subclassId (consistent with collections/rollTables) */
  requiredSubclassId?: string;
}

export interface ClassSpellcastingSpec {
  ability: string;
  progression: "full" | "half" | "third" | "pact";
  preparationMode?: "prepared" | "known";
  /** Minimum class level when spellcasting unlocks (default 1; Paladin/Ranger = 2) */
  minLevel?: number;
}

export interface ClassFeatureDefinition {
  id: string;
  name: string;
  description?: string;
  minLevel: number;
  subclassId?: string;
  /** Alias for subclassId (consistent with collections/rollTables) */
  requiredSubclassId?: string;
  effect?: Effect;
}

export interface ClassDieProgressionStep {
  minLevel: number;
  die: string;
}

export interface ClassDieDefinition {
  id: string;
  name: string;
  defaultDie: string;
  minLevel?: number;
  subclassId?: string;
  requiredSubclassId?: string;
  progression?: ClassDieProgressionStep[];
}

export interface ResolvedClassDie {
  id: string;
  name: string;
  die: string;
  baseDie: string;
  sourceClassId?: string;
  sourceClassName?: string;
  isOverridden: boolean;
}

export type ClassCollectionMode = "prepare" | "pool" | "picks" | "doses";

export type ClassCollectionCostSource = "spell_slot" | "resource" | "none";

export type ClassCollectionResetRule = "long_rest" | "short_rest" | "manual";

export interface ClassCollectionDoseEntry {
  entryId: string;
  /** Optional spell/potion circle level when prepared with spell slots */
  level?: number;
  count: number;
}

export interface ClassCollectionCatalogSource {
  /** "none" = only class entries + customEntries; "spells" = pulls from Global Spells/Recipes DB */
  kind: "none" | "spells";
  /** Optional class IDs to filter spells by (empty/omitted = all classes) */
  filterClasses?: string[];
  /** Optional tags required to appear (e.g. ["magia"] or ["petisco"]) */
  filterTags?: string[];
  /** If true, user can toggle "Ver todas" even when class/tag filters are set (default true) */
  allowBrowseAll?: boolean;
  /** Optional informative max spell/recipe circle formula (e.g. "ceil(@class.alchemist / 2)") */
  maxLevelFormula?: string;
}

export interface ClassCollectionEntry {
  id: string;
  name: string;
  minClassLevel?: number;
  requiredSubclassId?: string;
  tags?: string[];
  /** Optional spell/recipe circle when sourced from Spells DB (0 = Cantrip, 1..9 = Circle) */
  spellLevel?: number;
  school?: string;
  concentration?: boolean;
  ritual?: boolean;
  catalogSpellId?: string;
  higherLevelFormula?: string;
  actionTime?: string;
  duration?: string;
  range?: string;
  saveAttribute?: string;
  saveSuccessEffect?: string;
  rollFormula?: string;
  damageType?: string;
  isHeal?: boolean;
  effect?: Effect;
  alternateModeLabel?: string;
  alternateModeDescription?: string;
  canTargetEquipment?: boolean;
  equipmentBonusAttack?: number;
  equipmentBonusDamage?: number;
  equipmentExtraDamageFormula?: string;
  equipmentExtraDamageType?: string;
  equipmentBonusAc?: number;
  description?: string;
}

export interface ClassCollectionDefinition {
  id: string;
  name: string;
  description?: string;
  mode: ClassCollectionMode;
  /** Custom label for known/book entries (e.g. "Livro de Receitas", default "Conhecidas") */
  knownLabel?: string;
  /** Custom label for active/prepared entries (e.g. "Poções Preparadas", default "Preparadas") */
  activeLabel?: string;
  /** Optional soft limit formula for known/book entries (empty = unlimited) */
  knownLimitFormula?: string;
  limitFormula?: string;
  saveDcFormula?: string;
  resourceId?: string;
  /** For mode === "doses": where preparing a dose deducts its cost ("spell_slot" | "resource" | "none") */
  costSource?: ClassCollectionCostSource;
  /** For mode === "doses": when prepared doses expire ("long_rest" | "short_rest" | "manual") */
  resetOn?: ClassCollectionResetRule;
  /** Optional external catalog source (e.g. pull spells/recipes by tags or classes) */
  catalogSource?: ClassCollectionCatalogSource;
  entries: ClassCollectionEntry[];
}

export interface CharacterClassCollectionState {
  knownIds: string[];
  activeIds: string[];
  /** Prepared dose stacks for mode === "doses" (e.g. 2x Cure Wounds Lv 2) */
  doses?: ClassCollectionDoseEntry[];
  targetEquipmentByEntryId?: Record<string, string>;
  customEntries?: ClassCollectionEntry[];
}

export interface RollTableEntry {
  min: number;
  max: number;
  title: string;
  description?: string;
  /** Optional dice formula rolled by this entry (e.g. "4d10", "3d6") */
  effectFormula?: string;
  /** Optional damage/heal type for effectFormula (e.g. "acid", "fire", "heal") */
  effectDamageType?: string;
  /** Optional modifier applied to another subtable's effectFormula (e.g. "+2d10", "-1d10" in Wild Brew Table 1) */
  effectModifierFormula?: string;
}

export interface RollSubTableDefinition {
  id: string;
  name: string;
  /** Dice formula for this subtable, e.g. "1d12", "1d20", "1d100" */
  formula: string;
  /** Optional default bonus formula, e.g. "+2d10" */
  defaultBonusFormula?: string;
  entries: RollTableEntry[];
}

export interface RollTableDefinition {
  id: string;
  name: string;
  description?: string;
  minClassLevel?: number;
  requiredSubclassId?: string;
  resourceId?: string;
  subtables: RollSubTableDefinition[];
}

export interface ClassDefinition {
  id: string;
  name: string;
  description?: string;
  hitDie: number;
  primaryAbility?: string;
  tags: string[];
  savingThrowProficiencies: string[];
  armorProficiencies?: ArmorType[];
  weaponProficiencies?: string[];
  subclassLevel?: number;
  subclasses?: SubclassDefinition[];
  spellcasting?: ClassSpellcastingSpec;
  resources?: ClassResourceDefinition[];
  classDice?: ClassDieDefinition[];
  collections?: ClassCollectionDefinition[];
  /** Optional rollable tables belonging to this class/subclass (e.g. Wild Brew, Wild Magic Surge) */
  rollTables?: RollTableDefinition[];
  features: ClassFeatureDefinition[];
  isSystem?: boolean;
  createdBy?: string;
  createdAt?: string;
}

export type EquipmentCategory = "weapon" | "armor" | "shield" | "accessory" | "gear";

export type ArmorType = "light" | "medium" | "heavy" | "shield";

export type WeaponCategory = "simple_melee" | "simple_ranged" | "martial_melee" | "martial_ranged";

export type WeaponProperty =
  | "finesse"
  | "light"
  | "heavy"
  | "two_handed"
  | "versatile"
  | "reach"
  | "thrown"
  | "ammunition"
  | "loading";

export interface WeaponSpec {
  weaponCategory: WeaponCategory;
  /** Primary damage dice, e.g. "1d8", "2d6" */
  damageFormula: string;
  /** Optional versatile two-handed damage dice, e.g. "1d10" */
  versatileDamageFormula?: string;
  damageType: string;
  properties: WeaponProperty[];
  /** Optional range string, e.g. "24/96 m" or "6/18 m" */
  range?: string;
  /** Magic bonus applied to both attack and damage rolls (e.g. +1, +2, +3) */
  magicBonus?: number;
  /** Optional extra elemental/bonus damage, e.g. "1d6" or "2d6" */
  extraDamageFormula?: string;
  extraDamageType?: string;
  /** Optional ability override (e.g. "cha" for Hexblade, "int" for Artificer) */
  abilityOverride?: string;
  /** Whether the character is proficient with this weapon (default true) */
  proficient?: boolean;
  /** Optional expanded critical threshold (default 20) */
  criticalThreshold?: number;
}

export type AccessorySlot =
  | "ring"
  | "amulet"
  | "cloak"
  | "boots"
  | "gloves"
  | "belt"
  | "head"
  | "other";

export type ItemRarity = "common" | "uncommon" | "rare" | "very_rare" | "legendary";

export interface ArmorSpec {
  armorType: ArmorType;
  baseAc: number;
  /** null = unlimited DEX bonus (light armor), 0 = no DEX (heavy), 2 = max +2 (medium), etc. */
  dexBonusCap: number | null;
  minStrength?: number;
  stealthDisadvantage?: boolean;
  magicBonus?: number;
}

export interface EquipmentItem {
  id: string;
  catalogItemId?: string;
  name: string;
  category: EquipmentCategory;
  equipped: boolean;
  attuned?: boolean;
  rarity?: ItemRarity;
  accessorySlot?: AccessorySlot;
  requiresAttunement?: boolean;
  tags?: string[];
  description?: string;
  imageUrl?: string;
  weightKg?: number;
  costGp?: number;
  armor?: ArmorSpec;
  weapon?: WeaponSpec;
  effect?: Effect;
  /** Optional catalog spell IDs granted while equipped (and attuned if required) */
  grantedSpellIds?: string[];
  /** Optional collections granted by this item (e.g. Energy Ammo Box modes, Recipe Book, Bomb Belt) */
  grantedCollections?: ClassCollectionDefinition[];
  /** When grantedCollections become active: "equipped" (default, respects attunement) or "carried" (anywhere on sheet) */
  grantedCollectionsActivation?: "equipped" | "carried";
}

export interface CatalogItem {
  id: string;
  name: string;
  category: EquipmentCategory;
  rarity?: ItemRarity;
  accessorySlot?: AccessorySlot;
  requiresAttunement?: boolean;
  tags: string[];
  description?: string;
  imageUrl?: string;
  weightKg?: number;
  costGp?: number;
  armor?: ArmorSpec;
  weapon?: WeaponSpec;
  effect?: Effect;
  /** Optional catalog spell IDs granted while equipped (and attuned if required) */
  grantedSpellIds?: string[];
  /** Optional collections granted by this item */
  grantedCollections?: ClassCollectionDefinition[];
  /** When grantedCollections become active: "equipped" (default, respects attunement) or "carried" */
  grantedCollectionsActivation?: "equipped" | "carried";
  isSystem: boolean;
  createdBy?: string;
  createdAt: string;
}

export interface DamagePart {
  formula: string;
  damageType: string;
  label?: string;
}

export interface DamageBreakdownEntry {
  damageType: string;
  total: number;
  label?: string;
}

export type ActionKind = "attack" | "save" | "heal" | "utility" | "damage" | "check";

export interface ActionDefinition {
  id: string;
  name: string;
  kind: ActionKind;
  tags: string[];
  attackBonusFormula?: string;
  criticalThreshold?: number;
  /** Saving throw attribute for kind: "save" (e.g. "dex", "str", "con", "wis") */
  saveAttribute?: string;
  /** Saving throw DC formula for kind: "save" (e.g. "8 + @pb + @str.mod" or "16") */
  saveDcFormula?: string;
  damageFormula?: string;
  damageType?: string;
  /** Optional structured damage parts by type (enables per-type damage breakdown on rolls) */
  damageParts?: DamagePart[];
  description?: string;
}

export interface ResourceState {
  id: string;
  name: string;
  current: number;
  maxFormula: string;
  resetOn: ResourceResetRule;
  /** Optional dice formula rolled on Long Rest / Dawn (e.g. "1d3", "1d6 + 1") instead of full restore */
  dawnRollFormula?: string;
  /** Optional description shown in UI */
  description?: string;
  /** If true, tracks an upward counter (e.g. Curse 0/3) instead of spending down */
  isCounter?: boolean;
}

export interface EffectDuration {
  type: DurationType;
  remaining?: number;
}

export interface EffectStacking {
  mode: StackingMode;
  stackGroup?: string;
  stacks?: number;
  maxStacks?: number;
}

export interface Modifier {
  id?: string;
  label?: string;
  target: string;
  phase: ModifierPhase;
  formula: string;
  /** Optional damage type for roll:damage modifiers (enables separate typed damageBreakdown) */
  damageType?: string;
  overrideOp?: OverrideOp;
  requireTags?: string[];
  excludeTags?: string[];
}

export interface DamageDefenseGrant {
  damageType: string;
  kind: DamageDefenseKind;
  value?: number;
}

export type HookEventType =
  | "onTurnStart"
  | "onTurnEnd"
  | "beforeAttack"
  | "onDamageCalc"
  | "onTakeDamage";

export interface EffectHook {
  event: HookEventType;
  label: string;
  damageFormula?: string;
  damageType?: string;
  healFormula?: string;
}

export interface Effect {
  id: string;
  name: string;
  source: string;
  enabled: boolean;
  duration: EffectDuration;
  stacking?: EffectStacking;
  modifiers: Modifier[];
  defenses?: DamageDefenseGrant[];
  hooks?: EffectHook[];
  /** Tags that automatically receive advantage (e.g. "skill:stealth", "save:dex") */
  advantageTags?: string[];
  /** Tags that automatically receive disadvantage (e.g. "skill:stealth") */
  disadvantageTags?: string[];
}

export type ProficiencyMode = "total_level" | "highest_class";

export interface CampaignSettings {
  defaultMaxAttunements: number;
  useXp: boolean;
  /** "total_level" (D&D 5e default: ceil(@level / 4) + 1) or "highest_class" (ceil(@maxClassLevel / 4) + 1) */
  proficiencyMode?: ProficiencyMode;
}

export interface CampaignPermissions {
  manageRules: boolean;
  manageCombat: boolean;
  manageBuffs: boolean;
  hiddenRolls: boolean;
}

export interface CampaignMember {
  userId: string;
  username: string;
  displayName: string;
  role: "gm" | "player";
  permissions?: CampaignPermissions;
  joinedAt: string;
}

export interface Campaign {
  id: string;
  name: string;
  description?: string;
  joinCode: string;
  ownerUserId: string;
  members: CampaignMember[];
  settings: CampaignSettings;
  ruleset: Ruleset;
  classCatalog: Record<string, ClassDefinition>;
  sessionRoomCode: string;
  createdAt: string;
}

export type HpCalculationMode = "fixed" | "rolled" | "manual";

export type SpellSchool =
  | "abjuration"
  | "conjuration"
  | "divination"
  | "enchantment"
  | "evocation"
  | "illusion"
  | "necromancy"
  | "transmutation";

export type SpellActionKind = "attack" | "save" | "heal" | "buff" | "utility";

export type SpellComponent = "V" | "S" | "M";

export interface SpellSlotPool {
  level: number;
  current: number;
  max: number;
  resetOn?: "short_rest" | "long_rest";
}

export interface PactSlotPool {
  slotLevel: number;
  current: number;
  max: number;
}

export interface SpellcastingConfig {
  /** Attribute ID used for spellcasting, e.g. "int", "wis", "cha" */
  ability: string;
  /** "prepared" (Wizard/Cleric/Druid/Paladin/Artificer) vs "known" (Bard/Sorcerer/Warlock/Ranger) */
  preparationMode?: "prepared" | "known";
  /** Formula for max prepared spells (e.g. "max(1, @spell.mod + @level)") */
  maxPreparedFormula?: string;
  /** Optional custom attack bonus formula (default: "@<ability>.mod + @pb") */
  attackBonusFormula?: string;
  /** Optional custom save DC formula (default: "8 + @<ability>.mod + @pb") */
  saveDcFormula?: string;
  /** Standard spell slots by circle (1..9) */
  slots: SpellSlotPool[];
  /** Optional short-rest Pact Magic slots (e.g. Warlock or custom classes) */
  pactSlots?: PactSlotPool;
}

export interface SpellDefinition {
  id: string;
  catalogSpellId?: string;
  name: string;
  /** 0 = Cantrip (Truque), 1..9 = Spell Circle */
  level: number;
  school: SpellSchool;
  castingTime: string;
  range: string;
  duration: string;
  concentration: boolean;
  ritual: boolean;
  components: SpellComponent[];
  materialDescription?: string;
  actionKind: SpellActionKind;
  /** Whether spell attack rolls include proficiency bonus (default: true in D&D 5e) */
  useProficiencyOnAttack?: boolean;
  /** Optional toggle to add @pb to spell damage/heal rolls (default: false; can be enabled per spell) */
  addProficiencyToDamage?: boolean;
  damageFormula?: string;
  damageType?: string;
  healFormula?: string;
  saveAttribute?: string;
  /** What happens on a successful saving throw (e.g. "Metade do dano", "Nenhum efeito") */
  saveSuccessEffect?: string;
  /** Additional dice/bonus added per slot level above base level (e.g. "1d6" or "1d4 + 1") */
  higherLevelFormula?: string;
  /** Human-readable explanation of upcasting / higher-level scaling */
  higherLevelDescription?: string;
  /** If true (for cantrips), scales base dice count at character levels 5, 11, 17 */
  cantripScaling?: boolean;
  /** Optional buff/debuff Effect applied when cast */
  effect?: Effect;
  /** Optional class IDs that normally learn this spell (used ONLY for filtering, never blocks) */
  classes?: string[];
  tags: string[];
  description?: string;
}

export interface CharacterSpell extends SpellDefinition {
  prepared?: boolean;
  alwaysPrepared?: boolean;
  /** Set when this spell is automatically granted by an equipped/attuned item */
  sourceItemId?: string;
  sourceItemName?: string;
}

export interface CatalogSpell extends SpellDefinition {
  isSystem: boolean;
  createdBy?: string;
  createdAt: string;
}

export type FeatCategory = "combat" | "magic" | "defense" | "utility" | "custom";

export interface FeatChoiceSpec {
  /** Player picks 1 attribute from options to increase (and optionally gain save proficiency) */
  abilityIncrease?: {
    options: string[];
    amount: number;
    grantSaveProficiency?: boolean;
  };
  /** Player picks N spells from the Global Spells DB matching level (and optional schools) */
  spellPicks?: Array<{
    label: string;
    count: number;
    level: number;
    schools?: SpellSchool[];
  }>;
}

export interface FeatDefinition {
  id: string;
  catalogFeatId?: string;
  name: string;
  category: FeatCategory;
  prerequisite?: string;
  tags: string[];
  description?: string;
  /** Interactive choices resolved when adding this feat to a character */
  choices?: FeatChoiceSpec;
  /** Pipeline Effect (attribute bonuses, HP per level, AC, Initiative, Speed, advantageTags, etc.) */
  effect?: Effect;
  /** Optional catalog spell IDs automatically added to the character's Grimoire */
  grantedSpellIds?: string[];
  /** Optional saving throw proficiencies granted when taking this feat */
  grantedSaveProficiencies?: string[];
  /** Optional resource granted (e.g. Luck Points) */
  grantedResource?: {
    id: string;
    name: string;
    maxFormula: string;
    resetOn: ResourceResetRule;
  };
}

export interface CharacterFeat extends FeatDefinition {
  enabled: boolean;
}

export interface CatalogFeat extends FeatDefinition {
  isSystem: boolean;
  createdBy?: string;
  createdAt: string;
}

export interface ToolProficiencyEntry {
  id: string;
  name: string;
  defaultAttribute: string;
  proficiency: ProficiencyLevel;
}

export interface CharacterProficiencies {
  armors: ArmorType[];
  /** Weapon categories ("simple", "martial") or specific weapon names/ids */
  weapons: string[];
  tools: ToolProficiencyEntry[];
  languages: string[];
  senses?: string[];
}

export type RaceSize = "tiny" | "small" | "medium" | "large";

export interface RaceChoiceSpec {
  abilityIncrease?: {
    options: string[];
    /** How many distinct attributes the player picks (default 1; e.g. 2 for Half-Elf / Variant Human) */
    count?: number;
    amount: number;
  };
  spellPicks?: FeatChoiceSpec["spellPicks"];
}

export interface RaceGrantedResource {
  id: string;
  name: string;
  maxFormula: string;
  resetOn: ResourceResetRule;
  description?: string;
}

export interface RaceTraitDefinition {
  id: string;
  name: string;
  description?: string;
  enabled?: boolean;
  effect?: Effect;
  grantedSpellIds?: string[];
  grantedResource?: RaceGrantedResource;
}

export interface RaceDefinition {
  id: string;
  name: string;
  size: RaceSize;
  /** Base walking speed in meters (e.g. 9 for 30ft, 7.5 for 25ft, 10.5 for 35ft) */
  baseSpeed: number;
  /** Optional default attribute bonuses (e.g. { dex: 2, int: 1 }) */
  abilityBonuses?: Record<string, number>;
  /** Interactive choices resolved when applying this race (e.g. Variant Human / Half-Elf ASI or spells) */
  choices?: RaceChoiceSpec;
  languages: string[];
  senses?: string[];
  armorProficiencies?: ArmorType[];
  weaponProficiencies?: string[];
  skillProficiencies?: string[];
  grantedSpellIds?: string[];
  grantedResource?: RaceGrantedResource;
  traits: RaceTraitDefinition[];
  tags: string[];
  description?: string;
}

export interface CatalogRace extends RaceDefinition {
  isSystem: boolean;
  createdBy?: string;
  createdAt: string;
}

export interface HpLevelGain {
  level: number;
  classId: string;
  hitDie: number;
  /** Base die gain for this level (without CON modifier). Level 1 is always hitDie. */
  roll: number;
}

export type InventoryCategory =
  | "consumable"
  | "ammo"
  | "bomb"
  | "potion"
  | "food"
  | "material"
  | "book"
  | "misc";

export interface InventoryItem {
  id: string;
  name: string;
  quantity: number;
  /** Optional unit label (e.g. "m", "g", "frascos") */
  unit?: string;
  category: InventoryCategory;
  description?: string;
  weightKg?: number;
  tags?: string[];
  /** Optional dice formula rolled when using 1 unit (e.g. "3d6 + @int.mod + @pb" or "2d4 + 2") */
  rollFormula?: string;
  damageType?: string;
}

export interface CurrencyWallet {
  cp: number;
  sp: number;
  ep: number;
  gp: number;
  pp: number;
}

export interface CompanionEntry {
  id: string;
  name: string;
  kind: string;
  status: "active" | "resting" | "deceased";
  hpCurrent?: number;
  hpMax?: number;
  ac?: number;
  notes?: string;
}

export type CharacterNoteCategory = "combat" | "recipes" | "legacy" | "lore" | "general";

export interface CharacterNote {
  id: string;
  title: string;
  category: CharacterNoteCategory;
  content: string;
}

export interface BaseCharacter {
  id: string;
  campaignId?: string;
  /** "private" (default: owner + campaign GMs) or "campaign" (all campaign members can read) */
  visibility?: "private" | "campaign";
  name: string;
  avatarUrl?: string;
  rulesetId: string;
  xp?: number;
  classes: CharacterClassEntry[];
  attributes: Record<string, number>;
  savingThrows: Record<string, ProficiencyLevel>;
  skills: Record<string, ProficiencyLevel>;
  hp: {
    current: number;
    maxBase: number;
    temp: number;
    mode?: HpCalculationMode;
    levelGains?: HpLevelGain[];
    manualBonus?: number;
  };
  baseSpeed?: number;
  baseAcFormula?: string;
  maxAttunements?: number;
  resources: ResourceState[];
  activeEffects: Effect[];
  equipment?: EquipmentItem[];
  inventory?: InventoryItem[];
  currency?: CurrencyWallet;
  companions?: CompanionEntry[];
  notes?: CharacterNote[];
  actions?: ActionDefinition[];
  spellcasting?: SpellcastingConfig;
  spells?: CharacterSpell[];
  feats?: CharacterFeat[];
  proficiencies?: CharacterProficiencies;
  raceId?: string;
  raceName?: string;
  size?: RaceSize;
  raceTraits?: RaceTraitDefinition[];
  classDiceOverrides?: Record<string, string>;
  classCollections?: Record<string, CharacterClassCollectionState>;
  rollTables?: RollTableDefinition[];
  concentratingOn?: {
    spellId: string;
    spellName: string;
  };
}

export type FormulaContext = Record<string, number>;

export interface DieRoll {
  value: number;
  kept: boolean;
  rerolled: boolean;
  exploded: boolean;
  isCritical: boolean;
  isFumble: boolean;
}

export interface DiceGroupResult {
  notation: string;
  count: number;
  sides: number;
  rolls: DieRoll[];
  subtotal: number;
}

export interface FormulaResult {
  total: number;
  expression: string;
  resolvedExpression: string;
  dice: DiceGroupResult[];
}

export interface PipelineStep {
  source: string;
  label: string;
  phase: ModifierPhase | "situational" | "defense";
  formula: string;
  /** Optional evaluated expression with variables and dice expanded (e.g. "1 + (5 + 6 + 8)") */
  resolvedFormula?: string;
  value: number;
  applied: boolean;
  reasonIfIgnored?: string;
  dice?: DiceGroupResult[];
  damageType?: string;
}

export interface EffectiveAttribute {
  id: string;
  base: number;
  score: number;
  mod: number;
  steps: PipelineStep[];
}

export interface EffectiveSavingThrow {
  attributeId: string;
  proficiency: ProficiencyLevel;
  bonus: number;
  steps: PipelineStep[];
}

export interface EffectiveSkill {
  id: string;
  attributeId: string;
  proficiency: ProficiencyLevel;
  bonus: number;
  steps: PipelineStep[];
}

export interface EffectiveResource {
  id: string;
  name: string;
  current: number;
  max: number;
  resetOn: ResourceResetRule;
  dawnRollFormula?: string;
  description?: string;
  isCounter?: boolean;
}

export interface EffectiveDamageDefense {
  resistance: boolean;
  vulnerability: boolean;
  immunity: boolean;
  flatReduction: number;
}

export interface EffectiveCharacter {
  id: string;
  name: string;
  rulesetId: string;
  level: number;
  proficiencyBonus: number;
  classes: CharacterClassEntry[];
  attributes: Record<string, EffectiveAttribute>;
  savingThrows: Record<string, EffectiveSavingThrow>;
  skills: Record<string, EffectiveSkill>;
  combat: {
    ac: number;
    acSteps: PipelineStep[];
    initiative: number;
    initiativeSteps: PipelineStep[];
    speed: number;
    speedSteps: PipelineStep[];
    passivePerception: number;
  };
  attunement: {
    used: number;
    max: number;
  };
  spellcasting?: {
    ability: string;
    abilityMod: number;
    preparationMode: "prepared" | "known";
    maxPrepared?: number;
    preparedCount: number;
    spellAttackBonus: number;
    spellSaveDc: number;
    attackSteps: PipelineStep[];
    dcSteps: PipelineStep[];
    slots: SpellSlotPool[];
    pactSlots?: PactSlotPool;
    concentratingOn?: {
      spellId: string;
      spellName: string;
    };
  };
  hp: {
    current: number;
    max: number;
    maxSteps: PipelineStep[];
    temp: number;
  };
  resources: Record<string, EffectiveResource>;
  defenses: Record<string, EffectiveDamageDefense>;
  advantageTags: string[];
  disadvantageTags: string[];
  variables: FormulaContext;
  classDice?: ResolvedClassDie[];
  diceVars?: Record<string, string>;
}

export interface SituationalModifier {
  formula?: string;
  advantage?: AdvantageMode;
}

export interface RollBatchEntry {
  total: number;
  resolvedExpression: string;
  dice: DiceGroupResult[];
}

export interface RollResult {
  total: number;
  expression: string;
  tags: string[];
  dice: DiceGroupResult[];
  steps: PipelineStep[];
  isCritical: boolean;
  isFumble: boolean;
  advantageUsed?: AdvantageMode;
  /** Effective d20 critical face threshold used (e.g. 19 for Improved Critical) */
  criticalThresholdUsed?: number;
  /** Optional subtotal grouped by damage type (e.g. piercing: 14, lightning: 9) */
  damageBreakdown?: DamageBreakdownEntry[];
  /** Optional repeated roll entries when using N#expr (e.g. 10#8d8+2d10) */
  batchResults?: RollBatchEntry[];
}

export interface MonsterAttack {
  id: string;
  name: string;
  attackBonus: number;
  damageFormula: string;
  damageType: string;
  description?: string;
}

export interface CatalogMonster {
  id: string;
  name: string;
  size?: RaceSize;
  creatureType?: string;
  cr?: string;
  hpMax: number;
  ac: number;
  initiativeBonus: number;
  speed?: number;
  resistances?: string[];
  immunities?: string[];
  vulnerabilities?: string[];
  attacks: MonsterAttack[];
  notes?: string;
  tags: string[];
  isSystem: boolean;
  createdBy?: string;
  createdAt: string;
}

export type CampaignNoteCategory = "session" | "lore" | "npc" | "quest" | "rules" | "general";
export type CampaignNoteVisibility = "private" | "public";

export interface CampaignNote {
  id: string;
  campaignId: string;
  authorUserId: string;
  authorUsername: string;
  authorDisplayName: string;
  authorRole: "gm" | "player";
  title: string;
  category: CampaignNoteCategory;
  content: string;
  visibility: CampaignNoteVisibility;
  createdAt: string;
  updatedAt: string;
}

export interface CampaignCharacterSummary {
  id: string;
  name: string;
  avatarUrl?: string;
  level: number;
  classes: CharacterClassEntry[];
  hpCurrent: number;
  hpMax: number;
  ac: number;
  ownerUserId: string;
  ownerUsername: string;
  ownerDisplayName: string;
  ownerRole: "gm" | "player";
  visibility: "private" | "campaign";
  isOwner: boolean;
  isReadOnly: boolean;
  updatedAt: string;
}
