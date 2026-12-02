"""Standalone engine fixture. No Caps hooks; only the selected empty test HWND."""
import json,logging,os,sys,threading
from pathlib import Path
R=Path(__file__).resolve().parents[1];W=R.parent
sys.path[:0]=[str(R/'engine/module'),str(W/'.security-builddeps'),str(W/'.builddeps')]
from PySide6.QtCore import QObject,QTimer,Signal
from PySide6.QtGui import QGuiApplication
import ime_inline
from ime_windows import user32,get_target_window
from korean_activation import KoreanInputActivator
target=int(sys.argv[1]);reader=Path(sys.argv[2]).resolve()
os.environ['LEXIFT_TEST_TARGET_HWND']=str(target)
qt=QGuiApplication([])
ime_inline.host_path=lambda:reader
mode=ime_inline.InlineMode();activator=KoreanInputActivator()
last_frame=None
trace=(R/'verification/live-input.jsonl').open('a',encoding='utf-8')
def emit(event,**data):
 line=json.dumps(dict(event=event,pid=os.getpid(),**data),ensure_ascii=False)
 trace.write(line+'\n');trace.flush();print(line,flush=True)
class Log(logging.Handler):
 def emit(self,record):emit('log',message=self.format(record))
logging.getLogger().setLevel(logging.INFO);logging.getLogger().addHandler(Log())
def frame(value):
 global last_frame
 last_frame=dict(value);emit('frame',frame=value)
 if value.get('visible'):
  revision=value['revision'];QTimer.singleShot(0,lambda:mode.desktop_ack(revision))
mode.desktop_present=frame
mode.failed.connect(lambda message:emit('error',message=message))
activator.finished.connect(lambda ok:emit('input-mode',success=ok))
class Requests(QObject):received=Signal(dict)
requests=Requests()
def dispatch(data):
 try:
  action=data['action']
  if action=='quit':mode.shutdown();QTimer.singleShot(700,qt.quit);return
  if action=='state':
   emit('state',enabled=mode.enabled,language=mode.language,snapshot=mode.snapshot,frame=last_frame,replace=mode.last_replace,diagnostic=getattr(mode,'_input_diagnostic',None));return
  if user32.GetForegroundWindow()!=target:raise RuntimeError('Fixture is not foreground')
  if action=='mode':
   language=data.get('language','ja')
   if mode.enabled:mode.close()
   mode.toggle(language)
   mode.watcher.readyReadStandardError.connect(lambda:emit('keys',trace=bytes(mode.watcher.readAllStandardError()).decode('utf-8','replace')))
   activator.activate(get_target_window(),hangul=language!='ru_en')
   emit('mode',language=language)
  elif action=='pick':mode.desktop_pick(mode.desktop_revision,int(data.get('row',0)))
  elif action=='key':mode.navigate(int(data['key']))
  else:raise ValueError('Unknown test action')
 except Exception as error:emit('error',message=str(error))
requests.received.connect(dispatch)
command_path=R/'verification/live-command.json'
command_seen=None
def poll_command():
 global command_seen
 try:
  stamp=command_path.stat().st_mtime_ns
  if stamp!=command_seen:
   command_seen=stamp
   dispatch(json.loads(command_path.read_text(encoding='utf-8-sig')))
 except FileNotFoundError:pass
 except Exception as error:emit('error',message=str(error))
command_timer=QTimer();command_timer.timeout.connect(poll_command);command_timer.start(150)
def read():
 for line in sys.stdin:
  try:requests.received.emit(json.loads(line))
  except ValueError:pass
 requests.received.emit(dict(action='quit'))
threading.Thread(target=read,daemon=True).start()
qt.aboutToQuit.connect(mode.shutdown)
emit('ready',target=target)
qt.exec()
