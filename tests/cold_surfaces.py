"""Exercise a first tray event with no settings WebView. No external input."""
import json
import os
from pathlib import Path
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
EXE = ROOT / 'src-tauri/target/x86_64-pc-windows-msvc/debug/lexift-desktop.exe'
out = ROOT / 'verification'
out.mkdir(exist_ok=True)
reports = []
for label in ['selector', 'candidate', 'notice-popup']:
    profile = tempfile.mkdtemp(prefix='surface-', dir=out)
    env = dict(os.environ, WEBVIEW2_USER_DATA_FOLDER=profile, LEXIFT_TEST_COLD_SURFACE=label)
    child = subprocess.run([EXE, '--diagnostic', '--background'], cwd=ROOT,
                           env=env, capture_output=True, timeout=55,
                           encoding='utf-8', errors='replace', creationflags=subprocess.CREATE_NO_WINDOW)
    rows = [json.loads(line.split('LEXIFT_TEST ', 1)[1]) for line in child.stderr.splitlines()
            if line.startswith('LEXIFT_TEST ')]
    assert child.returncode == 0 and len(rows) == 1, (label, child.returncode, child.stderr[-800:])
    report = rows[0]
    print(report, flush=True)
    assert report['passed'] and report['label'] == label
    reports.append(report)
(out/'cold-surfaces.json').write_text(json.dumps(reports, indent=2), encoding='utf-8')
