"""Local conversions, keyboard recovery and settings. No access to application state."""
import sys
import unittest
import unicodedata
import random
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'engine/module'))
from custom_dictionary import CustomDictionary, validate
from desktop_options import DEFAULTS, update_options, prefer_reading, load_options
from text_tools import transform, from_keys, to_keys
from pinyin_tones import apply_tone

# Also used by the frozen IPC integration check.
PAIRS=[
 ('hangul','dkssudgktpdy, gksrmf!','안녕하세요, 한글!'),
 ('keys','안녕하세요, 한글!','dkssudgktpdy, gksrmf!'),
 ('hira','コーヒー ｶﾞｯﾂ','こーひー がっつ'),
 ('kata','こんにちは、とうきょう。','コンニチハ、トウキョウ。'),
 ('romaji','きょう、しんよう。まっちゃ、サッカー','kyou、shin\'you。matcha、sakkaa'),
 ('wideKana','ｶﾞｯﾂﾎﾟｰｽﾞ','ガッツポーズ'),
 ('narrowKana','ガッツポーズ','ｶﾞｯﾂﾎﾟｰｽﾞ'),
 ('wideAscii','aZ!1 ひ','ａＺ！１　ひ'),
 ('narrowAscii','ａＺ！１　ひ','aZ!1 ひ'),
 ('s2tw','学习汉语','學習漢語'),('t2s','學習漢語','学习汉语'),
 ('tones','Ni3 hao3, shi4jie4! nu:3 lü4','Nǐ hǎo, shìjiè! nǚ lǜ'),
 ('numbers','Nǐ hǎo, shìjiè! nǚ lǜ','Ni3 hao3, shi4jie4! nü3 lü4'),
 ('plain','nǚ3 hǎo, zhōngguó','nü hao, zhongguo'),
 ('bopomofo','nǐ hǎo ma5','ㄋㄧˇ ㄏㄠˇ ˙ㄇㄚ'),
 ('romanRu','Привет, мир! Щука','Privet, mir! Shchuka'),
 ('cyrillic','Privet, mir!','Привет, мир!'),
]

class Conversions(unittest.TestCase):
    def test_all_tools(self):
        for tool,source,target in PAIRS:
            with self.subTest(tool=tool):self.assertEqual(transform(tool,source),target)
    def test_reversible_all_hangul(self):
        alphabet=''.join(chr(n) for n in range(0xac00,0xd7a4))
        for char in alphabet:
            self.assertEqual(from_keys(to_keys(char)),char)
        randomizer=random.Random(150)
        for _ in range(300):
            line=''.join(randomizer.choices(alphabet,k=80))
            self.assertEqual(from_keys(to_keys(line)),line)
        for line in ('읽었어요','밝고 맑은 날','앉았다','쌍자음과 겹받침','꽃잎, 왜? 값이 123.'):
            self.assertEqual(from_keys(to_keys(line)),line)
    def test_kana_preserve_other_scripts(self):
        self.assertEqual(transform('hira','Ｋ ① 한글 ガ'),'Ｋ ① 한글 が')
        self.assertEqual(transform('wideKana','Ａ ｳﾞ ①'),'Ａ ヴ ①')
        self.assertEqual(transform('narrowKana','ぱパヴ'),'ぱﾊﾟｳﾞ')
    def test_tone_placement(self):
        for word,tone,output in [('hao',3,'hǎo'),('liu',2,'liú'),('gui',3,'guǐ'),
            ('nǐhǎo',4,'nǐhào'),('lv',4,'lǜ'),('nü',0,'nü'),('ke',1,'kē'),('ke',2,'ké'),
            ('ke',3,'kě'),('ke',4,'kè'),('lüe',4,'lüè'),('GUO',2,'GUÓ'),('nǐhǎo',0,'nǐhao'),
            ('Xi\'an',1,"Xi'ān"),('xiàn',4,'xiàn'),('hng',3,'hňg'),('nǚren',2,'nǚrén')]:
            with self.subTest(word=word):self.assertEqual(apply_tone(word,tone),output)
    def test_pinyin_passthrough(self):
        for word in ('','not#','너','word\n','data:','a:b','example.com','🎵'):
            self.assertEqual(apply_tone(word,3),word)
    def test_errors(self):
        for tool,text in [('unknown','abc'),('plain',None),('s2tw','a'*4097),('hira','a\0b')]:
            with self.assertRaises(ValueError):transform(tool,text)

class Options(unittest.TestCase):
    def test_schema_and_roundtrip(self):
        import json
        class Store:
            def value(self,*args):return json.dumps(dict(theme='dark',candidateSize=77,wrap='false',bad=1))
        self.assertEqual(load_options(Store()),dict(DEFAULTS,theme='dark'))
        for invalid in [None,{'wrap':'yes'},{'candidateRows':True},{'japaneseFirst':'invalid'},{'cache':1},{'unknown':0}]:
            with self.assertRaises(ValueError):update_options(DEFAULTS,invalid)
        self.assertEqual(update_options(DEFAULTS,DEFAULTS),DEFAULTS)
    def test_kana_order_no_cache_changes(self):
        raw=dict(candidates=['私','わたし'],kana='わたし',readings=['わたし','わたし'])
        self.assertEqual(prefer_reading('ja',raw,dict(japaneseFirst='hira'))['candidates'],['わたし','私'])
        self.assertEqual(prefer_reading('ja',raw,dict(japaneseFirst='kata'))['candidates'],['ワタシ','私','わたし'])
        self.assertEqual(prefer_reading('ja',raw,DEFAULTS)['candidates'],['私','わたし'])
    def test_chinese_pinyin(self):
        raw=dict(candidates=['你好','你号'],kana='ni hao',readings=['ni hao','ni hao'])
        self.assertEqual(prefer_reading('zh',raw,dict(pinyinCandidate=True))['candidates'],['你好','ni hao','你号'])
    def test_quoted_cyrillic(self):
        for source,expected in [('"Privet mir!"','"Привет мир!"'),("'Privet mir'","'Привет мир'"),
                               ("zhizn'","жизнь"),("sem’ya","семья"),("I͡u","Ю")]:
            self.assertEqual(transform('cyrillic',source),expected)
        self.assertEqual(transform('cyrillic','Privet! '*512),'Привет! '*512)
    def test_ru_dictionary(self):
        class Store:
            def value(self,*args):return '[]'
        d=CustomDictionary(Store())
        d._install(validate([dict(language='ru_en',keyword='Privet',text='Привет!'),dict(language='ru_ko',keyword='프리벳',text='привет')]))
        self.assertEqual(d.lookup('ru_en','PRIVET'),'Привет!')
        self.assertEqual(d.lookup('ru_ko',unicodedata.normalize('NFD','프리벳')),'привет')
        with self.assertRaises(ValueError):validate([dict(language='ru_en',keyword=s,text='a') for s in ['One','ONE']])
        for key in ('1','한글','  ','-','one two'):
            with self.assertRaises(ValueError):validate([dict(language='ru_en',keyword=key,text='a')])

if __name__=='__main__':unittest.main(verbosity=2)
