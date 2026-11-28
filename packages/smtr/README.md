# @repo/smtr

Coletor persistente e contratos dos feeds públicos de ônibus e BRT (#130).
Reutiliza normalização e vínculo do adaptador `@repo/gps` entregue no PR #137.
A biblioteca oficial Protobuf é usada somente nas fixtures de teste.
Protobuf GTFS-Realtime 2.0, snapshot completo. Não usa a API ITS nem o JSON
legado. Nenhuma chamada de IA, escrita no banco ou coleta implícita ao importar.

`decodificar(bytes, modal, recebidoEm, catalogo)` é determinístico. O catálogo
recebido tem hash/versão, todos os trips e as geometrias; o trip representativo
salvo em `gtfs_shapes` sozinho não basta. Ordem de vínculo: trip válido → linha e
sentido com um único traçado → validação geométrica de até 150 m. Incompatibilidade
no trip conhecido nunca é corrigida por chute no outro sentido. Sem vínculo,
a posição conserva o motivo e `shapeId: null`; não pode contribuir para ETA.

Horários são epoch em milissegundos: observação do GPS (`registradoEm`), publicação
do feed (`publicadoEm`) e recebimento próprio (`recebidoEm`). Velocidade normalizada
em km/h; a fonte usa m/s. IDs têm namespace `smtr:<modal>:<id>`. Campos ausentes não
viram velocidade/sentido/coordenada zero. O adaptador reutiliza a limpeza do GPS.

`buscarFeed(modal, { fetch, etag, modificadoEm })` limita a resposta a 4 MB e 10 s,
não segue redirects e suporta 304. A periodicidade, retenção, trava distribuída e
backoff são responsabilidade do coletor (#130). 304 não renova a idade do dado.
Feed vazio, antigo ou inválido falha: o coletor deve preservar o snapshot anterior
com indicação de antiguidade. Ausência de veículo não prova cancelamento.

```sh
pnpm --filter @repo/smtr test
pnpm --filter @repo/smtr verificar /caminho/gtfs.zip
```

O segundo comando é opt-in: lê o catálogo local, consulta cada feed uma vez e
imprime métricas sem guardar dados operacionais no Git ou escrever no banco.
`SMTR_GTFS_VERSION`, quando definido, exige o SHA-256 exato do ZIP fornecido.

As fixtures dos testes são sintéticas. Contagens de veículos e taxas de vínculo
variam: vínculo ao GTFS não mede precisão de ETA nem cobertura da frota.
