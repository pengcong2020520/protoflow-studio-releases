import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { download, publish, verifyFiles } from './sync-release.ts'

const mac = 'ProtoFlow-Studio.dmg'
const windows = 'ProtoFlow-Studio-Setup.exe'
const sums = 'SHA256SUMS.txt'
const tag = 'v0.2.0'
const repo = 'pengcong2020520/protoflow-studio-releases'

async function fixture(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'studio-release-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const dmg = Buffer.alloc(520)
  dmg.write('koly', 8)
  const files = { [mac]: dmg, [windows]: Buffer.from('MZstub') }
  let manifest = ''
  for (const [name, bytes] of Object.entries(files)) {
    writeFileSync(join(dir, name), bytes)
    manifest += createHash('sha256').update(bytes).digest('hex') + '  ' + name + '\n'
  }
  writeFileSync(join(dir, sums), manifest)
  writeFileSync(join(dir, 'private-note.md'), 'internal')
  const assets = await verifyFiles(dir)
  const release = { tagName: tag, isDraft: false, isPrerelease: false, assets }
  return { dir, manifest, assets, release }
}

test('只下载已发布的两个桌面安装包和摘要，拒绝异常版本、草稿和不完整附件', async (t) => {
  const { release, dir, assets } = await fixture(t)
  const calls: string[][] = []
  const read = (...args: string[]) => {
    calls.push(args)
    return JSON.stringify({ ...release, assets: [...release.assets, { name: 'private-note.md' }] })
  }
  for (const value of ['main', 'v1.2.3-beta', '--repo', 'v1.2.3\nsecret']) {
    await assert.rejects(download(value, dir, read), /正式版/)
  }
  assert.equal(calls.length, 0)
  release.isDraft = true
  await assert.rejects(download(tag, dir, read), /正式版/)
  release.isDraft = false
  release.isPrerelease = true
  await assert.rejects(download(tag, dir, read), /正式版/)
  release.isPrerelease = false
  release.assets = assets.slice(1)
  await assert.rejects(download(tag, dir, read), /附件缺失/)
  assert.ok(calls.every((args) => args[1] === 'view'))
  release.assets = assets
  await download(tag, dir, read)
  assert.deepEqual(calls.at(-1)?.slice(-6), ['--pattern', mac, '--pattern', windows, '--pattern', sums])
  release.assets[0].digest = 'sha256:' + '0'.repeat(64)
  await assert.rejects(download(tag, dir, read), /内容不同/)
})

test('校验文件夹带其他信息或安装包被替换时，公开仓库无写入', async (t) => {
  const { dir, manifest } = await fixture(t)
  const unexpected = () => assert.fail('不应访问公开仓库')
  writeFileSync(join(dir, sums), manifest + 'internal\n')
  await assert.rejects(publish(tag, dir, true, unexpected), /不一致/)
  writeFileSync(join(dir, sums), manifest)
  writeFileSync(join(dir, windows), 'MZchanged')
  await assert.rejects(publish(tag, dir, true, unexpected), /不一致/)
  writeFileSync(join(dir, windows), 'zip')
  await assert.rejects(publish(tag, dir, true, unexpected), /格式错误/)
})

test('中断后只补传缺失的附件，校验通过才发布，重跑不会覆盖同版本或让旧版本成为 Latest', async (t) => {
  const { dir, release, assets } = await fixture(t)
  let created = false,
    attempts = 0,
    published = 0
  const draft = { ...release, isDraft: true, assets: assets.slice(0, 0) }
  const run = (...args: string[]) => {
    if (args[0] === 'api') {
      assert.ok(args[2].includes(repo + '/releases?'))
      return created ? tag : ''
    }
    assert.equal(args.at(-1), repo)
    assert.equal(args[2], tag)
    assert.ok(!args.join(' ').includes('private-note'))
    switch (args[1]) {
      case 'create':
        assert.ok(!created && args.includes('--draft'))
        created = true
        break
      case 'view':
        return JSON.stringify(draft)
      case 'upload': {
        const names = args.slice(3, -2).map((path) => basename(path))
        if (++attempts === 1) {
          assert.deepEqual(names, [mac, windows, sums])
          draft.assets.push(assets[0])
          throw Error('offline')
        }
        assert.deepEqual(names, [windows, sums])
        draft.assets.push(...assets.slice(1))
        break
      }
      case 'edit':
        assert.deepEqual(draft.assets, assets)
        assert.ok(args.includes('--latest=false') && args.includes('--draft=false'))
        draft.isDraft = false
        published++
        break
      default:
        assert.fail('意外操作')
    }
    return ''
  }
  await assert.rejects(publish(tag, dir, false, run), /offline/)
  assert.equal(published, 0)
  await publish(tag, dir, false, run)
  await publish(tag, dir, false, run)
  assert.equal(published, 1)
  assert.equal(attempts, 2)
  draft.assets[0].digest = 'sha256:' + '0'.repeat(64)
  await assert.rejects(publish(tag, dir, false, run), /内容不同/)
  assert.equal(published, 1)
})
