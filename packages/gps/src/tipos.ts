/** One raw GPS record, as it comes in the event files (docs/evento/mobilidade/DADOS.md). */
export type RegistroGps = {
  id_veiculo: string;
  modo: string;
  servico: string | null;
  sentido: string | null;
  latitude: number;
  longitude: number;
  velocidade: number | null;
  route_id: string | null;
  trip_id: string | null;
  shape_id: string | null;
  direction_id: number | null;
  datetime: string;
};

/** One line of a GPS file: every record the SMTR server received in that minute. */
export type MinutoGps = { minuto_utc: string; registros: RegistroGps[] };

/** A cleaned position. Times are epoch milliseconds, UTC. */
export type Posicao = {
  idVeiculo: string;
  servico: string | null;
  sentido: string | null;
  shapeId: string | null;
  lat: number;
  lon: number;
  /** Reported speed, null when missing or absurd (unit is undocumented, looks like km/h). */
  velocidade: number | null;
  /** When the vehicle says it took the reading (`datetime`). */
  registradoEm: number;
  /** Minute the server received it (`minuto_utc`). */
  recebidoEm: number;
};

export type MotivoDescarte =
  | "duplicado"
  | "relogio_errado"
  | "reenvio_antigo"
  | "fora_do_municipio"
  | "salto_impossivel";
