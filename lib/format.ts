// Shared display formatters (Asia/Jakarta, Rupiah).

export function formatRupiah(value: number | string | null | undefined): string {
  const n = typeof value === "string" ? Number(value) : (value ?? 0);
  if (!Number.isFinite(n)) return "Rp0";
  return "Rp" + Math.round(n).toLocaleString("id-ID");
}

export function formatNumber(value: number | string | null | undefined): string {
  const n = typeof value === "string" ? Number(value) : (value ?? 0);
  if (!Number.isFinite(n)) return "0";
  return n.toLocaleString("id-ID");
}

// 630 -> "10 jam 30 menit", 45 -> "45 menit".
export function formatMinutes(total: number): string {
  const jam = Math.floor(total / 60);
  const menit = total % 60;
  if (jam === 0) return `${menit} menit`;
  return menit ? `${jam} jam ${menit} menit` : `${jam} jam`;
}

// Jam dan tanggal WIB saat ini, sama di server (UTC) dan di HP. new Date().getHours() mengikuti zona
// waktu mesinnya, dan toISOString() masih "kemarin" sebelum pukul 07.00 WIB.
function jakartaNow(): Date {
  return new Date(Date.now() + 7 * 60 * 60 * 1000);
}

export function jakartaMinutesNow(): number {
  const d = jakartaNow();
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

export function jakartaToday(): string {
  return jakartaNow().toISOString().slice(0, 10);
}

export function formatDate(
  value: string | Date | null | undefined,
  opts: Intl.DateTimeFormatOptions = { day: "2-digit", month: "short", year: "numeric" },
): string {
  if (!value) return "—";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return typeof value === "string" ? value : "—";
  return new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", ...opts }).format(d);
}

export function formatDateTime(value: string | Date | null | undefined): string {
  return formatDate(value, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
