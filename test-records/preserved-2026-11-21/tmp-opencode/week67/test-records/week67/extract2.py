import json

with open('/tmp/opencode/week67/test-records/week67/learning_plan_pretty.json') as f:
    rows = json.load(f)

r = rows[3]
print("=== ROW 3 FULL VERBATIM (Weeks 6-7) ===")
print(json.dumps(r, indent=2, ensure_ascii=False))

print("\n=== ALL EMPTY-REFERENCE ROWS SUMMARY ===")
for i, rr in enumerate(rows):
    refs = rr.get('references','')
    if not refs:
        rm = rr.get('_referenceMapping') or {}
        print(f"row {i}: time_frame={rr.get('time_frame')!r} status={rm.get('status')!r} "
              f"reasons={[g.get('reason') for g in (rm.get('gaps') or [])]} "
              f"suitable={len(rm.get('suitableReadings') or [])} hasRM={bool(rr.get('_referenceMapping'))}")
