export const DAMAGE_TYPE_PT: Record<string, string> = {
  slashing: "Cortante",
  piercing: "Perfurante",
  bludgeoning: "Concussão",
  fire: "Fogo",
  cold: "Frio",
  lightning: "Elétrico",
  thunder: "Trovejante",
  acid: "Ácido",
  poison: "Veneno",
  necrotic: "Necrótico",
  radiant: "Radiante",
  force: "Energia",
  psychic: "Psíquico",
  blood: "Sangue",
  healing: "Cura",
  physical: "Físico",
  magical: "Mágico",
};

export function formatDamageTypePt(raw?: string | null): string {
  if (typeof raw !== "string" || !raw.trim()) return "";
  const key = raw.trim().toLowerCase();
  if (DAMAGE_TYPE_PT[key]) return DAMAGE_TYPE_PT[key];
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export const DEFENSE_KIND_PT: Record<string, string> = {
  resistance: "Resistência",
  immunity: "Imunidade",
  vulnerability: "Vulnerabilidade",
};

export function formatDefenseKindPt(kind: string): string {
  return DEFENSE_KIND_PT[kind.toLowerCase()] ?? kind;
}

export interface TagOption {
  value: string;
  label: string;
}

export const COMBAT_TAG_OPTIONS: TagOption[] = [
  { value: "weapon", label: "Arma" },
  { value: "melee", label: "Corpo a Corpo" },
  { value: "ranged", label: "À Distância" },
  { value: "firearm", label: "Arma de Fogo" },
  { value: "spell", label: "Magia" },
  { value: "magic", label: "Mágico" },
  { value: "attack", label: "Ataque" },
  { value: "damage", label: "Dano" },
  { value: "heal", label: "Cura" },
  { value: "save", label: "Salvaguarda" },
  { value: "finesse", label: "Acuidade" },
  { value: "light", label: "Leve" },
  { value: "heavy", label: "Pesada" },
  { value: "two_handed", label: "Duas Mãos" },
  { value: "thrown", label: "Arremesso" },
  { value: "silvered", label: "Prateada" },
];

export const EQUIPMENT_TAG_OPTIONS: TagOption[] = [
  { value: "magic", label: "Mágico" },
  { value: "weapon", label: "Arma" },
  { value: "armor", label: "Armadura" },
  { value: "shield", label: "Escudo" },
  { value: "accessory", label: "Acessório" },
  { value: "melee", label: "Corpo a Corpo" },
  { value: "ranged", label: "À Distância" },
  { value: "firearm", label: "Arma de Fogo" },
  { value: "finesse", label: "Acuidade" },
  { value: "light", label: "Leve" },
  { value: "heavy", label: "Pesada" },
  { value: "two_handed", label: "Duas Mãos" },
  { value: "versatile", label: "Versátil" },
  { value: "thrown", label: "Arremesso" },
  { value: "ammunition", label: "Munição" },
  { value: "spellbook", label: "Grimório" },
  { value: "consumable", label: "Consumível" },
  { value: "blood", label: "Sangue" },
];

const TAG_LABEL_MAP: Record<string, string> = Object.fromEntries(
  [...COMBAT_TAG_OPTIONS, ...EQUIPMENT_TAG_OPTIONS].map((o) => [o.value, o.label]),
);

export function formatTagPt(tag?: string | null): string {
  if (typeof tag !== "string" || !tag.trim()) return "";
  const key = tag.trim().toLowerCase();
  return TAG_LABEL_MAP[key] ?? DAMAGE_TYPE_PT[key] ?? tag;
}
