"""Exercise production candidate state without showing windows or typing."""
import ast,json,sys,unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
ROOT=Path(__file__).resolve().parents[1]
tree=ast.parse((ROOT/'engine/module/ime_inline.py').read_text(encoding='utf-8'))
names={'_show_desktop','desktop_ack','_read','_reject_selection','navigate'}
methods=[node for c in tree.body if isinstance(c,ast.ClassDef) for node in c.body if isinstance(node,ast.FunctionDef) and node.name in names]
ns={'tr':lambda text:text,'json':json};exec(compile(ast.Module(body=methods,type_ignores=[]),'ime_inline.py','exec'),ns)
class Candidates(unittest.TestCase):
 def fixture(self):
  self.frames=[];self.visibility=[];self.timers=[]
  return SimpleNamespace(desktop_frame=None,_shown_identity=None,_user_selected=False,desktop_revision=0,desktop_visible=False,visibility_changed=SimpleNamespace(emit=self.visibility.append),snapshot={'source':'와타시','hwnd':1,'serial':1},desktop_present=self.frames.append,presentation_timer=SimpleNamespace(start=lambda:self.timers.append('start'),stop=lambda:self.timers.append('stop')),presented=SimpleNamespace(emit=lambda text:None))
 def show(self,state):
  ns['_show_desktop'](state,{'kana':'わたし','candidates':['私']},[0],['私'],(1,state.snapshot['source']))
 def ack(self,state,revision):
  with patch.dict(sys.modules,ime_windows=SimpleNamespace(user32=SimpleNamespace(GetForegroundWindow=lambda:1))):ns['desktop_ack'](state,revision)
 def test_repeated_snapshot_keeps_pending_paint_ack(self):
  state=self.fixture();self.show(state);revision=state.desktop_revision
  for serial in range(2,1002):state.snapshot['serial']=serial;self.show(state)
  self.assertEqual(len(self.frames),1);self.assertEqual(state.desktop_frame['serial'],1001)
  self.ack(state,revision);self.assertTrue(state.desktop_visible);self.assertEqual(self.visibility,[True])
 def test_new_text_and_geometry_do_not_reuse_old_ack(self):
  state=self.fixture();self.show(state);old=state.desktop_revision
  state.snapshot.update(source='아리가토',serial=2);self.show(state)
  self.ack(state,old);self.assertFalse(state.desktop_visible)
  self.ack(state,state.desktop_revision);self.assertTrue(state.desktop_visible)
  state.snapshot['x']=150;self.show(state);self.assertGreater(state.desktop_revision,old+1)
 def test_batched_empty_snapshot_clears_committed_word(self):
  state=self.fixture();state._committed_identity=(1,'와타시');state.pending_commit=None
  state.enabled=False;state.paused=False;state.buffer=b'';state.debounce=SimpleNamespace(stop=lambda:None)
  state._hide=lambda:None;state.watcher_health=SimpleNamespace(start=lambda:None)
  rows=[{'event':'input','hwnd':1,'source':''},{'event':'input','hwnd':1,'source':'와타시','serial':3}]
  state.watcher=SimpleNamespace(readAllStandardOutput=lambda:''.join(json.dumps(row)+'\n' for row in rows).encode())
  ns['_read'](state,state.watcher);self.assertIsNone(state._committed_identity);self.assertEqual(state.snapshot['serial'],3)
class StaleSelection(unittest.TestCase):
 def test_late_selection_releases_reserved_keys_and_refreshes(self):
  events=[];refresh=[]
  state=SimpleNamespace(pending_commit=None,enabled=True,paused=False,snapshot={'source':'와타시'},visibility_changed=SimpleNamespace(emit=events.append),debounce=SimpleNamespace(start=lambda:refresh.append(True)),_hide=lambda:None,visible=lambda:False)
  state._reject_selection=lambda:ns['_reject_selection'](state)
  ns['navigate'](state,0x20)
  self.assertEqual(events,[False]);self.assertEqual(refresh,[True])
 def test_hidden_escape_does_not_restart_candidates(self):
  refresh=[];state=SimpleNamespace(visible=lambda:False,_reject_selection=lambda:refresh.append(True))
  ns['navigate'](state,0x1b);self.assertEqual(refresh,[])
 def test_inflight_replacement_keeps_its_guard(self):
  state=SimpleNamespace(pending_commit={'serial':1})
  ns['_reject_selection'](state)
class ConversionToggle(unittest.TestCase):
 def test_fast_deliberate_toggle_is_not_dropped(self):
  tree=ast.parse((ROOT/'engine/module/app.py').read_text(encoding='utf-8'))
  method=next(n for c in tree.body if isinstance(c,ast.ClassDef) for n in c.body if isinstance(n,ast.FunctionDef) and n.name=='_show_ime_panel')
  clock=iter([1.0,1.1]);ns={'time':SimpleNamespace(monotonic=lambda:next(clock)),'get_target_window':lambda:1,'target_is_foreground':lambda hwnd:True}
  exec(compile(ast.Module(body=[method],type_ignores=[]),'app.py','exec'),ns)
  mode=SimpleNamespace(enabled=False,language='ja')
  def toggle(language):mode.enabled=not mode.enabled;mode.language=language;return mode.enabled
  mode.toggle=toggle;notices=[];noop=lambda *args,**kwargs:None
  state=SimpleNamespace(_enabled=True,_stopping=False,_confirming_quit=False,features={'ja':True},_last_ime_toggle=0,_cancel_switch=noop,overlay=SimpleNamespace(_selection_revision=0,hide=noop),_korean_activation=SimpleNamespace(cancel=noop,activate=noop),tone_input=SimpleNamespace(cancel=noop),_show_conversion_notice=lambda lang,on:notices.append(on),_sound=noop)
  with patch.dict(sys.modules,ime_inline=SimpleNamespace(inline_mode=lambda:mode)):
   ns['_show_ime_panel'](state);ns['_show_ime_panel'](state)
  self.assertEqual(notices,[True,False])
if __name__=='__main__':unittest.main()
