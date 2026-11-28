# Dicionário e qualidade dos dados

Os números desta página foram medidos na janela de 21/11/2026, das 10h às 11h30, com 1.224.387 registros. Os outros dias são parecidos, mas não iguais.

## Arquivo de GPS

Um arquivo `.jsonl.xz` ou `.jsonl.gz` em que cada linha é um minuto, no formato `{"minuto_utc": "...", "registros": [...]}`.

| Campo | Tipo | O que é | Cuidados |
| --- | --- | --- | --- |
| `minuto_utc` | texto, ISO 8601 em UTC | Minuto em que o servidor da SMTR recebeu os registros da linha | É o horário de recebimento, e não o da posição. Um registro pode chegar minutos depois do seu `datetime`. |
| `id_veiculo` | texto | Código do veículo, como `B27001` | Trate como texto. Nos casos principal e adicional os códigos foram trocados e começam com `SA-` ou `SB-`. |
| `modo` | texto | `onibus` ou `vlt` | Não há BRT nestas janelas. |
| `servico` | texto | A linha que o passageiro vê no letreiro, como `629`, `006` ou `SP759` | Tem zeros à esquerda e letras. Nunca leia como número. Vazio em parte dos registros. |
| `sentido` | texto | `ida`, `volta`, `circular` ou vazio, como informado pela operadora | Vazio em 10% dos registros. Não é o mesmo campo que `direction_id`. |
| `direction_id` | inteiro, 0 ou 1, ou nulo | Sentido da viagem no GTFS | Nulo em 92% dos registros. Não presuma que `ida` é 0. Para saber o sentido, use o `shape_id` e olhe `trips.txt`. |
| `latitude`, `longitude` | decimal, graus, WGS84 | Posição | Nesta ordem, latitude primeiro. 0,2% dos registros caem fora do município. |
| `velocidade` | decimal ou nulo | Velocidade reportada pelo veículo | **A unidade não está documentada pela API.** Os valores são compatíveis com km/h (mediana 15, 99% abaixo de 61), mas isso não foi confirmado. 31% são zero, 2,5% são nulos e há valores absurdos, até 999. |
| `datetime` | texto, ISO 8601 em UTC | Horário em que o veículo diz ter feito o registro | O Rio está 3 horas atrás do UTC. Alguns veículos têm o relógio errado. Compare com `minuto_utc`. |
| `route_id` | texto ou nulo | Linha no GTFS | Nulo em 52% dos registros. |
| `trip_id` | texto ou nulo | Viagem no GTFS | Preenchido em 47%, mas só 16% existem no GTFS. |
| `shape_id` | texto ou nulo | Traçado no GTFS | Válido em 78% dos registros. É a ligação confiável com o planejado. |

Vazio e nulo querem dizer que o dado não veio da operadora. Não querem dizer que o veículo está parado ou fora de serviço.

## Como ligar o GPS ao GTFS

O caminho que funciona é `shape_id` → `trips.txt` → `stop_times.txt` → `stops.txt`. O script [exemplo_juncao.py](scripts/exemplo_juncao.py) faz esse caminho e mostra o resultado.

```bash
python3 scripts/exemplo_juncao.py --gtfs referencias/gtfs_schedule.zip --servico 371
```

- Um mesmo `shape_id` serve a várias viagens. Elas têm a mesma sequência de pontos, então qualquer uma serve para saber a ordem.
- 485 das 494 linhas são por frequência. Os horários de `stop_times.txt` nessas linhas são relativos ao início da viagem, e o intervalo entre viagens está em `frequencies.txt`.
- O dia da semana está em `calendar.txt`. Sábado usa os serviços com `saturday` igual a 1.
- O VLT não informa `shape_id`. Para ele, a ligação precisa ser feita por posição.

## Arquivos de pedidos e de chegadas

`pedidos-de-previsao.csv`

| Coluna | O que é |
| --- | --- |
| `feita_em` | Instante da previsão, em UTC. Só vale o que estava disponível antes dele. |
| `id_veiculo` | O veículo |
| `servico` | A linha do veículo naquele instante. Informativo, não faz parte da chave. |
| `stop_id`, `stop_name` | O ponto, como no GTFS |
| `chegada_prevista` | Em branco. É o que você preenche, em UTC. |

`chegadas-observadas.csv`, nos exemplos e no histórico

| Coluna | O que é |
| --- | --- |
| `id_veiculo`, `servico` | Veículo e linha |
| `shape_id`, `direction_id`, `destino` | Traçado que o veículo informou, com o sentido e o destino que o GTFS dá para esse traçado |
| `stop_sequence`, `stop_id`, `stop_name` | O ponto e a posição dele na sequência do traçado |
| `chegada_observada` | Instante calculado da passagem pelo ponto, em UTC. Veja [CHEGADAS.md](CHEGADAS.md). |

## O que vem errado

| Problema | Tamanho | O que fazer |
| --- | --- | --- |
| Registro idêntico repetido | 0,7% | Descartar |
| Mesmo veículo e mesmo `datetime` em outro registro | 4,1% | Ficar com um |
| Veículo que troca de `servico` na janela | 225 de 3.965 veículos | Tratar cada trecho com a linha daquele momento |
| Registro sem `shape_id` válido | 22% | Os dados não dizem se é garagem, deslocamento ou cadastro incompleto. Sem traçado não há chegada observada. |
| Registro fora do traçado, a mais de 60 m | 7% dos que têm traçado | Pode ser desvio real ou erro de GPS |
| Relógio com cerca de 3 horas de diferença | 0,4% | Comparar `datetime` com `minuto_utc` |
| Registros antigos reenviados | presentes | O `datetime` é bem anterior ao `minuto_utc` |
| Posição fora do município | 0,2% | Descartar |
| Velocidade absurda | 161 registros acima de 100 | Não confiar em `velocidade` sem filtro |
| Intervalo longo entre registros | mediana 10 s, um em cada dez acima de 27 s | Limita a precisão de qualquer medida de chegada |
