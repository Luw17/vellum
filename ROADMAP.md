# Roadmap — Vellum

Plano evolutivo de desenvolvimento do **Vellum**, dividido em fases incrementais para validar as mecânicas reais na mesa desde cedo sem cair na armadilha de tentar automatizar tudo de uma vez.

---

## Fase 0 — Fundação e Modelagem (Concluída)

Objetivo: alinhar decisões técnicas e estruturar a base antes de escrever código de produção.

- [x] Escolha do nome (**Vellum**) e definição da stack (Monorepo TypeScript + React)
- [x] Definição da arquitetura em 3 camadas (`core`, `api`, `web`)
- [x] Definição das diretrizes de performance e foco Mobile-First
- [x] Detalhar o modelo de domínio inicial do SRPG (atributos base, recursos como HP/Mana, tipos de dano e tags)
- [x] Definir o formato das fórmulas/expressões suportadas pelo motor
- [x] Desenhar wireframes simples das telas principais (Mobile e Desktop)
- [x] Inicializar o monorepo, ferramentas de build, lint e testes

---

## Fase 1 — Motor de Regras (`packages/core`) (Concluída)

Objetivo: construir o "livro de regras executável" isolado de banco e interface, 100% coberto por testes unitários.

- [x] **Parser de Dados e Fórmulas:** rolagens padrão (`1d20`, `2d6+3`), funções matemáticas (`floor`, `ceil`, `min`, `max`), variáveis da ficha e condicionais simples
- [x] **Ficha Base vs. Ficha Efetiva:** cálculo determinístico de atributos e estatísticas derivadas a partir da ficha base + efeitos ativos
- [x] **Pipeline de Modificadores (Buffs/Debuffs):**
  - Ordem fixa: `Base → Flat (soma/subtração) → Multiplicativo/Percentual → Overrides/Caps`
  - Filtragem condicional por **Tags** (ex.: `ataque`, `corpo_a_corpo`, `cortante`)
- [x] **Breakdown Transparente:** toda rolagem retorna o passo a passo de cada dado e modificador aplicado
- [x] **Testes Unitários:** bateria de cenários de combate, empilhamento de buffs, críticos e edge cases

---

## Fase 2 — Fichas, Classes e Personalização (Concluída)

Objetivo: permitir criar e gerenciar personagens completos e evoluir regras da mesa sem mexer no código-fonte.

- [x] Cadastro e edição de **Classes** como pacotes de modificadores, atributos/bônus por nível, tags e habilidades
- [x] Cadastro de **Habilidades, Passivas e Equipamentos** com efeitos acopláveis ao pipeline
- [x] Gestão de **Buffs/Debuffs Ativos** na ficha (ativar/desativar, origem, duração em turnos/rodadas/cena/permanente)
- [x] **Modificador Situacional Rápido (Regra 80/20):** ajuste manual direto na hora da rolagem (`+2`, `-1d4`, vantagem/desvantagem) para cobrir exceções narrativas sem complicar o motor
- [x] Preview instantâneo na ficha ao ligar/desligar buffs ou trocar equipamentos

---

## Fase 3 — Salas em Tempo Real (Sem Call) (Concluída)

Objetivo: levar a mesa para o sistema ao vivo com histórico confiável e baixa latência.

- [x] Autenticação de usuários (contas + "Minhas Fichas" persistidas por conta) e gestão de Salas
- [x] Servidor **WebSockets (Hub & Rooms)** com gerenciamento de presença (online/offline)
- [x] **Rolagens Autoritativas no Servidor:** cálculo oficial executado na `api` usando o `core`, persistido no histórico e distribuído via broadcast
- [x] **Feed/Chat da Sala:** mensagens de texto + cards de rolagem com breakdown expansível
- [x] **Visão do Mestre:**
  - Inspecionar fichas dos jogadores em tempo real
  - Aplicar/remover buffs e debuffs em qualquer personagem da sala
  - Rolagens ocultas (visíveis apenas para o Mestre)

---

## Fase 4 — Combate, Turnos e Automação (Concluída)

Objetivo: dar ritmo ao combate e automatizar o controle de efeitos temporários.

- [x] **Tracker de Iniciativa e Turnos:** ordem de combate, avanço de turno e contagem de rodadas
- [x] **Ciclo de Vida de Buffs:** decremento automático de duração ao passar turnos/rodadas e expiração limpa
- [x] **Gestão de NPCs e Inimigos:** fichas rápidas/templates controlados pelo Mestre na mesma sala
- [x] **Sistema de Eventos / Gatilhos (Hooks):** suporte a efeitos disparados por eventos (`onTurnStart`, `beforeAttack`, `onDamageCalc`, `onTakeDamage`, `onTurnEnd`)
- [x] **Aplicação Assistida de Dano:** opção de direcionar um ataque/dano a um alvo, considerando defesa/armadura/resistências e permitindo confirmação pelo Mestre

---

## Fase 5 — Mobile-First, PWA e Polimento (Concluída)

Objetivo: garantir que jogar pelo celular seja tão fluido quanto no computador.

- [x] Layout **Mobile-First** com barra de status fixa no topo (HP/Recursos/Turno) e abas inferiores (`Combate`, `Ficha`, `Buffs/Itens`, `Sala/Chat`)
- [x] **Rolagem em 1 Toque:** atalhos grandes para ações favoritas sem precisar navegar por menus
- [x] Configuração completa de **PWA** (instalável na tela inicial do celular, ícone, tela cheia)
- [x] **Otimização de Rede e Renderização:** tráfego exclusivo por eventos/deltas no WebSocket e isolamento de estado entre Sala e Ficha
- [x] Polimento visual, acessibilidade e feedback tátil/sonoro opcional (sutil) para rolagens e mudança de turno

---

## Fase 6 — Servidor MCP do Vellum (Integração com Agentes IA) (Concluída — Base)

Objetivo: expor a conta e as fichas do usuário via **Model Context Protocol (MCP)** para que um assistente IA consiga ler, criar e editar fichas, classes, habilidades, itens e buffs diretamente no Vellum.

- [x] Geração e gestão de **API Keys / Tokens pessoais** por conta de usuário (com revogação)
- [x] **Servidor MCP (endpoint `POST /mcp` na `api`):** autenticação via token da conta do usuário (`Authorization: Bearer vlm_...`)
- [x] **Tools MCP de Leitura e Escrita:** `whoami`, `list_characters`, `get_character`, `create_character`, `update_character`, `delete_character`, `add_effect`, `add_action`, `add_equipment` e `roll_formula` (validados pelo `@vellum/core`)
- [ ] **Tools MCP de Mesa (Mestre):** criar/gerenciar NPCs, consultar estado da sala e aplicar efeitos em cena

---

## Fora do Escopo Inicial (Não-Objetivos)

Para manter o projeto leve, focado e viável de concluir, os itens abaixo ficam **explicitamente fora** das fases iniciais:

* Chamadas de áudio ou vídeo integradas (a mesa usa Discord ou outro app para voz)
* Mapa tático / VTT pesado com grid, iluminação dinâmica ou renderização WebGL
* Linguagem de scripting completa em sandbox (avaliar apenas se o motor de fórmulas + eventos não suprir alguma necessidade futura)
