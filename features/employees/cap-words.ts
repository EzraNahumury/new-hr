// Kapital di awal tiap kata (contoh: "angga rahmawan" -> "Angga Rahmawan", "solo" -> "Solo").
// Hanya huruf pertama tiap kata yang dipaksa kapital; sisanya biarkan apa adanya.
export function capWords(s: string): string {
  return s.replace(/(^|\s)(\p{L})/gu, (_, sp, c) => sp + c.toUpperCase());
}
