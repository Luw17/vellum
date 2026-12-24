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

export interface ClassFeatureDefinition {
  id: string;
  name: string;
  description?: string;
  minLevel: number;
  subclassId?: string;
  effect?: Effect;
}

export interface ClassDefinition {
  id: string;
  name: string;
  hitDie: number;
  tags: string[];
  savingThrowProficiencies: string[];
  features: ClassFeatureDefinition[];
}

export type EquipmentCategory = "weapon" | "armor" | "shield" | "accessory" | "gear";

export type ArmorType = "light" | "medium" | "heavy" | "shield";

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
  effect?: Effect;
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
  effect?: Effect;
  isSystem: boolean;
  createdBy?: string;
  createdAt: string;
}

export interface ActionDefinition {
  id: string;
  name: string;
  kind: "attack" | "damage" | "check";
  tags: string[];
  attackBonusFormula?: string;
  criticalThreshold?: number;
  damageFormula?: string;
  damageType?: string;
  description?: string;
}

export interface ResourceState {
  id: string;
  name: string;
  current: number;
  maxFormula: string;
  resetOn: ResourceResetRule;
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

export interface CampaignSettings {
  defaultMaxAttunements: number;
  useXp: boolean;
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

export interface BaseCharacter {
  id: string;
  campaignId?: string;
  name: string;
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
  };
  baseSpeed?: number;
  baseAcFormula?: string;
  maxAttunements?: number;
  resources: ResourceState[];
  activeEffects: Effect[];
  equipment?: EquipmentItem[];
  actions?: ActionDefinition[];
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
  value: number;
  applied: boolean;
  reasonIfIgnored?: string;
  dice?: DiceGroupResult[];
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
}

export interface SituationalModifier {
  formula?: string;
  advantage?: AdvantageMode;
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
}
