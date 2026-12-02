import ast,io,logging,os,sys,tempfile,unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
R=Path(__file__).resolve().parents[1]
tree=ast.parse((R/'engine/module/app.py').read_text(encoding='utf-8'))
method=next(n for n in tree.body if isinstance(n,ast.FunctionDef) and n.name=='setup_logging')
from logging.handlers import RotatingFileHandler
ns=dict(logging=logging,RotatingFileHandler=RotatingFileHandler,Path=Path,os=os)
exec(compile(ast.Module(body=[method],type_ignores=[]),'app.py','exec'),ns)
class LoggingRecovery(unittest.TestCase):
 def test_existing_stream_handler_does_not_disable_file_logging(self):
  root=logging.getLogger();saved=root.handlers[:];level=root.level
  root.handlers=[logging.StreamHandler(io.StringIO())]
  try:
   with tempfile.TemporaryDirectory() as folder,patch.dict(os.environ,LOCALAPPDATA=folder),patch.dict(sys.modules,update_apply=SimpleNamespace(is_elevated=lambda:False),update_core=SimpleNamespace(plain_path=lambda p:p,UpdateError=RuntimeError)):
    ns['setup_logging']();ns['setup_logging']();root.info('inline diagnostic marker')
    owned=[h for h in root.handlers if getattr(h,'_lexift_log',False)]
    self.assertEqual(len(owned),1);owned[0].flush()
    self.assertIn('inline diagnostic marker',(Path(folder)/'Lexift/lexift.log').read_text(encoding='utf-8'))
    owned[0].close()
  finally:root.handlers=saved;root.setLevel(level)
if __name__=='__main__':unittest.main()
