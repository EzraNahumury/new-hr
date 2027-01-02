"use client";

import { useEffect, useRef, useState } from "react";
import { Bot, RotateCcw, Send, User } from "lucide-react";
import { AnswerText } from "@/features/hr-agent/AnswerText";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/StatCard";
import { cn } from "@/lib/cn";
import { errorText } from "@/lib/client-error";

type Msg = { role: "user" | "assistant"; content: string };

const SUGGESTIONS = [
  "Berapa jumlah karyawan aktif per unit?",
  "Siapa yang paling sering terlambat periode ini?",
  "Siapa saja yang masih punya pinjaman berjalan?",
  "Kontrak siapa yang selesai dalam 3 bulan ke depan?",
];

// Langkah mengaktifkan HR Agent, ditampilkan selama kunci OpenRouter belum terisi di server.
function SetupSteps() {
  return (
    <div className="rounded-xl border border-warning/30 bg-warning-weak px-5 py-4 text-sm text-ink">
      <p className="font-medium">HR Agent belum aktif di server ini</p>
      <p className="mt-1 text-[13px] text-ink-2">
        Kunci OpenRouter (layanan AI yang menjawab pertanyaan) belum diisi, jadi pertanyaan belum bisa dijawab. Cukup diisi sekali oleh pengelola web:
      </p>
      <ol className="mt-2.5 list-decimal space-y-1 pl-5 text-[13px]">
        <li>Masuk ke akun openrouter.ai, buka Settings, lalu Keys, dan buat API key.</li>
        <li>Buka pengaturan website ini di Hostinger, bagian Environment variables. Tambahkan <span className="font-medium">OPENROUTER_API_KEY</span> dan isi dengan API key tadi.</li>
        <li>Simpan, lalu restart atau deploy ulang aplikasinya, kemudian buka lagi halaman ini.</li>
      </ol>
    </div>
  );
}

export function HrAgentChat({ ready }: { ready: boolean }) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, busy]);

  async function ask(next: Msg[]) {
    setMessages(next);
    setErr("");
    setBusy(true);
    try {
      const res = await fetch("/api/admin/hr-agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: next }),
      });
      const data = await res.json().catch(() => null);
      // Bukan JSON = halaman error dari proxy hosting, biasanya karena terlalu lama.
      if (!data) throw new Error("Server terlalu lama menjawab. Coba lagi, atau persempit pertanyaannya.");
      if (!res.ok || !data.reply) throw new Error(data.message || "HR Agent gagal menjawab.");
      setMessages([...next, { role: "assistant", content: String(data.reply) }]);
    } catch (e) {
      setErr(errorText(e, "HR Agent gagal menjawab."));
    } finally {
      setBusy(false);
    }
  }

  function send(question: string) {
    const content = question.trim();
    if (!content || busy || !ready) return;
    setInput("");
    void ask([...messages, { role: "user", content }]);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="HR Agent"
        description="Tanya jawab seputar karyawan, absensi, lembur, dan pinjaman. Jawabannya diambil dari database dan tidak bisa mengubah data."
      />

      {ready ? null : <SetupSteps />}

      <Card className="flex h-[62vh] flex-col overflow-hidden p-0">
        <div ref={scrollRef} aria-live="polite" className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
          {messages.length === 0 ? (
            <div className="flex min-h-full flex-col items-center justify-center text-center text-ink-2">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary-weak text-primary"><Bot className="h-6 w-6" /></div>
              <p className="mt-3 text-sm">{ready ? "Mulai bertanya, atau pilih salah satu contoh." : "Contoh pertanyaan setelah HR Agent aktif:"}</p>
              <div className="mt-4 grid w-full max-w-2xl gap-2 sm:grid-cols-2">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    disabled={!ready || busy}
                    onClick={() => send(s)}
                    className="rounded-md border border-line bg-surface px-3 py-2.5 text-left text-[13px] text-ink hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m, i) => (
              <div key={i} className={cn("flex gap-3", m.role === "user" ? "flex-row-reverse" : "")}>
                <div className={cn("flex h-8 w-8 flex-none items-center justify-center rounded-full", m.role === "user" ? "bg-ink text-paper" : "bg-primary-weak text-primary")}>
                  {m.role === "user" ? <User className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
                </div>
                <div className={cn("min-w-0 max-w-[85%] rounded-xl px-4 py-2.5 text-sm", m.role === "user" ? "whitespace-pre-wrap bg-ink text-paper" : "bg-surface-2 text-ink")}>
                  {m.role === "user" ? m.content : <AnswerText text={m.content} />}
                </div>
              </div>
            ))
          )}
          {busy ? <div className="flex items-center gap-2 text-[13px] text-ink-2"><span className="h-3 w-3 animate-spin rounded-full border-2 border-current border-r-transparent" /> Sedang mencari jawabannya, biasanya kurang dari satu menit…</div> : null}
        </div>

        {err ? (
          <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line bg-danger-weak px-5 py-2.5 text-[13px] text-danger">
            <span className="min-w-0 flex-1">{err}</span>
            <Button type="button" variant="secondary" size="sm" onClick={() => ask(messages)}>
              <RotateCcw className="h-3.5 w-3.5" /> Coba lagi
            </Button>
          </div>
        ) : null}

        <form
          className="flex items-end gap-2 border-t border-line p-3"
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
          }}
        >
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send(input);
              }
            }}
            rows={1}
            disabled={!ready}
            aria-label="Pertanyaan"
            placeholder="Tulis pertanyaan"
            className="min-h-10 flex-1 resize-none rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-muted focus:border-primary disabled:opacity-60"
          />
          <Button type="submit" loading={busy} disabled={!ready || !input.trim()}><Send className="h-4 w-4" /> Kirim</Button>
        </form>
      </Card>

      <p className="text-[13px] text-ink-2">
        Pertanyaan dan data untuk menjawabnya diproses OpenRouter, layanan AI di luar server ini. NIK, rekening, alamat, dan nomor telepon tidak ikut dikirim.
      </p>
    </div>
  );
}
