from PySide6.QtCore import QObject,QTimer,Signal
from russian_reading import candidates
class RussianQueryClient(QObject):
    result=Signal(int,dict)
    failed=Signal(str)
    def __init__(self,parent=None):
        super().__init__(parent);self.serial=0;self.closed=False;self.pending=None
        self.timer=QTimer(self);self.timer.setSingleShot(True);self.timer.timeout.connect(self._deliver)
    def start(self):pass
    def request(self,text,language='ru_ko'):
        if self.closed:return
        self.serial+=1;self.pending=(text,language);self.timer.start(0);return self.serial
    def _deliver(self):
        if self.closed or self.pending is None:return
        text,language=self.pending;self.pending=None
        try:
            values=candidates(text,'en' if language=='ru_en' else 'ko')
            self.result.emit(self.serial,dict(source=text,kana=values[0] if values else text,candidates=values,readings=values,output_mode=language))
        except ValueError as error:self.result.emit(self.serial,dict(source=text,error=str(error),output_mode=language))
    def cancel(self):self.serial+=1;self.pending=None;self.timer.stop()
    def stop(self):
        if self.closed:return
        self.cancel();self.closed=True;self.deleteLater()
