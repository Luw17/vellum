# Modelo de Domínio e Fórmulas — Vellum

Este documento especifica o modelo de domínio inicial do **Vellum** (`packages/core`), adotando **D&D 5e** como preset base (`dnd5e-base`) sobre uma estrutura totalmente orientada a dados (*data-driven*) e pronta para expansões futuras da mesa (novos atributos, novas perícias, recursos customizados, sistemas de magia, etc.).

---

## 1. Princípio de Extensibilidade: `Ruleset` como Dados

O motor `packages/core` **não** possui atributos, perícias, tipos de dano ou recursos hardcoded. Toda campanha carrega uma definição de `Ruleset` — começando pelo preset `dnd5e-base` — que pode ser estendida sem alterar código do motor.

### 1.1. Atributos (`AttributeDefinition`)
Cada atributo define:
- `id`: identificador estável (ex.: `str`, `dex`, `con`, `int`, `wis`, `cha`)
- `name` / `shortName`: nome de exibição (ex.: `Força` / `FOR`)
- `modifierFormula`: fórmula do modificador derivado (no 5e: `floor((@score - 10) / 2)`)

### 1.2. Perícias (`SkillDefinition`)
Lista aberta e extensível:
- `id`: identificador (ex.: `stealth`, `perception`, ou perícias customizadas da mesa)
- `name`: nome de exibição
- `defaultAttribute`: atributo padrão vinculado (ex.: `dex`), podendo ser sobrescrito em uma rolagem específica
- **Graus de proficiência:** `none` (`0`), `half` (`floor(@pb / 2)`), `proficient` (`@pb`), `expertise` (`@pb * 2`)

### 1.3. Tipos de Dano e Tags (`DamageType` & `Tag`)
- Tipos de dano são tags padronizadas, começando pelos 13 tipos do D&D 5e:
  `slashing`, `piercing`, `bludgeoning`, `fire`, `cold`, `lightning`, `acid`, `poison`, `thunder`, `radiant`, `necrotic`, `psychic`, `force` (com espaço aberto para novos tipos, como `true`).
- Ações e rolagens carregam um conjunto de tags de contexto (ex.: `["attack", "weapon", "melee", "slashing"]`, `["check", "skill:stealth"]`, `["save", "save:dex"]`).

### 1.4. Recursos (`ResourceDefinition`)
Base enxuta para o MVP (sistema completo de magia ficará para uma expansão dedicada):
- **HP (`hp`)**: `current`, `max` (editável ou fórmula), `temp` (HP temporário).
- **Recursos genéricos (`resources`)**: lista extensível por personagem/classe (ex.: `Fúria 3/3`, `Ki 5/5`, `Surto de Ação 1/1`, ou futuramente `Mana` e `Espaços de Magia`).
  - Campos: `id`, `name`, `current`, `maxFormula`, `resetOn` (`short_rest` | `long_rest` | `turn` | `manual`).

---

## 2. Ficha Base vs. Ficha Efetiva

O estado salvo do personagem (**Ficha Base**) nunca é sobrescrito por cálculos de buffs ou equipamentos. A **Ficha Efetiva** é sempre derivada de forma determinística pelo `core`:

```text
EffectiveCharacter = computeEffectiveCharacter(ruleset, baseCharacter, activeEffects)
```

### 2.1. Ficha Base (`BaseCharacter`)
- **Identidade:** `id`, `name`, `rulesetId`
- **Classes (suporte nativo a multiclasse):**
  - `classes: Array<{ classId: string; level: number; subclassId?: string }>`
  - O nível total (`@level`) é derivado da soma dos níveis de todas as classes.
- **Atributos base:** mapa `Record<attributeId, number>`
- **Proficiências:**
  - `savingThrows`: `Record<attributeId, ProficiencyLevel>`
  - `skills`: `Record<skillId, ProficiencyLevel>`
- **Estado mutável de sessão:**
  - `hp`: `{ current: number; maxBase: number; temp: number }`
  - `resources`: `Record<resourceId, { current: number; maxFormula: string; resetOn: ResetRule }>`
- **Acervo:** `equipment`, `features` (habilidades/passivas), `actions` (atalhos de rolagem/ataque), `activeEffects` (buffs/debuffs ativos).

### 2.2. Ficha Efetiva (`EffectiveCharacter`)
Calculada sob demanda pelo `core`:
- `level`: soma dos níveis de `classes`
- `proficiencyBonus` (`@pb`): `ceil(@level / 4) + 1` (fórmula configurável no `Ruleset`)
- `attributes`: `{ score, mod }` final de cada atributo (com breakdown de modificadores)
- `savingThrows` e `skills`: bônus final de cada teste
- `combat`: `ac` (CA), `initiative`, `speed` (deslocamento), `passivePerception`
- `defenses`: mapa por tipo de dano contendo `resistances` (`×0.5`), `vulnerabilities` (`×2`), `immunities` (`×0`) e `flatReduction` (`RD`, opcional para expansões)
- `resources`: valores máximos resolvidos de cada recurso

