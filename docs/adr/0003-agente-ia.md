# 0003. Agente com AI SDK, ferramentas tipadas e humano no laço

**Status:** aceita · 28/11/2026 — provedor do modelo em aberto

## Contexto
O produto final precisa **obrigatoriamente** de um agente de IA. A rubrica
(Fluxo Agêntico, peso 20) premia agente que usa ferramentas, decide os passos,
confere o próprio resultado, chama o humano quando a decisão é arriscada e deixa
cada decisão rastreável. O nível 3 do desafio exige que a triagem use um modelo
**diferente** do que gerou o evento, com um operador aceitando, rejeitando ou
ajustando, e a decisão registrada.

## Decisão
- **Vercel AI SDK** (`ai`, open source, gratuito) como camada de agente: laço de
  ferramentas (`ToolLoopAgent` / `generateText` com `tools`), saída estruturada
  validada por Zod, streaming para a UI. Troca de modelo é trocar uma string.
- **Ferramentas tipadas** (Zod) em vez de prompt gigante: o agente consulta o banco,
  as previsões e os eventos via ferramentas; nunca recebe o dataset cru.
- **Humano no laço:** ações com efeito público (publicar aviso ao passageiro) exigem
  aprovação do operador. O run fica `waiting_human` até a decisão, que é gravada em `decisoes`.
- **Rastro:** cada run e cada passo (chamada de modelo, ferramenta, decisão humana)
  vão para `agent_runs` / `agent_steps`.
- **Dois modelos:** detector (regras + modelo A) e triagem (modelo B de outro
  fornecedor). O modelo usado é gravado em cada linha (`modelo_detector`, `modelo_triagem`).

## Provedor do modelo (a decidir)
| Opção | Prós | Contras |
| --- | --- | --- |
| AI Gateway (recomendado) | Uma credencial (OIDC no Vercel), Groq/Gemini/outros pela mesma API, failover, logs e custo no painel; facilita "modelo diferente" na triagem | Cobra tokens a preço de tabela (sem markup); créditos grátis exigem cartão no time |
| Groq direto | Muito rápido, free tier | Um fornecedor; outra chave para o 2º modelo |
| Google AI Studio direto | Gemini, contexto longo, free tier | Idem |

## Consequências
- O agente nunca escreve no banco diretamente: só por ferramentas com schema e validação.
- Prompt e lista de ferramentas ficam em código versionado e revisável.
