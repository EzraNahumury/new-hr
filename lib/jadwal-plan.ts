// Aturan MURNI (tanpa DB) penerapan Master Jadwal (pola mingguan) ke Bagan (jadwal per
// tanggal). Dipisah dari query supaya aturannya mudah diuji.
//
// Prinsip: Bagan yang sudah diubah manual (tukar shift dll) TIDAK boleh kembali ke pola
// Master hanya karena ada yang menyimpan Master.

export type JadwalDate = {
  tanggal: string; // YYYY-MM-DD
  hari: number; // 1=Senin..7=Minggu (ISO)
};

export type JadwalMasterChange = {
  karyawanId: number;
  hari: number; // 1=Senin..7=Minggu (ISO)
  before: string | null; // shift Master SEBELUM disimpan (null = kosong)
  after: string | null; // shift Master SESUDAH disimpan (null = dikosongkan)
};

export type JadwalCell = { karyawanId: number; tanggal: string; shift: string };

export function jadwalCellKey(karyawanId: number, tanggal: string) {
  return `${karyawanId}|${tanggal}`;
}

// Semua tanggal start..end (inklusif) beserta hari ISO-nya. Dihitung di UTC supaya tidak
// tergantung zona waktu server.
export function enumerateJadwalDates(startSql: string, endSql: string): JadwalDate[] {
  const [sy, sm, sd] = startSql.split("-").map(Number);
  const [ey, em, ed] = endSql.split("-").map(Number);
  const cursor = new Date(Date.UTC(sy, sm - 1, sd));
  const end = Date.UTC(ey, em - 1, ed);
  const out: JadwalDate[] = [];
  while (cursor.getTime() <= end) {
    const dow = cursor.getUTCDay(); // 0=Min..6=Sab
    out.push({ tanggal: cursor.toISOString().slice(0, 10), hari: dow === 0 ? 7 : dow });
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return out;
}

// Terapkan perubahan Master ke Bagan pada `dates`:
// - tanggal kosong            -> diisi shift baru
// - tanggal = shift Master lama -> ikut berubah / ikut dikosongkan
// - selain itu (diubah manual)  -> DIBIARKAN, hanya dihitung di keptManual
export function planMasterChanges(input: {
  dates: JadwalDate[];
  changes: JadwalMasterChange[];
  existing: ReadonlyMap<string, string>; // jadwalCellKey -> shift di Bagan
}): {
  upserts: JadwalCell[];
  deletes: { karyawanId: number; tanggal: string }[];
  keptManual: number;
} {
  const upserts: JadwalCell[] = [];
  const deletes: { karyawanId: number; tanggal: string }[] = [];
  let keptManual = 0;

  for (const change of input.changes) {
    if (change.before === change.after) continue;
    for (const { tanggal, hari } of input.dates) {
      if (hari !== change.hari) continue;
      const current = input.existing.get(jadwalCellKey(change.karyawanId, tanggal)) ?? null;
      if (current === change.after) continue; // sudah sesuai
      if (current !== null && current !== change.before) {
        keptManual += 1;
        continue;
      }
      if (change.after !== null) {
        upserts.push({ karyawanId: change.karyawanId, tanggal, shift: change.after });
      } else {
        deletes.push({ karyawanId: change.karyawanId, tanggal });
      }
    }
  }

  return { upserts, deletes, keptManual };
}

// Isi Bagan dari Master untuk sekumpulan karyawan. `overwrite=false`: hanya tanggal kosong.
export function planMasterFill(input: {
  dates: JadwalDate[];
  master: { karyawanId: number; hari: number; shift: string }[];
  existing: ReadonlyMap<string, string>;
  overwrite: boolean;
}): JadwalCell[] {
  const byHari = new Map<number, { karyawanId: number; shift: string }[]>();
  for (const m of input.master) {
    const list = byHari.get(m.hari) ?? [];
    list.push({ karyawanId: m.karyawanId, shift: m.shift });
    byHari.set(m.hari, list);
  }
  const out: JadwalCell[] = [];
  for (const { tanggal, hari } of input.dates) {
    for (const m of byHari.get(hari) ?? []) {
      const current = input.existing.get(jadwalCellKey(m.karyawanId, tanggal));
      if (current === m.shift) continue;
      if (current !== undefined && !input.overwrite) continue;
      out.push({ karyawanId: m.karyawanId, tanggal, shift: m.shift });
    }
  }
  return out;
}
