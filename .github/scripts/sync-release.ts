import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, openSync, readSync, closeSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const source = 'pengcong2020520/protoflow-studio'
const destination = 'pengcong2020520/protoflow-studio-releases'
const dmg = 'ProtoFlow-Studio.dmg'
const exe = 'ProtoFlow-Studio-Setup.exe'
const sums = 'SHA256SUMS.txt'
const files = [dmg, exe, sums]
const fields = 'tagName,isDraft,isPrerelease,assets'

type Asset = { name: string; state: string; size: number; digest: string }
type Release = { tagName: string; isDraft: boolean; isPrerelease: boolean; assets: Asset[] }
type Run = (...args: string[]) => string

function gh(...args: string[]) {
  return execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim()
}

function checkTag(tag: string) {
  if (!/^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(tag)) throw Error('仅支持 vX.Y.Z 正式版')
}

function assetFor(release: Release, name: string) {
  const matches = release.assets.filter((a) => a.name === name)
  const asset = matches[0]
  if (
    matches.length !== 1 ||
    asset.state !== 'uploaded' ||
    !asset.size ||
    !/^sha256:[a-f0-9]{64}$/.test(asset.digest)
  )
    throw Error('附件缺失、未上传完成或缺少摘要 ' + name)
  return asset
}

function checkFile(path: string, magic: string, offset: number) {
  const fd = openSync(path, 'r')
  try {
    const buf = Buffer.alloc(magic.length)
    if (
      offset < 0 ||
      readSync(fd, buf, 0, buf.length, offset) !== buf.length ||
      !buf.equals(Buffer.from(magic))
    )
      throw Error('安装包格式错误 ' + path)
  } finally {
    closeSync(fd)
  }
}

// Verify the exact bytes before any write to the public repository. Never upload a directory.
export async function verifyFiles(dir: string) {
  const assets: Asset[] = []
  const manifest = join(dir, sums)
  if (statSync(manifest).size > 512) throw Error('校验文件过大')
  checkFile(join(dir, dmg), 'koly', statSync(join(dir, dmg)).size - 512)
  checkFile(join(dir, exe), 'MZ', 0)
  for (const name of files) {
    const path = join(dir, name)
    const hash = createHash('sha256')
    for await (const chunk of createReadStream(path)) hash.update(chunk)
    assets.push({
      name,
      size: statSync(path).size,
      digest: 'sha256:' + hash.digest('hex'),
      state: 'uploaded',
    })
  }
  const expected = assets
    .slice(0, 2)
    .map((a) => a.digest.slice(7) + '  ' + a.name)
    .sort()
  const lines = readFileSync(manifest, 'utf8').replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n').sort()
  if (lines.length !== 2 || lines.some((line, i) => line !== expected[i]))
    throw Error('SHA256SUMS.txt 与安装包不一致')
  return assets
}

function matchAssets(release: Release, assets: Asset[]) {
  for (const asset of assets) {
    const remote = assetFor(release, asset.name)
    if (asset.digest !== remote.digest || asset.size !== remote.size)
      throw Error('同名附件内容不同 ' + asset.name)
  }
}

export async function download(tag: string, dir: string, run: Run = gh) {
  checkTag(tag)
  const info: Release = JSON.parse(run('release', 'view', tag, '-R', source, '--json', fields))
  if (info.isDraft || info.isPrerelease || info.tagName !== tag) throw Error('仅允许已发布的正式版')
  for (const name of files) assetFor(info, name)
  run('release', 'download', tag, '-R', source, '--dir', dir, ...files.flatMap((f) => ['--pattern', f]))
  matchAssets(info, await verifyFiles(dir))
}

export async function publish(tag: string, dir: string, latest: boolean, run: Run = gh) {
  checkTag(tag)
  const assets = await verifyFiles(dir)
  const release = (...args: string[]) => run('release', ...args, '-R', destination)
  const view = (): Release => JSON.parse(release('view', tag, '--json', fields))
  const title = 'ProtoFlow Studio ' + tag
  const notes =
    'Mac 通用版请下载 ProtoFlow-Studio.dmg，Windows x64 请下载 ProtoFlow-Studio-Setup.exe。\n\n安装步骤见[下载指南](https://github.com/' +
    destination +
    '#readme)。两个安装包的 SHA-256 校验值见 SHA256SUMS.txt。'
  const existing = run(
    'api',
    '--paginate',
    'repos/' + destination + '/releases?per_page=100',
    '--jq',
    '.[].tag_name',
  ).split('\n')
  if (existing.includes(tag)) {
    const current = view()
    if (
      current.tagName !== tag ||
      current.isPrerelease ||
      current.assets.some((a) => !files.includes(a.name))
    )
      throw Error('公开库的同名版本含有非预期内容')
    if (!current.isDraft) {
      matchAssets(current, assets)
      console.log(tag + ' 已发布且校验一致')
      return
    }
    // Resume an interrupted upload. Never overwrite a published file or a different draft.
    matchAssets(
      current,
      assets.filter((a) => current.assets.some((b) => b.name === a.name)),
    )
  } else {
    release('create', tag, '--draft', '--target', 'main', '--title', title, '--notes', notes)
  }
  const draft = view()
  if (
    !draft.isDraft ||
    draft.tagName !== tag ||
    draft.isPrerelease ||
    draft.assets.some((a) => !files.includes(a.name))
  )
    throw Error('公开库的草稿状态异常')
  const missing = assets
    .filter((a) => !draft.assets.some((b) => b.name === a.name))
    .map((a) => join(dir, a.name))
  if (missing.length) release('upload', tag, ...missing)
  const ready = view()
  if (!ready.isDraft || ready.assets.length !== files.length) throw Error('公开库的草稿附件异常')
  matchAssets(ready, assets)
  release('edit', tag, '--title', title, '--notes', notes, '--draft=false', '--latest=' + latest)
  const published = view()
  if (
    published.isDraft ||
    published.isPrerelease ||
    published.tagName !== tag ||
    published.assets.length !== files.length
  )
    throw Error('公开版本状态异常')
  matchAssets(published, assets)
  console.log('https://github.com/' + destination + '/releases/tag/' + tag)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , command, tag, dir, latest] = process.argv
  if (command === 'download') await download(tag, dir)
  else if (command === 'publish' && (latest === 'true' || latest === 'false'))
    await publish(tag, dir, latest === 'true')
  else throw Error('用法为 download <tag> <dir> 或 publish <tag> <dir> <true|false>')
}
