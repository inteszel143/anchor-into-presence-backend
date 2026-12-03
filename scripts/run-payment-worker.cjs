// Run on the backend host once per minute. Credentials stay in its environment.
const path = require('node:path');
const { loadEnvConfig } = require('@next/env');

async function main() {
  loadEnvConfig(path.resolve(__dirname, '..'));
  if (process.env.AD_MEASUREMENT_ENABLED !== 'true') {
    throw new Error('AD_MEASUREMENT_ENABLED must be true.');
  }
  if (!process.env.AD_WORKER_SECRET) throw new Error('AD_WORKER_SECRET is missing.');
  const response = await fetch('http://127.0.0.1:3022/api/advertising/worker', {
    method: 'POST', redirect: 'error',
    headers: { Authorization: `Bearer ${process.env.AD_WORKER_SECRET}` },
    signal: AbortSignal.timeout(280000),
  });
  if (!response.ok) throw new Error(`Payment worker returned HTTP ${response.status}.`);
  const result = await response.json();
  if (result.disabled) throw new Error('The running backend has payment processing disabled; restart it.');
  console.log(`Payment worker completed: verified=${Number(result.verified ?? 0)}`);
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
