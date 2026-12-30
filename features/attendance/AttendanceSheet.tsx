"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input, Select, Field } from "@/components/ui/Input";
import { Dialog } from "@/components/ui/Dialog";

type Detail = {
  code: string;
  status: string | null;
  lateMinutes?: number;
  needsApproval?: boolean;
  approvalStatus?: string | null;
  timeIn?: string | null;
  timeOut?: string | null;
  photoIn?: string | null;
  photoOut?: string | null;
  note?: string | null;
};

// Path foto tersimpan ("uploads/..." / "/uploads/...") → URL yang dilayani route /uploads/*.
function uploadUrl(p: string | null | undefined): string | null {
  if (!p) return null;
  return `/uploads/${String(p).replace(/^\/?uploads\//, "")}`;
}
type Row = {
  employeeId: number;
  name: string;
  nip: string;
  division: string;
  daily: Record<number, Detail>;
};
type CodeOpt = { code: string; label: string };

const APPROVAL_LABEL: Record<string, string> = {
  pending: "Menunggu atasan",
  approved: "Disetujui",
  rejected: "Ditolak",
};

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function cellTone(status: string | null | undefined): string {
  const s = (status ?? "").toLowerCase();
  if (s.includes("hadir") || s === "h") return "bg-success-weak text-success";
  if (s.includes("alfa") || s.includes("alpa")) return "bg-danger-weak text-danger";
  if (s.includes("setengah") || s.includes("telat") || s.includes("terlambat")) return "bg-warning-weak text-warning";
  if (s.includes("izin") || s.includes("sakit") || s.includes("cuti") || s.includes("dinas")) return "bg-info-weak text-info";
  return "bg-surface-2 text-ink-2";
}

