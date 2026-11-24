import { createHash, randomBytes } from 'node:crypto';

const [pharmacyId, name] = process.argv.slice(2);
const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
if (!pharmacyId || !name || !SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  throw new Error('Set the Supabase server credentials and pass the pharmacy ID and tag name');
}
const origin = new URL(SUPABASE_URL);
if (origin.protocol !== 'https:' && !(origin.protocol === 'http:' && origin.hostname === '127.0.0.1')) {
  throw new Error('Use HTTPS for a hosted Supabase project');
}
const token = randomBytes(32).toString('base64url');
const pairingCode = randomBytes(32).toString('base64url');
const hash = (value) => createHash('sha256').update(value).digest('hex');
const headers = new Headers({ apikey: SUPABASE_SERVICE_ROLE_KEY, 'Content-Type': 'application/json' });
if (!SUPABASE_SERVICE_ROLE_KEY.startsWith('sb_secret_')) headers.set('Authorization', 'Bearer ' + SUPABASE_SERVICE_ROLE_KEY);
const response = await fetch(new URL('/rest/v1/rpc/provision_tag', origin), {
  method: 'POST', headers, redirect: 'error', signal: AbortSignal.timeout(8_000),
  body: JSON.stringify({ target_pharmacy: pharmacyId, tag_name: name, device_hash: hash(token),
    claim_hash: hash(pairingCode), simulation: process.env.REFLOW_TAG_SIMULATED === '1' }),
});
if (!response.ok) throw new Error('Tag provisioning failed');
const tagId = await response.json();
if (!tagId) throw new Error('Tag provisioning failed');
process.stdout.write(JSON.stringify({ tagId, token, pairingCode }) + '\n');
