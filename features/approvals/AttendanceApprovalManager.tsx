"use client";

import { useMemo, useState } from "react";
import { Check, X, Eye, ClipboardCheck, ExternalLink, Search } from "lucide-react";
import type { AttendanceApprovalItem } from "@/lib/attendance-approval";
import type { ApprovalDecision } from "@/lib/approval-decision";
import { formatMinutes } from "@/lib/format";
import { divisiUnitLabel } from "@/lib/unit-chain";
import { useDecision } from "@/features/approvals/useDecision";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { PageHeader, StatCard } from "@/components/ui/StatCard";
import { Badge, StatusBadge } from "@/components/ui/Badge";
import { Input, Textarea, Field } from "@/components/ui/Input";
import { TableWrap, Table, THead, TH, TBody, TR, TD } from "@/components/ui/Table";
import { EmptyState } from "@/components/ui/Feedback";
import { Dialog } from "@/components/ui/Dialog";

// "atasan" & "ceo" bisa memutuskan, "readonly" (akun HR) hanya melihat.
export type ApprovalViewer = "atasan" | "ceo" | "readonly";

type Filter = "pending" | "approved" | "rejected" | "all";

const JENIS: Record<string, string> = {
  telat: "Telat",
  pulang_awal: "Pulang Awal",
  telat_pulang_awal: "Telat & Pulang Awal",
  freelance: "Jam Freelance",
};

// Di atas batas ini hampir pasti lupa absen pulang (sama dengan MAX_FREELANCE_SESSION_MINUTES).
const SUSPICIOUS_MINUTES = 16 * 60;

function uploadUrl(p: string) {
  return `/uploads/${String(p).replace(/^\/?uploads\//, "")}`;
}

const keyOf = (r: AttendanceApprovalItem) => `${r.source}-${r.id}`;

// Pengajuan lama yang ditujukan ke akun HR (atau ke atasan yang sudah tidak ada) diputuskan atasan
// divisinya atau CEO, jadi jangan tampilkan nama yang tidak bisa menyetujuinya.
const targetOf = (r: AttendanceApprovalItem) =>
  r.status === "pending" && r.approverUnavailable ? "Atasan divisi atau CEO" : r.assignedApproverName;

