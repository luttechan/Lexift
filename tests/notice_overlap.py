import os,sys,json
from pathlib import Path
root=Path(__file__).resolve().parents[1];sys.path[:0]=[str(root/'engine'),str(root/'engine/module'),str(root.parent/'.builddeps')]
from PySide6.QtCore import QCoreApplication,QTimer
from desktop_surfaces import Notices
app=QCoreApplication([]);frames=[];checks=[];n=Notices(lambda label,frame:frames.append((label,frame)))
n.show('Caps Lock ON','caps','center',500)
n.ack(n.revision)
def replacement():
 n.show('message','notification','corner',800)
 n.ack(n.revision)
QTimer.singleShot(300,replacement)
QTimer.singleShot(400,lambda:n.hide('caps'))
def check_middle():
 checks.append(n.kind=='notification' and frames[-1][1]['visible'])
QTimer.singleShot(650,check_middle)
def finish():
 assert n.kind is None and frames[-1][1]['visible']==False
 assert len(frames)==3,frames
 assert frames[0][1]['duration']==500 and frames[1][1]['duration']==800
 print(json.dumps({'passed':True,'checks':['replaced caps timer does not close new notification','kind-specific hide does not close replacement','notification expires after overlap','duration included for native expiry']}));app.quit()
QTimer.singleShot(1400,finish);QTimer.singleShot(4000,app.quit);app.exec()
assert checks==[True] and n.kind is None and len(frames)==3 and not frames[-1][1]['visible']

# A Caps key-release notice must not erase a chord's conversion status.
frames.clear();n.show('ON','conversion','bottom',1500)
revision=n.revision;n.show('Caps Lock OFF','caps','center',500)
assert n.revision==revision and len(frames)==1 and n.kind=='conversion'
n.show('OFF','conversion','bottom',1500)
assert n.revision==revision+1 and frames[-1][1]['text']=='OFF'
n.hide();assert not frames[-1][1]['visible']
print('PASS conversion status survives Caps release, and a new toggle replaces it')
n.show('cold window','caps','center',500)
assert n.timer.remainingTime()>500 and not n.presented
old=n.revision-1;n.ack(old)
assert not n.presented
n.ack(n.revision)
assert n.presented and 0<n.timer.remainingTime()<=550
remaining=[]
def repeated_ack():
 before=n.timer.remainingTime();n.ack(n.revision)
 remaining.append(n.timer.remainingTime()<=before+10)
QTimer.singleShot(200,repeated_ack)
QTimer.singleShot(750,app.quit);app.exec()
assert remaining==[True] and n.kind is None
print('PASS cold-window delivery waits for acknowledgement; retries do not extend its lifetime')
