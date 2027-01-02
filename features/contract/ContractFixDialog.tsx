"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { saveContract } from "@/features/contract/contract-api";
import { errorText } from "@/lib/client-error";
import type { ContractFix } from "@/lib/contract-deductions";
import { formatDate } from "@/lib/format";

const NOTE: Partial<Record<ContractFix["reason"], string>> = {
  ragu: "Mungkin memang disengaja, misalnya perpanjangan atau training dipersingkat. Centang hanya kalau tanggalnya salah.",
  kosong: "Tanggal kontraknya belum ada.",
  jadwal: "Jadwal potongannya belum lengkap.",
};

const CHECKBOX = "mt-0.5 h-4 w-4 flex-none accent-[color:var(--primary)]";

// Daftar karyawan yang tanggal kontraknya tidak cocok dengan tanggal masuk. HR memeriksa dulu, baru
// disesuaikan: perubahan ini ikut mengubah angka payroll.
export function ContractFixDialog({ fixes, onClose }: { fixes: ContractFix[]; onClose: () => void }) {
  const router = useRouter();
  const [chosen, setChosen] = useState(
    () => new Set(fixes.filter((f) => f.reason !== "ragu").map((f) => f.employeeId)),
  );
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const all = chosen.size === fixes.length;

  function toggle(id: number) {
    setChosen((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  async function save() {
    setBusy(true);
    setErr("");
    try {
      await saveContract({ action: "align_dates", employeeIds: [...chosen] });
      router.refresh();
      onClose();
    } catch (e) {
      setErr(errorText(e, "Gagal menyimpan."));
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      size="xl"
      title="Sesuaikan tanggal kontrak"
      description="Tanggal kontrak dihitung ulang dari tanggal masuk, lalu 5 bulan potongannya ikut pindah. Payroll bulan yang sudah lewat ikut menyesuaikan."
      footer={
        <>
          {err ? <span role="alert" className="mr-auto text-[13px] text-danger">{err}</span> : null}
          <Button type="button" variant="secondary" onClick={onClose}>Batal</Button>
          <Button type="button" loading={busy} disabled={chosen.size === 0} onClick={save}>
            Sesuaikan {chosen.size} karyawan
          </Button>
        </>
      }
    >
      <label className="flex cursor-pointer items-center gap-3 border-b border-line pb-3 text-sm text-ink-2">
        <input
          type="checkbox"
          checked={all}
          onChange={() => setChosen(new Set(all ? [] : fixes.map((f) => f.employeeId)))}
          className={CHECKBOX}
        />
        Pilih semua
      </label>
      <ul className="divide-y divide-line">
        {fixes.map((f) => (
          <li key={f.employeeId}>
            <label className="grid cursor-pointer grid-cols-[auto_1fr] items-start gap-x-3 gap-y-1.5 py-3 text-sm lg:grid-cols-[auto_1fr_11.5rem_19rem]">
              <input type="checkbox" checked={chosen.has(f.employeeId)} onChange={() => toggle(f.employeeId)} className={CHECKBOX} />
              <span>
                <span className="block font-medium text-ink">{f.name}</span>
                <span className="block text-[13px] text-ink-2">
                  Masuk {formatDate(f.firstJoinDate)}. {NOTE[f.reason]}
                </span>
              </span>
              <Change label="Kontrak" from={formatDate(f.contractDate)} to={formatDate(f.newContractDate)} />
              <Change label="Potongan" from={f.months ?? "—"} to={f.newMonths} />
            </label>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

function Change({ label, from, to }: { label: string; from: string; to: string }) {
  return (
    <span className="nums col-start-2 lg:col-start-auto">
      <span className="block text-[13px] text-ink-2">{label} sekarang {from}</span>
      {from === to ? null : <span className="block font-medium text-ink">Jadi {to}</span>}
    </span>
  );
}
