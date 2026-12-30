// Penyimpanan perubahan tabel jadwal di layar (dipakai Bagan & Master).
//
// Hanya sel yang DISENTUH user yang disimpan di state. Data server tidak pernah disalin ke
// state; kalau disalin, nilai lama milik SPV lain ikut terkirim balik saat simpan berikutnya
// dan jadwal yang baru mereka ubah kembali ke semula.

export type CellRow = Record<string, string>; // kolom (tanggal / hari) -> shift ("" = kosong)
export type CellMap = Record<number, CellRow>; // karyawanId -> baris

export type PendingCell = { karyawanId: number; col: string; shift: string };

export function toCellMap(items: { karyawanId: number; col: string; shift: string }[]): CellMap {
  const map: CellMap = {};
  for (const it of items) (map[it.karyawanId] ??= {})[it.col] = it.shift;
  return map;
}

export function mergeCells(base: CellMap, cells: PendingCell[]): CellMap {
  const next: CellMap = { ...base };
  for (const c of cells) next[c.karyawanId] = { ...next[c.karyawanId], [c.col]: c.shift };
  return next;
}

// Sel yang nilainya benar-benar berbeda dari data tersimpan.
export function listPending(edits: CellMap, saved: CellMap, server: CellMap): PendingCell[] {
  const out: PendingCell[] = [];
  for (const [id, row] of Object.entries(edits)) {
    const karyawanId = Number(id);
    for (const [col, shift] of Object.entries(row)) {
      const stored = saved[karyawanId]?.[col] ?? server[karyawanId]?.[col] ?? "";
      if (shift !== stored) out.push({ karyawanId, col, shift });
    }
  }
  return out;
}

// Buang sel yang sudah terkirim, KECUALI yang diubah lagi selagi proses simpan berjalan.
export function dropSent(edits: CellMap, sent: PendingCell[]): CellMap {
  const next: CellMap = { ...edits };
  for (const c of sent) {
    const row = next[c.karyawanId];
    if (!row || row[c.col] !== c.shift) continue;
    const rest = { ...row };
    delete rest[c.col];
    if (Object.keys(rest).length > 0) next[c.karyawanId] = rest;
    else delete next[c.karyawanId];
  }
  return next;
}
