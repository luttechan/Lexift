"""Late cancellation replies must not kill an idle Japanese engine."""
import json,sys
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
root=Path(__file__).resolve().parents[1]
sys.path[:0]=[str(root/'engine/module'),str(root.parent/'.builddeps')]
from PySide6.QtCore import QCoreApplication
from ime_query_client import QueryClient
app=QCoreApplication([])
client=QueryClient(root/'engine/lab/ime_candidate_host.exe')
real_process=client.process
errors=[];results=[]
client.failed.connect(errors.append);client.result.connect(lambda *args:results.append(args))
client.serial=5;client.pending=None;client.ready=True
client.process=SimpleNamespace(readAllStandardOutput=lambda:json.dumps(dict(id=5,candidates=[])).encode()+b'\n')
client._read()
assert not errors and not results and not client.closed
client.pending=(5,'켄카오')
client.process=SimpleNamespace(readAllStandardOutput=lambda:json.dumps(dict(id=5,source='켄카오',kana='けんかお',kana_variants=['けんかお','けんかを'],candidates=['県顔','喧嘩を'],readings=['けんかお','けんかを'])).encode()+b'\n')
client._read()
assert results[0][1]['candidates'][0]=='喧嘩を' and client.pending is None
client.process=real_process;client.stop()
print('PASS late cancelled reply ignored; active normalized result delivered')
