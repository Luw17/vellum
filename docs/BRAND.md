# Identidade Visual — Vellum

A identidade visual do **Vellum** une a tradição tátil dos manuscritos medievais em pergaminho fino (*vellum*) com a precisão geométrica de um motor de RPG de mesa moderno, leve e *Mobile-First*.

---

## 1. Conceito: *Obsidiana Iluminada*

- **Pergaminho & Pena (*Vellum*):** elegância editorial, legibilidade impecável em sessões longas e detalhes tipográficos clássicos.
- **Dado d20 & Precisão:** geometria limpa baseada no icosaedro, representando o motor matemático transparente e determinístico.
- **Leveza & Contraste:** fundo escuro quente (pedra/obsidiana) para conforto visual em mesas noturnas e telas OLED no celular, iluminado por ouro queimado (*burnished gold*).

---

## 2. Marca & Logotipo

### Símbolo (*Vellum Crest*)
O emblema oficial combina:
1. **Moldura Icosaédrica (d20):** hexágono chanfrado com facetas sutis em linha fina dourada.
2. **Monograma V / Ponta de Pena:** um "V" arquitetônico e afiado cuja fenda central remete à ponta de uma pena caligráfica e à dobra de um marcador de grimório.
3. **Estrela de Quatro Pontas (Ápice):** detalhe minimalista no topo simbolizando rolagem crítica e arcano.

### Arquivos da Marca (`apps/web/public/`)
| Arquivo | Uso |
| :--- | :--- |
| `icon.svg` | Ícone principal vetorial (512×512 viewBox) com moldura arredondada |
| `favicon.svg` | Versão otimizada de alto contraste para abas pequenas do navegador |
| `icon-maskable.svg` | Versão com área segura (safe-zone) para ícones adaptativos no Android |
| `logo-full.svg` | Lockup horizontal completo (emblema + tipografia *VELLUM*) |
| `icon-192.png` / `icon-512.png` | Ícones PWA rasterizados |
| `icon-maskable-512.png` | Ícone PWA *maskable* rasterizado |
| `apple-touch-icon.png` | Ícone iOS (180×180, fundo sólido) |
| `favicon-32x32.png` / `favicon.ico` | Compatibilidade legada de navegadores |
| `og-image.png` | Banner social Open Graph / README |

---

## 3. Paleta de Cores

### Superfícies (Obsidiana & Pedra)
| Token | Hex | Tailwind | Uso |
| :--- | :--- | :--- | :--- |
| `--vellum-obsidian` | `#0C0A09` | `stone-950` | Fundo principal da aplicação |
| `--vellum-surface` | `#1C1917` | `stone-900` | Cards, painéis, modais |
| `--vellum-elevated` | `#292524` | `stone-800` | Bordas, botões secundários, divisores |

### Marca (Ouro Queimado)
| Token | Hex | Tailwind | Uso |
| :--- | :--- | :--- | :--- |
| `--vellum-gold-light` | `#FCD34D` | `amber-300` | Destaques, texto em destaque, brilhos |
| `--vellum-gold` | `#F59E0B` | `amber-500` | Ações primárias (CTAs), aba ativa, foco |
| `--vellum-gold-deep` | `#B45309` | `amber-700` | Gradientes, sombras metálicas |

### Neutros (Pergaminho)
| Token | Hex | Tailwind | Uso |
| :--- | :--- | :--- | :--- |
| `--vellum-parchment` | `#F5F0E6` | `stone-100` | Texto principal |
| `--vellum-ink-muted` | `#A8A29E` | `stone-400` | Rótulos, subtítulos, metadados |

### Semânticas de Jogo
| Função | Hex | Tailwind | Uso |
| :--- | :--- | :--- | :--- |
| **Vitalidade / Dano** | `#E11D48` | `rose-600` | Barra de HP, dano, alertas críticos |
| **Cura / Sucesso** | `#10B981` | `emerald-500` | Cura, bônus positivos, online |
| **Arcano / HP Temp** | `#38BDF8` | `sky-400` | HP temporário, recursos mágicos |

---

## 4. Tipografia

- **Marca / Títulos Display:** `Cinzel` (serifa clássica com fallback `Georgia, serif`) — usada no wordmark *VELLUM* e cabeçalhos editoriais.
- **Interface (UI):** `Inter` (sans-serif limpa com fallback de sistema) — legibilidade máxima em telas pequenas.
- **Dados, Fórmulas e Modificadores:** `JetBrains Mono` com `tabular-nums` — garante alinhamento perfeito em modificadores (`+5`, `2d6+3`, `CA 18`).

---

## 5. Iconografia de UI

Os ícones de navegação e ações (`apps/web/src/components/VellumIcons.tsx`) seguem o mesmo padrão geométrico:
- **Traço:** `1.75px` (`stroke-linecap="round"`, `stroke-linejoin="round"`).
- **Grid:** `24×24` (`viewBox="0 0 24 24"`).
- **Conjunto base:** Espadas Cruzadas (Combate), Pergaminho/Ficha (Ficha), Escudo/Centelha (Buffs & Itens), Dado d20 (Sala/Rolagens), Coroa (Mestre), Coração/Escudo (HP/CA).
