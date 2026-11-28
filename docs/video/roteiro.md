# Vídeo demo — Rato de Ônibus (60 s)

Vídeo opcional da entrega (até 60 s; não substitui o deploy). Mostra o **app de
verdade em produção**, gravado na tela, com cartões do mascote entre as cenas.
Nada de tela montada: todo número que aparece vem do app ao vivo (regra 6 do evento).

- **Formato:** 16:9 (1920×1080). Celular gravado no centro; mascote e legenda nas laterais.
- **Gravação:** `https://1565.cerne.pro/passageiro` no Chrome em modo celular
  (DevTools → Toggle device toolbar → 390×844) ou num celular real com gravação de tela.
- **Relógio:** cada vez que a página abre, o relógio do replay começa às 10:15 e anda
  em tempo real. Para regravar uma cena, toque na barra do horário (recomeça).
- **Mascote:** PNGs com fundo transparente em `packages/brand/rato-de-onibus/video/`
  (e `roxo/feliz.png`). Ícone e logo em `roxo/`.
- **Cores e tipo:** fundo `#1A0D29` (roxo-escuro) ou `#F5F3ED` (off-white), destaque
  `#A06CF5`, Montserrat 800 nas legendas, IBM Plex Mono em horários.

## Cenas

| Tempo | Tela gravada (o que tocar) | Mascote | Legenda na tela | Narração |
| --- | --- | --- | --- | --- |
| 0–5 s | — (cartão) | `video/calor.png` e `video/chuva.png` lado a lado | **No ponto, ninguém sabe quando o ônibus chega.** | "Três milhões de cariocas pegam ônibus todo dia. No ponto, ninguém sabe quando ele chega." |
| 5–8 s | — (cartão com logo `roxo/logo.png`) | `video/no-ponto.png` | **RATO DE ÔNIBUS** · quem entende de ônibus | "Com o Rato de Ônibus, você sabe." |
| 8–15 s | Abre `/passageiro` → toca no microfone (ou digita) → **Maracanã** | `video/falando.png` | Fale ou digite o destino | "Diz para onde vai, falando ou digitando." |
| 15–20 s | Tela de opções: mostrar tempo total, "chega às", **R$ 5,00** | `video/mapa-confuso.png` (riscado/esmaecido) | Rota, tempo e preço reais | "Ele monta a rota com o preço real do Bilhete Único." |
| 20–30 s | Toca na opção → mapa 3D com o ônibus andando → instrução no topo ("Saia em X min" / "Corra" / "Esse você não alcança") | `video/correndo.png` | O ônibus de verdade, pelo GPS da Prefeitura | "O mapa mostra o ônibus de verdade, pelo GPS da Prefeitura, e diz a hora de sair de casa." |
| 30–38 s | **Entrei no ônibus** → "Desça em N pontos" + botão de áudio (toque nele: a tela fala) | `video/na-barra.png` | Avisa onde descer, até em voz alta | "Ele percebe que você embarcou e avisa onde descer, até em voz alta." |
| 38–46 s | **Reportar problema** → mostrar 190/193/192 → **Tiroteio ou violência** → "Relato registrado" | `video/alerta.png` | Viu tiroteio ou fogo? Um toque. | "Viu tiroteio ou ônibus pegando fogo? Um toque avisa." |
| 46–52 s | `/operador` (no desktop; link "Entrar no painel do operador sem login") → seção **Relatos de passageiros** e um incidente com a triagem da IA | — | A IA cruza relatos e GPS. Quem decide é o operador. | "A IA cruza os relatos com o GPS, e um operador da Prefeitura confirma antes de avisar todo mundo." |
| 52–60 s | Volta ao celular → **Cheguei** → tela "Aí sim, mermão!" | `roxo/feliz.png` | **1565.cerne.pro/passageiro** | "Aí sim, mermão. Rato de Ônibus: seu tempo de volta." |

Narração inteira: ~120 palavras, cabe em 60 s com folga.

## Antes de gravar
- Ensaie o trajeto uma vez: dependendo do minuto, a tela de "ônibus chegando" mostra
  "Saia em X min", "Corra" ou "Esse você não alcança". Os três contam a história; não
  edite números.
- O relato de tiroteio **grava no banco** e aparece para o operador. Grave a cena 7 uma
  vez só, ou use "Outro" nos ensaios.
- Desligue as notificações do computador e use o tema escuro do sistema (o app segue o tema).
- Créditos no fim (opcional, 2 s): Miguel Badany Cerne · Bernardo Pozzato ·
  Fernando Bruzzi · Enzo Sampaio — 1565 x Taicor · Builders Day Rio.
