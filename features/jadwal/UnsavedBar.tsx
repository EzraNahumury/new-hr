"use client";

import { useEffect } from "react";
import { Save } from "lucide-react";
import { Button } from "@/components/ui/Button";

export type JadwalMessage = { ok: boolean; text: string };

export function JadwalMessageBox({ message }: { message: JadwalMessage | null }) {
  if (!message) return null;
  return (
    <p
      role={message.ok ? "status" : "alert"}
      className={
        "rounded-md px-3 py-2 text-[13px] " +
        (message.ok ? "bg-success-weak text-success" : "bg-danger-weak text-danger")
      }
    >
      {message.text}
    </p>
  );
}

// Bar yang menempel di bawah layar selama ada perubahan yang belum disimpan. Tabel jadwal
// panjang: tombol Simpan di atas sering tidak terlihat lagi setelah scroll.
export function UnsavedBar({
  count,
  busy,
  saveLabel,
  onSave,
  onDiscard,
  message,
}: {
  count: number;
  busy: boolean;
  saveLabel: string;
  onSave: () => void;
  onDiscard: () => void;
  message: JadwalMessage | null;
}) {
  useEffect(() => {
    if (count === 0) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [count]);

  if (count === 0) return null;
  return (
    <div className="sticky bottom-3 z-20 space-y-2 rounded-xl border border-warning bg-surface p-3 shadow-lg">
      {message && !message.ok ? <JadwalMessageBox message={message} /> : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-medium text-ink">{count} perubahan belum disimpan</p>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={onDiscard} disabled={busy}>Batalkan</Button>
          <Button size="sm" onClick={onSave} loading={busy}>
            <Save className="h-4 w-4" /> {saveLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
