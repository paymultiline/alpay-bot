// Mengubah video menjadi stiker WebP bergerak dengan ffmpeg
import { execFile } from "node:child_process";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const jalankan = promisify(execFile);
const BATAS = 1024 * 1024;

export async function buatStiker(video) {
  const folder = await mkdtemp(join(tmpdir(), "stiker-"));
  const masuk = join(folder, "video");
  const keluar = join(folder, "stiker.webp");
  try {
    await writeFile(masuk, video);
    // Turunkan fps dan kualitas sampai ukurannya cukup kecil
    for (const [fps, kualitas] of [[12, 50], [10, 30], [8, 15], [5, 5]]) {
      await jalankan("ffmpeg", ["-y", "-i", masuk, "-t", "20", "-an",
        "-vf", `fps=${fps},scale=512:512:force_original_aspect_ratio=decrease,` +
          "format=rgba,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=black@0",
        "-c:v", "libwebp", "-quality", String(kualitas), "-loop", "0", keluar],
        { timeout: 120000 });
      const hasil = await readFile(keluar);
      if (hasil.length <= BATAS) return hasil;
    }
    throw new Error("Video terlalu ramai, coba yang lebih pendek");
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
