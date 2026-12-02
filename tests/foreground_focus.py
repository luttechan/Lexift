"""Run the production focus check against foreground-queue fixtures."""
import sys,unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'engine/module'))
import ime_windows as ime
class Foreground(unittest.TestCase):
 def test_cross_root_shell_focus_allowed(self):
  with patch.object(ime,'user32',SimpleNamespace(IsWindow=lambda _:True,GetForegroundWindow=lambda:10,GetAncestor=lambda *_:20)),patch.object(ime,'get_target_window',return_value=21):
   self.assertTrue(ime.target_is_foreground(21))
   self.assertFalse(ime.target_is_foreground(22))
 def test_closed_or_unfocused_target_refused(self):
  with patch.object(ime,'user32',SimpleNamespace(IsWindow=lambda _:False)):
   self.assertFalse(ime.target_is_foreground(21))
  with patch.object(ime,'user32',SimpleNamespace(IsWindow=lambda _:True,GetForegroundWindow=lambda:0)),patch.object(ime,'get_target_window',return_value=21):
   self.assertFalse(ime.target_is_foreground(21))
if __name__=='__main__':unittest.main()
