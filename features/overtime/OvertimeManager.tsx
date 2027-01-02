"use client";

import { useMemo, useState } from "react";
import { Check, X, Eye, Timer, ExternalLink, Search } from "lucide-react";
import type { ApprovalDecision } from "@/lib/approval-decision";
import type { OvertimeItem } from "@/lib/overtime";
import { atasanCanDecide, ceoCanApprove, ceoCanReject, isCeoTurn, overtimeStage } from "@/lib/overtime-stage";
import { divisiUnitLabel } from "@/lib/unit-chain";
import type { ApprovalViewer } from "@/features/approvals/AttendanceApprovalManager";
import { useDecision } from "@/features/approvals/useDecision";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { PageHeader, StatCard } from "@/components/ui/StatCard";
import { StatusBadge, Badge } from "@/components/ui/Badge";
import { Input, Textarea, Field } from "@/components/ui/Input";
import { TableWrap, Table, THead, TH, TBody, TR, TD } from "@/components/ui/Table";
import { EmptyState } from "@/components/ui/Feedback";
import { Dialog } from "@/components/ui/Dialog";

type Filter = "todo" | "pending" | "approved" | "rejected" | "all";

const DECISION_LABEL = { pending: "Menunggu", approved: "Disetujui", rejected: "Ditolak" } as const;

// Alur lembur: atasan menyetujui dulu, lalu CEO. Badge ini menunjukkan sedang di tahap mana.
export function OvertimeStageBadge({ row }: { row: OvertimeItem }) {
  const stage = overtimeStage(row);
  if (stage === "approved" || stage === "rejected") return <StatusBadge status={stage} />;
  if (stage === "ceo") {
    return <Badge tone="info" dot>{row.first_approval_status === "approved" ? "Disetujui atasan, menunggu CEO" : "Menunggu CEO"}</Badge>;
  }
  return <Badge tone="warning" dot>Menunggu atasan</Badge>;
}

// Sudah diputuskan CEO sebelum atasannya sempat memutuskan.
const decidedByCeoFirst = (r: OvertimeItem) =>
  r.status_approval !== "pending" && (r.first_approval_status ?? "pending") === "pending";

