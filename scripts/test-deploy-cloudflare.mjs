import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { publish } from './deploy-cloudflare.mjs'

const config = name => JSON.parse(readFileSync(new URL('../' + name, import.meta.url), 'utf8'))
assert.equal(config('wrangler.jsonc').build.command, 'node scripts/deploy-cloudflare.mjs --wrangler-guard')
assert.equal(config('package.json').scripts['deploy:cloudflare'], 'node scripts/deploy-cloudflare.mjs')
assert.equal(config('wrangler.preview.jsonc').build?.command, undefined)

// Offline command harness. No GitHub, Cloudflare or build process is invoked.
const head = 'a'.repeat(40)
const parent = 'b'.repeat(40)
const tag = head.slice(0, 12)
const backup = 'refs/tags/cloudflare-' + tag
const branch = 'refs/heads/codex/cloudflare-workers'
const remote = 'https://github.com/ianchisionut-ux/bookeasy.git'

function fixture(initial = {}, afterBuild = {}) {
  const state = {
    head, remote: head, tag: parent.slice(0, 7), matches: parent, deployedTag: tag,
    current: 'live', clean: true, entries: 'H public/icon.png\0', builds: 0, publishes: 0,
    cloudReads: 0, remoteReads: 0, ancestors: 0, stale: 0, ...initial,
  }
  function exec(command, args, opts) {
    if (command === 'git') {
      switch (args[0]) {
        case 'status':
          assert.ok(args.includes('--untracked-files=all'))
          return state.clean ? '' : '?? accidental.txt'
        case 'ls-files':
          assert.ok(args.includes('public') && args.includes('app'))
          return state.entries
        case 'push':
          assert.equal(state.ancestors, 2)
          assert.deepEqual(args, ['push', '--no-follow-tags', remote, head + ':' + backup])
          if (state.rejected) throw new Error(opts.error)
          state.pinned = true
          return ''
        case 'ls-remote':
          if (args[1] === '--refs') {
            assert.deepEqual(args, ['ls-remote', '--refs', remote, branch, backup])
            assert.equal(state.pinned, true)
            state.verified = true
            return (state.changedBranch ? parent : head) + '\t' + branch + '\n' +
              (state.wrongTag ? parent : head) + '\t' + backup + '\n'
          }
          state.remoteReads++
          assert.deepEqual(args, ['ls-remote', '--exit-code', remote, branch])
          return state.remote + '\t' + branch + '\n'
        case 'rev-list':
          return head + '\n' + parent
        case 'rev-parse':
          if (args[1] === '--verify') return state.head
          assert.equal(args[1], '--disambiguate=' + (state.tag ?? parent))
          return state.matches
        case 'merge-base':
          assert.deepEqual(args, ['merge-base', '--is-ancestor', state.matches, state.head])
          state.ancestors++
          if (state.unrelated) throw new Error(opts.error)
          return ''
      }
    }
    assert.equal(command, process.execPath)
    if (args[0] === 'scripts/build-cloudflare.mjs') {
      state.builds++
      assert.equal(state.ancestors, 1)
      assert.equal(opts.release, undefined)
      if (state.buildError) throw new Error(opts.error)
      Object.assign(state, afterBuild)
      return ''
    }
    if (args[0].endsWith('cloudflare/dist/cli/index.js')) {
      state.publishes++
      assert.equal(state.builds, 1)
      assert.equal(state.ancestors, 2)
      assert.equal(state.remoteReads, 2)
      assert.equal(state.verified, true)
      assert.equal(opts.release, head)
      assert.deepEqual(args.slice(1), ['deploy', '--config', 'wrangler.jsonc', '--keep-vars', '--tag', tag])
      return ''
    }
    assert.ok(args[0].endsWith('wrangler/bin/wrangler.js'))
    assert.deepEqual(args.slice(-5), ['--name', 'bookeasy', '--config', 'wrangler.jsonc', '--json'])
    if (args[1] === 'deployments') {
      state.cloudReads++
      if (state.malformed) return '{'
      const current = state.publishes && state.stale-- <= 0 ? 'new' : state.current
      return JSON.stringify([
        { id: current, created_on: '2026-12-16T08:45:00Z', versions: state.traffic ?? [{ version_id: current + '-id', percentage: 100 }] },
        { id: 'old', created_on: '2026-12-12T08:45:00Z', versions: [{ version_id: 'old-id', percentage: 100 }] },
      ])
    }
    assert.equal(args[1], 'versions')
    return JSON.stringify({ id: args[3], annotations: { 'workers/tag': args[3] === 'new-id' ? state.deployedTag : state.tag } })
  }
  const request = async url => ({
    ok: !state.apiError, status: state.apiError ? 403 : 200,
    json: async () => ({ check_runs: url.includes('/' + parent + '/') ? [{
      app: { id: 85455, slug: 'cloudflare-workers-and-pages' }, head_sha: parent,
      name: 'Workers Builds: bookeasy', conclusion: 'success',
      output: { summary: 'Build ID: hosted\nVersion ID: live-id\n' }, ...state.override,
    }] : [] }),
  })
  return { state, run: (args = [], env = {}) => publish(args, exec, env, async () => {}, request) }
}

