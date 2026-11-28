# 0007. Um relógio compartilhado para a demonstração

**Status:** aceita · 28/11/2026 · estendida pela [0010](0010-contexto-de-operacao.md): `instanteDaConsulta` virou `contextoDaConsulta`

## Contexto
O passageiro iniciava um relógio pessoal às 10h15 e enviava `t` implicitamente
nas consultas, enquanto o operador controlava outro relógio no banco. Um aviso
aprovado podia ficar invisível por diferença de horário. O parâmetro
`?relogio=compartilhado` tornava a sincronização uma configuração oculta.

## Decisão
- Todas as telas usam o relógio compartilhado de `relogio_simulado`, controlado
  apenas pelo operador. Abrir ou reiniciar a navegação do passageiro não altera o tempo.
- A fronteira de cada requisição resolve uma vez o instante com
  `instanteDaConsulta` em `apps/web/lib/relogio.ts` e passa T para o domínio.
  A resolução usa a mesma janela do relógio exibido, incluindo seu início.
- As chamadas normais do passageiro, inclusive o assistente, omitem `t`.
  APIs mantêm `t` validado para consultas históricas explícitas e testes.
- O passageiro vê um indicador de demonstração; o operador mantém os controles
  de pausa, velocidade e horário. As telas sincronizam periodicamente.
- Voltar o relógio ao início preserva decisões e avisos. Não é um reset de dados.
  O filtro atual de avisos continua baseado no horário de detecção do evento;
  o horário real da decisão permanece na auditoria.

## Consequências
Uma demonstração compartilha o tempo entre todos os espectadores, sem parâmetro
especial na URL nem estado global de tempo no navegador. Ao abrir o passageiro,
o relógio pode estar pausado ou no fim: o operador deve iniciar ou reposicionar
na sua tela. Antes do primeiro minuto, ainda não há snapshot GPS disponível.

Sessões independentes de demonstração, reset de decisões e vigência própria dos
avisos ficam para uma etapa posterior, com mudanças de persistência explícitas.
