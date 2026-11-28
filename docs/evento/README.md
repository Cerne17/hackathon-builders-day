# Material do evento

Cópia das regras, critérios e documentação do desafio publicados em
<https://github.com/jucmaluco/builders-day-rio> (commit `40ac37f`).
Não foi escrito pelo time: entra em "O que veio pronto" no README principal.

| Arquivo | Conteúdo |
| --- | --- |
| `regras-e-criterios.md` | Agenda, regras, conteúdo obrigatório do README, rubrica de julgamento |
| `mobilidade/README.md` | Desafio da Trilha Prefeitura: níveis 1–3, entregáveis, cálculo da nota |
| `mobilidade/DADOS.md` | Dicionário e problemas de qualidade dos dados |
| `mobilidade/CHEGADAS.md` | Como as chegadas observadas foram calculadas |
| `mobilidade/GLOSSARIO.md` | Termos de transporte e GTFS |
| `mobilidade/ARQUIVOS.md` | Tamanho e SHA-256 de cada arquivo do dataset |
| `mobilidade/exemplos/linha-*.md` | Guias dos cinco exemplos com saída conhecida |
| `mobilidade/modelos/*.csv` | Formatos de entrega: previsões, eventos, decisões de triagem |

Os links relativos dentro desses arquivos apontam para o dataset. Para tê-lo
localmente (~104 MB, fora do git, com checagem SHA-256):

```bash
pnpm data:fetch   # → data/builders-day-rio/mobilidade/
```
