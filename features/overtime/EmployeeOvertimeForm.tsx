"use client";

import { FormEvent, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Timer, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/StatCard";
import { StatusBadge } from "@/components/ui/Badge";
import { Input, Textarea, Select, Field } from "@/components/ui/Input";
import { TableWrap, Table, THead, TH, TBody, TR, TD } from "@/components/ui/Table";
import { EmptyState } from "@/components/ui/Feedback";

type OvertimeRow = {
  id: number;
  tanggal: string;
  jam_mulai: string;
  jam_selesai: string;
  total_jam: string;
  bukti_lembur: string | null;
  status_approval: "pending" | "approved" | "rejected";
  catatan_atasan: string | null;
  catatan_karyawan: string | null;
  assigned_approver_name: string | null;
  jenis_pekerjaan: string | null;
  nama_order: string | null;
  jumlah_qty: number | null;
  target_sebelum_lembur: number | null;
  target_setelah_lembur: number | null;
  approval_flow: "single" | "double";
  first_approval_status: "pending" | "approved" | "rejected" | null;
  first_approver_name: string | null;
};

type ApproverOption = { userId: number; name: string; role: string };

const ADMIN_OPTION_VALUE = "admin";

function uploadUrl(p: string) {
  return `/uploads/${String(p).replace(/^\/?uploads\//, "")}`;
}

const emptyForm = {
  tanggal: "",
  jamMulai: "",
  jamSelesai: "",
  assignedApproverUserId: "",
  catatanKaryawan: "",
  jenisPekerjaan: "",
  deadline: "",
  namaOrder: "",
  jumlahQty: "",
  targetSebelumLembur: "",
  targetSetelahLembur: "",
};

export function EmployeeOvertimeForm({
  employeeId,
  rows,
  approvers,
  routesToAdmin,
  jabatan,
  divisi,
}: {
  employeeId: number;
  rows: OvertimeRow[];
  approvers: ApproverOption[];
  routesToAdmin: boolean;
  jabatan: string;
  divisi: string;
}) {
  const router = useRouter();
  const jabatanLower = jabatan.trim().toLowerCase();
  const isSupervisor = jabatanLower === "supervisor" || jabatanLower === "spv";
  const isManagerSubmitter = jabatanLower === "manager";
  const isProduksi = divisi.trim().toLowerCase() === "produksi";
  const approverLabel = isManagerSubmitter
    ? "Admin"
    : isSupervisor
      ? "Manager / Admin"
      : "Supervisor / SPV / Admin";
  const nonAdminApprovers = approvers.filter((a) => a.role.toLowerCase() !== "admin");
  const hasAdminOption = approvers.some((a) => a.role.toLowerCase() === "admin");

  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [selectedFileName, setSelectedFileName] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [buktiFile, setBuktiFile] = useState<File | null>(null);

  const estimatedHours = useMemo(() => {
    if (!form.tanggal || !form.jamMulai || !form.jamSelesai) return "0.00";
    const start = new Date(`${form.tanggal}T${form.jamMulai}:00`);
    const end = new Date(`${form.tanggal}T${form.jamSelesai}:00`);
    const diffHours = (end.getTime() - start.getTime()) / (1000 * 60 * 60);
    if (!Number.isFinite(diffHours) || diffHours <= 0) return "0.00";
    return diffHours.toFixed(2);
  }, [form]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    if (!routesToAdmin && !form.assignedApproverUserId) {
      setError(`Pilih ${approverLabel} yang akan menerima pengajuan.`);
      return;
    }
    if (!form.jenisPekerjaan.trim()) {
      setError("Jenis pekerjaan wajib diisi.");
      return;
    }
    if (!form.deadline) {
      setError("Deadline wajib diisi.");
      return;
    }
    if (isProduksi) {
      if (!form.namaOrder.trim()) {
        setError("Nama order wajib diisi untuk divisi Produksi.");
        return;
      }
      if (!form.jumlahQty) {
        setError("Jumlah QTY wajib diisi untuk divisi Produksi.");
        return;
      }
      if (!form.targetSebelumLembur) {
        setError("Target sebelum lembur wajib diisi untuk divisi Produksi.");
        return;
      }
      if (!form.targetSetelahLembur) {
        setError("Target setelah lembur wajib diisi untuk divisi Produksi.");
        return;
      }
    }

    startTransition(async () => {
      const formData = new FormData();
      formData.append("karyawanId", String(employeeId));
      formData.append("tanggal", form.tanggal);
      formData.append("jamMulai", form.jamMulai);
      formData.append("jamSelesai", form.jamSelesai);
      if (!routesToAdmin) {
        formData.append("assignedApproverUserId", form.assignedApproverUserId);
      }
      if (buktiFile) formData.append("buktiLembur", buktiFile);
      if (form.catatanKaryawan.trim()) {
        formData.append("catatanKaryawan", form.catatanKaryawan.trim());
      }
      formData.append("jenisPekerjaan", form.jenisPekerjaan.trim());
      formData.append("deadline", form.deadline);
      if (isProduksi) {
        formData.append("namaOrder", form.namaOrder.trim());
        formData.append("jumlahQty", form.jumlahQty);
        formData.append("targetSebelumLembur", form.targetSebelumLembur);
        formData.append("targetSetelahLembur", form.targetSetelahLembur);
      }

      try {
        const res = await fetch("/api/employee/overtime", { method: "POST", body: formData });
        const result = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(result.error ?? "Pengajuan lembur gagal disimpan.");
          return;
        }
        setSuccess(
          routesToAdmin
            ? "Pengajuan lembur berhasil dikirim dan menunggu approval admin."
            : "Pengajuan lembur berhasil dikirim ke atasan yang dipilih.",
        );
        setForm(emptyForm);
        setBuktiFile(null);
        setSelectedFileName("");
        if (fileInputRef.current) fileInputRef.current.value = "";
        router.refresh();
      } catch {
        setError("Pengajuan lembur gagal disimpan.");
      }
    });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pengajuan Lembur"
        description={
          routesToAdmin
            ? "Isi tanggal dan jam lembur. Pengajuan langsung diproses oleh admin."
            : `Isi form lembur, lalu pilih ${approverLabel} yang akan menerima pengajuan.`
        }
      />

      <Card className="p-6">
        <h3 className="text-base font-semibold text-ink">Form Pengajuan Lembur</h3>
        <form onSubmit={handleSubmit} className="mt-5 grid gap-4 md:grid-cols-2">
          <Field label="Tanggal lembur" required>
            <Input
              type="date"
              value={form.tanggal}
              onChange={(e) => setForm((s) => ({ ...s, tanggal: e.target.value }))}
              required
            />
          </Field>

          <div className="grid grid-cols-2 gap-4">
            <Field label="Jam mulai" required>
              <Input
                type="time"
                value={form.jamMulai}
                onChange={(e) => setForm((s) => ({ ...s, jamMulai: e.target.value }))}
                required
              />
            </Field>
            <Field label="Jam selesai" required>
              <Input
                type="time"
                value={form.jamSelesai}
                onChange={(e) => setForm((s) => ({ ...s, jamSelesai: e.target.value }))}
                required
              />
            </Field>
          </div>

          <Field label={`Diajukan ke (${approverLabel})`} className="md:col-span-2" required={!routesToAdmin}>
            {routesToAdmin ? (
              <div className="flex h-10 w-full items-center rounded-md border border-line bg-surface-2 px-3 text-sm font-medium uppercase tracking-wide text-ink-2">
                Admin
              </div>
            ) : (
              <Select
                value={form.assignedApproverUserId}
                onChange={(e) => setForm((s) => ({ ...s, assignedApproverUserId: e.target.value }))}
                required
              >
                <option value="">Pilih atasan</option>
                {nonAdminApprovers.map((o) => (
                  <option key={o.userId} value={o.userId}>
                    {o.name.toUpperCase()} — {o.role.toUpperCase()}
                  </option>
                ))}
                {hasAdminOption ? <option value={ADMIN_OPTION_VALUE}>ADMIN</option> : null}
              </Select>
            )}
          </Field>

          <Field label="Jenis pekerjaan" required>
            <Input
              type="text"
              value={form.jenisPekerjaan}
              onChange={(e) => setForm((s) => ({ ...s, jenisPekerjaan: e.target.value }))}
              placeholder="Contoh: Packing order, finishing produk"
              required
            />
          </Field>

          <Field label="Deadline" required>
            <Input
              type="date"
              value={form.deadline}
              onChange={(e) => setForm((s) => ({ ...s, deadline: e.target.value }))}
              required
            />
          </Field>

          {isProduksi ? (
            <div className="space-y-4 rounded-lg border border-line bg-surface-2 p-4 md:col-span-2">
              <p className="text-[13px] font-medium text-ink-2">
                Field tambahan khusus karyawan divisi Produksi.
              </p>
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Nama order" required>
                  <Input
                    type="text"
                    value={form.namaOrder}
                    onChange={(e) => setForm((s) => ({ ...s, namaOrder: e.target.value }))}
                    placeholder="Contoh: Order #1234 — PT XYZ"
                  />
                </Field>
                <Field label="Jumlah QTY" required>
                  <Input
                    type="number"
                    min={0}
                    value={form.jumlahQty}
                    onChange={(e) => setForm((s) => ({ ...s, jumlahQty: e.target.value }))}
                    placeholder="Contoh: 500"
                  />
                </Field>
                <Field label="Target sebelum lembur" required>
                  <Input
                    type="number"
                    min={0}
                    value={form.targetSebelumLembur}
                    onChange={(e) => setForm((s) => ({ ...s, targetSebelumLembur: e.target.value }))}
                    placeholder="Contoh: 200"
                  />
                </Field>
                <Field label="Target setelah lembur" required>
                  <Input
                    type="number"
                    min={0}
                    value={form.targetSetelahLembur}
                    onChange={(e) => setForm((s) => ({ ...s, targetSetelahLembur: e.target.value }))}
                    placeholder="Contoh: 400"
                  />
                </Field>
              </div>
            </div>
          ) : null}

          <Field label="Catatan / alasan lembur" className="md:col-span-2">
            <Textarea
              value={form.catatanKaryawan}
              onChange={(e) => setForm((s) => ({ ...s, catatanKaryawan: e.target.value }))}
              rows={3}
              placeholder="Tuliskan alasan atau keterangan lembur..."
            />
          </Field>

          <Field label="Bukti lembur" className="md:col-span-2" hint="Upload screenshot / bukti lembur (JPG, PNG, WEBP, PDF).">
            <input
              ref={fileInputRef}
              type="file"
              accept=".jpg,.jpeg,.png,.webp,.pdf"
              onChange={(e) => {
                const next = e.target.files?.[0] ?? null;
                setBuktiFile(next);
                setSelectedFileName(next?.name ?? "");
              }}
              className="block w-full text-sm text-ink file:mr-3 file:rounded-md file:border file:border-line file:bg-surface-2 file:px-3 file:py-1.5 file:text-sm file:text-ink"
            />
            {selectedFileName ? (
              <p className="mt-1 text-[13px] text-ink-2">{selectedFileName}</p>
            ) : null}
          </Field>

          <div className="flex items-center justify-between gap-3 md:col-span-2">
            <span className="text-sm text-ink-2">
              Estimasi total lembur: <span className="font-semibold text-ink">{estimatedHours} jam</span>
            </span>
            <Button type="submit" loading={isPending}>
              Kirim Pengajuan
            </Button>
          </div>

          {error || success ? (
            <div
              className={
                error
                  ? "md:col-span-2 rounded-md border border-danger/30 bg-danger-weak px-3 py-2 text-[13px] text-danger"
                  : "md:col-span-2 rounded-md border border-success/30 bg-success-weak px-3 py-2 text-[13px] text-success"
              }
            >
              {error ?? success}
            </div>
          ) : null}
        </form>
      </Card>

      <Card>
        <div className="border-b border-line px-5 py-4">
          <h3 className="text-base font-semibold text-ink">Riwayat Pengajuan</h3>
        </div>
        {rows.length === 0 ? (
          <div className="p-5">
            <EmptyState icon={<Timer className="h-5 w-5" />} title="Belum ada pengajuan lembur" />
          </div>
        ) : (
          <TableWrap>
            <Table>
              <THead>
                <TR>
                  <TH>Tanggal</TH>
                  <TH>Jam</TH>
                  <TH>Total</TH>
                  <TH>Diajukan ke</TH>
                  <TH>Jenis</TH>
                  <TH>Bukti</TH>
                  <TH>Status</TH>
                  <TH>Catatan atasan</TH>
                </TR>
              </THead>
              <TBody>
                {rows.map((row) => (
                  <TR key={row.id}>
                    <TD className="text-ink-2">{row.tanggal}</TD>
                    <TD className="text-ink-2">
                      {row.jam_mulai} - {row.jam_selesai}
                    </TD>
                    <TD className="text-ink-2">{row.total_jam} jam</TD>
                    <TD className="text-ink-2">{row.assigned_approver_name || "Admin"}</TD>
                    <TD className="max-w-[160px] text-ink-2">{row.jenis_pekerjaan || "—"}</TD>
                    <TD>
                      {row.bukti_lembur ? (
                        <a
                          href={uploadUrl(row.bukti_lembur)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-sm text-primary hover:underline"
                        >
                          <ExternalLink className="h-3.5 w-3.5" /> Lihat
                        </a>
                      ) : (
                        "—"
                      )}
                    </TD>
                    <TD>
                      <div className="space-y-1.5">
                        <StatusBadge status={row.status_approval} />
                        {row.approval_flow === "double" &&
                        row.status_approval === "pending" &&
                        row.first_approval_status === "approved" ? (
                          <span className="inline-flex w-fit rounded-full bg-success-weak px-2 py-0.5 text-[11px] font-medium text-success">
                            Disetujui atasan, menunggu admin
                          </span>
                        ) : null}
                        {row.approval_flow === "double" &&
                        row.status_approval === "pending" &&
                        (row.first_approval_status === "pending" || !row.first_approval_status) ? (
                          <span className="inline-flex w-fit rounded-full bg-warning-weak px-2 py-0.5 text-[11px] font-medium text-warning">
                            Menunggu approval atasan
                          </span>
                        ) : null}
                      </div>
                    </TD>
                    <TD className="max-w-[160px] text-ink-2">{row.catatan_atasan || "—"}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </TableWrap>
        )}
      </Card>
    </div>
  );
}
