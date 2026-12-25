<p align="center">
  <img src="./apps/web/public/og-image.png" alt="Vellum — Tabletop RPG Engine" width="100%" />
</p>

<p align="center">
  <img src="./apps/web/public/logo-full.svg" alt="Vellum" height="72" />
</p>

# Vellum

Sistema de RPG de mesa personalizado, modular e leve — projetado do zero para suportar **regras de negócio complexas**, **alta personalização de mecânicas** e **salas em tempo real (sem call)**, com foco em performance e excelente usabilidade tanto no desktop quanto no **mobile**.

> **Status:** Fase 0 concluída (monorepo inicializado e pronto para a Fase 1 — Motor de Regras).

---

## Motivação

O Vellum nasce como um recomeço estruturado do antigo projeto **SRPG**. Conforme uma mesa de RPG cresce e ganha mecânicas próprias (classes, habilidades, condições, buffs/debuffs empilháveis e exceções de combate), sistemas improvisados tendem a ficar lentos, rígidos e difíceis de manter.

O foco do Vellum é resolver isso desde a base com três pilares:

1. **Regras como dados, não código engessado:** classes, itens, habilidades e buffs são compostos por blocos, tags e fórmulas — evitando `if/else` infinitos no código.
2. **Motor único compartilhado:** a mesma lógica que calcula previews instantâneos na ficha do jogador é a que valida e executa oficialmente as rolagens no servidor.
3. **Leveza real e Mobile-First:** pensado desde o dia 1 para rodar liso também para quem joga 100% pelo celular, sem mapas pesados ou chamadas de áudio/vídeo.

---

## Stack Escolhida

Monorepo **TypeScript full-stack**, mantendo uma única linguagem e tipagem forte de ponta a ponta:

| Camada | Tecnologia | Papel |
| :--- | :--- | :--- |
| **Motor de Regras (`packages/core`)** | TypeScript puro (sem dependências de infra) | Parser de dados/fórmulas, pipeline de modificadores/buffs, cálculo de ficha efetiva e validação de regras. |
| **Backend (`apps/api`)** | Node.js ou Bun + Fastify/Hono + WebSockets | Autenticação, persistência, gerenciamento de salas em tempo real e execução autoritativa das rolagens usando o `core`. |
| **Banco de Dados** | PostgreSQL (ou SQLite em modo WAL) | Tabelas relacionais para estrutura fixa (usuários, salas, campanhas, logs) + JSON estruturado para atributos, classes e efeitos customizados. |
| **Frontend (`apps/web`)** | React + Vite + Tailwind CSS (PWA) | Interface reativa, leve e **Mobile-First**, consumindo o mesmo `core` para cálculos instantâneos na ficha. |

---

## Estrutura Planejada do Monorepo

```text
vellum/
├── apps/
│   ├── api/                 # Servidor HTTP + WebSockets (salas, auth, persistência)
│   └── web/                 # App React + Vite (PWA, desktop e mobile-first)
├── packages/
│   └── core/                # Motor de regras puro (dados, fórmulas, buffs, combate)
├── docs/
│   └── ARCHITECTURE.md      # Decisões técnicas e desenho do domínio
├── ROADMAP.md               # Fases e prioridades de desenvolvimento
└── README.md
```

---

## Funcionalidades Principais (Visão Geral)

* **Motor de Rolagens e Fórmulas:** suporte a expressões dinâmicas (ex.: `2d6 + floor(forca / 2)`) com extrato detalhado (*breakdown*) de cada modificador aplicado.
* **Sistema de Buffs, Debuffs e Tags:** pipeline previsível de cálculo de dano e atributos, com modificadores condicionais baseados em tags e duração controlada por turnos/rodadas/cena.
* **Classes e Habilidades Customizáveis:** classes modeladas como pacotes de modificadores, passivas e habilidades, fáceis de expandir conforme a mesa evolui.
* **Salas em Tempo Real (sem call):** chat/feed de rolagens sincronizado via WebSockets, rolagens autoritativas no servidor, visão do Mestre (rolagens ocultas e gestão da mesa) e rastreador de iniciativa/turnos.
* **Experiência Mobile-First (PWA):** navegação por abas inferiores no celular, rolagem em 1 toque e atualizações leves via eventos/deltas.

---

## Documentação

* [ROADMAP.md](./ROADMAP.md) — Plano de entregas por fase, do MVP às expansões.
* [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) — Detalhamento da arquitetura (`core` / `api` / `web`), pipeline de buffs, salas em tempo real e estratégia mobile.
* [docs/DOMAIN.md](./docs/DOMAIN.md) — Modelo de domínio extensível (base D&D 5e) e formato das fórmulas.
* [docs/WIREFRAMES.md](./docs/WIREFRAMES.md) — Wireframes iniciais Mobile-First e Desktop.
* [docs/BRAND.md](./docs/BRAND.md) — Identidade visual, paleta, tipografia e guia de ícones.
