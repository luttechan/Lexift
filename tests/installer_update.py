import hashlib,io,json,os,sys,tempfile,unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'engine/module'))
import installer_update as update
class InstallerTests(unittest.TestCase):
 def setUp(self):
  self.payload=b'MZ-test-installer';self.name='Lexift-1.2.2-Setup-x64.exe'
  self.asset=dict(name=self.name,browser_download_url='https://github.com/luttechan/Lexift/releases/download/v1.2.2/'+self.name,size=len(self.payload),digest='sha256:'+hashlib.sha256(self.payload).hexdigest())
  self.release=dict(draft=False,prerelease=False,tag_name='v1.2.2',html_url='https://github.com/luttechan/Lexift/releases/tag/v1.2.2',assets=[self.asset])
 def open(self,url):return io.BytesIO(json.dumps(self.release).encode() if url==update.API_URL else self.payload)
 def test_verified_download(self):
  with tempfile.TemporaryDirectory() as folder,patch.dict(os.environ,LOCALAPPDATA=folder),patch.object(update,'open_url',self.open):
   progress=[]
   result=update.prepare('1.2.1',progress.append,allow_current=True)
   self.assertEqual(Path(result['path']).read_bytes(),self.payload)
   self.assertTrue(result['available'])
   self.assertEqual(progress,[0,99,100])
 def test_current_version_does_not_install(self):
  with patch.object(update,'open_url',self.open):
   self.assertFalse(update.check('1.2.2')[0]['available'])
   with self.assertRaises(update.UpdateError):update.prepare('1.2.2')
   self.assertNotIn('path',update.prepare('1.2.2',allow_current=True))
 def test_wrong_host_rejected(self):
  self.asset['browser_download_url']='https://example.com/'+self.name
  with patch.object(update,'open_url',self.open),self.assertRaises(update.UpdateError):update.check('1.2.1')
 def test_hash_mismatch_cleans_download(self):
  self.asset['digest']='sha256:'+'0'*64
  with tempfile.TemporaryDirectory() as folder,patch.dict(os.environ,LOCALAPPDATA=folder),patch.object(update,'open_url',self.open):
   progress=[]
   with self.assertRaises(update.UpdateError):update.prepare('1.2.1',progress.append,allow_current=True)
   self.assertFalse(list(Path(folder).rglob('*.exe')))
   self.assertNotIn(100,progress)
 def test_oversize_rejected(self):
  self.asset['size']=1
  with tempfile.TemporaryDirectory() as folder,patch.dict(os.environ,LOCALAPPDATA=folder),patch.object(update,'open_url',self.open):
   with self.assertRaises(update.UpdateError):update.prepare('1.2.1')
if __name__=='__main__':unittest.main()
