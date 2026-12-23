#!/usr/bin/env node
// Runs Reflow on a throwaway database for verification. SKILL.md explains when to use each command.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

const root = resolve(fileURLToPath(new URL('../../..', import.meta.url)));
const web = join(root, 'web');
const home = join(root, '.verify');
const run = join(home, 'run');
const stateFile = join(run, 'state.json');
const webLog = join(run, 'web.log');
const project = 'ReflowVerify';
const database = `supabase_db_${project}`;
const ports = { web: 3210, api: 55421, db: 55422, shadow: 55420 };
const url = `http://localhost:${ports.web}`;
// All demo accounts of the throwaway database use this password.
const password = 'reflow-verify';
const windows = process.platform === 'win32';

const readState = () => existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, 'utf8')) : null;
const writeState = (state) => writeFileSync(stateFile, JSON.stringify(state, null, 2));
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const migrations = () => readdirSync(join(root, 'supabase/migrations')).filter((name) => name.endsWith('.sql')).map((name) => name.split('_')[0]);

function docker(args, options = {}) {
  return spawnSync('docker', args, { encoding: 'utf8', ...options });
}

const containers = () => docker(['ps', '-a', '--filter', `name=_${project}$`, '--format', '{{.Names}}']).stdout.trim().split('\n').filter(Boolean);

// The Supabase CLI reads the copied folder, which is not linked to the hosted project.
function supabase(args, quiet = false) {
  const installed = spawnSync('supabase --version', { shell: true }).status === 0;
  const result = spawnSync(`${installed ? 'supabase' : 'npx --yes supabase@3.2.0'} ${args}`, {
    cwd: run, shell: true, encoding: 'utf8', stdio: quiet ? 'pipe' : ['ignore', 'inherit', 'inherit'],
    env: { ...process.env, SUPABASE_WORKDIR: run },
  });
  if (result.status !== 0) throw new Error(`supabase ${args} failed\n${result.stderr ?? ''}`);
  return result.stdout;
}

