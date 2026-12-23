// Membaca pesan masuk dan menjalankan plugin
import { readdirSync } from "node:fs";

export const PREFIX = ".";
const perintah = new Map();

const folder = new URL("./plugins/", import.meta.url);
for (const nama of readdirSync(folder).filter((f) => f.endsWith(".js"))) {
  const { default: plugin } = await import(new URL(nama, folder));
  for (const c of plugin.command) perintah.set(c, plugin);
}
console.log("Perintah dimuat:", [...perintah.keys()].join(", "));

export async function handler(sock, msg) {
  const jid = msg.key.remoteJid;
  if (!msg.message || !jid || jid === "status@broadcast") return;
  // Abaikan pesan lama yang baru masuk setelah server mati
  if (Date.now() / 1000 - Number(msg.messageTimestamp) > 60) return;

  const isi = msg.message.ephemeralMessage?.message || msg.message;
  const teks = isi.conversation || isi.extendedTextMessage?.text ||
    isi.imageMessage?.caption || isi.videoMessage?.caption || "";
  if (!teks.startsWith(PREFIX)) return;

  const [nama, ...args] = teks.slice(PREFIX.length).trim().split(/\s+/);
  const plugin = perintah.get(nama?.toLowerCase());
  if (!plugin) return;

  const reply = (text) => sock.sendMessage(jid, { text }, { quoted: msg });
  try {
    await plugin.run({ sock, msg, jid, args, reply });
  } catch (e) {
    console.error(`Perintah ${nama} gagal:`, e);
    await reply("Terjadi kesalahan").catch(() => {});
  }
}
