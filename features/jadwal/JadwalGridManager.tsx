"use client";

import { memo, useCallback, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Save } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { PageHeader } from "@/components/ui/StatCard";
import { errorText } from "@/lib/client-error";
import {
  dropSent,
  listPending,
  mergeCells,
  toCellMap,
  type CellMap,
  type CellRow,
} from "./cells";
import { ShiftSelect, type ShiftOpt } from "./ShiftSelect";
import { JadwalMessageBox, UnsavedBar, type JadwalMessage } from "./UnsavedBar";

type Karyawan = { id: number; nama: string; penempatan: string; subDivisi: string | null; jabatan: string | null };
type JadwalItem = { karyawanId: number; tanggal: string; shift: string };
type JadwalDate = { tanggal: string; hari: number };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const DOW = ["", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"]; // indeks = hari ISO
const NO_OPTIONS: ShiftOpt[] = [{ value: "", label: "—" }];

// Halaman WAJIB memberi `key` per periode, supaya perubahan satu periode tidak terbawa ke
// periode lain.
export function JadwalGridManager({
  basePath,
  year,
  month,
  dates,
  karyawanList,
  initialJadwal,
  optionsByKaryawan,
  shiftLabels,
}: {
  basePath: string;
  year: number;
  month: number;
  dates: JadwalDate[];
  karyawanList: Karyawan[];
  initialJadwal: JadwalItem[];
  optionsByKaryawan: Record<number, ShiftOpt[]>;
  shiftLabels: Record<string, string>;
}) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();

  const server = useMemo(
    () => toCellMap(initialJadwal.map((j) => ({ karyawanId: j.karyawanId, col: j.tanggal, shift: j.shift }))),
    [initialJadwal],
  );
  const [edits, setEdits] = useState<CellMap>({});
  // Baru tersimpan, dipakai sampai data server terbaru selesai dimuat.
  const [saved, setSaved] = useState<CellMap>({});
  const [loaded, setLoaded] = useState(initialJadwal);
  if (loaded !== initialJadwal) {
    setLoaded(initialJadwal);
    setSaved({});
  }

  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<JadwalMessage | null>(null);
  const [query, setQuery] = useState("");
  const busy = saving || refreshing;

  const pending = useMemo(() => listPending(edits, saved, server), [edits, saved, server]);

  const grouped = useMemo(() => {
    const q = query.trim().toLowerCase();
    const g = new Map<string, Karyawan[]>();
    for (const k of karyawanList) {
      if (q && ![k.nama, k.penempatan, k.subDivisi, k.jabatan].join(" ").toLowerCase().includes(q)) continue;
      const key = k.penempatan || "Lainnya";
      if (!g.has(key)) g.set(key, []);
      g.get(key)!.push(k);
    }
    return Array.from(g.entries());
  }, [karyawanList, query]);

  const setCell = useCallback((karyawanId: number, tanggal: string, shift: string) => {
    setEdits((prev) => ({ ...prev, [karyawanId]: { ...prev[karyawanId], [tanggal]: shift } }));
    setMessage(null);
  }, []);

  function go(delta: number) {
    if (
      pending.length > 0 &&
      !confirm(`${pending.length} perubahan belum disimpan dan akan hilang kalau pindah periode. Tetap pindah?`)
    ) {
      return;
    }
    let m = month + delta;
    let y = year;
    if (m < 1) { m = 12; y -= 1; }
    if (m > 12) { m = 1; y += 1; }
    router.push(`${basePath}?year=${y}&month=${m}`);
  }

  async function save() {
    if (busy || pending.length === 0) return;
    const sending = pending;
    setSaving(true);
    setMessage(null);
    try {
      const res = await fetch("/api/spv/jadwal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          year,
          month,
          entries: sending
            .filter((c) => c.shift !== "")
            .map((c) => ({ karyawanId: c.karyawanId, tanggal: c.col, shift: c.shift })),
          removeKeys: sending
            .filter((c) => c.shift === "")
            .map((c) => ({ karyawanId: c.karyawanId, tanggal: c.col })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Gagal menyimpan jadwal.");
      setSaved((prev) => mergeCells(prev, sending));
      setEdits((prev) => dropSent(prev, sending));
      setMessage({ ok: true, text: data.message || "Tersimpan." });
      startRefresh(() => router.refresh());
    } catch (e) {
      setMessage({
        ok: false,
        text: `${errorText(e, "Gagal menyimpan.")} Perubahan BELUM tersimpan.`,
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Set Jadwal Karyawan"
        description="Atur shift & libur per periode payroll (26 bulan lalu – 25 bulan ini). Karyawan dengan flag Shift saja."
        actions={
          <>
            <div className="flex items-center gap-1">
              <button onClick={() => go(-1)} className="rounded-md border border-line p-2 text-ink-2 hover:bg-surface-2 hover:text-ink" aria-label="Sebelumnya">
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="min-w-[120px] text-center text-sm font-medium text-ink">{MONTHS[month - 1]} {year}</span>
              <button onClick={() => go(1)} className="rounded-md border border-line p-2 text-ink-2 hover:bg-surface-2 hover:text-ink" aria-label="Berikutnya">
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
            <Button onClick={save} loading={busy} disabled={pending.length === 0}>
              <Save className="h-4 w-4" /> Simpan
            </Button>
          </>
        }
      />
      <JadwalMessageBox message={message} />

      <Input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Cari nama, penempatan, atau jabatan…"
        aria-label="Cari karyawan"
        className="max-w-sm"
      />

      <Card className="overflow-hidden p-0">
        <div className="w-full overflow-x-auto">
          <table className="border-collapse text-[13px]">
            <thead className="bg-surface-2 text-ink-2">
              <tr>
                <th className="sticky left-0 z-10 min-w-[200px] border-b border-line bg-surface-2 px-4 py-2.5 text-left font-medium">
                  Karyawan
                </th>
                {dates.map((d) => (
                  <th key={d.tanggal} className={"border-b border-l border-line px-1 py-1.5 text-center font-medium " + (d.hari === 7 ? "text-danger" : "")} style={{ minWidth: 92 }}>
                    <div>{Number(d.tanggal.slice(8))}</div>
                    <div className="text-[11px] font-normal opacity-70">{DOW[d.hari]}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {grouped.map(([penempatan, list]) => (
                <GroupRows key={penempatan} penempatan={penempatan} columns={dates.length + 1}>
                  {list.map((k) => (
                    <GridRow
                      key={k.id}
                      karyawan={k}
                      dates={dates}
                      options={optionsByKaryawan[k.id] ?? NO_OPTIONS}
                      labels={shiftLabels}
                      server={server[k.id]}
                      saved={saved[k.id]}
                      edited={edits[k.id]}
                      onChange={setCell}
                    />
                  ))}
                </GroupRows>
              ))}
              {grouped.length === 0 ? (
                <tr>
                  <td className="px-4 py-10 text-center text-sm text-ink-2">
                    {karyawanList.length === 0
                      ? "Tidak ada karyawan dengan flag Shift aktif."
                      : "Karyawan tidak ditemukan."}
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </Card>

      <UnsavedBar
        count={pending.length}
        busy={busy}
        saveLabel="Simpan jadwal"
        onSave={save}
        onDiscard={() => {
          setEdits({});
          setMessage(null);
        }}
        message={message}
      />
    </div>
  );
}

function GroupRows({
  penempatan,
  columns,
  children,
}: {
  penempatan: string;
  columns: number;
  children: React.ReactNode;
}) {
  return (
    <>
      <tr className="bg-surface-2/60">
        <td colSpan={columns} className="border-b border-line p-0">
          <span className="sticky left-0 inline-block px-4 py-1.5 text-[12px] font-semibold uppercase tracking-wide text-ink-2">
            {penempatan}
          </span>
        </td>
      </tr>
      {children}
    </>
  );
}

const GridRow = memo(function GridRow({
  karyawan,
  dates,
  options,
  labels,
  server,
  saved,
  edited,
  onChange,
}: {
  karyawan: Karyawan;
  dates: JadwalDate[];
  options: ShiftOpt[];
  labels: Record<string, string>;
  server: CellRow | undefined;
  saved: CellRow | undefined;
  edited: CellRow | undefined;
  onChange: (karyawanId: number, tanggal: string, shift: string) => void;
}) {
  return (
    <tr className="hover:bg-surface-2/40">
      <td className="sticky left-0 z-10 min-w-[200px] border-b border-line bg-surface px-4 py-2">
        <div className="truncate font-medium text-ink">{karyawan.nama}</div>
        <div className="truncate text-[12px] text-ink-2">{karyawan.jabatan || karyawan.subDivisi || "—"}</div>
      </td>
      {dates.map(({ tanggal }) => {
        const stored = saved?.[tanggal] ?? server?.[tanggal] ?? "";
        return (
          <td key={tanggal} className="border-b border-l border-line p-0.5">
            <ShiftSelect
              value={edited?.[tanggal] ?? stored}
              stored={stored}
              options={options}
              labels={labels}
              ariaLabel={`Shift ${karyawan.nama} ${tanggal}`}
              onChange={(shift) => onChange(karyawan.id, tanggal, shift)}
            />
          </td>
        );
      })}
    </tr>
  );
});
