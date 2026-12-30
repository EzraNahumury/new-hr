"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import type { ApprovalDecision } from "@/lib/approval-decision";

// Kirim keputusan approve/reject lalu muat ulang daftar. `busyKey` menandai baris yang sedang
// diproses sampai data baru benar-benar tampil, supaya tidak diklik dua kali.
export function useDecision() {
  const router = useRouter();
  const [isRefreshing, startTransition] = useTransition();
  const [sendingKey, setSendingKey] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function decide(params: {
    key: string;
    url: string;
    decision: ApprovalDecision;
    note?: string;
  }): Promise<boolean> {
    setSendingKey(params.key);
    setError("");
    try {
      const res = await fetch(params.url, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          statusApproval: params.decision,
          catatanAtasan: params.note?.trim() || null,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Keputusan gagal disimpan. Coba lagi.");
        // Ditolak karena sudah diproses orang lain -> tampilkan status terbarunya.
        if (res.status === 409) startTransition(() => router.refresh());
        return false;
      }
      startTransition(() => router.refresh());
      return true;
    } catch {
      setError("Keputusan gagal dikirim. Periksa koneksi lalu coba lagi.");
      return false;
    } finally {
      setSendingKey(null);
    }
  }

  return { decide, error, clearError: () => setError(""), sendingKey, isBusy: sendingKey !== null || isRefreshing };
}
