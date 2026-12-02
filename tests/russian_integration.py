"""Exercise production shortcut routing and controller cycle without global hooks."""
import ast,itertools,sys,unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
R=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(R/'engine/module'))
from hotkeys_windows import HotkeyBinding,HotkeyGroup

class IntegratedRussian(unittest.TestCase):
 def test_all_enabled_feature_subsets_route_to_their_callback(self):
  callbacks=[lambda _,n=n:n for n in range(5)]
  for count in range(1,6):
   for enabled in itertools.combinations(range(5),count):
    entries=[(HotkeyBinding('caps','QACTR'[n]),callbacks[n]) for n in enabled]
    group=HotkeyGroup(entries)
    hook=group.hooks[0]
    self.assertEqual([hook.on_hotkey,hook.on_ime,hook.on_chinese,hook.on_traditional,hook.on_russian][:count],[callbacks[n] for n in enabled])
 def test_duplicate_and_tone_bindings_are_rejected(self):
  with self.assertRaises(RuntimeError):HotkeyGroup([(HotkeyBinding('caps','R'),None)]*2)
  with self.assertRaises(RuntimeError):HotkeyGroup([(HotkeyBinding('caps','1'),None)],on_tone=lambda *_:None)
 def test_controller_cycles_and_disabled_feature_does_nothing(self):
  tree=ast.parse((R/'engine/module/app.py').read_text(encoding='utf-8'))
  methods=[n for c in tree.body if isinstance(c,ast.ClassDef) for n in c.body if isinstance(n,ast.FunctionDef) and n.name in ('_show_russian_panel','_show_ime_panel')]
  ticks=iter([1.,2.,3.,4.]);ns={'time':SimpleNamespace(monotonic=lambda:next(ticks)),'get_target_window':lambda:1,'target_is_foreground':lambda _:True}
  exec(compile(ast.Module(body=methods,type_ignores=[]),'app.py','exec'),ns)
  mode=SimpleNamespace(enabled=False,language='ja')
  def toggle(language):
   mode.enabled=not (mode.enabled and mode.language==language);mode.language=language
   return mode.enabled
  mode.toggle=toggle;notices=[];activations=[];noop=lambda *a,**kw:None
  state=SimpleNamespace(_enabled=True,_stopping=False,_confirming_quit=False,features={'ru':True},_last_ime_toggle=0,_cancel_switch=noop,overlay=SimpleNamespace(_selection_revision=0,hide=noop),tone_input=SimpleNamespace(cancel=noop),_sound=noop,_show_conversion_notice=lambda lang,on:notices.append((lang,on)),_korean_activation=SimpleNamespace(cancel=noop,activate=lambda target,hangul:activations.append(hangul)))
  state._show_ime_panel=lambda hwnd,lang:ns['_show_ime_panel'](state,hwnd,lang)
  with patch.dict(sys.modules,ime_inline=SimpleNamespace(inline_mode=lambda:mode)):
   for _ in range(3):ns['_show_russian_panel'](state,1)
   state.features['ru']=False;ns['_show_russian_panel'](state,1)
  self.assertEqual(notices,[('ru_ko',True),('ru_en',True),('ru_en',False)])
  self.assertEqual(activations,[True,False])
if __name__=='__main__':unittest.main()