export function OvertimeManager({
  rows,
  viewer,
  apiBase = "/api/admin/overtime",
  title = "Manajemen Lembur",
  description,
}: {
  rows: OvertimeItem[];
  viewer: ApprovalViewer;
  apiBase?: string;
  title?: string;
  description?: string;
}) {
  const { decide, error, clearError, sendingKey, isBusy } = useDecision();
  const canDecide = viewer !== "readonly";
  const [filter, setFilter] = useState<Filter>(canDecide ? "todo" : "pending");
  const [q, setQ] = useState("");
  const [detailId, setDetailId] = useState<number | null>(null);
  const [note, setNote] = useState("");

  const detail = rows.find((r) => r.id === detailId) ?? null;

  const canApprove = (r: OvertimeItem) =>
    viewer === "ceo" ? ceoCanApprove(r) : viewer === "atasan" && atasanCanDecide(r);
  const canReject = (r: OvertimeItem) =>
    viewer === "ceo" ? ceoCanReject(r) : viewer === "atasan" && atasanCanDecide(r);
  // CEO boleh mendahului atasan, tetapi lewat detail dulu supaya tidak terjadi karena salah klik.
  const skipsAtasan = (r: OvertimeItem) => viewer === "ceo" && r.status_approval === "pending" && !isCeoTurn(r);

  const { list, counts } = useMemo(() => {
    // "Perlu keputusan": yang gilirannya memang di orang yang sedang membuka halaman ini.
    const needsMe = (r: OvertimeItem) =>
      viewer === "ceo" ? isCeoTurn(r) : viewer === "atasan" && atasanCanDecide(r);
    const s = q.trim().toLowerCase();
    return {
      counts: {
        todo: rows.filter(needsMe).length,
        pending: rows.filter((r) => r.status_approval === "pending").length,
        approved: rows.filter((r) => r.status_approval === "approved").length,
        rejected: rows.filter((r) => r.status_approval === "rejected").length,
        all: rows.length,
      },
      list: rows.filter(
        (r) =>
          (filter === "all" || (filter === "todo" ? needsMe(r) : r.status_approval === filter)) &&
          (!s ||
            [r.nama, r.divisi, r.unit, r.assigned_approver_name].some((v) => (v ?? "").toLowerCase().includes(s))),
      ),
    };
  }, [rows, filter, q, viewer]);

  function openDetail(r: OvertimeItem) {
    setDetailId(r.id);
    setNote("");
    clearError();
  }

  async function submit(r: OvertimeItem, decision: ApprovalDecision, withNote?: string) {
    const ok = await decide({ key: String(r.id), url: `${apiBase}/${r.id}`, decision, note: withNote });
    if (ok) {
      setDetailId(null);
      setNote("");
    }
  }

  const tabs: { key: Filter; label: string }[] = [
    ...(canDecide ? [{ key: "todo" as const, label: `Perlu keputusan (${counts.todo})` }] : []),
    { key: "pending", label: `Menunggu (${counts.pending})` },
    { key: "approved", label: `Disetujui (${counts.approved})` },
    { key: "rejected", label: `Ditolak (${counts.rejected})` },
    { key: "all", label: `Semua (${counts.all})` },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={title}
        description={
          description ??
          (viewer === "ceo"
            ? "Lembur yang sudah disetujui atasan menunggu keputusan akhir Anda. Yang masih menunggu atasan juga bisa langsung Anda putuskan."
            : "Lembur disetujui atasan lalu CEO. Akun HR hanya bisa melihat.")
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Menunggu" value={counts.pending} tone="warning" icon={<Timer className="h-5 w-5" />} />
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
              icon={<Timer className="h-5 w-5" />}
              title="Tidak ada data"
              description={q.trim() ? `Tidak ada lembur yang cocok dengan "${q.trim()}".` : "Belum ada pengajuan lembur pada filter ini."}
            />
          </div>
        ) : (
          <TableWrap>
            <Table>
              <THead>
                <TR>
                  <TH>Karyawan</TH>
                  <TH>Tanggal</TH>
                  <TH>Jam</TH>
                  <TH className="text-right">Total</TH>
                  <TH>Atasan</TH>
                  <TH>Status</TH>
                  <TH className="text-right">Aksi</TH>
                </TR>
              </THead>
              <TBody>
                {list.map((r) => (
                  <TR key={r.id} className={sendingKey === String(r.id) ? "opacity-60" : undefined}>
                    <TD>
                      <div className="font-medium text-ink">{r.nama}</div>
                      <div className="text-[13px] text-ink-2">{divisiUnitLabel(r) || "—"}</div>
                    </TD>
                    <TD className="text-ink-2">{r.tanggal}</TD>
                    <TD className="nums text-ink-2">{r.jam_mulai}–{r.jam_selesai}</TD>
                    <TD className="nums text-right text-ink">{r.total_jam} jam</TD>
                    <TD className="text-ink-2">{r.first_approver_name || r.assigned_approver_name || "CEO"}</TD>
                    <TD><OvertimeStageBadge row={r} /></TD>
                    <TD>
                      <div className="flex items-center justify-end gap-1">
                        <button onClick={() => openDetail(r)} title="Detail" aria-label={`Detail lembur ${r.nama}`} className="rounded-md p-1.5 text-ink-2 hover:bg-surface-2 hover:text-ink">
                          <Eye className="h-4 w-4" />
                        </button>
                        {canApprove(r) ? (
                          <button onClick={() => (skipsAtasan(r) ? openDetail(r) : submit(r, "approved"))} disabled={isBusy} title="Approve" aria-label={`Approve lembur ${r.nama}`} className="rounded-md p-1.5 text-ink-2 hover:bg-success-weak hover:text-success disabled:opacity-50">
                            <Check className="h-4 w-4" />
                          </button>
                        ) : null}
                        {canReject(r) ? (
                          <button onClick={() => (skipsAtasan(r) ? openDetail(r) : submit(r, "rejected"))} disabled={isBusy} title="Reject" aria-label={`Reject lembur ${r.nama}`} className="rounded-md p-1.5 text-ink-2 hover:bg-danger-weak hover:text-danger disabled:opacity-50">
                            <X className="h-4 w-4" />
                          </button>
                        ) : null}
                      </div>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </TableWrap>
        )}
      </Card>

      <Dialog
        open={!!detail}
        onClose={() => setDetailId(null)}
        title={detail ? `Lembur · ${detail.nama}` : ""}
        description={detail ? `${detail.tanggal} · ${detail.jam_mulai}–${detail.jam_selesai} · ${detail.total_jam} jam` : ""}
        size="md"
        footer={
          detail && (canApprove(detail) || canReject(detail)) ? (
            <>
              {error ? <span role="alert" className="mr-auto text-[13px] text-danger">{error}</span> : null}
              {canReject(detail) ? (
                <Button variant="danger" onClick={() => submit(detail, "rejected", note)} disabled={isBusy} loading={sendingKey === String(detail.id)}>
                  <X className="h-4 w-4" /> Reject
                </Button>
              ) : null}
              {canApprove(detail) ? (
                <Button onClick={() => submit(detail, "approved", note)} disabled={isBusy} loading={sendingKey === String(detail.id)}>
                  <Check className="h-4 w-4" /> {skipsAtasan(detail) ? "Approve langsung" : "Approve"}
                </Button>
              ) : null}
            </>
          ) : null
        }
      >
        {detail ? (
          <div className="space-y-4 text-sm">
            {skipsAtasan(detail) ? (
              <p className="rounded-md border border-warning/30 bg-warning-weak px-3 py-2 text-[13px] text-ink">
                {detail.assigned_approver_name || "Atasannya"} belum memutuskan. Keputusan Anda langsung final tanpa menunggu atasan.
              </p>
            ) : null}
            <DetailRow label="Status" value={<OvertimeStageBadge row={detail} />} />
            <DetailRow label="Atasan tujuan" value={detail.assigned_approver_name || "CEO"} />
            {detail.approval_flow === "double" ? (
              <DetailRow
                label="1. Keputusan atasan"
                value={decidedByCeoFirst(detail) ? "Dilewati" : `${DECISION_LABEL[detail.first_approval_status ?? "pending"]}${detail.first_approver_name ? ` · ${detail.first_approver_name}` : ""}${detail.first_approved_at ? ` · ${detail.first_approved_at}` : ""}`}
              />
            ) : null}
            {detail.approval_flow === "double" && (detail.first_approval_status === "approved" || decidedByCeoFirst(detail)) ? (
              <DetailRow
                label="2. Keputusan CEO"
                value={`${DECISION_LABEL[detail.status_approval]}${detail.approver_name ? ` · ${detail.approver_name}` : ""}`}
              />
            ) : detail.approval_flow !== "double" && detail.approver_name ? (
              <DetailRow label="Diputuskan oleh" value={detail.approver_name} />
            ) : null}
            <DetailRow label="Jenis pekerjaan" value={detail.jenis_pekerjaan || "—"} />
            {detail.nama_order ? <DetailRow label="Order" value={detail.nama_order} /> : null}
            {detail.jumlah_qty != null ? <DetailRow label="Qty" value={String(detail.jumlah_qty)} /> : null}
            {detail.target_sebelum_lembur != null ? (
              <DetailRow label="Target" value={`${detail.target_sebelum_lembur} → ${detail.target_setelah_lembur ?? "—"}`} />
            ) : null}
            <DetailRow label="Catatan karyawan" value={detail.catatan_karyawan || "—"} />
            {detail.catatan_atasan ? <DetailRow label="Catatan atasan" value={detail.catatan_atasan} /> : null}
            {detail.bukti_lembur ? (
              <a
                href={`/uploads/${String(detail.bukti_lembur).replace(/^\/?uploads\//, "")}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
              >
                <ExternalLink className="h-4 w-4" /> Lihat bukti lembur
              </a>
            ) : null}
            {canApprove(detail) || canReject(detail) ? (
              <Field label="Catatan (opsional)" htmlFor="catatan-lembur">
                <Textarea id="catatan-lembur" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Catatan untuk keputusan ini…" />
              </Field>
            ) : null}
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-line pb-2 last:border-0">
      <span className="flex-none text-ink-2">{label}</span>
      <span className="whitespace-pre-wrap break-words text-right font-medium text-ink">{value}</span>
    </div>
  );
}