function sql(query, args = []) {
  const result = docker(['exec', '-i', database, 'psql', '-X', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', ...args], { input: query });
  if (result.status !== 0) throw new Error(result.stderr || 'The verification database is not running');
  return result.stdout.trim();
}

const portFree = (port) => new Promise((done) => {
  const socket = connect(port, 'localhost').once('error', () => done(true)).once('connect', () => { socket.destroy(); done(false); });
});

// "next dev" writes this file, so it names the one dev server of this checkout.
function devServer() {
  const lock = join(web, '.next/dev/lock');
  const server = existsSync(lock) ? JSON.parse(readFileSync(lock, 'utf8')) : null;
  return server && alive(server.pid) ? server : null;
}

// web/.env.local can hold the keys of the hosted project. Every name in it gets a local value or an empty one.
function appEnv(keys) {
  const env = { ...process.env };
  for (const name of readdirSync(web).filter((entry) => entry.startsWith('.env'))) {
    for (const key of Object.keys(parseEnv(readFileSync(join(web, name), 'utf8')))) env[key] = process.env[key] ?? '';
  }
  return { ...env, SUPABASE_URL: `http://127.0.0.1:${ports.api}`, SUPABASE_PUBLISHABLE_KEY: keys.publishable,
    SUPABASE_SERVICE_ROLE_KEY: keys.secret, REFLOW_DEMO_PASSWORD: password };
}

async function signIn(state, email) {
  const response = await fetch(`http://127.0.0.1:${ports.api}/auth/v1/token?grant_type=password`, {
    method: 'POST', headers: { apikey: state.keys.publishable, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }), signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`${email} cannot sign in to the local database (HTTP ${response.status})`);
  return (await response.json()).access_token;
}

async function doctor() {
  const state = readState();
  if (!state) throw new Error('Nothing is running from this checkout. Run: node .claude/skills/verify/verify.mjs up');
  let healthy = true;
  async function check(name, test) {
    try {
      console.log(`ok    ${name}: ${await test()}`);
    } catch (error) {
      healthy = false;
      console.log(`FAIL  ${name}: ${error.message}`);
    }
  }
  await check('web process', () => {
    if (!state.webPid || !alive(state.webPid)) throw new Error('the web server is not running, see .verify/run/web.log');
    if (!state.built && devServer()?.port !== ports.web) throw new Error('this checkout has another dev server, see web/.next/dev/lock');
    return `pid ${state.webPid} at ${url}, ${state.built ? 'the production build' : 'next dev'}`;
  });
  await check('migrations', () => {
    const applied = sql('select version from supabase_migrations.schema_migrations', ['-At']).split('\n');
    const missing = migrations().filter((version) => !applied.includes(version));
    if (missing.length) throw new Error(`not applied: ${missing.join(', ')}. Run down, then up`);
    return `${applied.length} applied`;
  });
  await check('demo data', () => {
    const [plans, waiting] = sql(`select (select count(*) from public.plan_versions where status = 'active'),
      (select count(*) from public.plan_versions where status = 'draft')`, ['-At', '-F', ' ']).split(' ');
    if (plans === '0') throw new Error('no active plan');
    return `${plans} active plan, ${waiting} waiting for review`;
  });
  // The hosted project refuses a token that a local database signed, so a page with the plan proves that the app does not read it.
  await check('app reads the local database', async () => {
    const token = await signIn(state, 'patient@reflow.test');
    const response = await fetch(url + '/daily', { headers: { cookie: 'reflow-access-token=' + token }, signal: AbortSignal.timeout(90_000) });
    if (!response.ok || !(await response.text()).includes('daily-doses-heading')) throw new Error(`/daily shows no doses (HTTP ${response.status})`);
    return '/daily shows the demo patient\'s doses';
  });
  console.log(`Code: ${git('rev-parse', '--short', 'HEAD')}${git('status', '--porcelain') ? ' with uncommitted changes' : ''}`);
  return healthy;
}

async function startWeb(state) {
  const log = openSync(webLog, 'w');
  const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', state.built ? 'start' : 'dev', '-H', 'localhost', '-p', String(ports.web)], {
    cwd: web, env: appEnv(state.keys), detached: true, windowsHide: true, stdio: ['ignore', log, log],
  });
  server.unref();
  state.webPid = server.pid;
  writeState(state);
  const ready = async () => state.built ? !await portFree(ports.web) : devServer()?.port === ports.web;
  for (let tries = 0; !await ready(); tries++) {
    if (tries > 120 || !alive(server.pid)) throw new Error('The web server did not start:\n' + readFileSync(webLog, 'utf8'));
    await new Promise((done) => setTimeout(done, 500));
  }
}

async function stopWeb(state) {
  if (!state.webPid || !alive(state.webPid) || await portFree(ports.web)) return;
  if (windows) spawnSync('taskkill', ['/PID', String(state.webPid), '/T', '/F']);
  else process.kill(-state.webPid);
}

// "stop" and "start" take the website away and bring it back while the database runs. A phone without internet sees the same.
async function webServer(action) {
  const state = readState();
  if (!state?.keys) throw new Error('Nothing is running from this checkout. Run: node .claude/skills/verify/verify.mjs up');
  if (!['build', 'start', 'stop'].includes(action)) throw new Error('Usage: verify.mjs web build | start | stop');
  await stopWeb(state);
  if (action === 'stop') return console.log('Stopped the web server');
  for (let tries = 0; !await portFree(ports.web); tries++) {
    if (tries > 20) throw new Error(`Port ${ports.web} is still in use`);
    await new Promise((done) => setTimeout(done, 250));
  }
  if (action === 'build') {
    execFileSync(process.execPath, ['node_modules/next/dist/bin/next', 'build'], { cwd: web, env: appEnv(state.keys), stdio: 'inherit' });
    state.built = true;
  }
  await startWeb(state);
  console.log(`READY ${url}, ${state.built ? 'the production build' : 'next dev'}`);
}

