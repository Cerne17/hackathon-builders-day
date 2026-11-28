# 0003. Agente com AI SDK, ferramentas tipadas e humano no laço

**Status:** aceita · 28/11/2026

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

## Provedor do modelo: Vercel AI Gateway
Uma credencial (OIDC no Vercel, `VERCEL_OIDC_TOKEN` local via `vercel env pull`),
vários fornecedores pela mesma API, failover e logs/custo no painel. Free tier do
time: US$ 5/mês, modelos testados em 28/11:

| Papel | Modelo | Por baixo |
| --- | --- | --- |
| Detector (texto do evento) | `openai/gpt-oss-120b` | Groq, Cerebras, Bedrock… |
| Triagem (nível 3) | `google/gemini-2.5-flash` | Google AI / Vertex |
| Trajeto do passageiro (#23) | `google/gemini-2.5-flash` | Google AI / Vertex |
| Reserva (failover do Gateway) | `meta/llama-4-scout` | Bedrock, DeepInfra |

Definidos em `packages/agent/src/models.ts`, sobrescrevíveis por env
(`AI_MODEL_DETECTOR`, `AI_MODEL_TRIAGEM`, `AI_MODEL_TRAJETO`, `AI_MODEL_RESERVA`). Uma triagem real
custou ~US$ 0,0045 (~1.100 triagens com o crédito grátis). Riscos: crédito zerado
(402) e limite por modelo do free tier (429), mitigados por retry do SDK e modelo
de reserva; comprar crédito antes da entrega remove o limite.

## Testes
- **Unitários (padrão, grátis):** `pnpm test`. Modelo roteirizado (`MockLanguageModelV4`)
  + dados em memória: testam ferramentas chamadas, validação da saída e rastro, sem rede.
- **Fumaça com modelo real (opt-in):** `pnpm test:live`. Uma triagem pelo Gateway.

## Agente de trajeto do passageiro (#23)
`POST /api/agente/trajeto`, para passageiro ou anônimo (operador recebe 403).
Ferramentas: `buscarLugar`, `planejarRotas` (rotas com baldeação + ETA real, as mesmas
da API `/api/rotas`), `proximosOnibus`, `conferirChegada`. Duas defesas em código, além
do prompt:
- **Destino ambíguo:** `buscarLugar` agrupa pontos vizinhos (≤ 800 m); com mais de um
  grupo, `planejarRotas` recusa até o passageiro escolher, e a API devolve `opcoes`
  para a tela mostrar. Ex.: "Maracanã" = rua Maracanã ou o estádio.
- **Conferência:** a rota devolvida vem da ferramenta, nunca do texto do modelo;
  `conferencia.problemas` aponta rota inexistente ou horário-limite estourado sem aviso.

## Consequências
- O agente nunca escreve no banco diretamente: só por ferramentas com schema e validação.
- Prompt e lista de ferramentas ficam em código versionado e revisável.
