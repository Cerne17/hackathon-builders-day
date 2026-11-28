# GPS e GTFS-Realtime

`pnpm --filter @repo/gps realtime:amostra` consulta uma vez cada feed público
de ônibus e BRT e informa a idade das posições e os motivos de vínculo e
recusa. O catálogo padrão é o ZIP do evento, obtido com `pnpm data:fetch`.
Para analisar outro catálogo revisado, defina `GTFS_ARQUIVO` e `GTFS_SHA256`
com o caminho e o SHA-256 completo do arquivo aprovado. A amostra recusa
arquivos que divergem do hash ou não contêm as relações GTFS esperadas.

`FEED_ONIBUS` e `FEED_BRT` podem apontar para respostas Protobuf salvas.
O comando aplica os limites de idade em relação ao horário da análise.
Os testes padrão usam fixtures e não dependem da rede.

Um vínculo ao traçado mede compatibilidade com o catálogo. A precisão de
ETA exige avaliação contra as passagens observadas. Uma posição omitida em
um snapshot também não constitui evidência de viagem cancelada.
