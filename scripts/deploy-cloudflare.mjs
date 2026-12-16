import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const repository = 'https://github.com/ianchisionut-ux/bookeasy.git'
const branch = 'refs/heads/codex/cloudflare-workers'
const wrangler = 'node_modules/wrangler/bin/wrangler.js'
const openNext = 'node_modules/@opennextjs/cloudflare/dist/cli/index.js'
const inputs = [
  'app', 'components', 'lib', 'prisma', 'public', 'scripts', 'extensions',
  'cloudflare-worker.ts', 'wrangler.jsonc', 'open-next.config.ts', 'next.config.js',
  'package*.json', 'tsconfig.json', 'postcss.config.*', 'tailwind.config.*',
]

function run(command, args, { error, build = false, release } = {}) {
  const env = { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0', WRANGLER_SEND_METRICS: 'false' }
  delete env.BOOKEASY_DEPLOY_HEAD
  if (release) env.BOOKEASY_DEPLOY_HEAD = release
  const result = spawnSync(command, args, {
    cwd: root, env, encoding: 'utf8', stdio: build ? 'inherit' : ['ignore', 'pipe', 'pipe'],
    maxBuffer: 32 * 1024 * 1024, timeout: build ? undefined : 90_000,
  })
  // Never include Git credentials, Worker bindings or raw CLI output in check errors.
  if (result.error || result.status !== 0) throw new Error(error)
  return result.stdout ?? ''
}

function localSource(exec) {
  const git = (...args) => exec('git', args, { error: 'Nu am putut verifica sursa Git locală.' })
  const head = git('rev-parse', '--verify', 'HEAD').trim()
  if (!/^[a-f0-9]{40}$/.test(head)) throw new Error('HEAD invalid.')
  if (git('status', '--porcelain=v1', '--untracked-files=all', '--ignore-submodules=none').trim()) {
    throw new Error('Există modificări locale sau fișiere neurmărite. Verifică git status.')
  }
  // A sparse checkout can look clean despite omitting production assets.
  const entries = git('ls-files', '-v', '-z', '--', ...inputs).split('\0')
  if (entries.some(entry => /^[Sa-z] /.test(entry))) {
    throw new Error('Fișiere de producție omise prin sparse checkout sau ascunse de Git.')
  }
  return head
}

function activeDeployment(exec) {
  function read(...args) {
    const raw = exec(process.execPath, [wrangler, ...args, '--name', 'bookeasy', '--config', 'wrangler.jsonc', '--json'],
      { error: 'Nu am putut verifica Worker-ul bookeasy. Verifică autentificarea Wrangler.' })
    try { return JSON.parse(raw) } catch { throw new Error('Răspuns JSON invalid de la Wrangler.') }
  }
  const history = read('deployments', 'list')
  if (!Array.isArray(history) || !history.length || history.some(d => !Number.isFinite(Date.parse(d?.created_on)))) {
    throw new Error('Istoricul publicărilor Cloudflare este indisponibil.')
  }
  history.sort((a, b) => Date.parse(b.created_on) - Date.parse(a.created_on))
  const [current, previous] = history
  const version = current.versions?.[0]
  if (!current.id || !Array.isArray(current.versions) || current.versions.length !== 1 ||
      version?.percentage !== 100 || !/^[a-z0-9][a-z0-9-]+$/i.test(version?.version_id ?? '') ||
      (previous && Date.parse(current.created_on) === Date.parse(previous.created_on))) {
    throw new Error('Nu am identificat o singură versiune activă cu 100% din trafic.')
  }
  const detail = read('versions', 'view', version.version_id)
  const tag = detail?.annotations?.['workers/tag']
  if (detail?.id !== version.version_id || (tag != null && (typeof tag !== 'string' || !/^[a-f0-9]{7,40}$/i.test(tag)))) {
    throw new Error('Versiunea activă nu are o etichetă Git validă.')
  }
  return { id: current.id, version: version.version_id, tag: tag?.toLowerCase() }
}

function checkGithubTip(exec, head) {
  const remote = exec('git', ['ls-remote', '--exit-code', repository, branch],
    { error: 'Nu am putut verifica ramura codex/cloudflare-workers pe GitHub.' })
  if (remote.trim() !== head + '\t' + branch) throw new Error('HEAD diferă de codex/cloudflare-workers pe GitHub.')
}

// Workers Builds can omit workers/tag. Only trust the Cloudflare GitHub App's
// successful check for the precise Worker, version UUID and source commit.
async function findBuildCommit(exec, version, request) {
  const recent = exec('git', ['rev-list', '--first-parent', '--max-count=8', 'HEAD'],
    { error: 'Istoricul Git este indisponibil.' }).trim().split(/\r?\n/)
  for (const sha of recent) {
    if (!/^[a-f0-9]{40}$/.test(sha)) break
    const response = await request('https://api.github.com/repos/ianchisionut-ux/bookeasy/commits/' + sha + '/check-runs?check_name=Workers%20Builds%3A%20bookeasy&filter=all', {
      headers: { 'User-Agent': 'BookEasy-release' }, redirect: 'error', signal: AbortSignal.timeout(15000),
    })
    if (!response.ok) throw new Error('Verificarea Workers Builds pe GitHub a eșuat (HTTP ' + response.status + ').')
    const { check_runs: checks } = await response.json()
    if (checks?.some(c => c.app?.id === 85455 && c.app.slug === 'cloudflare-workers-and-pages' &&
      c.head_sha === sha && c.name === 'Workers Builds: bookeasy' && c.conclusion === 'success' &&
      c.output?.summary?.split(/\r?\n/).some(line => line.trim() === 'Version ID: ' + version))) return sha
  }
  throw new Error('Nu am identificat versiunea activă în ultimele opt commituri verificate de Workers Builds.')
}

async function check(exec, before, request) {
  const head = localSource(exec)
  if (before && head !== before.head) throw new Error('HEAD s-a schimbat în timpul compilării.')
  checkGithubTip(exec, head)
  const live = activeDeployment(exec)
  if (!live.tag) live.tag = await findBuildCommit(exec, live.version, request)
  if (before && (live.id !== before.id || live.version !== before.version || live.tag !== before.tag)) {
    throw new Error('Versiunea activă s-a schimbat în timpul compilării.')
  }
  // Resolve by object ID only. A branch named after the tag must not satisfy this check.
  const sha = exec('git', ['rev-parse', '--disambiguate=' + live.tag],
    { error: 'Nu am putut identifica versiunea activă în Git.' }).trim()
  if (!/^[a-f0-9]{40}$/.test(sha) || !sha.startsWith(live.tag)) throw new Error('Eticheta activă este necunoscută sau ambiguă în Git.')
  exec('git', ['merge-base', '--is-ancestor', sha, head],
    { error: 'Versiunea activă nu este un strămoș verificabil al HEAD. Verifică și istoricul clonei.' })
  return { head, ...live }
}

export async function publish(args, exec = run, env = process.env, wait = sleep, request = fetch) {
  if (args.length === 1 && args[0] === '--wrangler-guard') {
    if (env.WRANGLER_COMMAND === 'dev') return 'Previzualizare locală.'
    if (env.WORKERS_CI === '1') {
      const head = localSource(exec)
      if (env.WORKERS_CI_COMMIT_SHA !== head || 'refs/heads/' + env.WORKERS_CI_BRANCH !== branch ||
          !/^[a-f0-9-]{36}$/i.test(env.WORKERS_CI_BUILD_UUID ?? '')) {
        throw new Error('Workers Builds nu indică sursa Git de producție.')
      }
      checkGithubTip(exec, head)
      return 'Workers Builds verificat pe GitHub. Commit ' + head
    }
    if (!env.BOOKEASY_DEPLOY_HEAD || env.BOOKEASY_DEPLOY_HEAD !== localSource(exec)) {
      throw new Error('Folosește npm run deploy:cloudflare pentru publicare.')
    }
    return 'Sursa publicării este verificată.'
  }
  if (args.length && (args.length !== 1 || args[0] !== '--check')) throw new Error('Opțiune de publicare invalidă.')
  const before = await check(exec, undefined, request)
  const tag = before.head.slice(0, 12)
  if (args.length) {
    const same = before.head.startsWith(before.tag)
    return `Verificat. Cloudflare ${before.version} (100%) → ${before.tag}. GitHub și HEAD ${tag}. ${same ? 'Aceeași revizie.' : 'Producția este anterioară ramurii.'}`
  }
  exec(process.execPath, ['scripts/build-cloudflare.mjs'], { build: true, error: 'Compilarea Cloudflare a eșuat.' })
  await check(exec, before, request)
  // Pin the already-pushed commit before touching production. No force, no branch updates.
  const ref = 'refs/tags/cloudflare-' + tag
  exec('git', ['push', '--no-follow-tags', repository, before.head + ':' + ref],
    { error: 'Nu am putut salva eticheta GitHub cloudflare-' + tag + '. Publicarea a fost oprită.' })
  const refs = exec('git', ['ls-remote', '--refs', repository, branch, ref],
    { error: 'Nu am putut confirma eticheta și ramura pe GitHub.' }).trim().split(/\r?\n/)
  if (![branch, ref].every(name => refs.includes(before.head + '\t' + name))) {
    throw new Error('Eticheta de recuperare sau ramura diferă de versiunea verificată.')
  }
  exec(process.execPath, [openNext, 'deploy', '--config', 'wrangler.jsonc', '--keep-vars', '--tag', tag],
    { build: true, release: before.head, error: 'Publicarea a eșuat. Verifică versiunea activă înainte de reluare.' })
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt) await wait(2000)
    const after = activeDeployment(exec)
    if (after.id === before.id) continue
    if (after.tag !== tag) break
    return `Publicare verificată. bookeasy ${after.version}, Git ${tag}, trafic 100%.`
  }
  throw new Error('Publicarea nu a putut fi confirmată. Verifică versiunea activă înainte de reluare.')
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { console.log(await publish(process.argv.slice(2))) }
  catch (error) { console.error(error.message); process.exitCode = 1 }
}
