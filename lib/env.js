// Variabel proses tetap menang; .env.local didahulukan daripada .env.
import process from 'node:process';
for (const file of ['.env.local', '.env']) {
  try { process.loadEnvFile?.(file); } catch (error) { if (error.code !== 'ENOENT') throw error; }
}