async function up() {
  if (readState()) throw new Error('This checkout already has a run. Run doctor to check it, or down to remove it');
  if (docker(['info']).status !== 0) throw new Error('Docker is not running. Start it with: docker desktop start');
  if (containers().length) {
    const workdir = docker(['inspect', '--format', '{{index .Config.Labels "com.supabase.cli.workdir"}}', containers()[0]]).stdout.trim();
    throw new Error(`Another checkout owns the verification database: ${workdir.replace(/[\\/]\.verify[\\/]run$/, '')}. Run down there first`);
  }
  for (const [name, port] of Object.entries(ports)) if (!await portFree(port)) throw new Error(`Port ${port} (${name}) is in use`);
  if (devServer()) throw new Error(`"next dev" already runs in web/ as pid ${devServer().pid}. Next allows one per checkout`);
  if (!existsSync(join(web, 'node_modules/next'))) throw new Error('Run "npm ci" in web/ first');

  mkdirSync(run, { recursive: true });
  writeFileSync(join(home, '.gitignore'), '*\n');
  const state = {};
  writeState(state);
  mkdirSync(join(run, 'supabase'));
  cpSync(join(root, 'supabase/migrations'), join(run, 'supabase/migrations'), { recursive: true });
  const config = readFileSync(join(root, 'supabase/config.toml'), 'utf8')
    .replace(/^project_id = .*$/m, `project_id = "${project}"`)
    .replace(/^\[db\]$/m, `[db]\nport = ${ports.db}\nshadow_port = ${ports.shadow}`);
  writeFileSync(join(run, 'supabase/config.toml'), `${config}\n[api]\nport = ${ports.api}\n`);

  supabase('start -x imgproxy,mailpit,postgres-meta,studio,edge-runtime,logflare,vector,supavisor');
  const status = parseEnv(supabase('status -o env', true));
  state.keys = { publishable: status.PUBLISHABLE_KEY, secret: status.SECRET_KEY };
  writeState(state);
  const env = appEnv(state.keys);
  execFileSync(process.execPath, ['tools/load-demo.mjs'], { cwd: root, env, stdio: 'inherit' });

  execFileSync(process.execPath, ['scripts/compile-reflow-data.mjs'], { cwd: web, env, stdio: 'inherit' });
  await startWeb(state);
  const healthy = await doctor();
  if (healthy) console.log(`READY ${url}`);
  return healthy;
}

async function down() {
  const state = readState();
  if (!state) return console.log('Nothing to remove from this checkout');
  await stopWeb(state);
  // This project holds only demo data that up created, so its volumes go too.
  if (containers().length) supabase('stop --no-backup');
  rmSync(run, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  console.log('Removed the web server, the database and .verify/run. Evidence stays in .verify/evidence');
}

function evidence(name) {
  if (!/^[a-z0-9-]+$/.test(name ?? '')) throw new Error('Usage: verify.mjs evidence <name-in-kebab-case>');
  const folder = `${root.replaceAll('\\', '/')}/.verify/evidence/${new Date().toISOString().slice(0, 19).replace(/[-:]/g, '')}-${name}`;
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'code.txt'), `${git('log', '-1', '--format=%H %s')}\n\n${git('status', '--short')}\n\n${git('diff', 'HEAD')}\n`);
  console.log(folder);
}

const [command, argument] = process.argv.slice(2);
const commands = { up, doctor, down, web: () => webServer(argument), evidence: () => evidence(argument), sql: () => console.log(sql(argument)) };
try {
  if (!commands[command] || (command === 'sql' && !argument)) throw new Error('Usage: verify.mjs up | doctor | web build|start|stop | sql "<query>" | evidence <name> | down');
  if (await commands[command]() === false) process.exitCode = 1;
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
