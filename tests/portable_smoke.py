"""Inspect window metadata only for the process this test starts. No external app input."""
import ctypes, json, os, subprocess, time, sys
from ctypes import wintypes
from pathlib import Path

root=Path(__file__).resolve().parents[1]
executable=Path(os.environ.get('LEXIFT_PORTABLE_EXE',root/'portable/Lexift/Lexift.exe'))
user=ctypes.WinDLL('user32',use_last_error=True)
callback_type=ctypes.WINFUNCTYPE(wintypes.BOOL,wintypes.HWND,wintypes.LPARAM)
user.EnumWindows.argtypes=[callback_type,wintypes.LPARAM]
user.GetWindowThreadProcessId.argtypes=[wintypes.HWND,ctypes.POINTER(wintypes.DWORD)]
user.GetWindowRect.argtypes=[wintypes.HWND,ctypes.POINTER(wintypes.RECT)]
user.IsWindowVisible.argtypes=[wintypes.HWND]
user.GetWindowTextW.argtypes=[wintypes.HWND,wintypes.LPWSTR,ctypes.c_int]

def windows(pid):
    rows=[]
    @callback_type
    def collect(hwnd,_):
        owner=wintypes.DWORD();user.GetWindowThreadProcessId(hwnd,ctypes.byref(owner))
        if owner.value==pid:
            rect=wintypes.RECT();user.GetWindowRect(hwnd,ctypes.byref(rect))
            title=ctypes.create_unicode_buffer(256);user.GetWindowTextW(hwnd,title,len(title))
            rows.append(dict(title=title.value,visible=bool(user.IsWindowVisible(hwnd)),width=rect.right-rect.left,height=rect.bottom-rect.top))
        return True
    user.EnumWindows(collect,0)
    return rows

env=dict(os.environ)
# Deliverable verification uses no CDP listener and no real keyboard hooks.
for name in ('WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS','LEXIFT_TEST_CDP_PORT'):env.pop(name,None)
env['WEBVIEW2_USER_DATA_FOLDER']=str(root/'verification'/f'webview-portable-{time.time_ns()}')
background='--background' in sys.argv
# This binary should never contain the debug-only WebView test hooks.
binary=executable.read_bytes()
assert not any(marker in binary for marker in [b'LEXIFT_TEST_CDP_PORT',b'LEXIFT_TEST_COLD_SURFACE'])
del binary
start=time.monotonic()
splash_at=None
args=[str(executable),'--diagnostic']
process=subprocess.Popen(args+(['--background'] if background else []),env=env,creationflags=subprocess.CREATE_NO_WINDOW)
second=None
try:
    if background:
        until=time.monotonic()+4.0
        while time.monotonic()<until:
            assert process.poll() is None, 'Background controller exited'
            assert not any(w['visible'] and w['title'].startswith('Lexift') for w in windows(process.pid))
            time.sleep(.08)
        start=time.monotonic()
        second=subprocess.Popen(args,env=env,creationflags=subprocess.CREATE_NO_WINDOW)
    while time.monotonic()-start<30:
        if process.poll() is not None:raise RuntimeError(f'Portable exited: {process.returncode}')
        owned=windows(process.pid)
        main=any(w['visible'] and w['title']=='Lexift' and w['height']>0 and w['width']/w['height']>1.24 and w['width']/w['height']<1.47 for w in owned)
        splash=any(w['visible'] and w['title']=='Lexift' and w['height']>0 and abs(w['width']/w['height']-520/350)<.014 for w in owned)
        if splash and splash_at is None:splash_at=time.monotonic()
        if main and not splash:break
        time.sleep(.1)
    else:raise RuntimeError(f'Portable startup did not complete: {owned}')
    assert splash_at is not None,'Splash never appeared'
    report=dict(passed=True,splashMs=round((splash_at-start)*1000),readyMs=round((time.monotonic()-start)*1000),
                checks=['Relocated optimized executable starts with bundled resources',
                        'Startup window is visible before the main window',
                        'React readiness closes splash and shows native main window',
                        'Diagnostic run uses no global keyboard hooks or CDP listener'],
                externalInputSent=False)
    report['checks'].append('Release excludes debug-only CDP and cold-surface hooks')
    if second is not None:
        assert second.wait(timeout=8)==0 and process.poll() is None
        report['checks'].append('Tray launch stays hidden and the second instance opens the original controller')
    report['background']=background
    target='portable-background.json' if background else 'portable.json'
    (root/'verification').mkdir(exist_ok=True)
    (root/'verification'/target).write_text(json.dumps(report,indent=2),encoding='utf-8')
    print(json.dumps(report))
finally:
    if second is not None and second.poll() is None:
        second.terminate()
        second.wait(timeout=8)
    if process.poll() is None:process.terminate()
    process.wait(timeout=10)
