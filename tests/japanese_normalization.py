import sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'engine/module'))
from japanese_normalization import normalize_candidates
class Japanese(unittest.TestCase):
 def test_real_compound_guesses_do_not_bury_particle(self):
  data=dict(kana='けんかお',kana_variants=['けんかお','けんかを'],candidates=['県顔','件顔','県かを','県下を','喧嘩を','ケンカオ'],readings=['けんかお']*2+['けんかを']*3+['けんかお'])
  result=normalize_candidates(data)
  self.assertLess(result['candidates'].index('喧嘩を'),result['candidates'].index('県顔'))
  self.assertEqual(result['candidates'][:2],['県下を','喧嘩を'])
 def test_particle_candidate_visible_ahead_of_unconverted_tail(self):
  data=dict(source='켄카오',kana='けんかお',kana_variants=['けんかお','けんかを'],candidates=['けんかお','県かお','兼かお','喧嘩を'],readings=['けんかお']*3+['けんかを'])
  result=normalize_candidates(data);self.assertEqual(result['candidates'][0],'喧嘩を');self.assertEqual(result['readings'][0],'けんかを');self.assertEqual(result['source'],'켄카오')
 def test_real_literal_noun_retains_priority(self):
  for kana,literal,variant in [('かお','顔','課を'),('しお','塩','詩を'),('わたしのかお','私の顔','私の課を')]:
   data=dict(kana=kana,kana_variants=[kana,kana[:-1]+'を'],candidates=[literal,kana,variant],readings=[kana,kana,kana[:-1]+'を'])
   self.assertEqual(normalize_candidates(data)['candidates'][0],literal)
 def test_partial_address_keeps_full_clause_and_original(self):
  for source,reading,variant in [('ご来賓のみな様','ごらいひんのみなさま','ご来賓の皆様'),('同窓生のみなさんへ','どうそうせいのみなさんへ','同窓生の皆さんへ'),('みなさま、','みなさま、','皆様、')]:
   output=normalize_candidates(dict(candidates=[source],kana=reading))
   self.assertEqual(output['candidates'],[variant,source])
   self.assertEqual(output['readings'],[reading,reading])
   self.assertEqual(normalize_candidates(output),output)
  for text in ('みなさまざま','南のみなみ','みなさんご'):
   self.assertEqual(normalize_candidates(dict(candidates=[text],kana=text))['candidates'],[text])
 def test_unconverted_katakana_does_not_bury_noun_particle(self):
  result=normalize_candidates(dict(kana='けんかお',kana_variants=['けんかを'],candidates=['ケン顔','喧嘩を'],readings=['けんかお','けんかを']))
  self.assertEqual(result['candidates'][0],'喧嘩を')
 def test_width_and_katakana_normalize_for_comparison_only(self):
  data=dict(kana='ｹﾝｶｵ',kana_variants=['ケンカヲ'],candidates=['ｹﾝｶｵ','喧嘩を'],readings=['ケンカオ','ケンカヲ'])
  self.assertEqual(normalize_candidates(data)['candidates'],['喧嘩を','ｹﾝｶｵ'])
if __name__=='__main__':unittest.main()
