import sys,unittest,unicodedata
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'engine/module'))
from russian_reading import candidates
class Russian(unittest.TestCase):
 def test_english_phonetic(self):
  for word,expected in {'privet':'привет','spasibo':'спасибо','ya lyublyu tebya':'я люблю тебя','Rossiya':'Россия','Dmitriy':'Дмитрий',"zhizn'":'жизнь','shchuka':'щука','Yekaterina':'Екатерина','ĭ':'й','ë':'ё'}.items():
   with self.subTest(word=word):self.assertEqual(candidates(word,'en')[0],expected)
 def test_hangul_and_orthographic_alternatives(self):
  for word,expected in {'프리벳':'привет','스파시바':'спасибо','모스크바':'москва','하라쇼':'хорошо','네트':'нет','야 류블류':'я люблю','블라디미르':'владимир'}.items():
   with self.subTest(word=word):self.assertIn(expected,candidates(word,'ko'))
 def test_decomposed_hangul(self):self.assertEqual(candidates(unicodedata.normalize('NFD','프리벳'))[0],'привет')
 def test_spacing_punctuation_and_case(self):self.assertEqual(candidates('PRIVET, mir!','en')[0],'ПРИВЕТ, мир!')
 def test_latin_variants(self):
  for word,expected in {'vse':['все','всё'],'VSYO':['ВСЁ','ВСЕ'],'Ves':['Вес','Весь'],'vse nebo':['все небо','всё небо','все нёбо','всё нёбо']}.items():
   with self.subTest(word=word):self.assertEqual(candidates(word,'en'),expected)
 def test_invalid_input_and_bounds(self):
  for text,source in [('a'*257,'en'),(None,'ko'),('abc','other')]:
   with self.assertRaises(ValueError):candidates(text,source)
  self.assertEqual(candidates('   '),[]);self.assertLessEqual(len(candidates('블라디미르')),12)
if __name__=='__main__':unittest.main()
