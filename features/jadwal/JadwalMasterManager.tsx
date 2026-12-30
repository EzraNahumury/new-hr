"use client";

import { useCallback, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Save } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field, Input } from "@/components/ui/Input";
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
type MasterItem = { karyawanId: number; hari: number; shift: string };

const DAYS = [
  { hari: 1, label: "Senin" },
  { hari: 2, label: "Selasa" },
  { hari: 3, label: "Rabu" },
  { hari: 4, label: "Kamis" },
  { hari: 5, label: "Jumat" },
  { hari: 6, label: "Sabtu" },
  { hari: 7, label: "Minggu" },
];
const NO_OPTIONS: ShiftOpt[] = [{ value: "", label: "—" }];

function formatTanggal(iso: string) {
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${iso}T00:00:00Z`));
}

export function JadwalMasterManager({
  karyawanList,
  master,
  optionsByKaryawan,
  shiftLabels,
  periodStart,
  periodEnd,
  defaultRangeStart,
}: {
  karyawanList: Karyawan[];
  master: MasterItem[];
  optionsByKaryawan: Record<number, ShiftOpt[]>;
  shiftLabels: Record<string, string>;
  periodStart: string;
  periodEnd: string;
  defaultRangeStart: string;
}) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();

  const server = useMemo(
    () => toCellMap(master.map((m) => ({ karyawanId: m.karyawanId, col: String(m.hari), shift: m.shift }))),
    [master],
  );
  const [edits, setEdits] = useState<CellMap>({});
  // Baru tersimpan, dipakai sampai data server terbaru selesai dimuat.
  const [saved, setSaved] = useState<CellMap>({});
  const [loaded, setLoaded] = useState(master);
  if (loaded !== master) {
    setLoaded(master);
    setSaved({});
  }

  const [rangeStart, setRangeStart] = useState(defaultRangeStart);
  const [rangeEnd, setRangeEnd] = useState(periodEnd);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<JadwalMessage | null>(null);
  const [query, setQuery] = useState("");
  const busy = saving || refreshing;

  const rangeInvalid =
    !rangeStart || !rangeEnd || rangeStart > rangeEnd || rangeStart < periodStart || rangeEnd > periodEnd;
  const rangeLabel = rangeInvalid ? "" : `${formatTanggal(rangeStart)} – ${formatTanggal(rangeEnd)}`;

  const pending = useMemo(() => listPending(edits, saved, server), [edits, saved, server]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return karyawanList;
    return karyawanList.filter((k) =>
      [k.nama, k.penempatan, k.subDivisi, k.jabatan].join(" ").toLowerCase().includes(q),
    );
  }, [karyawanList, query]);

  const setCells = useCallback((karyawanId: number, cols: string[], shift: string) => {
    setEdits((prev) => {
      const row: CellRow = { ...prev[karyawanId] };
      for (const col of cols) row[col] = shift;
      return { ...prev, [karyawanId]: row };
    });
    setMessage(null);
  }, []);

  async function post(payload: Record<string, unknown>) {
    const res = await fetch("/api/spv/jadwal-master", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, rangeStart, rangeEnd }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || "Gagal menyimpan.");
    return String(data.message || "Tersimpan.");
  }

  async function run(action: () => Promise<string>, failNote: string) {
    if (busy) return;
    setSaving(true);
    setMessage(null);
    try {
      setMessage({ ok: true, text: await action() });
      startRefresh(() => router.refresh());
    } catch (e) {
      setMessage({ ok: false, text: `${errorText(e, "Gagal menyimpan.")} ${failNote}` });
    } finally {
      setSaving(false);
    }
  }

  function save() {
    if (pending.length === 0) return;
    if (rangeInvalid) {
      setMessage({ ok: false, text: "Rentang tanggal belum benar. Perubahan BELUM tersimpan." });
      return;
    }
    const sending = pending;
    void run(async () => {
      const text = await post({
        entries: sending
          .filter((c) => c.shift !== "")
          .map((c) => ({ karyawanId: c.karyawanId, hari: Number(c.col), shift: c.shift })),
        removeKeys: sending
          .filter((c) => c.shift === "")
          .map((c) => ({ karyawanId: c.karyawanId, hari: Number(c.col) })),
      });
      setSaved((prev) => mergeCells(prev, sending));
      setEdits((prev) => dropSent(prev, sending));
      return text;
    }, "Perubahan BELUM tersimpan.");
  }

  const overwriteEmployee = (k: Karyawan) => {
    if (
      !confirm(
        `Samakan Bagan ${k.nama} dengan pola Master untuk ${rangeLabel}?\n\nTukar shift / ubahan manual di rentang itu akan ditimpa.`,
      )
    ) {
      return;
    }
    void run(() => post({ action: "overwrite_employee", karyawanId: k.id }), "Bagan tidak berubah.");
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Master Set Jadwal"
        description="Pola shift mingguan (Senin–Minggu) per karyawan. Hanya hari yang kamu ubah yang diterapkan ke Bagan; tukar shift yang sudah diatur manual di Bagan tidak ditimpa."
        actions={
          <Button onClick={save} loading={busy} disabled={pending.length === 0}>
            <Save className="h-4 w-4" /> Simpan & Terapkan
          </Button>
        }
      />
      <JadwalMessageBox message={message} />

      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Terapkan dari" htmlFor="jadwal-range-start" className="w-40">
            <Input
              id="jadwal-range-start"
              type="date"
              value={rangeStart}
              min={periodStart}
              max={periodEnd}
              onChange={(e) => setRangeStart(e.target.value)}
            />
          </Field>
          <Field label="Sampai" htmlFor="jadwal-range-end" className="w-40">
            <Input
              id="jadwal-range-end"
              type="date"
              value={rangeEnd}
              min={periodStart}
              max={periodEnd}
              onChange={(e) => setRangeEnd(e.target.value)}
            />
          </Field>
          <Button
            variant="secondary"
            onClick={() => {
              setRangeStart(periodStart);
              setRangeEnd(periodEnd);
            }}
            disabled={rangeStart === periodStart && rangeEnd === periodEnd}
          >
            Seluruh periode
          </Button>
          <Button
            variant="secondary"
            onClick={() => void run(() => post({ action: "fill_empty" }), "Bagan tidak berubah.")}
            disabled={busy || rangeInvalid || pending.length > 0}
            title={pending.length > 0 ? "Simpan perubahan Master dulu." : undefined}
          >
            Isi tanggal kosong
          </Button>
        </div>
        {rangeInvalid ? (
          <p className="text-[13px] text-danger">
            Rentang harus di dalam periode berjalan ({formatTanggal(periodStart)} – {formatTanggal(periodEnd)}).
          </p>
        ) : (
          <p className="text-[13px] text-ink-2">
            Bagan yang ikut berubah: {rangeLabel}.
            {rangeStart > periodStart ? " Tanggal sebelumnya tidak diubah." : ""} “Isi tanggal kosong” hanya mengisi
            tanggal yang belum ada shift-nya.
          </p>
        )}
      </Card>

      <Input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Cari nama, penempatan, atau jabatan…"
        aria-label="Cari karyawan"
        className="max-w-sm"
      />

      <Card className="overflow-hidden p-0">
        <div className="w-full overflow-x-auto">
          <table className="w-full border-collapse text-[13px]">
            <thead className="bg-surface-2 text-ink-2">
              <tr>
                <th className="sticky left-0 z-10 min-w-[200px] border-b border-line bg-surface-2 px-4 py-2.5 text-left font-medium">
                  Karyawan
                </th>
                <th className="border-b border-l border-line px-2 py-2.5 text-center font-medium" style={{ minWidth: 110 }}>
                  Isi semua hari
                </th>
                {DAYS.map((d) => (
                  <th key={d.hari} className={"border-b border-l border-line px-2 py-2.5 text-center font-medium " + (d.hari === 7 ? "text-danger" : "")} style={{ minWidth: 110 }}>
                    {d.label}
                  </th>
                ))}
                <th className="border-b border-l border-line px-2 py-2.5 text-center font-medium">Bagan</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((k) => (
                <MasterRow
                  key={k.id}
                  karyawan={k}
                  options={optionsByKaryawan[k.id] ?? NO_OPTIONS}
                  labels={shiftLabels}
                  server={server[k.id]}
                  saved={saved[k.id]}
                  edited={edits[k.id]}
                  onChange={setCells}
                  action={
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => overwriteEmployee(k)}
                      disabled={busy || rangeInvalid || pending.length > 0}
                      title={
                        pending.length > 0
                          ? "Simpan perubahan Master dulu."
                          : "Samakan Bagan karyawan ini dengan pola Master (menimpa ubahan manual)."
                      }
                    >
                      Samakan
                    </Button>
                  }
                />
              ))}
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={DAYS.length + 3} className="px-4 py-10 text-center text-sm text-ink-2">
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
        saveLabel="Simpan & Terapkan"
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

function MasterRow({
  karyawan,
  options,
  labels,
  server,
  saved,
  edited,
  onChange,
  action,
}: {
  karyawan: Karyawan;
  options: ShiftOpt[];
  labels: Record<string, string>;
  server: CellRow | undefined;
  saved: CellRow | undefined;
  edited: CellRow | undefined;
  onChange: (karyawanId: number, cols: string[], shift: string) => void;
  action: React.ReactNode;
}) {
  return (
    <tr className="hover:bg-surface-2/40">
      <td className="sticky left-0 z-10 min-w-[200px] border-b border-line bg-surface px-4 py-2">
        <div className="truncate font-medium text-ink">{karyawan.nama}</div>
        <div className="truncate text-[12px] text-ink-2">{karyawan.penempatan || karyawan.jabatan || "—"}</div>
      </td>
      <td className="border-b border-l border-line p-0.5">
        <select
          value=""
          aria-label={`Isi semua hari ${karyawan.nama}`}
          onChange={(e) => {
            if (e.target.value) onChange(karyawan.id, DAYS.map((d) => String(d.hari)), e.target.value);
          }}
          className="h-8 w-full rounded border border-transparent bg-transparent px-1 text-[12px] text-ink-2 hover:border-line focus:border-primary"
        >
          <option value="">Pilih…</option>
          {options.filter((o) => o.value !== "").map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      </td>
      {DAYS.map((d) => {
        const col = String(d.hari);
        const stored = saved?.[col] ?? server?.[col] ?? "";
        return (
          <td key={d.hari} className="border-b border-l border-line p-0.5">
            <ShiftSelect
              value={edited?.[col] ?? stored}
              stored={stored}
              options={options}
              labels={labels}
              ariaLabel={`Shift ${karyawan.nama} ${d.label}`}
              onChange={(shift) => onChange(karyawan.id, [col], shift)}
            />
          </td>
        );
      })}
      <td className="border-b border-l border-line px-1 text-center">{action}</td>
    </tr>
  );
}
