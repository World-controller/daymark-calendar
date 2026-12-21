"""Allow-listed release, fixed timestamps and ordinary files only."""
import json
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

root = Path(__file__).resolve().parents[1]
manifest = json.loads((root / 'manifest.json').read_text())
version = manifest['version']
assert version == json.loads((root / 'package.json').read_text())['version']
files = ['manifest.json', 'backend/index.mjs', 'backend/setup.mjs', 'backend/feed.mjs', 'third_party/ical.mjs', 'third_party/ical-LICENSE.txt', 'ui/desktop.js', 'ui/page.mjs',
         'ui/web.mjs', 'ui/daymark.css', 'README.md', 'CHANGELOG.md', 'PRIVACY.md', 'LICENSE']
source = files + ['.gitignore', 'package.json', 'CONTRIBUTING.md', 'src/view.mjs',
                  'tools/build.mjs', 'tools/bundle.py', 'tests/backend.test.mjs', 'tests/feed.test.mjs', 'tests/ui.test.mjs']
out = root / 'dist'
out.mkdir(exist_ok=True)
for kind, paths in [('',files), ('-source',source)]:
    dest = out / (manifest['id'] + '-' + version + kind + '.zip')
    with ZipFile(dest,'w') as z:
        for name in sorted(paths):
            src = root / name
            assert not src.is_symlink() and src.resolve().is_relative_to(root)
            info = ZipInfo(name, (2026,1,1,0,0,0))
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            z.writestr(info,src.read_bytes(),compress_type=ZIP_DEFLATED)
    print(dest.name, dest.stat().st_size)
