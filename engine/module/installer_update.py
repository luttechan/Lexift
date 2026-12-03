"""Fetch only the current release's verified Windows installer."""
import hashlib, os, re, tempfile
from pathlib import Path
from update_core import API_URL, MAX_DOWNLOAD, UpdateError, open_url, strict_json, parse_release, version_key, plain_path

def check(current):
    with open_url(API_URL) as response:
        raw=response.read(2*1024*1024+1)
    if len(raw)>2*1024*1024:raise UpdateError('Release response is too large')
    data=strict_json(raw);release=parse_release(data)
    name=f'Lexift-{release.version}-Setup-x64.exe'
    asset=next((a for a in data['assets'] if a.get('name')==name),None)
    if asset:
        expected=f'https://github.com/luttechan/Lexift/releases/download/v{release.version}/{name}'
        if (asset.get('browser_download_url')!=expected or type(asset.get('size')) is not int
                or not 0<asset['size']<=MAX_DOWNLOAD or not re.fullmatch(r'sha256:[0-9a-fA-F]{64}',asset.get('digest') or '')):
            raise UpdateError('Invalid installer metadata')
    return dict(version=release.version,url=release.page,available=version_key(release.version)>version_key(current),installable=asset is not None),asset

def prepare(current, progress=None, *, allow_current=False):
    info,asset=check(current)
    if not info['available']:
        if allow_current:
            return info
        raise UpdateError('Already up to date')
    if not asset:raise UpdateError('Verified installer is unavailable')
    cache=plain_path(Path(os.environ['LOCALAPPDATA'])/'Lexift'/'updates')
    cache.mkdir(parents=True,exist_ok=True)
    folder=Path(tempfile.mkdtemp(prefix='installer-',dir=cache))
    target=folder/asset['name'];digest=hashlib.sha256();size=0;percent=-1
    try:
        if progress:progress(0)
        with open_url(asset['browser_download_url']) as response,target.open('xb') as output:
            while True:
                block=response.read(256*1024)
                if not block:break
                size+=len(block)
                if size>asset['size']:raise UpdateError('Installer size mismatch')
                digest.update(block);output.write(block)
                new_percent=min(99,size*100//asset['size'])
                if progress and new_percent!=percent:
                    percent=new_percent
                    progress(percent)
        if size!=asset['size'] or 'sha256:'+digest.hexdigest()!=asset['digest'].lower():
            raise UpdateError('Installer checksum mismatch')
        if progress:progress(100)
        return dict(info,path=str(target))
    except Exception:
        target.unlink(missing_ok=True);folder.rmdir();raise
