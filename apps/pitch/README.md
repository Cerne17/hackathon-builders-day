# Pitch

Deck de 6 minutos (#29) servido em https://1565.pitch.cerne.pro.

O deck é o template interativo do time (identidade "Ascensão"): um único
`public/deck/index.html` com motor, fontes e logos embutidos, para funcionar
offline no evento. O `next.config.ts` reescreve `/` para esse arquivo. Por ser
um template autocontido, ele carrega os tokens de cor em CSS próprio em vez de
importar `@repo/brand/tokens.css`. Os valores são os mesmos.

## Rodar

```bash
pnpm --filter pitch dev      # http://localhost:3001
```

## Apresentar

| Tecla | Ação |
| --- | --- |
| ← → Espaço | navegar |
| T | iniciar ou pausar o cronômetro (orçamento total 5:33) |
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
- Integrantes 3 e 4: capa (slide 1) e fechamento (slide 14).

## Ensaio

- [ ] Ensaio completo cronometrado com `T`, em até 6 min
- [ ] Demo ao vivo A e B no deploy de produção, seguindo as notas do slide 8
- [ ] Plano B: se o deploy cair, seguir pelos slides 8 e 10
