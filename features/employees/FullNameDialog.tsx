"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { capWords } from "@/features/employees/cap-words";
import { errorText } from "@/lib/client-error";

type Person = { id: number; name: string; email: string; division: string | null };

// Mengisi nama lengkap banyak karyawan sekaligus, untuk yang masih memakai nama akun (nama_divisi).
export function FullNameDialog({ people, onClose }: { people: Person[]; onClose: () => void }) {
  const router = useRouter();
  const [names, setNames] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const filled = people.filter((p) => names[p.id]?.trim());

  async function save() {
    setBusy(true);
    setErr("");
    try {
      const res = await fetch("/api/admin/employees/names", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ names: filled.map((p) => ({ id: p.id, name: names[p.id] })) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Gagal menyimpan.");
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
      size="lg"
      title="Isi nama lengkap"
      description="Karyawan ini masih memakai nama akun dari Sign Up. Isi yang sudah diketahui, sisanya boleh dikosongkan."
      footer={
        <>
          {err ? <span role="alert" className="mr-auto text-[13px] text-danger">{err}</span> : null}
          <Button type="button" variant="secondary" onClick={onClose}>Batal</Button>
          <Button type="button" loading={busy} disabled={filled.length === 0} onClick={save}>
            Simpan {filled.length || ""} nama
          </Button>
        </>
      }
    >
      <ul className="divide-y divide-line">
        {people.map((p) => (
          <li key={p.id} className="grid items-center gap-2 py-2.5 sm:grid-cols-2">
            <label htmlFor={`nama-${p.id}`} className="min-w-0 text-sm">
              <span className="block truncate font-medium text-ink">{p.name}</span>
              <span className="block truncate text-[13px] text-ink-2">{p.division || "Divisi belum diisi"}</span>
            </label>
            <Input
              id={`nama-${p.id}`}
              value={names[p.id] ?? ""}
              maxLength={150}
              autoComplete="off"
              placeholder="Nama lengkap"
              onChange={(e) => setNames((s) => ({ ...s, [p.id]: capWords(e.target.value) }))}
            />
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
