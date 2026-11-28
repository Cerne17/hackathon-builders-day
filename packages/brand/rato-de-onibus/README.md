# Rato de Ônibus — identidade do app do passageiro

Marca do produto do passageiro (`apps/web`, rota `/passageiro`). Vive dentro da
identidade do time, "Ascensão" (`../README.md`): **mesma paleta, mesma
tipografia, mesmas regras**. O que muda é o nome, o mascote e a voz.

![Prancha de identidade](01_prancha_identidade.jpeg)

## Nome e missão

- **Nome:** Rato de Ônibus. É quem conhece cada linha, cada ponto e cada atalho.
- **Missão:** devolver ao passageiro o controle do próprio tempo. No ponto de
  ônibus, ele sabe exatamente quando o ônibus chega e o que mudou no caminho.
- **Público:** quem anda de ônibus no Rio (cerca de 3 milhões de pessoas por dia),
  de todas as idades e níveis de leitura. Por isso o app tem áudio.

## Mascote

Um rato de boné esmeralda e mochila verde-escura. Ele aparece em telas de estado,
nunca no meio de um número ou de uma instrução.

![Poses do mascote](02_mascote_poses.jpeg)

| Pose | Onde usar |
| --- | --- |
| De frente, 3/4 | Boas-vindas, tela vazia |
| Correndo pro busão | "Corra: o ônibus chega antes de você" |
| Na barra | Na viagem |
| Atento / Sabe tudo | Carregando, assistente |
| Em apuros / Alerta | Avisos do operador, erro |
| "Tô de olho" | Viagem concluída, confirmação |

## Voz

Carioca sem caricatura: "Para onde vamos, mermão?", "Tô de olho!". Use a gíria
no título ou no balão do mascote. Instruções, números e avisos de segurança
ficam diretos e sem gíria: "Desça em 3 pontos", "Ligue 190".

## Cores e tipo

Iguais às da Ascensão (paleta roxa desde 28/11; a arte em PNG ainda é verde). Use os tokens, nunca hex nas apps.

| Papel | Token | Hex |
| --- | --- | --- |
| Base, texto | `--text` / `--profundo` | `#24113A` |
| Ação, boné do rato | `--esmeralda` | `#A06CF5` |
| Fundo claro | `--ink` | `#F5F3ED` |
| Apoio | `--apoio` | `#43206E` |
| Alerta (raro, sempre com palavra) | `--alerta` | `#B3261E` |

As linhas de ônibus mantêm a cor oficial do GTFS (por exemplo, o azul da 483).
Tipografia: Montserrat nos títulos (800, caixa alta) e IBM Plex Mono em horários
e números.

## Status dos arquivos

- As duas pranchas são **referência em imagem**, geradas com IA a partir do
  briefing do time. Ainda não servem para recortar logo ou ícone.
- **Falta:** escolher uma das 3 propostas de logo e vetorizar o logo e o ícone
  em SVG em `logo/`, seguindo a numeração da Ascensão. Só depois disso usar
  nas telas e no favicon.
