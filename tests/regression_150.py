"""Behavioural comparisons with the 1.4.1 source. Does not type or access user settings."""
import os, sys, unittest, json
from pathlib import Path
from types import SimpleNamespace as NS
from unittest.mock import patch
HERE=Path(__file__).resolve().parents[1]
BASE=Path(os.getenv("LEXIFT_TEST_ROOT",HERE))
sys.path[:0]=[str(BASE/'engine'/'module'), str(BASE/'engine')]
from pinyin_tones import apply_tone
from russian_reading import candidates
from custom_dictionary import validate, CustomDictionary
from layout_profiles import LayoutInfo, installed_slots, needs_first_run_setup, sanitized_slots
from japanese_normalization import normalize_candidates
from hotkeys_windows import HotkeyBinding
from PySide6.QtCore import QCoreApplication
app=QCoreApplication.instance() or QCoreApplication([])
from ime_inline import InlineMode
from desktop_selector import DesktopSelector

def rejects(fn,*args):
    try: fn(*args)
    except ValueError: return True
    return False

class DataRegression(unittest.TestCase):
    def test_pinyin_colon_offsets(self):
        self.assertEqual(apply_tone('nu:hao',3),'nühǎo')
    def test_pinyin_prefixed_tone_unchanged(self):
        self.assertEqual(apply_tone('nǐlu:e',4),'nǐlüè')
    def test_pinyin_non_syllable_punctuation(self):
        self.assertEqual(apply_tone('hao:',2),'hao:')
    def test_pinyin_no_rewrite_foreign_vowel(self):
        self.assertEqual(apply_tone('a vee',2),'a vee')
    def test_russian_preserve_quotes(self):
        self.assertEqual(candidates('"Privet"','en')[0],'"Привет"')
    def test_russian_acute_mark(self):
        self.assertIn('приве́т',candidates('privét','en'))
    def test_russian_surname_transcription(self):
        self.assertIn('Чайковский',candidates('Tchaikovsky','en'))
    def test_russian_sign_before_iotated(self):
        self.assertIn('подъезд',candidates('podyezd','en'))
    def test_shortcut_alias_does_not_bypass_collision(self):
        self.assertTrue(rejects(HotkeyBinding,'ctrl_alt','F01') or HotkeyBinding('ctrl_alt','F01')==HotkeyBinding('ctrl_alt','F1'))
    def test_legacy_32bit_profile(self):
        layouts=[LayoutInfo('0000000004120412',0x412,'k','ko','korean','한')]
        slots=[dict(hkl='04120412',mode='ko_latin',name='Latin')]
        self.assertFalse(needs_first_run_setup(slots,layouts))
        self.assertEqual(installed_slots(slots,layouts),[dict(slots[0],hkl=layouts[0].hkl)])
    def test_legacy_sign_extension(self):
        layouts=[LayoutInfo('FFFFFFFFE0010411',0x411,'j','ja','japanese','あ')]
        slots=[dict(hkl='E0010411',mode='ja_katakana_half',name='Half')]
        self.assertEqual(installed_slots(slots,layouts)[0]['name'],'Half')
    def test_nonhex_hkl_rejected(self):
        self.assertFalse(sanitized_slots([dict(hkl='-1',name='bad',mode='default')]))
    def test_none_slot_name(self):
        self.assertFalse(sanitized_slots([dict(hkl='00000409',name=None,mode='default')]))
    def test_dictionary_null_not_literal_None(self):
        self.assertTrue(rejects(validate,[dict(keyword='나',language='ja',text=None)]))
    def test_dictionary_invalid_oversize_wire(self):
        # A valid-looking batch must not make get_state exceed the IPC frame ceiling.
        entries=[dict(keyword='카'+chr(44032+i),language='ja',text='😀'*4096) for i in range(1000)]
        self.assertTrue(rejects(validate,entries))
    def test_dictionary_invalid_control(self):
        self.assertTrue(rejects(validate,[dict(keyword='나',language='ja',text='A\x1bB')]))
    def test_japanese_supplementary_kanji(self):
        result=normalize_candidates(dict(kana='よしお',kana_variants=['よしを'],candidates=['よしお','𠮷を'],readings=['よしお','よしを']))
        self.assertEqual(result['candidates'][0],'𠮷を')
    def test_japanese_missing_readings(self):
        data=normalize_candidates(dict(kana='あ',kana_variants=['あ'],candidates=['亜','仮名'],readings=None))
        self.assertEqual(data['readings'],['あ','あ'])
    def test_japanese_compat_repeat_marker(self):
        result=normalize_candidates(dict(kana='ひとびとお',kana_variants=['ひとびとを'],candidates=['人々尾','人々を'],readings=['ひとびとお','ひとびとを']))
        self.assertEqual(result['candidates'][0],'人々を')

