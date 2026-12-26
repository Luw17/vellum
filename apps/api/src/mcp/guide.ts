/**
 * Single source of truth for the Vellum MCP Server instructions & full AI guide.
 * Served automatically via:
 * - MCP `initialize` (`result.instructions`)
 * - MCP `resources/list` + `resources/read` (`vellum://docs/mcp-guide`)
 * - MCP tool `get_mcp_guide`
 * - Public HTTP endpoint `GET /mcp/guide`
 *
 * Keep this file (and docs/MCP_GUIDE.md) updated whenever MCP tools or schemas evolve.
 */

export const MCP_GUIDE_RESOURCE_URI = "vellum://docs/mcp-guide";

export const MCP_INITIALIZE_INSTRUCTIONS = [
  "Você está conectado ao servidor MCP do Vellum (sistema de RPG modular).",
  "ANTES de criar classes, itens, magias ou fichas complexas, chame a tool `get_mcp_guide` (ou leia o resource `vellum://docs/mcp-guide`) para consultar os schemas exatos, fórmulas e exemplos.",
  "Regras essenciais para evitar erros:",
  "1) Ordem recomendada: Campanha -> Magias/Receitas -> Itens (com grantedSpellIds) -> Raças, Talentos e Classes -> Ficha -> Vincular itens/magias/talentos/raça.",
  "2) Tags de Magias vs Receitas: magias normais usam a tag 'magia' (padrão se omitido). Receitas exclusivas de coleção (ex.: Petiscos de Cozinheiro) devem ser criadas SEM 'magia' (ex.: tags: ['petisco']) para não aparecerem no Grimório normal.",
  "3) Coleções de Classe (class.collections): suportam catalogSource ({ kind: 'spells', filterTags, filterClasses, allowBrowseAll }), rótulos customizados (knownLabel, activeLabel) e limites próprios (knownLimitFormula, limitFormula). Dados progressivos usam classDice + '@die.<id>'.",
  "4) Itens que concedem magias: passe grantedSpellIds em create_catalog_item; ao equipar/sintonizar via equip_catalog_item, as magias sincronizam automaticamente no Grimório.",
  "5) Proficiências da ficha: use SEMPRE 'armors' (plural) e 'tools' como lista de objetos { id, name, defaultAttribute, proficiency }.",
].join("\n");

