"""Conservative display ordering; preserve the IME's actual spellings."""
import re
import unicodedata as u

# Some MS-IME versions expose only the first clause's alternatives. Supply
# conventional forms of an unconverted group address, never shorter fragments.
_GROUP_ADDRESS=re.compile(r'(^|[のとや、])みな(?:さま|様|さん)(?=$|[、。へにはもがをと])')

def address_variants(values,readings):
    if not any('みな' in value for value in values):return values,readings
    pairs=[];seen=set()
    for value,reading in zip(values,readings):
        if 'みなさま' in reading or 'みなさん' in reading:
            variant=_GROUP_ADDRESS.sub(lambda m:m[1]+('皆さん' if m[0].endswith('さん') else '皆様'),value)
            if variant!=value and variant not in seen and len(pairs)<16:
                pairs.append((variant,reading));seen.add(variant)
        if value not in seen:pairs.append((value,reading));seen.add(value)
    return [v for v,_ in pairs],[r for _,r in pairs]

def normalize_candidates(data):
    values=data.get('candidates',[]);readings=data.get('readings',[])
    if not isinstance(readings,list):readings=[]
    readings=[readings[n] if n<len(readings) and isinstance(readings[n],str) and readings[n]
              else data.get('kana','') for n in range(len(values))]
    values,readings=address_variants(values,readings)
    data=dict(data,candidates=values,readings=readings)
    variants=data.get('kana_variants')
    if not isinstance(variants,list):variants=[]
    data['kana_variants']=[v for v in variants if isinstance(v,str) and v]
    def norm(value):
        if not isinstance(value,str):return ''
        return ''.join(chr(ord(c)-0x60) if 'ァ'<=c<='ヶ' else c for c in u.normalize('NFKC',value))
    base=norm(data.get('kana',''))
    if not base.endswith('お') or not any(norm(v).endswith('を') for v in data.get('kana_variants',[])):return data
    def ideograph(c):
        return '\u3400'<=c<='\u9fff' or '\U00020000'<=c<='\U000323af' or c in '々〻'
    kanji=lambda value:any(ideograph(c) for c in value)
    def score(i):
        value=norm(values[i]);reading=norm(readings[i]) if i<len(readings) else ''
        # A fully converted literal (顔, 塩, 私の顔) keeps its original priority.
        if kanji(value) and value[-1:] and ideograph(value[-1]) and reading==base:
            # Short words and grammatical literals have strong evidence. Long
            # all-kanji compounds can instead be IME guesses such as 県顔.
            return 0 if len(base)<=2 or any('ぁ'<=c<='ゖ' for c in values[i]) else 1
        if kanji(value) and value.endswith('を') and reading.endswith('を'):
            return 0 if all(ideograph(c) for c in value[:-1]) else 1
        return 2
    order=sorted(range(len(values)),key=score)
    return dict(data,candidates=[values[i] for i in order],readings=[readings[i] if i<len(readings) else data.get('kana','') for i in order])
