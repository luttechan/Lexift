"""Compare like-for-like private working set snapshots of the real app."""
import json
from pathlib import Path
root=Path(__file__).resolve().parents[1]/'verification'
def read(name):return json.loads((root/name).read_text(encoding='utf-8-sig'))
def comparison(before,after):
 a,b=read(before)['privateWorkingSetMiB'],read(after)['privateWorkingSetMiB']
 return dict(beforeMiB=a,afterMiB=b,reductionPercent=round((1-b/a)*100,2))
report=dict(method='Sum of private working sets of the same real Lexift process tree; foreground and hidden states compared separately',foreground=comparison('memory-before-policy.json','memory-after-policy.json'),background=comparison('memory-background-before.json','memory-background-after.json'),idleBeforePolicyMiB=[read('memory-background-before.json')['privateWorkingSetMiB'],read('memory-background-before-idle.json')['privateWorkingSetMiB']],nativeMenuLatency=read('native-menu-latency.json'),target60MBMet=read('memory-background-after.json')['privateWorkingSetMiB']*1048576<=60000000,firefoxEndToEnd=False,windowsSearchEndToEnd=False)
(root/'memory-comparison.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
(root/'memory.json').write_text(json.dumps(read('memory-background-after.json'),ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps(report,ensure_ascii=True))
