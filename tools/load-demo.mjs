import { createHmac } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

const envFile = new URL('../web/.env.local', import.meta.url);
const accountsFile = new URL('../supabase/seed/demo-accounts.json', import.meta.url);
const demoFile = new URL('../supabase/seed/demo.json', import.meta.url);
const pharmacy = { id: 'd0000000-0000-4000-8000-000000000001', name: 'Reflow Demo Pharmacy', fake: true };
const authUsers = '/auth/v1/admin/users';
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

async function localEnv() {
  try {
    return parseEnv(await readFile(envFile, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw new Error('Could not read web/.env.local');
  }
}

// Creates the shared sign-ins, then replaces everything they own with the saved demo.
/** @param {{ dryRun?: boolean, env?: NodeJS.ProcessEnv, log?: (line: string) => void, demo?: object }} [options] */
export async function loadDemo({ dryRun = false, env = process.env, log = console.log, demo } = {}) {
  const config = { ...await localEnv(), ...env };
  for (const variable of ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'REFLOW_DEMO_PASSWORD']) {
    if (!config[variable]) throw new Error(`Missing ${variable}`);
  }
  const { SUPABASE_URL: endpoint, SUPABASE_SERVICE_ROLE_KEY: key, REFLOW_DEMO_PASSWORD: password } = config;
  const accounts = JSON.parse(await readFile(accountsFile, 'utf8'));
  demo ??= JSON.parse(await readFile(demoFile, 'utf8'));
  const ids = new Set();
  const emails = new Set();
  for (const { id, email, role, display_name, pharmacy_id, licence_number } of accounts) {
    if (!uuid.test(id) || !email?.includes('@') || !display_name?.trim() || ids.has(id) || emails.has(email.toLowerCase())
      || !['patient', 'pharmacist', 'caregiver'].includes(role)
      || (role === 'pharmacist' && (!uuid.test(pharmacy_id) || !licence_number?.trim()))) {
      throw new Error('Invalid or duplicate account in supabase/seed/demo-accounts.json');
    }
    ids.add(id);
    emails.add(email.toLowerCase());
  }

  async function request(path, label, { method = 'GET', body, allowMissing = false } = {}) {
    let response;
    try {
      const headers = new Headers({ apikey: key });
      if (!key.startsWith('sb_secret_')) headers.set('Authorization', `Bearer ${key}`);
      if (body) headers.set('Content-Type', 'application/json');
      response = await fetch(new URL(path, endpoint), {
        method, headers, body: body && JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw new Error(`${label} failed to reach Supabase`);
    }
    if (allowMissing && response.status === 404) return null;
    if (!response.ok) throw new Error(`${label} failed (HTTP ${response.status})`);
    if (method === 'GET' || path === authUsers) return response.json();
  }

  for (const { id, email } of accounts) {
    const changes = [];
    const userPath = `${authUsers}/${id}`;
    const user = await request(userPath, `Read Auth user for ${email}`, { allowMissing: true });
    if (user && (user.id !== id || user.email?.toLowerCase() !== email.toLowerCase())) {
      throw new Error(`Auth user ID and email do not match the seed entry for ${email}`);
    }

    // GoTrue does not expose the password hash. Record a keyed revision with each password write.
    const revision = createHmac('sha256', key).update('reflow-demo-password\0').update(id).update(password).digest('hex');
    const app_metadata = { fake: true, reflow_demo_password_revision: revision };
    if (!user) {
      changes.push('create Auth user');
      if (!dryRun) {
        const created = await request(authUsers, `Create Auth user for ${email}`, {
          method: 'POST', body: { id, email, password, email_confirm: true, app_metadata, user_metadata: { fake: true } },
        });
        if (created.id !== id) throw new Error(`Supabase returned a different Auth user ID for ${email}`);
      }
    } else {
      const passwordChanged = user.app_metadata?.reflow_demo_password_revision !== revision;
      if (passwordChanged || user.app_metadata?.fake !== true || user.user_metadata?.fake !== true || !user.email_confirmed_at) {
        changes.push(passwordChanged ? 'set Auth password and metadata' : 'update Auth metadata');
        if (!dryRun) await request(userPath, `Update Auth user for ${email}`, {
          method: 'PUT', body: {
            ...(passwordChanged ? { password } : {}), email_confirm: true,
            app_metadata: { ...user.app_metadata, ...app_metadata }, user_metadata: { ...user.user_metadata, fake: true },
          },
        });
      }
    }

    log(`${dryRun ? '[dry run] ' : ''}${email}: ${changes.join(', ') || 'up to date'}`);
  }

  const rows = Object.values(demo.tables).reduce((sum, entries) => sum + entries.length, 0);
  if (!dryRun) {
    await request('/rest/v1/rpc/load_demo', 'Load the demo', {
      method: 'POST', body: { pharmacy, accounts: accounts, demo },
    });
  }
  log(`${dryRun ? '[dry run] ' : ''}Demo: replace the data of these accounts with ${rows} rows`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== '--dry-run')) {
    console.error('Usage: node tools/load-demo.mjs [--dry-run]');
    process.exitCode = 1;
  } else {
    try {
      await loadDemo({ dryRun: args.includes('--dry-run') });
    } catch (error) {
      console.error(error instanceof SyntaxError ? 'Invalid demo account data or response' : error.message);
      process.exitCode = 1;
    }
  }
}