---

## 3. Efeitos, Modificadores e Pipeline

Classes, subclasses, equipamentos, passivas e buffs/debuffs aplicam alterações no personagem usando a mesma estrutura de **Efeito (`Effect`)**.

### 3.1. Estrutura de um Efeito
- `id`, `name`, `source` (ex.: `"classe:barbaro"`, `"item:anel_protecao"`, `"buff:bencao"`)
- `enabled`: booleano (permite ligar/desligar com preview instantâneo)
- `duration`: `{ type: "permanent" | "scene" | "rounds" | "turns" | "concentration"; remaining?: number }`
- `stacking`:
  - `mode`: `"stack"` (soma sempre) | `"highest"` (não empilha no mesmo `stackGroup`, prevalece o maior) | `"charges"` (acumula de `1` até `maxStacks`)
  - `stackGroup?: string`
  - `stacks?: number`, `maxStacks?: number`
- `modifiers`: lista de `Modifier`

### 3.2. Estrutura de um Modificador (`Modifier`)
- `target`: alvo do cálculo (ex.: `attr:str`, `skill:stealth`, `combat:ac`, `roll:attack`, `roll:damage`, `resource:hp.max`)
- `phase`: fase fixa no pipeline:
  1. `base` — define ou substitui a fórmula/valor inicial
  2. `flat` — soma/subtração fixa ou dados extras (ex.: `+2`, `+1d4`)
  3. `mult` — multiplicadores/percentuais (ex.: `×2`, `×0.5`, `+20%`)
  4. `override` — limites finais (`min`, `max`), valor fixo absoluto ou flags especiais (ex.: `ignore_resistance`)
- `formula`: expressão avaliável (ex.: `"2"`, `"1d4"`, `"@str.mod"`, `"@stacks * 2"`)
- `requireTags?: string[]` — todas as tags exigidas para o modificador entrar
- `excludeTags?: string[]` — se qualquer tag estiver presente, o modificador é ignorado

---

## 4. Formato das Fórmulas e Expressões (`packages/core`)

O motor de fórmulas usa um parser próprio em TypeScript puro (AST segura, sem `eval`), retornando sempre o **valor final** + **breakdown completo**.

### 4.1. Sintaxe Suportada (Fase 1)

| Categoria | Sintaxe | Exemplos |
| :--- | :--- | :--- |
| **Aritmética** | `+`, `-`, `*`, `/`, `( )` | `1d8 + @str.mod + 2` |
| **Dados** | `NdS` | `1d20`, `2d6`, `3d8` |
| **Manter / Descartar** | `khN`, `klN`, `dhN`, `dlN` | `2d20kh1` (vantagem), `2d20kl1` (desvantagem), `4d6dl1` |
| **Rerrolar / Explosivo** | `rN`, `r<=N`, `!` | `1d6r1`, `2d6r<=2`, `1d8!` |
| **Variáveis** | `@caminho` | `@str.mod`, `@dex.score`, `@pb`, `@level`, `@class.guerreiro.level`, `@hp.current`, `@stacks` |
| **Funções** | `floor`, `ceil`, `round`, `min`, `max`, `abs`, `clamp` | `floor(@level / 2)`, `max(1, @con.mod)` |
| **Condicional** | `if(cond, a, b)` com `==`, `!=`, `<`, `<=`, `>`, `>=` | `if(@level >= 5, 2d8, 1d8)` |

### 4.2. Regras de Crítico e Vantagem (Preset 5e, Sobrescrevível)
- **Vantagem / Desvantagem:** aplicadas na rolagem de `d20` (`2d20kh1` / `2d20kl1`). Se ambas estiverem presentes simultaneamente, cancelam-se (`1d20`).
- **Crítico (padrão 5e):** disparado no `20` natural (margem configurável por ação/modificador, ex.: `19–20`). Por padrão, dobra a quantidade de dados rolados no dano (mantendo bônus fixos intactos), com opção de override para outras regras de crítico da mesa.
- **Modificador Situacional (Regra 80/20):** toda rolagem aceita um parâmetro opcional `situational: { formula?: string; advantage?: "normal" | "advantage" | "disadvantage" }` injetado diretamente na hora da ação.

### 4.3. Contrato de Breakdown da Rolagem
Toda execução retorna um objeto estruturado com:
- `total`: resultado numérico final
- `expression`: expressão original e expressão resolvida
- `dice`: lista de cada grupo de dados com resultados individuais, dados mantidos/descartados/rerrolados e flags de crítico/falha crítica
- `steps`: lista ordenada de contribuições por fase do pipeline (`source`, `label`, `phase`, `value`, `applied`, `reasonIfIgnored`)
