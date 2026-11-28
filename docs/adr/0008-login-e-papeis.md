# 0008. Login e papéis: Better Auth no Neon

**Status:** aceita · 28/11/2026 · substitui a linha 2 do ADR 0006

## Contexto
Precisamos de histórico de trajetos do passageiro e de separar o que o operador da
SMTR pode fazer (decidir incidentes, publicar avisos) do que o passageiro vê.

## Decisão
- **Better Auth** com adaptador Drizzle: usuários e sessões em tabelas do nosso Neon,
  sem serviço pago. Login por e-mail e senha.
- **Papéis:** `passageiro` (cadastro aberto) e `operador` (contas criadas por seed;
  não há cadastro público de operador).
- **Sem login:** mapa, pontos, ETA, rotas e alertas funcionam para qualquer pessoa.
  **Com login:** histórico de trajetos e favoritos, guardados no banco.
- **Agente por papel:** a rota de API escolhe agente e ferramentas pela sessão.
  Operador → Monitor da Linha, Triagem e ações de decisão. Passageiro → agente de
  trajeto (rotas, ETA, alertas, histórico próprio). O papel é checado no servidor,
  nunca só na tela.
- **Júri:** contas de demonstração de passageiro e de operador, enviadas por canal
  privado, como pedem as regras.

## Consequências
- Toda decisão registrada em `decisoes` passa a ter um operador autenticado.
- Fora da POC: login social, recuperação de senha por e-mail e SSO da Prefeitura.
