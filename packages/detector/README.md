# Detector de incidentes

O replay avalia as regras do evento. Para dados ao vivo,
`detectarAoVivo` aceita somente coletas da modalidade e versão do GTFS
pedidas. Reconstitui a janela a partir das coletas em ordem e retorna
somente eventos posteriores ao cursor confirmado.

Depois de uma falha, de uma troca de catálogo ou de uma lacuna superior
a 90 segundos, são necessários dez minutos de coletas contínuas.
As regras ao vivo aceitam comboio e desvio, que dependem de observações
positivas. Um possível desvio exige uma leitura anterior com vínculo
confirmado ao mesmo serviço e traçado. Leituras sem vínculo ficam fora
do detector.

O coletor persistente deve recuperar a janela anterior antes de executar o
detector. Deve gravar os eventos e avançar o cursor por modalidade e
catálogo na mesma transação. A publicação usa a decisão humana e o
intervalo de vigência de `avisosAoVivoPublicos` em `@repo/incidentes`.

O app grava eventos e cursor em conjunto, separados por modalidade e
catálogo. `SMTR_INCIDENTES_LINHAS` aceita pares `modal:route_id` separados
por vírgula. A fila do operador aciona a detecção e pode triar um incidente
ao vivo por vez. Um executor externo pode rodar `pnpm --filter web smtr:detectar`
depois da coleta para registrar eventos sem chamar modelos.

A persistência atual do coletor retém os vínculos validados. Comboios podem
ser detectados a partir dessas observações. A regra de desvio espera que a
coleta retenha a identidade do traçado candidato após a recusa geométrica.
Avisos começam na aprovação humana e expiram após uma hora. O operador pode
retirá-los antes pelo painel.
