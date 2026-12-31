import hashlib,io,json,os,sys,tempfile,unittest
from pathlib import Path
from unittest.mock import patch, Mock
import ssl, urllib.error, urllib.request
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
class UpdateTLS(unittest.TestCase):
    """Exercise the release downloader with an isolated HTTPS transport."""
    @staticmethod
    def failure(code):
        reason = ssl.SSLCertVerificationError(1, 'Certificate verification failed')
        reason.verify_code = code
        return urllib.error.URLError(reason)

    def test_system_trust_is_used_first(self):
        opener = Mock()
        with patch.object(urllib.request, 'build_opener', return_value=opener) as build:
            update.open_url(update.API_URL)
        self.assertEqual(build.call_count, 1)
        context = build.call_args.args[0]._context
        self.assertTrue(context.check_hostname)
        self.assertEqual(context.verify_mode, ssl.CERT_REQUIRED)

    def test_chain_error_uses_independent_verified_context(self):
        for code in (2, 10, 20, 21):
            with self.subTest(code=code):
                opener = Mock()
                opener.open.side_effect = [self.failure(code), 'verified']
                with patch.object(urllib.request, 'build_opener', return_value=opener) as build:
                    self.assertEqual(update.open_url(update.API_URL), 'verified')
                self.assertEqual(build.call_count, 2)
                first, second = [call.args[0]._context for call in build.call_args_list]
                self.assertIsNot(first, second)
                for context in (first, second):
                    self.assertEqual(context.verify_mode, ssl.CERT_REQUIRED)
                    self.assertTrue(context.check_hostname)
                    self.assertGreater(context.cert_store_stats()['x509_ca'], 0)
                self.assertEqual([c.args[0].full_url for c in opener.open.call_args_list], [update.API_URL] * 2)
                redirect = build.call_args.args[1]
                with self.assertRaises(update.UpdateError):
                    redirect.redirect_request(None, None, 302, '', {}, 'https://example.org/untrusted')

    def test_non_chain_errors_never_retry(self):
        for err in [self.failure(62), self.failure(23), self.failure(18), urllib.error.URLError('offline')]:
            with self.subTest(reason=err.reason):
                opener = Mock()
                opener.open.side_effect = err
                with patch.object(urllib.request, 'build_opener', return_value=opener):
                    with self.assertRaises(urllib.error.URLError):
                        update.open_url(update.API_URL)
                self.assertEqual(opener.open.call_count, 1)

    def test_expired_chain_remains_rejected(self):
        opener = Mock()
        opener.open.side_effect = self.failure(10)
        with patch.object(urllib.request, 'build_opener', return_value=opener):
            with self.assertRaises(urllib.error.URLError):
                update.open_url(update.API_URL)
        self.assertEqual(opener.open.call_count, 2)


if __name__=='__main__':
    unittest.main()
