import json, sys

with open('/tmp/opencode/week67/test-records/week67/learning_plan_pretty.json') as f:
    rows = json.load(f)

print("TOTAL ROWS:", len(rows))
print("="*100)

def strip_html(s):
    import re
    if not isinstance(s, str): return s
    s = re.sub(r'<[^>]+>', ' ', s)
    s = re.sub(r'\s+', ' ', s).strip()
    return s

for i, r in enumerate(rows):
    tf = r.get('time_frame','')
    refs = r.get('references','')
    rm = r.get('_referenceMapping') or {}
    status = rm.get('status')
    gaps = rm.get('gaps') or []
    reasons = [g.get('reason') for g in gaps]
    gstatus = [g.get('status') for g in gaps]
    suitable = rm.get('suitableReadings') or []
    retrieval = rm.get('retrievalStatus')
    cd = rm.get('citationDiagnostics')
    # sources / evidence counts
    nsrc = len(rm.get('sources') or [])
    nev = len(rm.get('evidence') or [])
    nassign = len(rm.get('assignments') or [])
    content = strip_html(r.get('content_area',''))
    topictext = strip_html(rm.get('topicText',''))
    print(f"\n### ROW {i} | time_frame={tf!r} | status={status!r} | reasons={reasons} | gapstatus={gstatus}")
    print(f"    references len={len(refs) if isinstance(refs,str) else refs!r} verbatim={refs!r}")
    print(f"    nsrc={nsrc} nev={nev} nassign={nassign} suitableReadings={len(suitable)} retrievalStatus={retrieval!r}")
    print(f"    citationDiagnostics={cd!r}")
    print(f"    content_area(text)={content[:400]!r}")
    print(f"    gap phrases={[g.get('phrase') for g in gaps]}")
