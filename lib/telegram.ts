// Integrasi Telegram Bot API (GRATIS). Dipakai HR Agent untuk push notifikasi proaktif
// (mis. laporan keterlambatan harian) ke chat/grup HR.
//
// Setup (sekali):
//   1. Chat @BotFather di Telegram -> /newbot -> dapat TELEGRAM_BOT_TOKEN.
//   2. Tambahkan bot ke grup HR (atau chat pribadi), kirim 1 pesan ke bot/grup.
//   3. Buka https://api.telegram.org/bot<TOKEN>/getUpdates -> ambil chat.id -> TELEGRAM_CHAT_ID.
//   4. Set env TELEGRAM_BOT_TOKEN & TELEGRAM_CHAT_ID di server (Hostinger).

export function isTelegramConfigured(): boolean {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID);
}

export async function sendTelegramMessage(
  text: string,
): Promise<{ ok: boolean; error?: string }> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) {
    return { ok: false, error: "TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID belum di-set." };
  }

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // Plain text (tanpa parse_mode) supaya nama/karakter khusus tidak perlu di-escape.
      body: JSON.stringify({
        chat_id: chatId,
        text: text.slice(0, 4000),
        disable_web_page_preview: true,
      }),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      return { ok: false, error: `Telegram ${res.status}: ${body.slice(0, 200)}` };
    }
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "gagal kirim Telegram" };
  }
}
