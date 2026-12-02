"""Conservative display ordering; preserve the IME's actual spellings."""
import unicodedata as u

def normalize_candidates(data):
    values=data.get('candidates',[]);readings=data.get('readings',[])
    if not isinstance(readings,list):readings=[]
    def norm(value):
        if not isinstance(value,str):return ''
        return ''.join(chr(ord(c)-0x60) if 'ァ'<=c<='ヶ' else c for c in u.normalize('NFKC',value))
    base=norm(data.get('kana',''))
    if not base.endswith('お') or not any(norm(v).endswith('を') for v in data.get('kana_variants',[])):return data
    kanji=lambda value:any('\u3400'<=c<='\u9fff' for c in value)
    def score(i):
        value=norm(values[i]);reading=norm(readings[i]) if i<len(readings) else ''
        # A fully converted literal (顔, 塩, 私の顔) keeps its original priority.
        if kanji(value) and value[-1:] and '\u3400'<=value[-1]<='\u9fff' and reading==base:
            # Short words and grammatical literals have strong evidence. Long
            # all-kanji compounds can instead be IME guesses such as 県顔.
            return 0 if len(base)<=2 or any('ぁ'<=c<='ゖ' for c in value) else 1
        if kanji(value) and value.endswith('を') and reading.endswith('を'):
            return 0 if all('\u3400'<=c<='\u9fff' for c in value[:-1]) else 1
        return 2
    order=sorted(range(len(values)),key=score)
    return dict(data,candidates=[values[i] for i in order],readings=[readings[i] if i<len(readings) else data.get('kana','') for i in order])
