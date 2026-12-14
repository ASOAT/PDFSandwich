"""Create optional Obsidian and Zotero release plugins from reviewed source."""
import hashlib
import json
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
root=Path(__file__).resolve().parents[1]
version=json.loads((root/'package.json').read_text(encoding='utf-8'))['version']
directory=root/'release'/version;directory.mkdir(parents=True,exist_ok=True)
output=directory/f'PDFSandwich-Obsidian-{version}.zip'
with ZipFile(output,'w',ZIP_DEFLATED) as archive:
    for name in ['manifest.json','main.js','styles.css','README.md']:
        archive.write(root/'obsidian-plugin'/name,'pdfsandwich-companion/'+name)
    archive.write(root/'LICENSE','pdfsandwich-companion/LICENSE')
print(output)
output=directory/f'PDFSandwich-Zotero-{version}.xpi'
plugin=root/'zotero-plugin'
manifest=json.loads((plugin/'manifest.json').read_text(encoding='utf-8'))
target=manifest['applications']['zotero']
if manifest['version'] != version or target['update_url'] != 'https://asoat.github.io/PDFSandwich/zotero-updates.json':
    raise ValueError('Check the Zotero plugin version and update URL before packaging')
# A fresh checkout must produce the exact bytes advertised by the update feed.
with ZipFile(output,'w') as archive:
    files=[plugin/'manifest.json', plugin/'bootstrap.js', *sorted((plugin/'locale').rglob('*.ftl')), plugin/'README.md', root/'LICENSE']
    for file in files:
        name='LICENSE' if file==root/'LICENSE' else file.relative_to(plugin).as_posix()
        info=ZipInfo(name)
        info.create_system=0
        archive.writestr(info,file.read_text(encoding='utf-8').encode(),compress_type=ZIP_DEFLATED)
update={
    'version':version,
    'update_link':f'https://github.com/ASOAT/PDFSandwich/releases/download/v{version}/{output.name}',
    'update_hash':'sha256:'+hashlib.sha256(output.read_bytes()).hexdigest(),
    'applications':{'zotero':{key:target[key] for key in ('strict_min_version','strict_max_version')}},
}
feed={'addons':{target['id']:{'updates':[update]}}}
(root/'docs/zotero-updates.json').write_text(json.dumps(feed,indent=2)+'\n',encoding='utf-8',newline='\n')
print(output)
