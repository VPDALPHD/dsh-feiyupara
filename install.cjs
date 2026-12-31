// Windows desktop profile installer. No dependency resolution or package lifecycle scripts.
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const crypto = require('node:crypto')
const name = 'dsh-feiyupara'
const legacyNames = ['dsh-qq-fish', 'dsh-fish']
const home = path.resolve(process.env.DSH_HOME || path.join(os.homedir(), '.dsh'))
const profile = path.join(home, 'profiles', 'desktop')
const src = path.join(__dirname, 'plugin')
const target = path.join(home, 'plugins', name)
const link = path.join(profile, 'node_modules', name)
const files = ['package.json', 'pnpm-lock.yaml']
const read = (f) => fs.readFileSync(f, 'utf8')
const info = (f) => JSON.parse(read(f).replace(/^\uFEFF/, ''))
const hash = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')
const assert = (ok, msg) => {
  if (!ok) throw new Error(msg)
}
const manifest = path.join(profile, files[0]),
  lock = path.join(profile, files[1])
const action = process.argv[2] || 'install'
const readLock = () => fs.existsSync(lock) ? read(lock) : null
const emptyLock = "lockfileVersion: '9.0'\n\nsettings:\n  autoInstallPeers: false\n  excludeLinksFromLockfile: false\n\nimporters:\n\n  .:\n    dependencies:\n"
function allowUpgrade(current, incoming) {
  const version = /^1\.\d+\.\d+(?:-beta(?:\.\d+)?)?$/
  assert(version.test(current) && version.test(incoming), '无法识别版本，请保留原安装目录')
  const [a, preA] = current.split('-'), [b, preB] = incoming.split('-')
  const compare = (x,y) => x.localeCompare(y, 'en', {numeric:true})
  const delta = compare(a,b) || (preA && preB ? compare(preA,preB) : Number(!preA) - Number(!preB))
  assert(delta <= 0, '已安装版本更高，已保留现有插件')
}
const write = (f, data) => {
  const tmp = f + '.pond-' + crypto.randomUUID()
  fs.writeFileSync(tmp, data, { flag: 'wx' })
  fs.renameSync(tmp, f)
}
const spec = 'link:' + target.replaceAll('\\', '/')
const rel = 'link:../../plugins/' + name
const backup = path.join(home, 'backups', name, new Date().toISOString().replace(/[:.]/g, '-'))
function verifyTree(a, b) {
  for (const item of fs.readdirSync(a, { withFileTypes: true })) {
    const left = path.join(a, item.name),
      right = path.join(b, item.name)
    if (item.isDirectory()) verifyTree(left, right)
    else assert(item.isFile() && hash(left) === hash(right), 'file mismatch ' + item.name)
  }
}
function registeredProfile() {
  const m = info(manifest)
  assert(m.dependencies[name] === spec, 'missing dependency')
  assert(m.dsh.profile.bundles.filter((k) => k === name).length === 1, 'missing bundle')
  assert(read(lock).includes('version: ' + rel), 'missing lock entry')
  assert(fs.realpathSync(link) === fs.realpathSync(target), 'link target mismatch')
  assert(
    !fs.lstatSync(target).isSymbolicLink() && info(path.join(target, 'package.json')).name === name,
    'unexpected installation folder',
  )
}
function verify() {
  registeredProfile()
  verifyTree(src, target)
  console.log('Verified ' + name + ' ' + info(path.join(target, 'package.json')).version + ' in ' + profile)
}
function upgrade() {
  registeredProfile()
  const current = info(path.join(target, 'package.json'))
  const incoming = info(path.join(src, 'package.json'))
  allowUpgrade(current.version, incoming.version)
  const previous = path.join(backup, 'plugin')
  const staged = path.join(home, 'plugins', name + '-stage-' + crypto.randomUUID())
  fs.cpSync(src, staged, { recursive: true, errorOnExist: true, force: false })
  verifyTree(src, staged)
  fs.mkdirSync(backup, { recursive: true })
  for (const f of files) fs.copyFileSync(path.join(profile, f), path.join(backup, f))
  registeredProfile()
  assert(info(path.join(target, 'package.json')).version === current.version, 'release changed')
  console.log('Backup: ' + backup)
  fs.renameSync(target, previous)
  let changed = false
  try {
    fs.renameSync(staged, target)
    changed = true
    verify()
  } catch (e) {
    if (changed) fs.renameSync(target, path.join(backup, 'failed-release'))
    fs.renameSync(previous, target)
    throw e
  }
}
function main() {
  assert(['install', 'verify', 'upgrade', 'unregister'].includes(action), 'unknown action')
  assert(info(path.join(src, 'package.json')).name === name, 'unexpected source')
  if (action === 'verify') return verify()
  assert(fs.existsSync(manifest), '请先启动一次 Windows 版 DeepSeek Harness，完全退出后再安装')
  const current = info(manifest),
    originalLock = readLock(),
    before = read(manifest)
  const layers = current.dsh?.profile?.bundles
  assert(
    Array.isArray(layers) && layers.includes('@deepseek-ai/dsh-desktop-host'),
    'expected existing DSH desktop profile',
  )
  // DSH creates the desktop manifest before the first plugin has a pnpm lock.
  const empty = !Object.keys(current.dependencies || {}).length
  assert(originalLock !== null || empty, '已有插件但缺少 pnpm-lock.yaml，请先在宿主中修复插件配置')
  let oldLock = originalLock ?? emptyLock
  if (empty) {
    const eol = oldLock.includes('\r\n') ? '\r\n' : '\n'
    oldLock = oldLock.replace(/^  \.: \{\}\r?$/m, '  .:' + eol + '    dependencies:' + (eol === '\r\n' ? '\r' : ''))
      .replace(/^    dependencies: \{\}(\r?)$/m, '    dependencies:$1')
  }
  const registered = current.dependencies?.[name]
  const old = legacyNames.filter(k => layers.includes(k) || current.dependencies?.[k])
  assert(old.length < 2 && !(old.length && (registered || layers.includes(name))), 'conflicting installations')
  const legacy = old[0]
  const installing = action === 'install' || (action === 'upgrade' && legacy)
  if (action === 'upgrade' && !legacy) return upgrade()
  let previous, previousLink
  const present = fs.lstatSync(link, { throwIfNoEntry: false })
  if (present)
    assert(
      present.isSymbolicLink() && fs.realpathSync(link) === fs.realpathSync(target),
      'different existing package in node_modules',
    )
  let newLock
  const nl = oldLock.includes('\r\n') ? '\r\n' : '\n'
  const block = ['      ' + name + ':', '        specifier: ' + spec, '        version: ' + rel, ''].join(nl)
  if (installing) {
    if (registered || layers.includes(name)) {
      assert(info(path.join(target, 'package.json')).version === info(path.join(src, 'package.json')).version,
        '检测到已安装版本。如需更新，请执行 node install.cjs upgrade')
      return verify()
    }
    assert(!fs.existsSync(target) && !present, 'plugin folder already exists')
    current.dependencies ??= {}
    assert(
      !oldLock.includes('      ' + name + ':') && /^  \.:\r?\n    dependencies:\r?$/m.test(oldLock),
      'unexpected lockfile',
    )
    current.dependencies[name] = spec
    if (legacy) {
      previous = path.join(home, 'plugins', legacy)
      previousLink = path.join(profile, 'node_modules', legacy)
      const prevSpec = 'link:' + previous.replaceAll('\\', '/')
      const prevBlock = ['      ' + legacy + ':', '        specifier: ' + prevSpec,
        '        version: link:../../plugins/' + legacy, ''].join(nl)
      assert(current.dependencies[legacy] === prevSpec && layers.filter(x => x === legacy).length === 1 &&
        oldLock.split(prevBlock).length === 2 && fs.lstatSync(previousLink).isSymbolicLink() &&
        !fs.lstatSync(previous).isSymbolicLink() && fs.realpathSync(previousLink) === fs.realpathSync(previous),
        'unexpected legacy profile')
      const installed = info(path.join(previous, 'package.json'))
      assert(installed.name === legacy, 'unexpected legacy release')
      allowUpgrade(installed.version, info(path.join(src, 'package.json')).version)
      delete current.dependencies[legacy]
      layers[layers.indexOf(legacy)] = name
      newLock = oldLock.replace(prevBlock, () => block)
    } else {
      layers.push(name)
      newLock = oldLock.replace(/^  \.:\r?\n    dependencies:(?:\r?\n|$)/m, (x) => x.trimEnd() + nl + block)
    }
  } else {
    assert(
      registered === spec && layers.includes(name) && oldLock.includes(block) && present,
      'unexpected profile content, keep files intact',
    )
    current.dsh.profile.bundles = layers.filter((x) => x !== name)
    delete current.dependencies[name]
    newLock = oldLock.replace(block, '')
  }
  fs.mkdirSync(backup, { recursive: true })
  for (const file of files) {
    if (file !== 'pnpm-lock.yaml' || originalLock !== null) fs.copyFileSync(path.join(profile, file), path.join(backup, file))
  }
  console.log('Backup: ' + backup)
  const staged = path.join(home, 'plugins', name + '-stage-' + crypto.randomUUID())
  let changedLock = false,
    changedManifest = false,
    createdLink = false,
    createdPackage = false
  try {
    if (installing) {
      fs.mkdirSync(path.dirname(link), { recursive: true })
      fs.cpSync(src, staged, { recursive: true, errorOnExist: true, force: false })
      verifyTree(src, staged)
      fs.renameSync(staged, target)
      createdPackage = true
      fs.symlinkSync(target, link, 'junction')
      createdLink = true
    }
    assert(read(manifest) === before && readLock() === originalLock, 'profile changed during install')
    write(lock, newLock)
    changedLock = true
    write(manifest, JSON.stringify(current, null, 2) + '\n')
    changedManifest = true
    if (installing) {
      verify()
      if (legacy) {
        fs.renameSync(previousLink, path.join(backup, 'old-junction'))
        try {
          fs.renameSync(previous, path.join(backup, 'plugin'))
        } catch (e) {
          fs.renameSync(path.join(backup, 'old-junction'), previousLink)
          throw e
        }
      }
    } else {
      fs.renameSync(link, path.join(backup, 'old-junction'))
      try {
        fs.renameSync(target, path.join(backup, 'plugin'))
      } catch (e) {
        fs.renameSync(path.join(backup, 'old-junction'), link)
        throw e
      }
      console.log('Unregistered. Previous plugin archived. Data retained.')
    }
  } catch (e) {
    if (changedManifest) write(manifest, before)
    if (changedLock) {
      if (originalLock === null) fs.unlinkSync(lock)
      else write(lock, originalLock)
    }
    if (createdLink && fs.lstatSync(link).isSymbolicLink()) fs.renameSync(link, path.join(backup, 'link'))
    if (createdPackage) fs.renameSync(target, path.join(backup, 'staged'))
    throw e
  }
}
try {
  assert(Number(process.versions.node.split('.')[0]) >= 24, '请安装 Node.js 24 或更高版本')
  main()
} catch (error) {
  console.error('肥鱼乐园 · ' + error.message)
  process.exitCode = 1
}
