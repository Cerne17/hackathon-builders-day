# Pitch

Deck de 6 minutos (#29) servido em https://1565.pitch.cerne.pro.

O deck é o template interativo do time (identidade "Ascensão"): um único
`public/deck/index.html` com motor, fontes e logos embutidos, para funcionar
offline no evento. O `next.config.ts` reescreve `/` para esse arquivo. Por ser
um template autocontido, ele carrega os tokens de cor em CSS próprio em vez de
importar `@repo/brand/tokens.css`. Os valores são os mesmos.

## Versão B

`public/deck/versao-b.html`, servida em `/b`. Mesmo motor e identidade, com a
história reorganizada pela rubrica de julgamento (cada slide mira um critério;
veja as notas com `N`). Orçamento de 5:30.

- Compara o produto com Google Maps e Moovit (slide 4).
- Toca o vídeo de 60 s do README (slide 8) e mostra os prints das telas (slide 9).
  A mídia fica em `public/deck/media/`, servida em `/deck/media/`.
- Resultados do ETA (slide 10): constante `ETA` com a linha de base e o nosso
  motor por linha, medidos com o `avaliar_previsao.py` do evento
  (`packages/eta/README.md`).
- Plano B se o vídeo não tocar: seguir pelos prints do slide 9.

## Rodar

```bash
pnpm --filter pitch dev      # http://localhost:3001
```

## Apresentar

| Tecla | Ação |
| --- | --- |
| ← → Espaço | navegar |
| T | iniciar ou pausar o cronômetro (orçamento total 5:42) |
| R R | zerar o cronômetro |
| N | notas do apresentador: fala, ação, gancho, respostas prováveis |
| D | tema claro ou escuro |
| F | tela cheia |
| P | exportar PDF, com uma página por estado da demo |

`/#8` abre direto no slide 8.

## Editar

- Slides: `<section class="slide" data-min data-title data-notes>` em
  `public/deck/index.html`. A soma de `data-min` precisa ficar abaixo de 6.
- Resultados do ETA (slide 10): os números da linha de base vêm do
  `avaliar_previsao.py` do evento nos 5 exemplos resolvidos. Quando o motor
  (#13) for medido no mesmo script, preencha a constante `NOSSO` com
  `{linha: {n: [...], ok: [...]}}`, e a barra do nosso motor aparece ao lado.

## Ensaio

- [ ] Ensaio completo cronometrado com `T`, em até 6 min
- [ ] Demo ao vivo A e B no deploy de produção, seguindo as notas do slide 8
- [ ] Plano B: se o deploy cair, seguir pelos slides 8 e 10