export const MCP_FULL_GUIDE_MD = `# Vellum MCP — Guia Oficial para Agentes de IA

Este documento descreve **tudo o que o servidor MCP do Vellum consegue criar, consultar, editar e remover**, com o catálogo completo das **48 tools**, schemas exatos, fórmulas do motor \`@vellum/core\`, exemplos de JSON e cuidados para evitar erros.

---

## 1. Conexão e Autenticação

- **Endpoint MCP (JSON-RPC 2.0 over HTTP):** \`https://vellum.luw17.online/mcp\`
- **Guia público em Markdown:** \`GET https://vellum.luw17.online/mcp/guide\`
- **Header de autenticação:** \`Authorization: Bearer vlm_<SUA_API_KEY>\`
- **Protocolo:** \`2024-11-05\` (\`initialize\`, \`tools/list\`, \`tools/call\`, \`resources/list\`, \`resources/read\`).
- **Escopo:** Tudo criado na **Database Geral** (itens, magias/receitas, classes, raças, talentos) fica salvo no banco persistente e disponível para **todas as mesas/campanhas**. Fichas e campanhas pertencem à conta autenticada.

---

## 2. Catálogo Completo das 48 Tools

### A. Documentação, Conta e Rolagem
| Tool | O que faz | Parâmetros principais |
| --- | --- | --- |
| \`get_mcp_guide\` | Retorna este guia completo sempre atualizado | — |
| \`whoami\` | Retorna dados da conta autenticada | — |
| \`roll_formula\` | Avalia qualquer fórmula de dados no \`@vellum/core\` (usando variáveis e \`@die.*\` da ficha se \`characterId\` for informado) | \`expression\` (obrig.), \`characterId?\` |

### B. Campanhas e Regras da Mesa
| Tool | O que faz | Parâmetros principais |
| --- | --- | --- |
| \`list_campaigns\` | Lista campanhas da conta | — |
| \`create_campaign\` | Cria nova campanha (como Mestre) | \`name\` (obrig.), \`description?\` |
| \`patch_campaign\` | Altera regras da campanha (limite de sintonização, XP, perícias extras, tipos de dano extras) | \`campaignId\`, \`patch\` (obrig.) |

### C. Database Geral — Itens, Armaduras e Equipamentos
| Tool | O que faz | Parâmetros principais |
| --- | --- | --- |
| \`list_catalog_items\` | Busca itens na Database Geral (D&D 5e + customizados) | \`category?\`, \`armorType?\`, \`query?\`, \`tag?\` |
| \`create_catalog_item\` | Cria qualquer item (\`weapon\`, \`armor\`, \`shield\`, \`accessory\`, \`gear\`) com raridade, sintonização, \`armor\`, \`weapon\`, \`effect\`, **\`grantedSpellIds\`** e **\`grantedCollections\`** (com \`grantedCollectionsActivation\`: \`"equipped"\` ou \`"carried"\`) | \`name\`, \`category\` (obrig.) + opcionais |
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

### E. Database Geral — Classes Homebrew (Dados Progressivos e Coleções)
| Tool | O que faz | Parâmetros principais |
| --- | --- | --- |
| \`list_catalog_classes\` | Lista classes (12 D&D 5e + homebrew) | \`query?\` |
| \`create_catalog_class\` | Cria classe completa com subclasses, conjuração, recursos, **\`classDice\`** (\`@die.<id>\`), **\`collections\`** (com \`catalogSource\`, \`knownLabel\`, \`activeLabel\`, \`knownLimitFormula\`, \`limitFormula\`) e \`features\` | \`name\`, \`hitDie\` (obrig.) + opcionais |
| \`update_catalog_class\` / \`delete_catalog_class\` | Edita (\`patch\`, ex.: adicionar \`collections\` e \`classDice\`) ou remove uma classe homebrew | \`classId\` (obrig.), \`patch\` (no update) |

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
| \`create_catalog_feat\` | Cria talento com \`effect\`, \`grantedSpellIds\`, \`grantedSaveProficiencies\` e \`grantedResource\` | \`name\` (obrig.) + opcionais |
| \`add_feat_to_character\` | Aplica talento na ficha (suporta \`selectedAbility\`, \`selectedSpellIds\` e concede magias/recursos automaticamente) | \`characterId\`, \`catalogFeatId\` (obrig.) + escolhas |
| \`update_catalog_feat\` / \`delete_catalog_feat\` | Edita (\`patch\`) ou remove um talento customizado | \`featId\` (obrig.), \`patch\` (no update) |

### H. Fichas de Personagem e Módulos da Ficha
| Tool | O que faz | Parâmetros principais |
| --- | --- | --- |
| \`list_characters\` | Lista fichas da conta (resumo efetivo) | — |
| \`get_character\` | Retorna \`base\` + \`effective\` (calculado pelo motor) | \`characterId\` (obrig.) |
| \`create_character\` | Cria ficha (suporta multiclasse \`classes[]\`, atributos, perícias, HP, XP, avatar, campanha, proficiências) | \`name\` (obrig.) + opcionais |
| \`update_character\` | Atualiza qualquer campo da ficha (\`spellcasting\`, \`classCollections\`, \`classDiceOverrides\`, \`hp\`, \`classes\`, etc.) | \`characterId\`, \`patch\` (obrig.) |
| \`delete_character\` | Remove ficha da conta | \`characterId\` (obrig.) |
| \`add_effect\` | Adiciona buff/debuff/passiva estruturada | \`characterId\`, \`effect\` (obrig.) |
| \`add_action\` | Adiciona ataque ou ação rápida | \`characterId\`, \`action\` (obrig.) |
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
- **Progressão:** \`@level\`, \`@pb\`, \`@class.<classId>\`, \`@spell.mod\`
- **Dados progressivos de classe:** \`@die.<id>\` (ex.: \`2@die.morsel + @con.mod\`)
- **Funções:** \`max(a, b)\`, \`min(a, b)\`, \`floor(x)\`, \`ceil(x)\`
- **Alvos (\`target\`) de \`Modifier\`:**
  - \`combat:ac\`, \`combat:initiative\`, \`combat:speed\`, \`resource:hp.max\`
  - \`roll:attack\`, \`roll:damage\` (aceita \`damageType\` opcional, ex.: \`"lightning"\`, \`"poison"\`, \`"piercing"\`, para separar no breakdown de dano e aparecer como checkbox modular na aba Combate!), \`attr.<id>\`, \`save.<id>\`, \`save.all\`, \`skill.<id>\`
  - \`phase\`: \`"base"\` | \`"flat"\` | \`"mult"\` | \`"override"\`

---

## 4. Exemplos de Payloads Prontos

### 4.1 Item mágico que concede magias (\`create_catalog_item\`)
\`\`\`json
{
  "name": "Anel das Chamas Etéreas",
  "category": "accessory",
  "rarity": "rare",
  "accessorySlot": "ring",
  "requiresAttunement": true,
  "tags": ["fogo", "anel", "magico"],
  "grantedSpellIds": ["dnd5e-spell-burning-hands", "dnd5e-spell-misty-step"],
  "effect": {
    "id": "eff-anel-chamas",
    "name": "Anel das Chamas Etéreas",
    "source": "item:anel-chamas",
    "enabled": true,
    "duration": { "type": "permanent" },
    "modifiers": [{ "target": "combat:ac", "phase": "flat", "formula": "1" }],
    "defenses": [{ "damageType": "fire", "kind": "resistance" }]
  }
}
\`\`\`

### 4.2 Classe Alquimista com Livro de Receitas puxando todas as magias (\`create_catalog_class\`)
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
      "mode": "picks",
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

### 4.3 Classe Cozinheiro puxando apenas receitas com tag \`petisco\` + Dado Progressivo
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

### 4.4 Preencher Coleções na Ficha (\`update_character\` → \`patch.classCollections\`)
> **IMPORTANTE:** A chave em \`classCollections\` é **diretamente o \`collection.id\`** (ex.: \`"livro-receitas"\`, \`"petiscos"\`, \`"infusoes"\`) — **NÃO** use prefixo \`classId:\`.
\`\`\`json
{
  "characterId": "char-...",
  "patch": {
    "classCollections": {
      "livro-receitas": {
        "knownIds": ["dnd5e-spell-cure-wounds", "spell-my2e4dar-ed1ce5"],
        "activeIds": ["dnd5e-spell-cure-wounds"],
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

### 4.5 Tabelas Roláveis Compostas em Classes ou Fichas (\`rollTables\`, ex.: Wild Brew)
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
            { "min": 1, "max": 1, "title": "Alvo Único", "description": "Afeta 1 criatura.", "effectModifierFormula": "+2d10" }
          ]
        },
        {
          "id": "effect",
          "name": "Efeito",
          "formula": "1d20",
          "entries": [
            { "min": 1, "max": 1, "title": "Explosão Ácida", "description": "4d10 ácido.", "effectFormula": "4d10", "effectDamageType": "acid" }
          ]
        }
      ]
    }
  ]
}
\`\`\`

---

## 5. Ordem Recomendada & Cuidados Obrigatórios

1. **Ordem de importação:** \`create_campaign\`/\`patch_campaign\` → \`create_catalog_spell\` → \`create_catalog_item\`/\`create_catalog_armor\` → \`create_catalog_race\` / \`create_catalog_feat\` / \`create_catalog_class\` → \`create_character\` → \`set_character_race\`, \`add_feat_to_character\`, \`equip_catalog_item\`, \`add_spell_to_character\`, \`update_character\`, \`add_inventory_item\`, \`update_currency\`, \`add_resource\`, \`add_companion\`, \`add_note\`.
2. **\`proficiencies\` sempre estruturado:**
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
4. **Validação final:** chame \`get_character\` após concluir a ficha e verifique \`effective\` (CA, HP, perícias, CD, \`@die.*\` e magias sincronizadas).
`;