class InlineRegression(unittest.TestCase):
    def setUp(self):
        self.m=m=InlineMode()
        m.language='ja';m.enabled=True;m.desktop_present=lambda frame:None
        m.snapshot=dict(source='나',hwnd=11,serial=1,kana='な',x=1,y=1)
        m.watcher=NS(readAllStandardOutput=lambda: b'',write=lambda msg:len(msg))
        m.desktop_frame=dict(values=['名','菜'],readings=['な','な'],row=0,visible=True,
                             revision=1,serial=1,source='나',hwnd=11)
        m.desktop_revision=1;m.desktop_visible=True;m._shown_identity=(11,'나')
        self.fg=patch('ime_windows.user32.GetForegroundWindow',return_value=11)
        self.fg.start()
    def tearDown(self):
        self.fg.stop()
        self.m.watcher=None;self.m.query=None;self.m.close();self.m.deleteLater()
    def feed(self, *rows):
        self.m.watcher.readAllStandardOutput=lambda:''.join(json.dumps(row)+'\n' for row in rows).encode()
        self.m._read(self.m.watcher)
    def test_escape_survives_geometry_only_snapshot(self):
        m=self.m;m.navigate(27)
        self.feed(dict(m.snapshot,serial=2,x=35,event='input'))
        self.assertIsNone(m.desktop_frame)
    def test_focus_change_clears_unacknowledged_popup(self):
        m=self.m;m.desktop_visible=False
        with patch('ime_windows.user32.GetForegroundWindow',return_value=12):
            m._check_focus()
        self.assertIsNone(m.desktop_frame)
    def test_pause_invalidates_native_serial(self):
        m=self.m;m.set_paused(True);m.set_paused(False)
        self.assertFalse(m.snapshot.get('source'))
    def test_write_failure_releases_guard(self):
        m=self.m;m.watcher.write=lambda _:-1;m.watcher.kill=lambda:None
        m.commit()
        self.assertIsNone(m.pending_commit)
    def test_mode_close_clears_pause(self):
        m=self.m;m.paused=True;m.watcher=None;m.close()
        self.assertFalse(m.paused)
    def test_deduplicate_first_reading(self):
        m=self.m;m.query=object()
        m._queried(m.query,dict(kana='な',source='나',candidates=['名','名'],readings=['な','めい']))
        self.assertEqual(m.desktop_frame['readings'][0],'な')
    def test_repaint_duplicate_ack_not_a_second_visibility_transition(self):
        m=self.m;m.desktop_visible=False;vis=[]
        m.visibility_changed.connect(vis.append);m.desktop_ack(1);m.desktop_ack(1)
        self.assertEqual(vis,[True])
    def test_stale_click_cannot_select_different_row(self):
        m=self.m;m.desktop_visible=False;m.desktop_pick(1,1)
        self.assertIsNotNone(m.desktop_frame)
        self.assertEqual(m.desktop_frame['row'],0)
    def test_selection_removed_by_delayed_result(self):
        m=self.m;m._user_selected=True;m.desktop_frame['row']=1
        m._show(dict(kana='な',candidates=['那','名']))
        self.assertFalse(m._user_selected)
    def test_new_session_does_not_keep_stale_last_query(self):
        m=self.m;m.last_query={'data':{'source':'나'}};m.watcher.kill=lambda:None
        m._engine_failed('retry')
        self.assertIsNone(m.last_query)
    def test_input_after_queued_replacement_not_discarded(self):
        m=self.m;m.commit()
        self.feed(dict(m.snapshot,event='input',serial=2,source='가',kana='が'),
                  dict(event='replace',serial=1,success=True))
        self.assertEqual(m.snapshot['source'],'가')
    def test_coordinate_change_nonvalid_snapshot_is_hidden(self):
        m=self.m
        self.feed(dict(m.snapshot,event='input',serial=2,source='가',kana='が',hwnd=12))
        self.assertIsNone(m.desktop_frame)

class SelectorRegression(unittest.TestCase):
    def test_width_escape_restores_previous_keyboard_slot(self):
        with patch('desktop_selector.available_layouts',return_value=[NS(hkl='1'),NS(hkl='2')]):
            s=DesktopSelector(lambda *_:None)
            slots=[dict(hkl='1',name='1',mode='default'),dict(hkl='2',name='2',mode='ja_katakana_ask')]
            s.open(slots,0);s.navigate_virtual_key(0x27);s.navigate_virtual_key(13);s.navigate_virtual_key(27)
            self.assertEqual(s.index,1);s.hide()
    def test_open_selector_does_not_keep_deleted_slots(self):
        with patch('desktop_selector.available_layouts',return_value=[NS(hkl='1')]):
            s=DesktopSelector(lambda *_:None)
            slot=dict(hkl='1',name='One',mode='default')
            s.open([slot],0);s.prepare_slots([dict(slot,name='Two')])
            self.assertTrue(not s.isVisible() or s.frame()['items'][0]['slot']['name']=='Two');s.hide()
if __name__=='__main__':
    unittest.main(verbosity=2)
