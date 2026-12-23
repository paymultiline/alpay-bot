import http from "node:http";
import makeWASocket, { Browsers, DisconnectReason, fetchLatestWaWebVersion, jidNormalizedUser } from "@whiskeysockets/baileys";
import pino from "pino";
import { sqliteAuth, hapusSesi } from "./auth.js";
import { handler } from "./handler.js";
import { buatStiker } from "./sticker.js";

// Opsional: kalau diisi, hanya nomor ini yang bisa meminta kode pairing
const NOMOR = (process.env.NOMOR || "").replace(/\D/g, "");

let sock, siap = false, tersambung = false, kodeTutup = null;
let sibuk = false;

async function mulai() {
  const { state, saveCreds } = sqliteAuth();
  siap = tersambung = false;
  // WhatsApp menolak versi lama (kode 405), jadi ambil versi web terbaru
  const { version } = await fetchLatestWaWebVersion();
  console.log("Versi WhatsApp Web:", version.join("."));
  sock = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: "silent" }),
    browser: Browsers.ubuntu("Chrome"),
    markOnlineOnConnect: false
  });
  sock.ev.on("creds.update", saveCreds);
  sock.ev.on("connection.update", ({ connection, lastDisconnect, qr }) => {
    if (qr) siap = true; // socket siap menerima permintaan kode pairing
    if (connection === "open") {
      tersambung = true;
      kodeTutup = null;
      console.log("WhatsApp tersambung");
    }
    if (connection === "close") {
      tersambung = siap = false;
      const kode = lastDisconnect?.error?.output?.statusCode;
      kodeTutup = kode ?? null;
      console.log("Koneksi tertutup, kode:", kode, lastDisconnect?.error?.message);
      if (kode === DisconnectReason.loggedOut) hapusSesi();
      setTimeout(mulai, kode === DisconnectReason.restartRequired ? 0 : 5000);
    }
  });
  sock.ev.on("messages.upsert", async ({ messages, type }) => {
    for (const m of messages) {
      // Pesan sendiri bisa masuk sebagai "append", jadi tetap diproses
      if (type !== "notify" && !m.key.fromMe) continue;
      await handler(sock, m).catch(console.error);
    }
  });
}

http.createServer(async (req, res) => {
  const kirim = (code, data) => {
    res.writeHead(code, { "Content-Type": "application/json" });
    res.end(JSON.stringify(data));
  };
  try {
    const u = new URL("http://localhost" + req.url);
    if (u.pathname === "/") return kirim(200, { status: true, bot: "Alpay Bot" });

    if (u.pathname === "/status")
      return kirim(200, { status: true, tersambung, sudahPairing: !!sock?.authState.creds.registered, kodeTutup });

    // Stiker hanya dikirim ke nomor bot sendiri, jadi tidak bisa dipakai mengirim ke orang lain
    if (u.pathname === "/sticker" && req.method === "POST") {
      if (!tersambung) return kirim(503, { status: false, error: "Bot belum terhubung" });
      if (sibuk) return kirim(429, { status: false, error: "Bot sedang memproses, coba lagi" });
      sibuk = true;
      try {
        const potongan = [];
        let ukuran = 0;
        for await (const c of req) {
          ukuran += c.length;
          if (ukuran > 30 * 1024 * 1024)
            return kirim(413, { status: false, error: "Video maksimal 30 MB" });
          potongan.push(c);
        }
        const stiker = await buatStiker(Buffer.concat(potongan));
        await sock.sendMessage(jidNormalizedUser(sock.user.id), { sticker: stiker, isAnimated: true });
        return kirim(200, { status: true });
      } catch (e) {
        console.error(e);
        return kirim(422, { status: false, error: e.message.startsWith("Video")
          ? e.message : "Video tidak bisa diproses" });
      } finally {
        sibuk = false;
      }
    }

    if (u.pathname === "/pair") {
      const nomor = (u.searchParams.get("number") || "").replace(/\D/g, "");
      if (!/^[1-9]\d{7,14}$/.test(nomor))
        return kirim(400, { status: false, error: "Pakai kode negara, contoh: 628123456789" });
      if (NOMOR && nomor !== NOMOR)
        return kirim(403, { status: false, error: "Nomor ini tidak diizinkan" });
      if (sock?.authState.creds.registered)
        return kirim(409, { status: false, error: "Sudah tersambung ke nomor lain" });
      if (!siap)
        return kirim(503, { status: false, error: "Belum siap, coba lagi 5 detik" +
          (kodeTutup ? ` (kode ${kodeTutup})` : "") });
      const kode = await sock.requestPairingCode(nomor);
      return kirim(200, { status: true, kode });
    }
    kirim(404, { status: false, error: "Endpoint tidak ditemukan" });
  } catch (e) {
    console.error(e);
    kirim(500, { status: false, error: "Kesalahan server" });
  }
}).listen(process.env.PORT || 8080, "0.0.0.0", () => console.log("API bot jalan"));

mulai();
