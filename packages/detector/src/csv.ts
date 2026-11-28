/** Splits one CSV line (RFC 4180 quoting, no embedded newlines). */
export function dividirLinhaCsv(linha: string): string[] {
  if (!linha.includes('"')) return linha.split(",");
  const campos: string[] = [];
  let atual = "";
  let aspas = false;
  for (let i = 0; i < linha.length; i++) {
    const c = linha[i];
    if (aspas) {
      if (c === '"') {
        if (linha[i + 1] === '"') {
          atual += '"';
          i++;
        } else aspas = false;
      } else atual += c;
    } else if (c === '"') aspas = true;
    else if (c === ",") {
      campos.push(atual);
      atual = "";
    } else atual += c;
  }
  campos.push(atual);
  return campos;
}

/** Quotes a field when it holds a comma, quote or newline. */
export function escaparCsv(v: string | number | null | undefined): string {
  if (v == null) return "";
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Parses CSV text with a header into row objects. */
export function lerCsv(texto: string): Record<string, string>[] {
  const linhas = texto.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.length > 0);
  if (!linhas.length) return [];
  const cab = dividirLinhaCsv(linhas[0]!);
  return linhas.slice(1).map((l) => {
    const c = dividirLinhaCsv(l);
    const r: Record<string, string> = {};
    cab.forEach((k, i) => (r[k] = c[i] ?? ""));
    return r;
  });
}
