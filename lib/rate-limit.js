import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';

function normalizeAddress(address) {
  if (typeof address !== 'string' || !isIP(address)) return null;
  if (isIP(address) === 4) return address;
  const normalized = new URL(`http://[${address}]/`).hostname.slice(1, -1);
  const mapped = /^::ffff:([a-f\d]{1,4}):([a-f\d]{1,4})$/i.exec(normalized);
  if (!mapped) return normalized;
  const high = parseInt(mapped[1], 16), low = parseInt(mapped[2], 16);
  return `${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`;
}

// storage.update harus atomik antarpemanggil dan antarinvokasi server.
export function createRateLimiter({ storage, key, limit = 30, windowMs = 60_000, clock = Date.now }) {
  if (!storage || typeof storage.update !== 'function') throw new TypeError('Storage atomik diperlukan');
  if (!(typeof key === 'string' || Buffer.isBuffer(key)) || Buffer.byteLength(key) < 16) throw new TypeError('Kunci pembatas harus sekurangnya 16 byte');
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 10_000 || !Number.isSafeInteger(windowMs) || windowMs < 1000 || windowMs > 86_400_000) throw new TypeError('Konfigurasi pembatas tidak valid');
  return async function check(address) {
    const ip = normalizeAddress(address);
    const now = clock();
    if (!ip || !Number.isSafeInteger(now) || now < 0) return { allowed: false, retryAfter: 1 };
    const start = Math.floor(now / windowMs) * windowMs;
    const id = `rate_${createHmac('sha256', key).update('rate-limit\0').update(ip).digest('hex')}`;
    try {
      const record = await storage.update('cache', id, previous => {
        // Waktu yang mundur tidak menghidupkan kembali jendela yang lebih lama.
        if (Number.isSafeInteger(previous?.start) && previous.start > start) return previous;
        const count = previous?.start === start && Number.isSafeInteger(previous.count) && previous.count >= 0 ? Math.min(previous.count + 1, limit + 1) : 1;
        return { start, count, savedAt: now };
      });
      const allowed = record.start === start && record.count <= limit;
      return { allowed, retryAfter: allowed ? 0 : Math.max(1, Math.ceil((record.start + windowMs - now) / 1000)) };
    } catch {
      // Kegagalan storage tidak boleh menjadikan jalur publik tanpa batas.
      return { allowed: false, retryAfter: Math.ceil(windowMs / 1000) };
    }
  };
}
