import sys
from pathlib import Path
root=Path(__file__).resolve().parents[1];sys.path[:0]=[str(root/'engine/module'),str(root.parent/'.builddeps')]
from PySide6.QtCore import QCoreApplication,QObject,QEvent
from russian_query_client import RussianQueryClient
app=QCoreApplication([]);client=RussianQueryClient();rows=[];client.result.connect(lambda serial,data:rows.append((serial,data)))
client.request('pri','ru_en');client.request('privet','ru_en');app.processEvents()
assert len(rows)==1 and rows[0][0]==2 and rows[0][1]['candidates']==['привет']
client.request('cancelled','ru_en');client.cancel();app.processEvents();assert len(rows)==1
client.request('프리벳','ru_ko');app.processEvents();assert rows[-1][1]['candidates'][0]=='привет' and rows[-1][1]['output_mode']=='ru_ko'
client.request('vse','ru_en');app.processEvents();assert rows[-1][1]['candidates']==['все','всё']
client.stop();client.request('privet','ru_en');app.processEvents();assert len(rows)==3
print('PASS Russian latest-request, cancellation, input-source switching, stop')

parent=QObject()
for _ in range(100):
    transient=RussianQueryClient(parent);transient.stop()
    QCoreApplication.sendPostedEvents(None,QEvent.Type.DeferredDelete)
assert not parent.children()
print('PASS 100 Russian client shutdowns release parent-owned objects')
