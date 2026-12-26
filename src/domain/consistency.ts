/**
 * Datas da constância. A regra (o que é semana cumprida, sequência e dia planejado) está em
 * src/sync/constancia.ts e é a mesma no aparelho e no servidor.
 */
export const isoDay = (day: number): string =>
  new Date(day * 86_400_000).toISOString().slice(0, 10);
export const dayOfIso = (iso: string): number =>
  Math.round(Date.parse(`${iso}T00:00:00Z`) / 86_400_000);