export function AttendanceSheet({
  days,
  rows,
  month,
  year,
  holidayMap,
  codeOptions,
  readOnly = false,
}: {
  days: number[];
  rows: Row[];
  month: number;
  year: number;
  holidayMap: Record<string, string>;
  codeOptions: CodeOpt[];
  readOnly?: boolean; // atasan: hanya melihat, kode absensi tetap diatur admin
}) {
  const router = useRouter();
  const prevMonth = month === 1 ? 12 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;

  const dateFor = (d: number) =>
    d >= 26 ? `${prevYear}-${pad(prevMonth)}-${pad(d)}` : `${year}-${pad(month)}-${pad(d)}`;

  const [cell, setCell] = useState<{ employeeId: number; name: string; day: number; date: string; code: string; detail: Detail | null } | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");

  const filteredRows = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return rows;
    return rows.filter((r) =>
      [r.name, r.nip, r.division]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(s)),
    );
  }, [q, rows]);

  function openCell(r: Row, d: number) {
    const detail = r.daily[d];
    const date = dateFor(d);
    setCell({ employeeId: r.employeeId, name: r.name, day: d, date, code: detail?.code ?? "", detail: detail ?? null });
    setCode(detail?.code ?? "");
    setErr("");
  }

  async function save() {
    if (!cell || !code) {
      setErr("Pilih kode absensi.");
      return;
    }
    setBusy(true);
    setErr("");
    try {
      const res = await fetch("/api/admin/attendance/update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ employeeId: cell.employeeId, date: cell.date, code }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Gagal menyimpan.");
      setCell(null);
      router.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Gagal menyimpan.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="px-3 pt-3">
        <div className="relative max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-2" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Cari nama / NIP / divisi…"
            className="pl-9"
          />
        </div>
      </div>
      <div className="w-full overflow-x-auto">
      <table className="border-collapse text-[13px]">
        <thead className="bg-surface-2 text-ink-2">
          <tr>
            <th className="sticky left-0 z-10 min-w-[200px] border-b border-line bg-surface-2 px-4 py-2.5 text-left font-medium">
              Karyawan
            </th>
            {days.map((d) => {
              const holiday = holidayMap[dateFor(d)];
              return (
                <th
                  key={d}
                  title={holiday || undefined}
                  className={
                    "border-b border-l border-line px-0 py-2.5 text-center font-medium " +
                    (holiday ? "text-danger" : "")
                  }
                  style={{ minWidth: 34 }}
                >
                  {d}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {filteredRows.map((r) => (
            <tr key={r.employeeId} className="hover:bg-surface-2/40">
              <td className="sticky left-0 z-10 min-w-[200px] border-b border-line bg-surface px-4 py-2">
                <div className="truncate font-medium text-ink">{r.name}</div>
                <div className="truncate text-[12px] text-ink-2">{r.division || r.nip}</div>
              </td>
              {days.map((d) => {
                const detail = r.daily[d];
                const pending = detail?.needsApproval && detail?.approvalStatus !== "approved";
                return (
                  <td key={d} className="border-b border-l border-line p-0.5 text-center">
                    <button
                      onClick={() => openCell(r, d)}
                      disabled={readOnly && !detail}
                      className={
                        "mx-auto flex h-7 w-7 items-center justify-center rounded text-[12px] font-semibold " +
                        cellTone(detail?.status) +
                        (pending ? " ring-1 ring-warning" : "") +
                        " hover:outline hover:outline-1 hover:outline-primary"
                      }
                      title={detail?.status ?? "Belum ada data"}
                    >
                      {detail?.code || "·"}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
          {filteredRows.length === 0 ? (
            <tr>
              <td colSpan={days.length + 1} className="px-4 py-10 text-center text-sm text-ink-2">
                {q.trim()
                  ? `Tidak ada karyawan cocok dengan "${q.trim()}".`
                  : "Tidak ada data absensi pada periode ini."}
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-line bg-surface-2/40 px-3 py-2.5 text-[12px] text-ink-2">
        <span className="font-medium text-ink">Keterangan kode:</span>
        {codeOptions.map((c) => (
          <span key={c.code} className="inline-flex items-center gap-1.5">
            <span className={"inline-flex h-5 min-w-[22px] items-center justify-center rounded px-1 text-[11px] font-semibold " + cellTone(c.label)}>{c.code}</span>
            {c.label}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-flex h-5 min-w-[22px] items-center justify-center rounded bg-surface-2 px-1 text-[11px] font-semibold text-ink-2">·</span>
          Belum ada data / di luar hari kerja
        </span>
      </div>

      <Dialog
        open={!!cell}
        onClose={() => setCell(null)}
        title={cell ? `Absensi · ${cell.name}` : ""}
        description={cell ? `Tanggal ${cell.date}` : ""}
        size="md"
        footer={
          <>
            {err ? <span className="mr-auto text-[13px] text-danger">{err}</span> : null}
            <Button variant="secondary" onClick={() => setCell(null)}>{readOnly ? "Tutup" : "Batal"}</Button>
            {readOnly ? null : <Button onClick={save} loading={busy}>Simpan</Button>}
          </>
        }
      >
        <div className="space-y-4">
          {/* Foto selfie (pantau seragam) — klik untuk buka ukuran penuh */}
          <div className="grid grid-cols-2 gap-3">
            {([
              { label: "Foto Masuk", url: uploadUrl(cell?.detail?.photoIn) },
              { label: "Foto Pulang", url: uploadUrl(cell?.detail?.photoOut) },
            ]).map((f) => (
              <div key={f.label}>
                <p className="mb-1.5 text-[12px] font-medium text-ink-2">{f.label}</p>
                {f.url ? (
                  <a href={f.url} target="_blank" rel="noopener noreferrer" className="block">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={f.url} alt={f.label} className="aspect-[4/5] w-full rounded-lg border border-line object-cover" />
                  </a>
                ) : (
                  <div className="flex aspect-[4/5] w-full items-center justify-center rounded-lg border border-line bg-surface-2 text-center text-[12px] text-ink-2">
                    Tidak ada foto
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Jam & keterlambatan */}
          <div className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg border border-line bg-surface-2/40 px-3 py-2.5 text-[13px]">
            <div><span className="text-ink-2">Jam masuk:</span> <span className="font-medium text-ink">{cell?.detail?.timeIn || "-"}</span></div>
            <div><span className="text-ink-2">Jam pulang:</span> <span className="font-medium text-ink">{cell?.detail?.timeOut || "-"}</span></div>
            <div className="col-span-2">
              <span className="text-ink-2">Terlambat:</span>{" "}
              <span className={(cell?.detail?.lateMinutes ?? 0) > 0 ? "font-semibold text-warning" : "font-medium text-ink"}>
                {(cell?.detail?.lateMinutes ?? 0) > 0 ? `${cell?.detail?.lateMinutes} menit` : "-"}
              </span>
            </div>
            {cell?.detail?.approvalStatus ? (
              <div className="col-span-2">
                <span className="text-ink-2">Approval:</span>{" "}
                <span className="font-medium text-ink">{APPROVAL_LABEL[cell.detail.approvalStatus] ?? cell.detail.approvalStatus}</span>
              </div>
            ) : null}
            {cell?.detail?.note ? (
              <div className="col-span-2"><span className="text-ink-2">Keterangan:</span> <span className="text-ink">{cell.detail.note}</span></div>
            ) : null}
          </div>

          {readOnly ? null : (
            <Field label="Kode absensi" hint="Perubahan menghitung ulang efek payroll sesuai kategori kode.">
              <Select value={code} onChange={(e) => setCode(e.target.value)}>
                <option value="">— pilih kode —</option>
                {codeOptions.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} — {c.label}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </div>
      </Dialog>
    </div>
  );
}
