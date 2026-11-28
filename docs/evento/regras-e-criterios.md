# Builders Day Rio

Bem-vindos ao **Builders Day**, um hackathon de um dia da **1565** em parceria com a **Taicor**, no Rio de Janeiro, focado em construir produtos com **agentes de IA** para problemas reais.

Este não é um hackathon de slides. Os problemas são de verdade, os jurados abrem o seu código e os melhores projetos saem com prêmio em dinheiro, conversa aberta com a Taicor para vagas e com a 1565 para investimento.

# 🗓️ Agenda

Sábado, 28 de novembro de 2026.

| Horário | Programação |
| --- | --- |
| 9h | Credenciamento e café |
| 9h30 | Abertura e apresentação dos desafios |
| 10h | Formação de times para quem quiser e início dos projetos com mentoria |
| 12h | Almoço |
| 13h | Retomada da mentoria |
| **17h30** | **Prazo para enviar pelo [formulário de entrega](https://docs.google.com/forms/d/e/1FAIpQLSdBs-RZyUduOSETvLcDPThAwruipFZmi1lCkE7s1FHh0KYNcQ/viewform?usp=publish-editor) os links do repositório público e do projeto no ar** |
| 18h30 | Os cinco finalistas apresentam os projetos e respondem às perguntas do júri |
| 19h30 | Premiação e encerramento |
| 20h às 22h | Happy hour |

# 🎯 As trilhas

## Trilha 1. Prefeitura do Rio

**Monitor Inteligente da Mobilidade.** [Explicação do desafio e dataset](mobilidade/README.md): cinco linhas resolvidas, dois acervos para trabalhar, GTFS planejado, modelo de previsões e scripts de medição.

## Trilha 2. Aberta

Traga o seu problema, de qualquer setor. Precisa ser um projeto novo, com um agente de IA no centro e um usuário real. A ideia pode vir pronta, o código não. As regras específicas estão abaixo.

# 📋 Regras

1. **O projeto começa no evento.** O repositório é criado e o primeiro commit é feito depois das 10h do dia 28/11. Projetos com evidência de desenvolvimento anterior serão desclassificados. Bibliotecas, frameworks, APIs e modelos preexistentes podem ser usados. A lógica do projeto é construída no dia.
2. **Projeto inédito.** Nada que já tenha sido apresentado em outro hackathon, aceleradora ou demo day.
3. **Uma entrega por time.** Times de até 4 pessoas. Cada time entrega um único projeto, enviando os links do repositório e do deploy pelo [formulário de entrega](https://docs.google.com/forms/d/e/1FAIpQLSdBs-RZyUduOSETvLcDPThAwruipFZmi1lCkE7s1FHh0KYNcQ/viewform?usp=publish-editor). Entregas progressivas são aceitas e vale a versão mais recente até o prazo.
4. **Prazo final: 17h30.** Entregas depois desse horário serão desconsideradas.
5. **Repositório público no GitHub.** Os jurados precisam revisar o código e o histórico de commits. Você pode tornar o repositório privado depois do encerramento.
6. **Deploy obrigatório em todas as trilhas.** Até as 17h30, entregue o link do produto em funcionamento. O formato fica a critério do time: pode ser uma central de operações, um serviço, uma API, um bot ou outra solução adequada ao usuário. Uma pessoa de fora do time precisa conseguir testar o fluxo principal no próprio computador, sem ajuda da equipe. Mantenha o deploy acessível até o fim da avaliação. Entrega sem deploy funcional, inclusive se rodar apenas em `localhost`, desclassifica o time. Resultado fixo no código apresentado como se fosse ao vivo também desclassifica.
7. **Ferramentas de IA liberadas.** Use o que quiser para programar.
8. **Um só pódio.** As duas trilhas disputam o mesmo 1º, 2º e 3º lugar, com os mesmos critérios e os mesmos jurados.

> **Use os dados com responsabilidade.** Use APIs públicas, dados abertos e os dados fornecidos pela organização. Não faça scraping nem uso indevido de sistemas de terceiros.

## Regras da Trilha Aberta

Além das regras acima:

1. **Mesma régua.** Você é avaliado pelos mesmos seis critérios da trilha Prefeitura do Rio. Não existe nota separada nem pódio separado.
2. **A ideia pode ser antiga, o código não.** Você pode chegar com a ideia pensada, pesquisa feita e telas desenhadas no papel. Código, prompts, dados tratados e protótipos feitos antes ficam de fora.
3. **Nenhum repositório anterior.** O time não pode ter repositório, público ou privado, com código desse projeto criado antes das 10h de 28/11. Os jurados podem pedir para ver o histórico.
4. **Agente no centro.** O produto precisa de pelo menos um fluxo em que a IA recebe uma tarefa real, usa ferramentas ou dados, decide os passos e entrega um resultado.
5. **Usuário com nome.** Diga quem tem o problema, como resolve hoje e quanto isso custa em tempo ou dinheiro. O critério Impacto Real é julgado em cima disso.
6. **Dados.** Use dados públicos, sintéticos ou seus. Nada de dados pessoais de terceiros sem autorização.
7. **O que veio pronto.** Liste no README tudo que não foi escrito no dia.
8. **O projeto é do time.** Código e ideia continuam com quem construiu.

**Como demonstrar.** No deploy, o jurado assume o papel do usuário, dá uma tarefa ao agente e confere o resultado. Por exemplo, em um agente de atendimento, envie um chamado de teste e acompanhe o encaminhamento escolhido.

**O que conta como fluxo agêntico**

| Conta | Não conta |
| --- | --- |
| O agente lê documentos, consulta uma base, decide o próximo passo e devolve um resultado conferido | Um chat que responde perguntas em cima de um prompt |
| Vários agentes com papéis diferentes, um revisando o trabalho do outro | Uma chamada de modelo que resume um texto |
| O agente pede confirmação humana quando a decisão é arriscada e registra a resposta | Uma sequência fixa de prompts, sempre na mesma ordem |
| O agente usa ferramentas de verdade, como busca, planilha, API ou banco de dados | A IA só gera o texto da tela |

## Conteúdo obrigatório do README

- **Nome do time**
- **Integrantes**
- **Trilha:** indiquem a escolhida pelo time: Prefeitura do Rio ou Aberta.
- **Problema:** quem tem a dor, como resolve hoje e quanto isso custa
- **Resumo:** breve explicação da solução
- **Arquitetura / abordagem:** como os agentes atuam dentro da aplicação, onde entra a decisão humana e como a IA foi usada para construir
- **O que veio pronto:** bibliotecas, templates e dados que não foram feitos no dia
- **Deploy:** link obrigatório e um exemplo para o jurado testar. Indique o que fazer, qual entrada usar e onde conferir o resultado. Se precisar de login, envie o acesso de demonstração aos jurados por um canal privado.
- **Vídeo demo:** opcional, de até 60 segundos. O vídeo não substitui o deploy.

# 🎤 Finalistas e apresentações

Os jurados testam o fluxo indicado no deploy e avaliam os repositórios das equipes elegíveis e selecionam **cinco times finalistas**. As apresentações começam às **18h30**. Cada finalista tem **6 minutos** para mostrar o produto e, em seguida, responde às perguntas do júri.

Use o tempo para mostrar a dor que o projeto resolve, demonstrar o protótipo ao vivo e ser honesto sobre o que está pronto hoje e o que viria em seguida. **Não será possível estourar o tempo:** aos 6 minutos, a apresentação é encerrada.

**Dica:** reserve alguns minutos durante o build para estruturar a apresentação. Slides são opcionais. A explicação verbal e uma demo ao vivo bastam.

# 🏆 Critérios de Julgamento

## Resumo

| # | Critério | Peso | Pergunta central |
| - | -------- | ---- | ---------------- |
| 1 | _Impacto Real_ | 30 | O usuário usaria isso hoje para gerar impacto real? |
| 2 | _Fluxo Agêntico_ | 20 | Os agentes fazem o trabalho de verdade, com ferramentas, decisão e revisão humana? |
| 3 | _Produto_ | 15 | O usuário consegue concluir a tarefa e entender o resultado? |
| 4 | _Engenharia_ | 15 | Qual a qualidade técnica da solução e sua escalabilidade para produção? |
| 5 | _Ideia_ | 10 | Esquecendo o produto, quão inovadora e eficaz é a ideia? |
| 6 | _Apresentação_ | 10 | O quão bem o protótipo e a história foram apresentados? |

_Total:_ 100 pontos. Cada critério é pontuado de 1 a 5 e ajustado pelo peso correspondente.

**Quem é o usuário em cada trilha.** Na trilha Prefeitura do Rio é o cidadão e o servidor que opera o serviço. Na trilha Aberta é quem o time nomeou no README.

## Rubrica 1 a 5

### 1. Impacto Real (peso 30)

O usuário usaria isso hoje gerando impacto real?

| Nota | Descritor                                                          |
| ---- | ------------------------------------------------------------------ |
| 5    | Pronto para usar como está; geraria impacto relevante imediato.    |
| 4    | Usaria em produção, fazendo melhorias; impacto claro e mensurável. |
| 3    | Usaria em piloto pequeno; impacto incremental.                     |
| 2    | Usaria com muito esforço e adaptação; impacto duvidoso.            |
| 1    | Não usaria; não está pronto ou não gera impacto.                   |

### 2. Fluxo Agêntico (peso 20)

Os agentes fazem o trabalho de verdade, com ferramentas, decisão própria e revisão humana?

| Nota | Descritor                                                                                            |
| ---- | ---------------------------------------------------------------------------------------------------- |
| 5    | Agentes executam a tarefa de ponta a ponta; cada decisão é rastreável; sabem quando chamar o humano. |
| 4    | Várias etapas e ferramentas; o agente confere o próprio resultado; revisão humana bem encaixada.     |
| 3    | Um agente funcional com ferramentas; pouca verificação; o humano corrige no fim.                     |
| 2    | Sequência fixa de prompts; a IA não decide nenhum passo.                                             |
| 1    | Chat em cima de um prompt; IA decorativa.                                                            |

### 3. Produto (peso 15)

Teste o exemplo do README no papel do usuário indicado. Observe como ele inicia a tarefa, entende o resultado e decide o que fazer em seguida. Julgue o formato pelo público a que se destina. Uma API pode ser adequada para um desenvolvedor, assim como um bot pode ser adequado para um passageiro.

A regra 6 define a elegibilidade. Entre os projetos elegíveis, dê uma nota de 1 a 5 e multiplique por 3.

| Nota | O que o jurado observou ao usar o produto |
| --- | --- |
| 5 | O usuário identifica como começar, conclui a tarefa na primeira tentativa e sabe como usar o resultado no seu trabalho. |
| 4 | O usuário conclui a tarefa e entende o resultado. Um detalhe de navegação, linguagem ou formato exige atenção extra. |
| 3 | O usuário conclui a tarefa seguindo o exemplo do README. Precisa consultar as instruções de novo para interpretar a saída ou decidir o próximo passo. |
| 2 | O usuário chega ao resultado, mas precisa tentar várias vezes ou reorganizar a saída para conseguir usá-la. |
| 1 | O fluxo executa, mas a experiência é tão confusa que o usuário teria dificuldade para reconhecer o resultado ou agir com base nele. |

### 4. Engenharia (peso 15)

Qual a qualidade técnica da solução e sua escalabilidade para produção?

| Nota | Descritor                                                                 |
| ---- | ------------------------------------------------------------------------- |
| 5    | Pronto para produção; escalável, auditável, generalizável a outros casos. |
| 4    | Robusto, auditável, lida com dado ruidoso; caminho claro pra produção.    |
| 3    | End-to-end funcionando; reprodutível; precisa de retrabalho pra escalar.  |
| 2    | Funciona no caso feliz; frágil com dado sujo; longe de produção.          |
| 1    | Não funciona fora do cenário ensaiado; alucina; quebra com dado real.     |

### 5. Ideia (peso 10)

Esquecendo o que foi entregue, quão inovadora e eficaz é a ideia que tentaram?

| Nota | Descritor                                                 |
| ---- | --------------------------------------------------------- |
| 5    | Genuinamente nova; faz repensar o problema; insight raro. |
| 4    | Criativa, com ângulo original que destrava o problema.    |
| 3    | Sólida mas previsível; raciocínio defensável.             |
| 2    | Pequena variação do que já foi tentado.                   |
| 1    | Trivial; já existe; sem ângulo novo.                      |

### 6. Apresentação (peso 10)

O quão bem o protótipo e a história foram apresentados?

| Nota | Descritor                                                                          |
| ---- | ---------------------------------------------------------------------------------- |
| 5    | Pitch impecável; demo ao vivo impressiona; honesto sobre hoje vs. próximos passos. |
| 4    | Narrativa envolvente; demo ao vivo convincente; conexão com a dor real.            |
| 3    | Clara mas sem brilho; demo ao vivo funcionou no básico.                            |
| 2    | Narrativa fraca; demo gravada escondendo problemas.                                |
| 1    | Sem narrativa; demo falhou ou não houve; estourou o tempo.                         |

## Cálculo da nota final

Nota final = (Impacto Real × 6) + (Fluxo Agêntico × 4) + (Produto × 3) + (Engenharia × 3) + (Ideia × 2) + (Apresentação × 2)

| Critério | Multiplicador | Nota máx. |
| -------- | ------------- | --------- |
| Impacto Real | × 6 | 30 |
| Fluxo Agêntico | × 4 | 20 |
| Produto | × 3 | 15 |
| Engenharia | × 3 | 15 |
| Ideia | × 2 | 10 |
| Apresentação | × 2 | 10 |
| _Total_ | | _100_ |

Em caso de empate, vence a maior nota em Impacto Real.