const check = fixture()
assert.match(await check.run(['--check']), /Verificat/)
assert.equal(check.state.cloudReads, 1)
assert.equal(check.state.builds + check.state.publishes, 0)
await assert.rejects(check.run(['--check', '--force']), /invalidă/)
const guard = fixture()
await assert.rejects(guard.run(['--wrangler-guard']), /npm run/)
await assert.rejects(guard.run(['--wrangler-guard'], { BOOKEASY_DEPLOY_HEAD: parent }), /npm run/)
await guard.run(['--wrangler-guard'], { BOOKEASY_DEPLOY_HEAD: head })
await guard.run(['--wrangler-guard'], { WRANGLER_COMMAND: 'dev' })
await assert.rejects(guard.run(['--wrangler-guard'], { WRANGLER_COMMAND: 'versions upload' }), /npm run/)
assert.equal(guard.state.cloudReads + guard.state.remoteReads + guard.state.builds + guard.state.publishes, 0)
const hosted = { WORKERS_CI: '1', WORKERS_CI_COMMIT_SHA: head, WORKERS_CI_BRANCH: 'codex/cloudflare-workers',
  WORKERS_CI_BUILD_UUID: '11111111-2222-4333-8444-555555555555' }
await fixture().run(['--wrangler-guard'], hosted)
for (const env of [{ WORKERS_CI_COMMIT_SHA: parent }, { WORKERS_CI_BRANCH: 'main' }, { WORKERS_CI_BUILD_UUID: '' }]) {
  await assert.rejects(fixture().run(['--wrangler-guard'], { ...hosted, ...env }), /Workers Builds/)
}
await assert.rejects(fixture({ remote: parent }).run(['--wrangler-guard'], hosted), /GitHub/)
await assert.rejects(fixture({ clean: false }).run(['--wrangler-guard'], hosted), /modificări locale/)
await fixture({ tag: undefined }).run(['--check'])
for (const override of [{ app: { id: 1 } }, { head_sha: head }, { name: 'Other' }, { conclusion: 'failure' },
  { output: { summary: 'Version ID: live-id-extra' } }]) {
  await assert.rejects(fixture({ tag: undefined, override }).run(['--check']), /Workers Builds/)
}
await assert.rejects(fixture({ tag: undefined, apiError: true }).run(['--check']), /403/)
for (const [invalid, reason] of [
  [{ clean: false }, /modificări locale/],
  [{ entries: 'H app/layout.tsx\0S public/logo.png\0' }, /sparse/],
  [{ entries: 'h lib/hidden.ts\0' }, /sparse/],
  [{ remote: parent }, /GitHub/],
  [{ malformed: true }, /JSON/],
  [{ traffic: [{ version_id: 'one', percentage: 80 }, { version_id: 'two', percentage: 20 }] }, /100%/],
  [{ traffic: [{ version_id: 'one', percentage: 50 }] }, /100%/],
  [{ tag: 'latest' }, /etichetă/],
  [{ matches: '' }, /necunoscută/],
  [{ matches: parent + '\n' + parent }, /ambiguă/],
  [{ unrelated: true }, /strămoș/],
]) {
  for (const before of [true, false]) {
    const test = before ? fixture(invalid) : fixture({}, invalid)
    await assert.rejects(test.run(), reason)
    assert.equal(test.state.builds, before ? 0 : 1)
    assert.equal(test.state.publishes, 0)
  }
}
for (const changes of [{ head: parent }, { current: 'another' }]) {
  const test = fixture({}, changes)
  await assert.rejects(test.run(), /în timpul compilării/)
  assert.equal(test.state.publishes, 0)
}
const failed = fixture({ buildError: true })
await assert.rejects(failed.run(), /Compilarea/)
assert.equal(failed.state.publishes, 0)
for (const changes of [{ rejected: true }, { wrongTag: true }, { changedBranch: true }]) {
  const test = fixture(changes)
  await assert.rejects(test.run(), /eticheta|Eticheta/)
  assert.equal(test.state.publishes, 0)
}
for (const changes of [{ deployedTag: parent }, { stale: 4 }]) {
  const test = fixture(changes)
  await assert.rejects(test.run(), /confirmată/)
  assert.equal(test.state.publishes, 1)
}
const success = fixture({ stale: 1, tag: parent })
assert.match(await success.run(), /new-id.*100%/)
assert.equal(success.state.cloudReads, 4)
assert.equal(success.state.publishes, 1)
console.log('PASS production source, Cloudflare ancestry, build races, direct guard and post-deploy verification')
