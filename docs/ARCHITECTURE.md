# Arquitetura — Vellum

Este documento registra as decisões arquiteturais iniciais do **Vellum**, com foco em suportar **regras de RPG complexas e personalizáveis** sem sacrificar **performance** nem **usabilidade mobile**.

---

## 1. Visão Geral: Monorepo em 3 Camadas

O projeto é dividido em três módulos independentes dentro de um mesmo repositório TypeScript:

```text
┌───────────────────┐          ┌───────────────────┐
│     apps/web      │          │     apps/api      │
│   (React + Vite)  │◄── WS ──►│ (HTTP + Sockets)  │
│    Mobile-First   │◄─ HTTP ─►│   Persistência    │
└─────────┬─────────┘          └─────────┬─────────┘
          │                              │
          │         importa              │ importa
          └──────────────┬───────────────┘
                         ▼
               ┌───────────────────┐
               │   packages/core   │
               │  Motor de Regras  │
               │ (TypeScript puro) │
               └───────────────────┘
```

### Por que essa separação?
* **`packages/core` (O Livro de Regras):** não conhece HTTP, banco de dados, WebSocket nem React. Recebe dados puros (personagem, ação, contexto) e retorna resultados determinísticos (novo estado, rolagem, breakdown).
  * Permite testar combinações complexas de regras em milissegundos.
  * Evita duplicação de lógica: o frontend usa o `core` para preview instantâneo na ficha; o backend usa o **mesmo** `core` para validação e execução oficial na sala.
* **`apps/api` (O Tabuleiro):** cuida apenas de autenticação, permissões, banco de dados e salas em tempo real.
* **`apps/web` (A Ficha):** cuida apenas de renderizar o estado e enviar intenções do usuário para a `api`.

---

## 2. Arquitetura do Motor de Regras (`packages/core`)

### 2.1. Filosofia Data-Driven
Classes, habilidades, itens e condições **não** são programados como subclasses ou `if/else` específicos no código. Eles são modelados como **estruturas de dados** compostas por:
* Atributos/bônus concedidos;
* Lista de modificadores e gatilhos;
* **Tags** descritivas (ex.: `marcial`, `conjurador`, `cortante`, `fogo`, `arma:espada`).

### 2.2. Estado Base vs. Estado Efetivo
Valores calculados (dano com buff, defesa final, atributo aumentado) **nunca são sobrescritos** na ficha base salva no banco. O motor trabalha sempre em 3 camadas:

1. **Ficha Base:** valores permanentes/editáveis do personagem.
2. **Efeitos Ativos:** lista de modificadores atualmente ligados (equipamentos, passivas de classe, buffs, debuffs), com origem e duração.
3. **Ficha Efetiva (Derivada):** calculada sob demanda pelo `core` combinando `Ficha Base + Efeitos Ativos`. Quando um buff expira ou um item é removido, o valor volta ao normal sem risco de corromper a ficha.

### 2.3. Pipeline de Modificadores (Cálculo de Dano e Atributos)
Para evitar ambiguidade quando múltiplos buffs/debuffs interagem, todo cálculo segue uma ordem fixa:

1. **Base:** rolagem ou valor inicial (ex.: `1d8 + Força`).
2. **Flat (Soma/Subtração):** bônus ou penalidades fixas e dados extras (ex.: `+3`, `+1d4`).
3. **Multiplicativo / Percentual:** escalas, críticos e resistências (ex.: `+20%`, `x2`, `x0.5`).
4. **Overrides / Caps:** regras finais de sobrescrita ou limite (ex.: `mínimo 1`, `ignora armadura`, `valor fixo`).

### 2.4. Tags e Motor de Fórmulas
* **Tags:** toda rolagem/ataque carrega um conjunto de tags (ex.: `["ataque", "corpo_a_corpo", "cortante"]`). Cada modificador declara quais tags exige (ou bloqueia) para ser aplicado.
* **Fórmulas (Expressões):** campos de dano, cura e bônus aceitam expressões avaliáveis com dados, matemática básica e variáveis do contexto (ex.: `2d6 + floor(forca / 2)`), garantindo alta personalização sem precisar de uma linguagem de scripting completa.

### 2.5. Breakdown Transparente
Toda rolagem executada pelo motor devolve não apenas o total final, mas um extrato estruturado listando:
* Resultados individuais de cada dado rolado;
* Cada modificador/buff que entrou no cálculo (e de onde veio);
* Modificadores ignorados ou sobrescritos (quando relevante).

### 2.6. Regra 80/20 (Automação vs. Exceções)
* **80% do jogo** (atributos, equipamentos, buffs recorrentes, progressão) roda automatizado pelo pipeline.
* **20% das exceções narrativas** são resolvidas em segundos com um **Modificador Situacional Manual** direto na janela de rolagem, evitando complexidade desnecessária no motor.

---

## 3. Salas em Tempo Real (`apps/api`)

* **Sem Áudio/Vídeo:** tráfego restrito a mensagens leves (JSON), mantendo consumo de CPU, RAM e banda muito baixos.
* **Hub & Rooms via WebSockets:** cada sala mantém em memória os participantes conectados (Mestre e Jogadores) e distribui eventos apenas para os membros daquela sala.
* **Autoridade no Servidor:** a rolagem real acontece na `api` (usando o `core`), garantindo integridade dos resultados, histórico persistido e sincronia mesmo após reconexões.
* **Eventos / Deltas:** o servidor transmite apenas o que mudou (ex.: *"HP do personagem X mudou para 22"*, *"Nova rolagem #48"*), nunca reenviando a ficha inteira a cada ação.
* **Persistência Híbrida:** tabelas relacionais para entidades estáveis (usuários, campanhas, salas, personagens, histórico de rolagens) combinadas com colunas JSON estruturadas e validadas em runtime (ex.: Zod) para definições customizáveis do RPG.

---

## 4. Frontend Leve e Mobile-First (`apps/web`)

* **React + Vite + Tailwind CSS + PWA:** bundle enxuto e experiência instalável no celular ("Adicionar à tela inicial").
* **Isolamento de Estado:** o estado do *Chat/Feed da Sala* é desacoplado do estado da *Ficha* e do *Tracker de Combate*, evitando re-renderizações desnecessárias no celular quando a sala está movimentada.
* **Layout Adaptativo:**
  * **Desktop:** visão combinada lado a lado (Ficha + Combate + Feed da Sala).
  * **Mobile:** barra compacta fixa no topo (HP, recursos principais e indicador de turno) + navegação por abas inferiores (`Combate`, `Ficha`, `Buffs/Itens`, `Sala/Chat`) + botões grandes para rolagem em 1 toque.