export function AttendanceApprovalManager({
  rows,
  apiBase,
  viewer,
  title = "Approval Absensi",
  description = "Pengajuan telat, pulang awal, dan jam freelance yang perlu keputusan.",
}: {
  rows: AttendanceApprovalItem[];
  apiBase: string;
  viewer: ApprovalViewer;
  title?: string;
  description?: string;
}) {
  const { decide, error, clearError, sendingKey, isBusy } = useDecision();
  const [filter, setFilter] = useState<Filter>("pending");
  const [q, setQ] = useState("");
  const [detailKey, setDetailKey] = useState<string | null>(null);
  const [note, setNote] = useState("");

  // Detail dibaca dari `rows` (bukan salinan) supaya ikut status terbaru setelah refresh.
  const detail = rows.find((r) => keyOf(r) === detailKey) ?? null;

  const counts = useMemo(
    () => ({
      pending: rows.filter((r) => r.status === "pending").length,
      approved: rows.filter((r) => r.status === "approved").length,
      rejected: rows.filter((r) => r.status === "rejected").length,
      all: rows.length,
    }),
    [rows],
  );

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (filter === "all" || r.status === filter) &&
        (!s ||
          [r.nama, r.nip, r.divisi, r.unit, r.assignedApproverName].some((v) =>
            (v ?? "").toLowerCase().includes(s),
          )),
    );
  }, [rows, filter, q]);

  // Atasan hanya memutuskan sekali; CEO boleh mengoreksi keputusan yang sudah final.
  const canApprove = (r: AttendanceApprovalItem) =>
    viewer === "ceo" ? r.status !== "approved" : viewer === "atasan" && r.status === "pending";
  const canReject = (r: AttendanceApprovalItem) =>
    viewer === "ceo" ? r.status !== "rejected" : viewer === "atasan" && r.status === "pending";

  function openDetail(r: AttendanceApprovalItem) {
    setDetailKey(keyOf(r));
    setNote("");
    clearError();
  }

  async function submit(r: AttendanceApprovalItem, decision: ApprovalDecision, withNote?: string) {
    const ok = await decide({
      key: keyOf(r),
      url: `${apiBase}/${r.id}?source=${r.source}`,
      decision,
      note: withNote,
    });
    if (ok) {
      setDetailKey(null);
      setNote("");
    }
  }

  const tabs: { key: Filter; label: string }[] = [
    { key: "pending", label: `Menunggu (${counts.pending})` },
    { key: "approved", label: `Disetujui (${counts.approved})` },
    { key: "rejected", label: `Ditolak (${counts.rejected})` },
    { key: "all", label: `Semua (${counts.all})` },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title={title} description={description} />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Menunggu" value={counts.pending} tone="warning" icon={<ClipboardCheck className="h-5 w-5" />} />
        <StatCard label="Disetujui" value={counts.approved} tone="success" icon={<Check className="h-5 w-5" />} />
        <StatCard label="Ditolak" value={counts.rejected} tone="danger" icon={<X className="h-5 w-5" />} />
      </div>

      {error && !detail ? (
        <p role="alert" className="rounded-lg border border-danger/30 bg-danger-weak px-4 py-3 text-[13px] text-danger">
          {error}
        </p>
      ) : null}

      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-2">
          <div className="flex flex-wrap gap-1">
            {tabs.map((t) => (
              <button
                key={t.key}
                onClick={() => setFilter(t.key)}
                className={
                  "rounded-md px-3 py-1.5 text-sm font-medium transition-colors " +
                  (filter === t.key ? "bg-primary-weak text-primary" : "text-ink-2 hover:bg-surface-2 hover:text-ink")
                }
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="relative w-full sm:ml-auto sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-2" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari nama / divisi / unit / atasan…" className="pl-9" />
          </div>
        </div>

        {list.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={<ClipboardCheck className="h-5 w-5" />}
              title="Tidak ada data"
              description={q.trim() ? `Tidak ada pengajuan yang cocok dengan "${q.trim()}".` : "Belum ada pengajuan pada filter ini."}
            />
          </div>
        ) : (
          <TableWrap>
            <Table>
              <THead>
                <TR>
                  <TH>Karyawan</TH>
                  <TH>Tanggal</TH>
                  <TH>Jenis</TH>
                  <TH>Jam</TH>
                  <TH>Atasan</TH>
                  <TH>Status</TH>
                  <TH className="text-right">Aksi</TH>
                </TR>
              </THead>
              <TBody>
                {list.map((r) => {
                  const key = keyOf(r);
                  const freelance = r.jenis === "freelance";
                  return (
                    <TR key={key} className={sendingKey === key ? "opacity-60" : undefined}>
                      <TD>
                        <div className="font-medium text-ink">{r.nama}</div>
                        <div className="text-[13px] text-ink-2">{divisiUnitLabel(r) || r.nip || "—"}</div>
                      </TD>
                      <TD className="text-ink-2">{r.tanggal}</TD>
                      <TD className="text-ink-2">
                        <div>{r.jenis ? JENIS[r.jenis] ?? r.jenis : "—"}</div>
                        {r.keterangan ? (
                          <div className="mt-0.5 max-w-[240px] truncate text-[13px] text-ink-2" title={r.keterangan}>
                            “{r.keterangan}”
                          </div>
                        ) : (
                          <div className="mt-0.5 text-[13px] text-muted">{freelance ? "Pekerjaan belum diisi" : "Tanpa alasan"}</div>
                        )}
                      </TD>
                      <TD className="nums text-ink-2">
                        {r.jamMasuk || "—"}{r.jamPulang ? `–${r.jamPulang}` : ""}
                        {r.lateMinutes ? <span className="ml-1 text-warning">+{r.lateMinutes}m</span> : null}
                        {freelance && r.workMinutes != null ? (
                          <div className={"text-[13px] " + (r.workMinutes > SUSPICIOUS_MINUTES ? "font-medium text-danger" : "")}>
                            {formatMinutes(r.workMinutes)}
                          </div>
                        ) : null}
                      </TD>
                      <TD className="text-ink-2">{r.approverName || targetOf(r) || "—"}</TD>
                      <TD><StatusBadge status={r.status} /></TD>
                      <TD>
                        <div className="flex items-center justify-end gap-1">
                          <button onClick={() => openDetail(r)} title="Detail" aria-label={`Detail pengajuan ${r.nama}`} className="rounded-md p-1.5 text-ink-2 hover:bg-surface-2 hover:text-ink">
                            <Eye className="h-4 w-4" />
                          </button>
                          {canApprove(r) ? (
                            <button onClick={() => submit(r, "approved")} disabled={isBusy} title="Approve" aria-label={`Approve pengajuan ${r.nama}`} className="rounded-md p-1.5 text-ink-2 hover:bg-success-weak hover:text-success disabled:opacity-50">
                              <Check className="h-4 w-4" />
                            </button>
                          ) : null}
                          {canReject(r) ? (
                            <button onClick={() => submit(r, "rejected")} disabled={isBusy} title="Reject" aria-label={`Reject pengajuan ${r.nama}`} className="rounded-md p-1.5 text-ink-2 hover:bg-danger-weak hover:text-danger disabled:opacity-50">
                              <X className="h-4 w-4" />
                            </button>
                          ) : null}
                        </div>
                      </TD>
                    </TR>
                  );
                })}
              </TBody>
            </Table>
          </TableWrap>
        )}
      </Card>

      <Dialog
        open={!!detail}
        onClose={() => setDetailKey(null)}
        title={detail ? `Approval · ${detail.nama}` : ""}
        description={detail ? `${detail.tanggal}${detail.jenis ? ` · ${JENIS[detail.jenis] ?? detail.jenis}` : ""}` : ""}
        size="md"
        footer={
          detail && (canApprove(detail) || canReject(detail)) ? (
            <>
              {error ? <span role="alert" className="mr-auto text-[13px] text-danger">{error}</span> : null}
              {canReject(detail) ? (
                <Button variant="danger" onClick={() => submit(detail, "rejected", note)} disabled={isBusy} loading={sendingKey === keyOf(detail)}>
                  <X className="h-4 w-4" /> Reject
                </Button>
              ) : null}
              {canApprove(detail) ? (
                <Button onClick={() => submit(detail, "approved", note)} disabled={isBusy} loading={sendingKey === keyOf(detail)}>
                  <Check className="h-4 w-4" /> Approve
                </Button>
              ) : null}
            </>
          ) : null
        }
      >
        {detail ? (
          <div className="space-y-3 text-sm">
            <Row label="Jam masuk / pulang" value={`${detail.jamMasuk || "—"} / ${detail.jamPulang || "—"}`} />
            {detail.jenis === "freelance" ? (
              <>
                <Row label="Durasi" value={detail.workMinutes != null ? formatMinutes(detail.workMinutes) : "—"} />
                {(detail.workMinutes ?? 0) > SUSPICIOUS_MINUTES ? (
                  <p className="rounded-md border border-danger/30 bg-danger-weak px-3 py-2 text-[13px] text-danger">
                    Durasinya tidak wajar, kemungkinan lupa absen pulang. Minta admin mengoreksi jamnya di Payroll Freelance sebelum disetujui.
                  </p>
                ) : null}
                <Row label="Pekerjaan" value={detail.keterangan || "Belum diisi"} />
                {detail.correctedByAdmin ? <Row label="Catatan" value={<Badge tone="info">Jam diisi/dikoreksi admin</Badge>} /> : null}
              </>
            ) : (
              <>
                {detail.lateMinutes ? <Row label="Keterlambatan" value={`${detail.lateMinutes} menit`} /> : null}
                <Row label="Alasan karyawan" value={detail.keterangan || "—"} />
              </>
            )}
            <Row label="Atasan tujuan" value={targetOf(detail) || "Belum ada"} />
            {detail.approverName ? (
              <Row label="Diputuskan oleh" value={`${detail.approverName}${detail.approvedAt ? ` · ${detail.approvedAt}` : ""}`} />
            ) : null}
            {detail.catatanAtasan ? <Row label="Catatan atasan" value={detail.catatanAtasan} /> : null}
            <div className="flex flex-wrap gap-4">
              {[
                { label: "Lihat foto masuk", path: detail.fotoMasuk },
                { label: "Lihat foto pulang", path: detail.fotoPulang },
              ].map((f) =>
                f.path ? (
                  <a
                    key={f.label}
                    href={uploadUrl(f.path)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
                  >
                    <ExternalLink className="h-4 w-4" /> {f.label}
                  </a>
                ) : null,
              )}
            </div>
            {canApprove(detail) || canReject(detail) ? (
              <Field label="Catatan atasan (opsional)" htmlFor="catatan-atasan">
                <Textarea id="catatan-atasan" value={note} onChange={(e) => setNote(e.target.value)} />
              </Field>
            ) : viewer === "readonly" && detail.status === "pending" ? (
              <p className="text-[13px] text-ink-2">
                Yang bisa menyetujui: SPV/PIC, Manager, atau Kepala Produksi yang membawahi karyawan ini, dan CEO. Akun HR hanya bisa melihat.
              </p>
            ) : null}
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-line pb-2 last:border-0">
      <span className="flex-none text-ink-2">{label}</span>
      <span className="whitespace-pre-wrap break-words text-right font-medium text-ink">{value}</span>
    </div>
  );
}
