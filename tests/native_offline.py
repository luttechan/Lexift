"""Exercise native input adapters against fixtures, without global hooks."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
LAB = ROOT / 'engine' / 'lab'
OUT = ROOT / 'verification' / 'adapters'
ZIG = os.environ.get('KANASHIFT_ZIG') or shutil.which('zig')
if not ZIG:
    sys.exit('Set KANASHIFT_ZIG to Zig 0.14.1.')
OUT.mkdir(parents=True, exist_ok=True)
env = {**os.environ, 'ZIG_LOCAL_CACHE_DIR': str(LAB/'build-cache'),
       'ZIG_GLOBAL_CACHE_DIR': str(ROOT/'zig-cache')}
libs = ['-lole32','-loleaut32','-loleacc','-luuid','-limm32','-luser32','-lgdi32','-lshell32','-lws2_32','-ladvapi32']
results = {}


def build(source, target='x86_64'):
    path = LAB / source
    exe = OUT / (path.stem + '-' + target + '.exe')
    cpp = path.suffix == '.cpp'
    flags = ['-std=c++17'] if cpp else []
    if 'wWinMain(' in path.read_text(encoding='utf-8'):
        flags += ['-municode','-Wl,--subsystem,windows']
    subprocess.run([ZIG, 'c++' if cpp else 'cc', str(path), '-target', target+'-windows-gnu',
                    '-mcpu=baseline','-O2',*flags,*libs,'-o',str(exe)], cwd=LAB,
                   check=True, env=env, timeout=240)
    return exe


for source in ('caps_overlap_test.c','rapid_key_order_test.c','keyboard_worker_routing_test.c',
               'wire_text_test.cpp','editable_policy_test.cpp','typing_symbols_test.cpp',
               'native_edit_test.cpp','uia_selection_test.cpp','ia2_adapter_test.cpp',
               'typing_focus_test.cpp','scintilla_test.cpp'):
    if source == 'scintilla_test.cpp' and not Path(r'C:\Program Files (x86)\Notepad++\SciLexer.dll').is_file():
        results[source] = {'skipped':'32-bit Notepad++ fixture is not installed'}
        continue
    print(source, flush=True)
    try:
        exe = build(source)
        args = [build(source,'x86')] if source=='scintilla_test.cpp' else []
        proc = subprocess.run([str(exe),*args], timeout=35, capture_output=True, encoding='utf-8',
                              errors='replace', creationflags=subprocess.CREATE_NO_WINDOW)
        results[source] = dict(passed=proc.returncode == 0,code=proc.returncode,
                               output=(proc.stdout+proc.stderr).strip())
    except (subprocess.SubprocessError, OSError) as exc:
        results[source] = dict(passed=False,error=str(exc))
    print(results[source],flush=True)

ok = all(item.get('passed', 'skipped' in item) for item in results.values())
(OUT.parent/'native-offline.json').write_text(json.dumps(dict(passed=ok, fixtures=results),indent=2), encoding='utf-8')
if not ok:
    sys.exit(1)
