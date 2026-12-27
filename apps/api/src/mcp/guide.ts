/**
 * Single source of truth for the Vellum MCP Server instructions & full AI guide.
 * Served automatically via:
 * - MCP `initialize` (`result.instructions`)
 * - MCP `resources/list` + `resources/read` (`vellum://docs/mcp-guide`)
 * - MCP `prompts/list` + `prompts/get` (`vellum-onboarding`)
 * - MCP tool `get_mcp_guide`
 * - Public HTTP endpoint `GET /mcp/guide`
 *
 * Keep this file (and docs/MCP_GUIDE.md) updated whenever MCP tools or schemas evolve.
 */

export const MCP_GUIDE_RESOURCE_URI = "vellum://docs/mcp-guide";
export const MCP_GUIDE_PROMPT_NAME = "vellum-onboarding";

export const MCP_INITIALIZE_INSTRUCTIONS = [
  "Você está conectado ao servidor MCP do Vellum (sistema de RPG modular).",
  "",
  "⚠️ LEIA PRIMEIRO (OBRIGATÓRIO): Antes de criar ou editar classes, itens, armas, magias, monstros ou fichas, CHAME a tool `get_mcp_guide` (ou leia o resource `vellum://docs/mcp-guide` / prompt `vellum-onboarding`). O guia contém todos os schemas exatos, fórmulas do @vellum/core e exemplos prontos.",
  "",
  "Resumo rápido das regras essenciais:",
  "1) Ordem recomendada: Campanha -> Magias/Receitas -> Itens (com grantedSpellIds/grantedCollections) -> Raças, Talentos e Classes -> Ficha -> Vincular itens/magias/talentos/raça.",
  "2) Tags de Magias vs Receitas: magias normais usam a tag 'magia' (padrão se omitido). Receitas exclusivas de coleção (ex.: Petiscos de Cozinheiro) devem ser criadas SEM 'magia' (ex.: tags: ['petisco']) para não poluir o Grimório normal.",
  "3) Coleções de Classe (class.collections) e classCollections: suportam catalogSource ({ kind: 'spells', filterTags, filterClasses, allowBrowseAll }), rótulos customizados (knownLabel, activeLabel) e limites próprios. Na ficha (patch.classCollections), a chave é DIRETAMENTE o collection.id (NUNCA use prefixo classId:).",
  "4) Itens com poderes: create_catalog_item aceita grantedSpellIds (sincroniza magias no Grimório) e grantedCollections + grantedCollectionsActivation ('equipped' | 'carried') para coleções concedidas por itens.",
  "5) Combate modular (checkboxes) & dano composto: buffs opcionais (Ataque Furtivo, Sharpshooter, Thunder Monger, Arma Alquímica) devem ser cadastrados em activeEffects/feats com modifiers target 'roll:attack' ou 'roll:damage' (com damageType opcional) e enabled: false quando opcionais. Armas com múltiplos tipos de dano usam damageParts[] e damageTypeOptions[].",
  "6) Tabelas Roláveis Compostas (rollTables, ex.: Wild Brew): cada entrada em subtables[].entries aceita effectFormula, effectDamageType e effectModifierFormula (ex.: '+2d10', '-1d10') para o botão 'Rolar Efeito' em 1 clique.",
  "7) Proficiências da ficha: use SEMPRE 'armors' (plural) e 'tools' como lista de objetos { id, name, defaultAttribute, proficiency }.",
].join("\n");

