# Wireframes Iniciais — Vellum

Esboços estruturais das telas principais do **Vellum**, priorizando **Mobile-First** (uso confortável com uma mão e rolagem em 1 toque) e visão combinada no **Desktop**, mantendo a interface leve e desacoplada.

---

## 1. Mobile — Visão do Jogador (Prioridade)

Estrutura pensada para evitar excesso de menus e re-renderizações:
- **Header fixo compacto:** nome, multiclasse/níveis, CA, barra de HP (com ajuste rápido `+/-` ao tocar) e indicador de turno/rodada.
- **Navegação por 4 abas inferiores fixas:** `Combate`, `Ficha`, `Buffs/Itens`, `Sala/Chat`.
- **Regra 80/20 sempre acessível:** seletor rápido `Normal / Vant / Desv` e campo de modificador situacional `+Mod` no topo da aba de Combate.

### Aba `Combate` (Tela Principal em Sessão)

```text
┌──────────────────────────────┐
│ Kael (Guerr 3 / Barb 1)  CA 17│  ← Barra fixa no topo
│ HP [███████░░] 34/42 (+5) ⚡ │  ← Toque no HP abre ajuste rápido (+/-)
│ Turno: Rodada 2 • Sua vez!   │  ← Indicador compacto de combate
├──────────────────────────────┤
│ [Normal] [Vant] [Desv] [+Mod]│  ← Regra 80/20: ajuste rápido sem abrir menu
│                              │
│ AÇÕES RÁPIDAS (1 toque)      │
│ ┌──────────────────────────┐ │
│ │ ⚔️ Machado Grande   +6   │ │  ← Toque rola ataque; ícone ao lado rola dano
│ │    1d12+4 cortante  [🎲] │ │
│ └──────────────────────────┘ │
│ ┌──────────────────────────┐ │
│ │ 🪓 Machado (Fúria)  +6   │ │
│ │    1d12+6 cortante  [🎲] │ │
│ └──────────────────────────┘ │
│                              │
│ RECURSOS                     │
│ Fúria [● ● ○]  Surto [●]     │  ← Bolinhas tocáveis para gastar/recuperar
│                              │
│ TESTES RÁPIDOS               │
│ [Inic +2] [Perc +3] [Atlet+6]│
├──────────────────────────────┤
│ [⚔️Comb] [📄Ficha] [✨Buff] [💬Sala] │ ← Abas inferiores fixas
└──────────────────────────────┘
```

### Demais Abas Mobile
- **`📄 Ficha`:** grade `3×2` dos atributos (toque curto rola teste de atributo; toque longo ou ícone secundário rola salvaguarda), busca/filtro rápido de perícias e resumo de classes/subclasses/nível.
- **`✨ Buffs/Itens`:** lista de buffs, debuffs, passivas e equipamentos com switches liga/desliga, badge de duração (`8 turnos`, `Concentração`, `Permanente`) e preview imediato dos valores afetados.
- **`💬 Sala/Chat`:** feed leve em tempo real (estado isolado da ficha) com cards compactos de rolagem (total em destaque + toque expande o *breakdown*) e barra inferior para chat ou comando rápido (`/r 1d20+5`).

---

## 2. Desktop — Visão Combinada (3 Colunas)

Reaproveita exatamente os mesmos componentes do Mobile, dispostos lado a lado para evitar troca constante de abas:

```text
┌─────────────────────────────────────────────────────────────────────────┐
│ Vellum • Sala: Mesa de Sábado   [Rodada 2: Kael → Goblin → Lyra]  [Mestre]│
├───────────────────────┬──────────────────────────┬──────────────────────┤
│ FICHA & BUFFS         │ COMBATE & AÇÕES          │ SALA / FEED          │
│                       │                          │                      │
│ Kael • HP 34/42 (+5)  │ [Normal][Vant][Desv][+0] │ Lyra rolou Percepção │
│ CA 17 | Inic +2 | 9m  │                          │  🎯 18  (1d20:15 +3) │
│                       │ ⚔️ Machado Grande   +6   │                      │
│ [FOR+4][DES+2][CON+3] │    Dano: 1d12+4 cortante │ Kael atacou Machado  │
│ [INT-1][SAB+1][CAR+0] │                          │  🎯 22  (1d20:16 +6) │
│                       │ 🪓 Arremesso Machado +6  │  ▸ ver breakdown     │
│ [Perícias] [Buffs]    │    Dano: 1d6+4 cortante  │                      │
│  ● Atletismo      +6  │                          │                      │
│  ○ Furtividade    +2  │ RECURSOS                 │                      │
│  ● Percepção      +3  │ Fúria [● ● ○] Surto [●]  │                      │
│                       │                          ├──────────────────────┤
│ BUFFS ATIVOS          │                          │ /r ou mensagem... [↵]│
│ [ON] Fúria (8t)       │                          │                      │
└───────────────────────┴──────────────────────────┴──────────────────────┘
```

---

## 3. Visão do Mestre (Desktop e Mobile)

Acesso adicional na mesma interface para o usuário com papel de Mestre na sala:
- **Painel de Mesa (Jogadores + NPCs):** lista compacta com HP, CA, iniciativa e buffs ativos de todos os participantes da cena.
- **Gestão de Combate:** controle de ordem de iniciativa, botão de **Avançar Turno** (disparando decremento/expiração de buffs) e criação rápida de NPCs/inimigos.
- **Intervenção Direta:** inspecionar qualquer ficha em tempo real e aplicar/remover buffs ou debuffs em qualquer personagem.
- **Rolagem Oculta:** toggle `🔒 Oculta` no painel de rolagem para rolar atrás do escudo do Mestre (visível apenas para ele no feed).
