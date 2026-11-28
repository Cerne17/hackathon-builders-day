# Brand guidelines — "Ascensão", paleta roxa

Identidade visual do Monitor da Mobilidade (site, app do passageiro, painel do
operador e deck). Valores vigentes em `tokens.css` (CSS + tema Tailwind v4);
fontes via `next/font/google` em cada app. Nunca use hex nas apps: use os tokens.

> Os nomes `--esmeralda` e `--verde` vêm da paleta verde original e foram mantidos
> para não mexer no código das apps. Hoje ambos são roxos.

## Paleta

### Tema claro (padrão)
| Token | Hex | Papel | Contraste |
|---|---|---|---|
| `--ink` | `#F5F3ED` | fundo da página (off-white) | |
| `--surface` | `#FFFFFF` | cards, nav, campos | |
| `--surface-2` | `#E3DED2` | bordas, divisores | |
| `--text` | `#24113A` | texto principal | 15,6:1 |
| `--text-muted` | `#5A4E66` | texto secundário | 7,0:1 |
| `--verde` | `#6A2BB5` | **acento de texto**: links, eyebrows, números | 7,2:1 |
| `--verde-glow` | `#55208F` | hover de link | |
| `--esmeralda` | `#A06CF5` | forma: curvas, barras, fundo do CTA | 3,2:1 (forma) |
| `--on-esmeralda` | `#24113A` | texto sobre o acento (CTA) | 4,9:1 |
| `--profundo` | `#24113A` | blocos escuros de destaque | |
| `--apoio` | `#43206E` | segunda cor das curvas, blocos | |
| `--on-profundo` | `#F5F3ED` | texto sobre profundo/apoio | 15,6:1 |
| `--alerta` | `#B3261E` | nota rara — erro/falha, sempre com palavra | |
| `--info` | `#1D5FA6` | informação neutra | |

### Tema escuro
| Token | Hex | Contraste |
|---|---|---|
| `--ink` | `#1A0D29` | |
| `--surface` | `#271840` | |
| `--surface-2` | `#3B2858` | |
| `--text` | `#F5F3ED` | 16,7:1 |
| `--text-muted` | `#BBAED0` | 8,9:1 |
| `--verde` | `#B48CFF` | 7,2:1 |
| `--verde-glow` | `#CBAEFF` | |
| `--esmeralda` | `#A06CF5` | |
| `--on-esmeralda` | `#1A0D29` | 5,3:1 |
| `--profundo` / `--apoio` | `#43206E` | |

## Regras de uso
- **O acento (`--esmeralda`) é forma, não texto, no claro.** Curvas, barras, CTA e
  um número por tela. Se aparecer em mais de um lugar grande, corte.
- **Texto de acento é `--verde`.**
- **CTA:** fundo `--esmeralda`, texto `--on-esmeralda`, nos dois temas.
- **Curvas, não caixas.** Uma composição de curvas por tela, entrando pelos cantos,
  em `--apoio` + `--esmeralda` (ver a home e o deck).
- **Plano.** Sem sombra, gradiente ou glow; cantos suaves (`--radius-md` 12px nos cards).
- **`--alerta` é raro** e sempre com palavra ou ícone.
- **Cores do mapa do passageiro** (iguais nos dois temas, porque o mapa base é sempre claro):
  `--mapa-trajeto` (`#B3261E`) é o trecho que a pessoa ainda vai percorrer de ônibus (cheio) e as próximas linhas da baldeação (tracejado);
  `--mapa-passado` (`#2E7D32`) é o trecho que o ônibus já percorreu com a pessoa;
  `--mapa-resto` (`#4A4A4A`) é o resto da linha, fora da viagem.
- **Cores do mapa do operador** (iguais nos dois temas): cada camada tem uma família de
  cor própria e a intensidade muda a cor, não o tamanho, para não poluir o mapa.
  Lentidão `--mapa-lento-1/2/3` (âmbar → laranja → vermelho, 1,3× → 3×);
  falta de serviço `--mapa-falta-1/2/3` (verde-água claro → petróleo, 2 → 6 intervalos);
  ônibus `--mapa-onibus` (roxo, ponto pequeno). Incidentes seguem `--apoio`/`--esmeralda`.
- **Piso de contraste:** texto corrido ≥ 7:1; acento de texto ≥ 4,5:1; forma com
  significado ≥ 3:1.
- **Sem logo.** O produto se apresenta pelo nome ("Monitor da mobilidade") e, no
  app do passageiro, pelo Rato de Ônibus (`rato-de-onibus/`).

## Forma
| Token | Valor | Uso |
|---|---|---|
| `--radius-sm` | `6px` | inputs, código, tags |
| `--radius-md` | `12px` | cards, botões |
| `--radius-lg` | `24px` | painéis grandes, imagens |
| `--radius-pill` | `999px` | chips, avatares |
| `--rule` | `56px × 4px` | barrinha de acento sob títulos de seção |

## Tipografia

Uma família só —
**Montserrat** — que é a geometria do wordmark; IBM Plex Mono apenas para
código e métricas.

### Fontes

| Papel | Token | Família | Uso |
|---|---|---|---|
| Display | `--font-display` | Montserrat 800 | Títulos, sempre CAIXA ALTA nos níveis display/H1 |
| Body | `--font-body` | Montserrat 400–600 | Parágrafos, UI, títulos menores |
| Kicker | — | Montserrat 700, tracking 0,5em, CAIXA ALTA | linha de apoio estilo "H A C K A T H O N" |
| Mono | `--font-mono` | IBM Plex Mono 400–500 | código, métricas, saída de modelo |

Nos apps: `next/font/google` (ver `apps/*/app/layout.tsx`). Fora do Next, via Google Fonts:

```html
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;500;600;700;800&family=IBM+Plex+Mono:wght@400;500&display=swap" rel="stylesheet" />
```

### Escala — nível de página

| Token | Tamanho | Uso |
|---|---|---|
| `--text-display` | `clamp(2.75rem, 6vw, 5rem)` | Hero, capa — 800, CAIXA ALTA, leading 1.0 |
| `--text-h1` | `2.5rem` (40px) | Título de página — 800, CAIXA ALTA |
| `--text-h2` | `1.75rem` (28px) | Seção — 800, sentence case |
| `--text-h3` | `1.25rem` (20px) | Subseção, card — 700 |
| `--text-lead` | `1.125rem` (18px) | Intro |
| `--text-body` | `1rem` (16px) | Parágrafo padrão (leading 1.6) |
| `--text-small` | `0.8rem` (12.8px) | Legendas, eyebrows |

Tracking: `--tracking-display: -0.01em` (Montserrat pesada aperta um pouco) ·
`--tracking-kicker: 0.5em` (o "HACKATHON") · `--tracking-eyebrow: 0.08em`.

**Eyebrow de seção** (do board): `01 / ASCENSÃO` — número em `--verde`, barra
e rótulo em `--text`, Montserrat 800 em caixa alta, com a barrinha de acento
de 56×4px embaixo.

### Escala — dentro de artigos

| Nível | Tamanho |
|---|---|
| H1 | `1.75rem` |
| H2 | `1.4rem` |
| H3 | `1.2rem` |
| H4–H6 | `1.05rem` |

## Voz
PT-BR, meio descontraído, meio profissional. "A gente" falando com "você". O corpo
é preciso: números com unidade e baseline. Display em CAIXA ALTA; o resto em
sentence case. Sem emoji.