export const MCP_FULL_GUIDE_MD = `# Vellum MCP — Guia Oficial para Agentes de IA

Este documento descreve **tudo o que o servidor MCP do Vellum consegue criar, consultar, editar e remover**, com o catálogo completo das **53 tools**, schemas exatos, fórmulas do motor \`@vellum/core\`, exemplos de JSON e cuidados para evitar erros.

---

## 1. Conexão, Descoberta e Autenticação

- **Endpoint MCP (JSON-RPC 2.0 over HTTP):** \`https://vellum.luw17.online/mcp\`
- **Guia público em Markdown:** \`GET https://vellum.luw17.online/mcp/guide\`
- **Descoberta automática no MCP:**
  - \`initialize\` → retorna resumo obrigatório em \`result.instructions\`
  - \`tools/call\` → \`get_mcp_guide\` (primeira tool da lista)
  - \`resources/read\` → \`vellum://docs/mcp-guide\`
  - \`prompts/get\` → \`vellum-onboarding\`
- **Header de autenticação:** \`Authorization: Bearer vlm_<SUA_API_KEY>\`
- **Protocolo:** \`2024-11-05\` (\`initialize\`, \`tools/list\`, \`tools/call\`, \`resources/list\`, \`resources/read\`, \`prompts/list\`, \`prompts/get\`).
- **Escopo:** Tudo criado na **Database Geral** (itens, magias/receitas, classes, raças, talentos, monstros) fica salvo no banco persistente e disponível para **todas as mesas/campanhas**. Fichas e campanhas pertencem à conta autenticada.

---

## 2. Catálogo Completo das 53 Tools

### A. Documentação, Conta e Rolagem
| Tool | O que faz | Parâmetros principais |
| --- | --- | --- |
| \`get_mcp_guide\` | Retorna este guia completo sempre atualizado (**chame primeiro!**) | — |
| \`whoami\` | Retorna dados da conta autenticada | — |
| \`roll_formula\` | Avalia qualquer fórmula de dados no \`@vellum/core\` (usando variáveis e \`@die.*\` da ficha se \`characterId\` for informado) | \`expression\` (obrig.), \`characterId?\` |

### B. Campanhas e Regras da Mesa
| Tool | O que faz | Parâmetros principais |
| --- | --- | --- |
| \`list_campaigns\` | Lista campanhas da conta | — |
| \`create_campaign\` | Cria nova campanha (como Mestre) | \`name\` (obrig.), \`description?\` |
| \`patch_campaign\` | Altera regras da campanha (limite de sintonização, XP, perícias extras, tipos de dano extras) | \`campaignId\`, \`patch\` (obrig.) |
| \`list_campaign_notes\` | Lista anotações da campanha visíveis para você (suas notas + notas públicas de outros membros) | \`campaignId\` (obrig.) |
| \`create_campaign_note\` | Cria anotação na campanha (privada por padrão; \`visibility: "public"\` compartilha com toda a mesa) | \`campaignId\`, \`title\`, \`content\` (obrig.), \`category?\`, \`visibility?\` |
| \`update_campaign_note\` / \`delete_campaign_note\` | Edita (\`patch\`, incluindo \`visibility\`) ou remove uma anotação sua na campanha | \`campaignId\`, \`noteId\` (obrig.), \`patch\` (no update) |

### C. Database Geral — Itens, Armaduras e Equipamentos
| Tool | O que faz | Parâmetros principais |
| --- | --- | --- |
| \`list_catalog_items\` | Busca itens na Database Geral (D&D 5e + customizados) | \`category?\`, \`armorType?\`, \`query?\`, \`tag?\` |
| \`create_catalog_item\` | Cria qualquer item (\`weapon\`, \`armor\`, \`shield\`, \`accessory\`, \`gear\`) com raridade, sintonização, \`armor\`, \`weapon\` (com \`damageParts\` e \`damageTypeOptions\`), \`effect\`, **\`grantedSpellIds\`** e **\`grantedCollections\`** (com \`grantedCollectionsActivation\`: \`"equipped"\` ou \`"carried"\`) | \`name\`, \`category\` (obrig.) + opcionais |
| \`create_catalog_armor\` | Atalho para criar armadura ou escudo | \`name\`, \`armorType\`, \`baseAc\` (obrig.) + opcionais |
| \`equip_catalog_item\` | Adiciona item do catálogo à ficha, com opção de já equipar, sintonizar e **sincronizar \`grantedSpellIds\`** automaticamente no Grimório | \`characterId\`, \`catalogItemId\` (obrig.), \`equip?\`, \`attune?\` |
| \`update_catalog_item\` / \`delete_catalog_item\` | Edita (\`patch\`) ou remove um item customizado da Database Geral | \`itemId\` (obrig.), \`patch\` (no update) |

### D. Database Geral — Magias & Receitas (por Tags)
| Tool | O que faz | Parâmetros principais |
| --- | --- | --- |
| \`list_catalog_spells\` | Lista magias e receitas (D&D 5e com tag \`magia\` + customizadas por tag como \`petisco\`) | \`level?\` (\`0\`=truque, \`1..9\`), \`tag?\`, \`query?\` |
| \`create_catalog_spell\` | Cria magia ou receita na Database Geral. Se \`tags\` for omitido, recebe \`"magia"\` automaticamente; se passar só \`tags: ["petisco"]\` (sem \`"magia"\`), **não** aparece no Grimório normal — só nas Coleções de Classe que puxam aquela tag | \`name\`, \`level\`, \`school\` (obrig.) + \`castingTime?\`, \`range?\`, \`duration?\`, \`concentration?\`, \`ritual?\`, \`components?\`, \`actionKind?\`, \`damageFormula?\`, \`damageType?\`, \`healFormula?\`, \`saveAttribute?\`, \`higherLevelFormula?\`, \`cantripScaling?\`, \`effect?\`, \`classes?\`, \`tags?\`, \`description?\` |
| \`add_spell_to_character\` | Adiciona magia da Database Geral ao Grimório da ficha | \`characterId\`, \`catalogSpellId\` (obrig.), \`prepared?\` |
| \`update_catalog_spell\` / \`delete_catalog_spell\` | Edita (\`patch\`, ex.: \`tags\`, \`classes\`) ou remove uma magia/receita customizada | \`spellId\` (obrig.), \`patch\` (no update) |

### E. Database Geral — Classes Homebrew (Dados Progressivos, Coleções e RollTables)
| Tool | O que faz | Parâmetros principais |
| --- | --- | --- |
| \`list_catalog_classes\` | Lista classes (12 D&D 5e + homebrew) | \`query?\` |
| \`create_catalog_class\` | Cria classe completa com subclasses, conjuração, recursos (aceitam \`requiredSubclassId\`/\`subclassId\`), **\`classDice\`** (\`@die.<id>\`, aceitam \`minLevel\` e \`requiredSubclassId\`), **\`collections\`** (com \`catalogSource\`, \`knownLabel\`, \`activeLabel\`, \`knownLimitFormula\`, \`limitFormula\`), **\`rollTables\`** (tabelas compostas como Wild Brew) e \`features\` (aceitam \`requiredSubclassId\`/\`subclassId\`) | \`name\`, \`hitDie\` (obrig.) + opcionais |
| \`update_catalog_class\` / \`delete_catalog_class\` | Edita (\`patch\`, ex.: adicionar \`collections\`, \`classDice\`, \`rollTables\`) ou remove uma classe homebrew | \`classId\` (obrig.), \`patch\` (no update) |

### F. Database Geral — Raças / Espécies
| Tool | O que faz | Parâmetros principais |
| --- | --- | --- |
| \`list_catalog_races\` | Lista raças da Database Geral | \`query?\` |
| \`create_catalog_race\` | Cria raça homebrew (tamanho, deslocamento em metros, bônus de atributo, idiomas, sentidos, traços com \`effect\`) | \`name\` (obrig.) + opcionais |
| \`set_character_race\` | Aplica raça do catálogo em uma ficha | \`characterId\`, \`catalogRaceId\` (obrig.) |
| \`update_catalog_race\` / \`delete_catalog_race\` | Edita (\`patch\`) ou remove uma raça customizada | \`raceId\` (obrig.), \`patch\` (no update) |

### G. Database Geral — Talentos (Feats)
| Tool | O que faz | Parâmetros principais |
| --- | --- | --- |
| \`list_catalog_feats\` | Lista talentos da Database Geral | \`query?\` |
| \`create_catalog_feat\` | Cria talento com \`effect\` (incluindo \`roll:attack\` / \`roll:damage\` para virar checkbox modular em Combate), \`grantedSpellIds\`, \`grantedSaveProficiencies\` e \`grantedResource\` | \`name\` (obrig.) + opcionais |
| \`add_feat_to_character\` | Aplica talento na ficha (suporta \`selectedAbility\`, \`selectedSpellIds\` e concede magias/recursos automaticamente) | \`characterId\`, \`catalogFeatId\` (obrig.) + escolhas |
| \`update_catalog_feat\` / \`delete_catalog_feat\` | Edita (\`patch\`) ou remove um talento customizado | \`featId\` (obrig.), \`patch\` (no update) |

### H. Fichas de Personagem e Módulos da Ficha
| Tool | O que faz | Parâmetros principais |
| --- | --- | --- |
| \`list_characters\` | Lista fichas da conta (resumo efetivo) | — |
| \`get_character\` | Retorna \`base\` + \`effective\` (calculado pelo motor) | \`characterId\` (obrig.) |
| \`create_character\` | Cria ficha (suporta multiclasse \`classes[]\`, atributos, perícias, HP, XP, avatar, campanha, proficiências) | \`name\` (obrig.) + opcionais |
| \`update_character\` | Atualiza qualquer campo da ficha (\`visibility\`: \`"private"\`|\`"campaign"\`, \`spellcasting\`, \`classCollections\`, \`classDiceOverrides\`, \`rollTables\`, \`hp\`, \`classes\`, \`activeEffects\`, \`actions\`, etc.) | \`characterId\`, \`patch\` (obrig.) |
| \`transfer_character\` | Transfere a propriedade de uma ficha sua para outro usuário (ideal para importar ficha de um amigo e entregar na conta dele) | \`characterId\` (obrig.), \`targetUsername?\` ou \`targetUserId?\`, \`campaignId?\` |
| \`delete_character\` | Remove ficha da conta | \`characterId\` (obrig.) |
| \`add_effect\` | Adiciona buff/debuff/passiva estruturada (com \`roll:attack\`/\`roll:damage\` vira checkbox modular na aba Combate) | \`characterId\`, \`effect\` (obrig.) |
| \`add_action\` | Adiciona ataque ou ação rápida (suporta \`damageParts[]\`, \`damageTypeOptions[]\` e \`weaponGroup\`) | \`characterId\`, \`action\` (obrig.) |
| \`add_equipment\` | Adiciona equipamento direto na ficha (fora do catálogo) | \`characterId\`, \`item\` (obrig.) |
| \`add_inventory_item\` | Adiciona consumível/estoque à mochila (com \`rollFormula\` opcional) | \`characterId\`, \`item\` (obrig.) |
| \`update_currency\` | Atualiza carteira de moedas (\`cp\`, \`sp\`, \`ep\`, \`gp\`, \`pp\`) | \`characterId\`, \`currency\` (obrig.) |
| \`add_resource\` | Adiciona recurso, carga de item (\`dawnRollFormula\`) ou contador (\`isCounter: true\`) | \`characterId\`, \`resource\` (obrig.) |
| \`add_companion\` | Adiciona pet, familiar ou montaria | \`characterId\`, \`companion\` (obrig.) |
| \`add_note\` | Adiciona nota (\`combat\`, \`recipes\`, \`legacy\`, \`lore\`, \`general\`) | \`characterId\`, \`note\` (obrig.) |

### I. Database Geral — Monstros & NPCs (Mestre)
| Tool | O que faz | Parâmetros principais |
| --- | --- | --- |
| \`list_catalog_monsters\` | Lista monstros/NPCs salvos na Database Geral | \`query?\` |
| \`create_catalog_monster\` | Cria monstro leve (HP, CA, iniciativa, resistências/imunidades/vulnerabilidades e \`attacks[]\`) | \`name\`, \`hpMax\`, \`ac\` (obrig.) + \`initiativeBonus?\`, \`cr?\`, \`resistances?\`, \`immunities?\`, \`vulnerabilities?\`, \`attacks?\`, \`notes?\` |
| \`update_catalog_monster\` / \`delete_catalog_monster\` | Edita (\`patch\`) ou remove um monstro customizado | \`monsterId\` (obrig.), \`patch\` (no update) |

---

## 3. Fórmulas, Variáveis e Alvos do Motor (\`@vellum/core\`)

- **Atributos:** \`@str\`, \`@dex\`, \`@con\`, \`@int\`, \`@wis\`, \`@cha\` e modificadores \`@str.mod\` … \`@cha.mod\`
- **Progressão:** \`@level\` (soma de todas as classes), \`@maxClassLevel\` (maior nível entre as classes — usado quando \`campaign.settings.proficiencyMode === "highest_class"\`), \`@pb\`, \`@class.<classId>\`, \`@spell.mod\`
- **Dados progressivos de classe:** \`@die.<id>\` (ex.: \`2@die.morsel + @con.mod\`)
- **Funções:** \`max(a, b)\`, \`min(a, b)\`, \`floor(x)\`, \`ceil(x)\`
- **Alvos (\`target\`) de \`Modifier\`:**
  - \`combat:ac\`, \`combat:initiative\`, \`combat:speed\`, \`resource:hp.max\`
  - \`roll:attack\`, \`roll:damage\` (aceita \`damageType\` opcional, ex.: \`"lightning"\`, \`"poison"\`, \`"piercing"\`, \`"blood"\`, para separar no breakdown de dano e aparecer como checkbox modular na aba Combate!), \`roll:critThreshold\` (ex.: \`phase: "override", overrideOp: "max", formula: "19"\` ou \`phase: "flat", formula: "-1"\` para Crítico 19–20!)
  - \`attr.<id>\`, \`save.<id>\`, \`save.all\`, \`skill.<id>\`
  - \`phase\`: \`"base"\` | \`"flat"\` | \`"mult"\` | \`"override"\`

---

## 4. Exemplos de Payloads Prontos

### 4.1 Item mágico que concede magias e/ou coleções (\`create_catalog_item\`)
- \`grantedSpellIds\`: sincroniza magias no Grimório automaticamente ao equipar/sintonizar via \`equip_catalog_item\`.
- \`grantedCollections\`: injeta coleções próprias na aba **Coleções** (ex.: modos de munição de uma Caixa de Munição, grimório portátil). Use \`grantedCollectionsActivation: "equipped"\` (padrão, respeita sintonização) ou \`"carried"\` (ativo só de estar na mochila/ficha).

\`\`\`json
{
  "name": "Caixa de Munição Elemental",
  "category": "accessory",
  "rarity": "rare",
  "accessorySlot": "other",
  "requiresAttunement": true,
  "tags": ["municao", "elemental", "magico"],
  "grantedSpellIds": ["dnd5e-spell-burning-hands"],
  "grantedCollectionsActivation": "equipped",
  "grantedCollections": [
    {
      "id": "modos-municao-elemental",
      "name": "Modos de Munição",
      "mode": "picks",
      "knownLabel": "Modos Disponíveis",
      "activeLabel": "Modo Carregado",
      "limitFormula": "1",
      "entries": [
        {
          "id": "modo-eletrico",
          "name": "Munição Elétrica (+1d6 elétrico)",
          "description": "Adiciona 1d6 de dano elétrico aos disparos.",
          "effect": {
            "id": "eff-municao-eletrica",
            "name": "Munição Elétrica",
            "source": "item:caixa-municao",
            "enabled": true,
            "duration": { "type": "permanent" },
            "modifiers": [
              { "target": "roll:damage", "phase": "flat", "formula": "1d6", "damageType": "lightning" }
            ]
          }
        }
      ]
    }
  ]
}
\`\`\`

### 4.2 Arma com múltiplos tipos de dano (\`damageParts\`) e modos agrupados (\`add_action\`)
- Para armas que causam **dois ou mais tipos de dano simultâneos** (ex.: \`4d6 piercing + 3d8 blood\`), preencha \`damageParts\` (cada parte com \`formula\` e \`damageType\`). A UI exibe todas as partes na prévia do botão e separa cada tipo no breakdown da rolagem (incluindo críticos 2× / 3×).
- Para armas que podem alternar o tipo de dano principal, preencha \`damageTypeOptions: ["piercing", "lightning", "fire"]\`.
- Para agrupar vários modos de disparo/ataque sob a mesma arma na aba Combate, defina \`weaponGroup\` igual em todos os modos (ou use o padrão \`"Nome da Arma — Modo"\`).

\`\`\`json
{
  "characterId": "char-...",
  "action": {
    "name": "Veia de Aço — Disparo Rápido (4 Tiros)",
    "weaponGroup": "Veia de Aço",
    "kind": "attack",
    "tags": ["weapon", "ranged", "firearm"],
    "attackBonusFormula": "@dex.mod + @pb + 2",
    "damageFormula": "4d6",
    "damageType": "piercing",
    "damageParts": [
      { "formula": "4d6", "damageType": "piercing" },
      { "formula": "3d8", "damageType": "blood" }
    ],
    "damageTypeOptions": ["piercing", "lightning", "fire", "cold"]
  }
}
\`\`\`

### 4.3 Checkboxes modulares de combate (\`add_effect\`, \`feats\`, \`classes\` e \`races\`)
Qualquer efeito em \`character.activeEffects\` (ou talento em \`character.feats\`) que possua modificadores em \`roll:attack\` ou \`roll:damage\` aparece automaticamente como **checkbox clicável na aba Combate**, atualizando a prévia dos botões de Ataque e Dano em tempo real e separando o dano extra no breakdown!
- **Efeitos situacionais vindos de Classe/Raça (\`enabled: false\`):** ao cadastrar uma \`feature.effect\` em uma classe (ex.: Ataque Furtivo, Executar, Fúria, Thunder Monger) ou \`trait.effect\` em uma raça com \`"enabled": false\`, o motor sincroniza automaticamente esse efeito para \`character.activeEffects\` desligado — aparecendo como checkbox pronta na aba Combate/Buffs sem precisar cadastrar manualmente em cada ficha!
- **Defaults seguros:** \`modifiers\` e \`defenses\` em qualquer \`Effect\` são opcionais (pode enviar só \`defenses\` sem \`modifiers: []\` ou vice-versa).
- **IMPORTANTE:** NÃO embuta esses bônus situacionais dentro da \`damageFormula\` da arma — cadastre-os como \`effect\` opcional (\`"enabled": false\`) com \`damageType\` explícito!

### 4.3.1 Raças com \`choices\`, \`grantedSpellIds\` e \`grantedResource\`
- \`create_catalog_race\` aceita \`choices: { abilityIncrease?: { options, amount, count? }, spellPicks?: [...] }\`, \`grantedSpellIds\`, \`grantedResource: { id, name, maxFormula, resetOn }\`, e também \`grantedSpellIds\` / \`grantedResource\` dentro de cada \`trait\`.
- Ao aplicar via \`set_character_race\`, passe \`selectedAbilities\` (ex.: \`["dex", "wis"]\`) e/ou \`selectedSpellIds\` para resolver as escolhas automaticamente — magias inatas entram com \`alwaysPrepared: true\` e recursos raciais entram em \`character.resources\`.

\`\`\`json
{
  "characterId": "char-...",
  "effect": {
    "id": "eff-ataque-furtivo",
    "name": "Ataque Furtivo (Ladino)",
    "source": "class:rogue",
    "enabled": false,
    "duration": { "type": "permanent" },
    "modifiers": [
      { "target": "roll:damage", "phase": "flat", "formula": "3d6", "damageType": "piercing" }
    ]
  }
}
\`\`\`

Exemplo com penalidade de acerto + bônus de dano (ex.: **Atirador Aguçado / Sharpshooter**):
\`\`\`json
{
  "characterId": "char-...",
  "effect": {
    "id": "eff-sharpshooter",
    "name": "Atirador Aguçado (-5 / +10)",
    "source": "feat:sharpshooter",
    "enabled": false,
    "duration": { "type": "permanent" },
    "modifiers": [
      { "target": "roll:attack", "phase": "flat", "formula": "-5" },
      { "target": "roll:damage", "phase": "flat", "formula": "10", "damageType": "piercing" }
    ]
  }
}
\`\`\`

### 4.4 Classe Alquimista com Livro de Receitas + Doses Preparadas (\`mode: "doses"\`, \`create_catalog_class\`)
- Use \`mode: "doses"\` com \`costSource: "spell_slot" | "resource" | "none"\` e \`resetOn: "long_rest" | "short_rest" | "manual"\` quando o personagem puder preparar **múltiplas doses** da mesma receita (ex.: \`2× Curar Ferimentos Nv 2\`), descontando o custo ao preparar e rolando com upcast automático ao clicar em **Usar**.
\`\`\`json
{
  "name": "Alquimista",
  "hitDie": 8,
  "savingThrowProficiencies": ["dex", "int"],
  "armorProficiencies": ["light"],
  "weaponProficiencies": ["simple"],
  "collections": [
    {
      "id": "livro-receitas",
      "name": "Livro de Receitas",
      "mode": "doses",
      "costSource": "spell_slot",
      "resetOn": "long_rest",
      "knownLabel": "Livro de Receitas",
      "activeLabel": "Poções Preparadas",
      "limitFormula": "max(1, @int.mod + @class.alquimista)",
      "saveDcFormula": "8 + @pb + @int.mod",
      "catalogSource": {
        "kind": "spells",
        "filterTags": ["magia"],
        "allowBrowseAll": true
      },
      "entries": []
    }
  ],
  "features": []
}
\`\`\`

### 4.5 Classe Cozinheiro puxando apenas receitas com tag \`petisco\` + Dado Progressivo
\`\`\`json
{
  "name": "Cozinheiro",
  "hitDie": 8,
  "savingThrowProficiencies": ["con", "wis"],
  "classDice": [
    {
      "id": "tempero",
      "name": "Dado de Tempero",
      "defaultDie": "1d4",
      "progression": [
        { "minLevel": 1, "die": "1d4" },
        { "minLevel": 5, "die": "1d6" },
        { "minLevel": 11, "die": "1d8" }
      ]
    }
  ],
  "collections": [
    {
      "id": "petiscos",
      "name": "Petiscos",
      "mode": "picks",
      "knownLabel": "Receitas",
      "activeLabel": "Petiscos Preparados",
      "limitFormula": "max(1, @con.mod + @pb)",
      "saveDcFormula": "8 + @pb + @con.mod",
      "catalogSource": {
        "kind": "spells",
        "filterTags": ["petisco"],
        "allowBrowseAll": true
      },
      "entries": []
    }
  ],
  "features": []
}
\`\`\`

### 4.6 Preencher Coleções na Ficha (\`update_character\` → \`patch.classCollections\`)
> **IMPORTANTE:** A chave em \`classCollections\` é **diretamente o \`collection.id\`** (ex.: \`"livro-receitas"\`, \`"petiscos"\`, \`"infusoes"\`) — **NÃO** use prefixo \`classId:\`.
\`\`\`json
{
  "characterId": "char-...",
  "patch": {
    "classCollections": {
      "livro-receitas": {
        "knownIds": ["dnd5e-spell-cure-wounds", "spell-my2e4dar-ed1ce5"],
        "activeIds": [],
        "doses": [
          { "entryId": "dnd5e-spell-cure-wounds", "level": 2, "count": 2 }
        ],
        "targetEquipmentByEntryId": {},
        "customEntries": []
      },
      "infusoes": {
        "knownIds": ["inf-arma-aprimorada"],
        "activeIds": ["inf-arma-aprimorada"],
        "targetEquipmentByEntryId": {
          "inf-arma-aprimorada": "eq-id-da-arma-na-ficha"
        }
      }
    }
  }
}
\`\`\`

### 4.7 Tabelas Roláveis Compostas (\`rollTables\`, ex.: Wild Brew)
Podem ser cadastradas tanto na **classe** (\`create_catalog_class\` / \`update_catalog_class\`) quanto direto na **ficha** (\`update_character\` → \`patch.rollTables\`).
- \`minClassLevel?\` e \`requiredSubclassId?\`: filtram automaticamente quando a tabela aparece na aba Coleções.
- Cada entrada de \`subtables[].entries\` aceita:
  - \`min\`, \`max\`, \`title\`, \`description\`
  - \`effectFormula?\`: fórmula base do efeito/dano/cura (ex.: \`"4d10"\`)
  - \`effectDamageType?\`: tipo de dano ou rótulo (ex.: \`"acid"\`, \`"fire"\`, \`"healing"\`)
  - \`effectModifierFormula?\`: modificador de dados que aquela subtabela soma ou subtrai no efeito final (ex.: \`"+2d10"\`, \`"+1d10"\`, \`"-1d10"\`)
- Na interface, o card montado combina \`effectFormula\` + todos os \`effectModifierFormula\` sorteados + o campo opcional **"Mod. nos dados do efeito"** (ex.: \`+2d10\` do *Trouble Brewing*) e exibe o botão **"Rolar Efeito"** em 1 clique.

\`\`\`json
{
  "rollTables": [
    {
      "id": "wild-brew",
      "name": "Wild Brew (Poção Selvagem)",
      "minClassLevel": 3,
      "requiredSubclassId": "experimentalist",
      "subtables": [
        {
          "id": "area",
          "name": "Área / Entrega",
          "formula": "1d12",
          "entries": [
            {
              "min": 1,
              "max": 1,
              "title": "Alvo Único",
              "description": "Afeta 1 criatura.",
              "effectModifierFormula": "+2d10"
            },
            {
              "min": 10,
              "max": 12,
              "title": "Cone 9 m",
              "description": "Todas as criaturas em cone de 9 m.",
              "effectModifierFormula": "-1d10"
            }
          ]
        },
        {
          "id": "effect",
          "name": "Efeito",
          "formula": "1d20",
          "entries": [
            {
              "min": 1,
              "max": 1,
              "title": "Explosão Ácida",
              "description": "4d10 de dano ácido (Salv. DES metade).",
              "effectFormula": "4d10",
              "effectDamageType": "acid"
            }
          ]
        }
      ]
    }
  ]
}
\`\`\`

### 4.8 Monstros & NPCs customizados (\`create_catalog_monster\`)
\`\`\`json
{
  "name": "Golem de Vapor",
  "cr": "5",
  "hpMax": 95,
  "ac": 16,
  "initiativeBonus": 1,
  "resistances": ["fire", "piercing"],
  "immunities": ["poison"],
  "attacks": [
    {
      "name": "Punho Pressurizado",
      "attackBonus": 7,
      "damageFormula": "2d8 + 4",
      "damageType": "bludgeoning"
    }
  ],
  "notes": "Ao cair abaixo de 50% HP, libera nuvem de vapor (3d6 fogo, Salv. CON CD 14)."
}
\`\`\`

---

## 5. Ordem Recomendada, Erros Comuns & Checklist de Validação

1. **Ordem de importação:** \`create_campaign\`/\`patch_campaign\` → \`create_catalog_spell\` → \`create_catalog_item\`/\`create_catalog_armor\` → \`create_catalog_race\` / \`create_catalog_feat\` / \`create_catalog_class\` → \`create_character\` → \`set_character_race\`, \`add_feat_to_character\`, \`equip_catalog_item\`, \`add_spell_to_character\`, \`update_character\`, \`add_inventory_item\`, \`update_currency\`, \`add_resource\`, \`add_companion\`, \`add_note\`.
2. **\`proficiencies\` sempre estruturado (use \`armors\` no plural!):**
   \`\`\`json
   {
     "armors": ["light", "medium"],
     "weapons": ["simple", "martial"],
     "tools": [
       { "id": "cook_utensils", "name": "Utensílios de Cozinheiro", "defaultAttribute": "wis", "proficiency": "expertise" }
     ],
     "languages": ["Comum"],
     "senses": ["Visão no Escuro 18 m"]
   }
   \`\`\`
3. **Tags de magia vs receita:** para uma magia normal aparecer no Grimório, mantenha a tag \`"magia"\` (ou omita \`tags\`). Para petiscos/receitas exclusivas de coleção de classe, passe apenas \`tags: ["petisco"]\` (sem \`"magia"\`).
4. **Chaves de \`classCollections\`:** sempre \`collection.id\` puro (ex.: \`"petiscos"\`), nunca \`"classId:petiscos"\`.
5. **Buffs opcionais vs dano fixo:** coloque bônus situacionais/opcionais (Ataque Furtivo, Sharpshooter, Thunder Monger, Arma Alquímica) em \`activeEffects\` com \`enabled: false\` e \`damageType\` preenchido — não dentro da \`damageFormula\` da arma.
6. **Validação final obrigatória:** chame \`get_character\` após concluir a ficha e verifique \`effective\` (CA, HP, perícias, CD, \`@die.*\`, \`damageParts\` e magias sincronizadas).
`;
