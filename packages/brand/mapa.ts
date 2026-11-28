/**
 * Map overlay colors for renderers without CSS, such as the route image the
 * Telegram bot sends (drawn on the server). Same values as the light tokens in
 * ./tokens.css: the basemap is always light. Keep both in sync; a web test
 * compares them.
 */
export const CORES_MAPA = {
  "--mapa-trajeto": "#6a2bb5",
  "--surface": "#ffffff",
  "--surface-2": "#e3ded2",
  "--profundo": "#24113a",
  "--on-profundo": "#f5f3ed",
  "--text-muted": "#5a4e66",
} as const;
