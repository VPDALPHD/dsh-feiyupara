"""Build and verify the Windows release from the Git index. Run with Python 3.10+."""
import hashlib
import json
import re
import subprocess
import zipfile
from pathlib import Path

root = Path(__file__).resolve().parents[1]
out = root / 'dist'
out.mkdir(exist_ok=True)
files = set(subprocess.check_output(['git', 'ls-files', '-z'], cwd=root).decode().split('\0')) - {''}
extras = {'install.cjs', 'install.cmd', 'README.md', 'NOTICE.md', 'LICENSE'}
extras.update('docs/'+name+'.png' for name in (
    'chat', 'wake', 'reply', 'profile', 'rate', 'summary', 'album', 'editdraw', 'pond',
))
required = extras | {'plugin/' + f for f in [
    'package.json', 'LICENSE', 'cordis.patch.yml', 'lib/index.js', 'lib/client.js', 'lib/ws.cjs',
    'lib/recognition.jpg', 'lib/speech/bundled-cards.js', 'panel/font/hanyixiawucha.ttf', 'self.png', 'self-small.jpg',
    'lib/vendor/silk-wasm/silk.wasm', 'lib/vendor/silk-wasm/index.mjs', 'lib/vendor/silk-wasm/LICENSE',
    'assets/deepseek-fanart/CONTENT-NOTICE.txt', 'lib/parser/LICENSE', 'lib/parser/requirements.txt',
    'speech-lessons-LICENSE.txt', 'bilibot-LICENSE.txt', 'ws-LICENSE.txt', 'lucide-LICENSE.txt',
    'zip-js-LICENSE.txt', 'panel/index.html', 'panel/app.v5402.js', 'locale/zh.json', 'locale/en.json',
]}
if required - files:
    raise SystemExit(f'Missing files: {sorted(required-files)}')
subprocess.run(['git','diff','--exit-code','--quiet'],cwd=root,check=True)
package = json.loads((root/'plugin/package.json').read_text('utf8'))
if package.get('license') != 'SEE LICENSE IN LICENSE' or (root/'LICENSE').read_bytes() != (root/'plugin/LICENSE').read_bytes():
    raise ValueError('Project and plugin licenses must match')
archive = out / f"{package['name']}-{package['version']}.zip"
runtime = sorted(p for p in files if p.startswith('plugin/') or p in extras)
art = 'plugin/assets/deepseek-fanart/'
items = json.loads((root / art / 'manifest.json').read_text('utf8'))
if len(items) != 155 or len({i['hash'] for i in items}) != 155:
    raise ValueError('Expected 155 distinct stickers')
for item in items:
    p = art + item['file']
    if p not in files or not re.fullmatch(r'[a-f0-9]{64}\.(jpg|png|gif|webp)',item['file']):
        raise ValueError('Unexpected sticker path')
    if Path(p).stem != item['hash'] or hashlib.sha256((root/p).read_bytes()).hexdigest() != item['hash']:
        raise ValueError(f'Invalid sticker: {p}')
with zipfile.ZipFile(archive, 'w') as z:
    for p in runtime:
        f = root / p
        if not f.is_file() or f.is_symlink() or not f.resolve().is_relative_to(root):
            raise ValueError(p)
        if p not in extras and not re.fullmatch(
            r'plugin/(?:LICENSE|package\.json|cordis\.patch\.yml|icon\.(?:png|webp)|self\.png|self-small\.jpg|[\w-]+-LICENSE\.txt|'
            r'assets/deepseek-fanart/(?:manifest\.json|CONTENT-NOTICE\.txt|[0-9a-f]{64}\.(?:png|jpg|gif|webp))|'
            r'locale/(?:zh|en)\.json|panel/font/hanyixiawucha\.ttf|panel/[\w.-]+\.(?:js|css|html)|lib/(?:(?:speech/)?[\w-]+\.js|ws\.cjs|recognition\.jpg|'
            r'vendor/silk-wasm/(?:LICENSE|README\.md|index\.mjs|silk\.wasm)|'
            r'parser/(?:LICENSE|default_template\.json|requirements\.txt|[\w/-]+\.py)))',p):
            raise ValueError(f'Review unrecognized runtime file: {p}')
        info = zipfile.ZipInfo(p)
        info.create_system = 3
        info.external_attr = 0o100644 << 16
        z.writestr(info, f.read_bytes(), compress_type=zipfile.ZIP_DEFLATED, compresslevel=6)
with zipfile.ZipFile(archive) as z:
    if z.namelist()!=runtime or any(z.read(p)!=(root/p).read_bytes() for p in runtime):
        raise ValueError('Archive content mismatch')
checksum = hashlib.sha256(archive.read_bytes()).hexdigest()
(out/'SHA256SUMS.txt').write_text(checksum+'  '+archive.name+'\n',encoding='ascii',newline='\n')
print(archive, len(runtime), archive.stat().st_size, checksum)
