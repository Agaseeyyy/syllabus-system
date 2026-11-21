import json

with open('/tmp/opencode/week67/test-records/week67/proposal_groups_pretty.json') as f:
    groups = json.load(f)

print("NUM GROUPS:", len(groups))
for g in groups:
    print("="*90)
    print("group id:", g.get('id'), "| operation:", g.get('operation'), "| targetSection:", g.get('targetSection'))
    md = g.get('metadata') or {}
    print("metadata keys:", list(md.keys()))
    for k in ['mode','catalogAssisted','selectedBooks','choiceSelections','weekGapDiscovery','searchStats','draftLookups','citationDiagnostics','reasons','pathsCompleted','suitableReadings','referenceMode','generationMode','source']:
        if k in md:
            v = md[k]
            s = json.dumps(v, ensure_ascii=False)
            print(f"  md.{k} = {s[:1500]}")

# global scan for weekGapDiscovery / searchStats anywhere
print("\n\n=== GLOBAL SCAN (recursive) for diagnostic keys ===")
def walk(o, path=''):
    if isinstance(o, dict):
        for k,v in o.items():
            p = f"{path}.{k}"
            if k in ('weekGapDiscovery','searchStats','draftLookups','citationDiagnostics','mode','catalogAssisted','selectedBooks','choiceSelections','weekgap'):
                s = json.dumps(v, ensure_ascii=False)
                print(f"{p} = {s[:2500]}")
            walk(v, p)
    elif isinstance(o, list):
        for i,v in enumerate(o):
            walk(v, f"{path}[{i}]")
walk(groups)
