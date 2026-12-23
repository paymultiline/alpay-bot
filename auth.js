// Sesi login WhatsApp disimpan di SQLite
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { BufferJSON, initAuthCreds, proto } from "@whiskeysockets/baileys";

const file = process.env.DB_PATH || "./data/session.db";
mkdirSync(dirname(file), { recursive: true });
const db = new DatabaseSync(file);
db.exec("CREATE TABLE IF NOT EXISTS auth (id TEXT PRIMARY KEY, data TEXT NOT NULL)");
const ambil = db.prepare("SELECT data FROM auth WHERE id = ?");
const simpan = db.prepare("INSERT OR REPLACE INTO auth (id, data) VALUES (?, ?)");
const hapus = db.prepare("DELETE FROM auth WHERE id = ?");

const baca = (id) => {
  const row = ambil.get(id);
  return row ? JSON.parse(row.data, BufferJSON.reviver) : null;
};
const tulis = (id, nilai) =>
  nilai ? simpan.run(id, JSON.stringify(nilai, BufferJSON.replacer)) : hapus.run(id);

export const hapusSesi = () => db.exec("DELETE FROM auth");

export function sqliteAuth() {
  const creds = baca("creds") || initAuthCreds();
  return {
    saveCreds: () => tulis("creds", creds),
    state: {
      creds,
      keys: {
        get: async (type, ids) => Object.fromEntries(ids.map((id) => {
          let v = baca(`${type}-${id}`);
          if (type === "app-state-sync-key" && v) v = proto.Message.AppStateSyncKeyData.fromObject(v);
          return [id, v];
        })),
        set: async (data) => {
          db.exec("BEGIN");
          try {
            for (const type in data)
              for (const id in data[type]) tulis(`${type}-${id}`, data[type][id]);
            db.exec("COMMIT");
          } catch (e) {
            db.exec("ROLLBACK");
            throw e;
          }
        }
      }
    }
  };
}
