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
