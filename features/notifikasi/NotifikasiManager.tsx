"use client";

import { useState } from "react";
import { Bell, CheckCheck } from "lucide-react";

import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";

export type NotifItem = {
  id: number;
  jenis: string;
  tanggalRef: string;
  judul: string;
  isi: string;
  jumlah: number;
  dibaca: boolean;
  createdAt: string;
};

export function NotifikasiManager({ initial }: { initial: NotifItem[] }) {
  const [items, setItems] = useState<NotifItem[]>(initial);
  const [busy, setBusy] = useState(false);
  const unread = items.filter((n) => !n.dibaca).length;

  async function post(body: Record<string, unknown>) {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/notifikasi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      return res.ok;
    } catch {
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function markOne(id: number) {
    const ok = await post({ action: "read", id });
    if (ok) setItems((prev) => prev.map((n) => (n.id === id ? { ...n, dibaca: true } : n)));
  }

  async function markAll() {
    const ok = await post({ action: "readAll" });
    if (ok) setItems((prev) => prev.map((n) => ({ ...n, dibaca: true })));
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-semibold tracking-tight text-ink">
            <Bell className="h-5 w-5 text-primary" />
            Notifikasi
          </h1>
          <p className="mt-1 text-sm text-ink-2">
            Laporan otomatis dari HR Agent (mis. keterlambatan harian, dibuat 09.00 WIB).
          </p>
        </div>
        {unread > 0 ? (
          <Button variant="secondary" size="sm" loading={busy} onClick={markAll}>
            <CheckCheck className="h-4 w-4" />
            Tandai semua dibaca ({unread})
          </Button>
        ) : null}
      </div>

      {items.length === 0 ? (
        <Card className="p-8 text-center text-sm text-ink-2">
          Belum ada notifikasi. Laporan keterlambatan harian akan muncul di sini tiap pagi.
        </Card>
      ) : (
        <div className="space-y-3">
          {items.map((n) => (
            <Card key={n.id} className={n.dibaca ? "opacity-80" : "border-primary/40"}>
              <div className="flex items-start justify-between gap-4 px-5 py-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    {!n.dibaca ? (
                      <span className="inline-block h-2 w-2 shrink-0 rounded-full bg-primary" aria-hidden />
                    ) : null}
                    <h2 className="truncate text-sm font-semibold text-ink">{n.judul}</h2>
                  </div>
                  <p className="mt-0.5 text-xs text-ink-2">{n.createdAt}</p>
                </div>
                {!n.dibaca ? (
                  <Button variant="ghost" size="sm" loading={busy} onClick={() => markOne(n.id)}>
                    Tandai dibaca
                  </Button>
                ) : null}
              </div>
              <div className="border-t border-line px-5 py-4">
                <pre className="whitespace-pre-wrap break-words font-sans text-sm text-ink-2">
                  {n.isi}
                </pre>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
