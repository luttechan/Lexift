"""Measure a private TSF dictionary warm-up without starting an input watcher."""
import sys, json, time, statistics
from pathlib import Path
from PySide6.QtCore import QCoreApplication
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'engine/module'))
from ime_inline import InlineMode
from desktop_options import DEFAULTS
qt=QCoreApplication([])
mode=InlineMode()
mode.desktop_present=lambda frame:None
mode.options={**DEFAULTS,'preloadJapanese':False}
mode.warm_japanese()
assert not mode.engines
mode.options=DEFAULTS.copy()
def wait(predicate,seconds=12):
    until=time.monotonic()+seconds
    while not predicate() and time.monotonic()<until:
        qt.processEvents()
        time.sleep(.001)
    assert predicate()
try:
    start=time.perf_counter()
    mode.warm_japanese()
    client=mode.engines['ja']
    wait(lambda:client.closed or client.ready and client.pending is None)
    warm_ms=round((time.perf_counter()-start)*1000)
    assert not client.closed and client.ready and not client.shared_desktop
    assert mode.watcher is None and not mode.enabled and not mode.query and not mode.last_query
    assert not mode.cache and mode.idle_release.isActive()
    results=[];times=[]
    client.result.connect(lambda n,data:results.append((n,data)))
    for word in ('야마토','고치소-사마','와타시','치지마리마스','모요-데스','켄카오','모노즈쿠리','고라이힌노미나사마'):
        t=time.perf_counter()
        serial=client.request(word)
        wait(lambda:results and results[-1][0]==serial)
        elapsed=round((time.perf_counter()-t)*1000,1)
        assert results[-1][1]['source']==word and results[-1][1]['candidates']
        times.append(dict(source=word,first_ms=elapsed))
    client.cancel()
    mode._release_idle()
    assert not mode.engines
    wait(lambda:client.closed)
    for _ in range(100):qt.processEvents();time.sleep(.002)
    out=dict(passed=True,background_ms=warm_ms,queries=times,median_first_ms=statistics.median(row['first_ms'] for row in times),
             shared_desktop=False,input_watcher=False)
    (ROOT/'verification'/'warm-queries.json').write_text(json.dumps(out,ensure_ascii=False,indent=2),encoding='utf-8')
    print(out)
finally:
    mode.shutdown()
