"""Generate src/data/rules/proposals.ts from the Rule Proposals sheet of the Master Rules Catalog.

Usage: python3 -I gen_proposals.py <catalog.xlsx> <out.ts>

The sheet's Change column is free text; parse() turns it into structured changes against the
rule catalog (set a value, move by a delta, or step toward a target within the annual limit).
Proposals that can't be expressed as rule changes are skipped and listed. Proposal-level gates
come from the Event Gates sheet's Proposal IDs column.
"""
import json
import re
import sys

import openpyxl

SRC, OUT = sys.argv[1], sys.argv[2]
src = SRC
exec(open(__file__.replace('gen_proposals.py', 'gen_rules.py')).read().split('# ---- Discovery gates')[0].replace(
    "src, out = sys.argv[1], sys.argv[2]", f"src, out = {SRC!r}, None"))  # SPECS and the workbook

rows = list(wb['Rule Proposals'].iter_rows(values_only=True))
H = {h: i for i, h in enumerate(rows[0])}
gates = {}
for ev, rid, props, gtype, _ in list(wb['Event Gates'].iter_rows(values_only=True))[1:]:
    for pid in str(props or '').split(';'):
        pid = pid.strip()
        if pid and pid != 'No exact proposal mapped':
            gates.setdefault(pid, []).append(ev)

# Provisional readings of the descriptive changes; the catalog gives direction, not size.
WORDS = {
    'increase': 1, 'increase / permit': 1, 'enable kicking component': 1, 'improve kicking component': 1,
    'improve standard ball component': 1, 'applicable kick types only': 1,
    'increase within annual limit': 2, 'decrease within annual limit': -2,
}
SAFETY_WITH_BLOCKING = 3  # 'Reduce freedom; increase safety': blocking -1, contact safety +3 (provisional)


def option_of(rid, text):
    t = text.lower()
    for o in SPECS[rid]['options']:
        if t.startswith(o.lower()):
            return o
    return None


def parse(rids, change):
    c = str(change).strip()
    low = c.lower()
    if low.startswith(('restriction; effect tbd', 'innovation; not a rule')):
        return None
    if len(rids) == 2 and low.startswith('reduce freedom; increase safety'):
        return [{'ruleId': rids[0], 'delta': -1}, {'ruleId': rids[1], 'delta': SAFETY_WITH_BLOCKING}]
    rid = rids[0]
    if rid not in SPECS:
        return None
    spec = SPECS[rid]
    if spec['kind'] == 'options':
        o = option_of(rid, c)
        return [{'ruleId': rid, 'set': o}] if o else None
    if spec['kind'] == 'boolean':
        return None
    first = low.split(';')[0].strip()
    if first in WORDS:
        return [{'ruleId': rid, 'delta': WORDS[first]}]
    if m := re.match(r'^set to (\d+(?:\.\d+)?)$', low):
        return [{'ruleId': rid, 'set': float(m[1])}]
    if m := re.match(r'^target (\d+)', low):
        return [{'ruleId': rid, 'target': int(m[1])}]
    if m := re.match(r'^unrestricted to (\d+)', low):
        return [{'ruleId': rid, 'set': int(m[1])}]
    if m := re.match(r'^\d+ to (\d+)', low):
        return [{'ruleId': rid, 'set': int(m[1])}]
    if m := re.match(r'^(\d+) ft(?: (\d+) in)?', low):
        feet = int(m[1]) + int(m[2] or 0) / 12
        return [{'ruleId': rid, 'set': round(feet / spec['step']) * spec['step']}]
    if m := re.match(r'^(\d+(?:\.\d+)?) (?:yards|ft)', low):
        return [{'ruleId': rid, 'set': float(m[1])}]
    if m := re.search(r'([+-]\d+)', low) or re.match(r'^(\d+)$', low):
        return [{'ruleId': rid, 'delta': int(m[1])}]
    return None


def hist_year(v):
    m = re.search(r'(\d{4})', str(v or ''))
    return int(m[1]) if m else None


# Availability text that names a technology without an Event Gates row.
AVAILABILITY_GATES = {'suitable communication technology': 'HELMET_RADIO', 'applicable broadcasting technology': 'TV_FOOTBALL'}

templates, skipped = [], []
for r in rows[1:]:
    pid = r[H['Proposal ID']]
    if not pid:
        continue
    rids = [x.strip() for x in str(r[H['Affected property']]).split(';')]
    changes = parse(rids, r[H['Change']])
    if not changes:
        skipped.append(f"{pid} ({r[H['Change']]})")
        continue
    for ch in changes:  # whole numbers stay integers
        for k in ('set', 'delta'):
            if isinstance(ch.get(k), float) and ch[k].is_integer():
                ch[k] = int(ch[k])
    templates.append({
        'id': pid,
        'title': r[H['Rule proposal']],
        'changes': changes,
        'requires': [{'event': e} for e in sorted(set(gates.get(pid, []) + [ev for k, ev in AVAILABILITY_GATES.items() if k in str(r[H['Availability / prerequisites']] or '').lower()]))],
        'historicalYear': hist_year(r[H['Historical Date']]),
        # Only when it says more than the title.
        'historicalNote': next((n for n in (r[H['Historical Context']], r[H['Historical Rule Change']]) if n and str(n).strip().lower() != str(r[H['Rule proposal']]).strip().lower()), None),
        'catalog': {'change': str(r[H['Change']]), 'availability': r[H['Availability / prerequisites']], 'status': r[H['Review status']]},
    })

with open(OUT, 'w', encoding='utf-8') as f:
    f.write(
        "// GENERATED from the Master Rules Catalog's Rule Proposals sheet by tools/gen_proposals.py.\n"
        "// Don't edit by hand. Changes interpret the sheet's Change column (kept under `catalog`);\n"
        "// descriptive changes ('Increase', '+5 provisional') are provisional sizes.\n"
        f"// Skipped (not expressible as rule changes): {', '.join(skipped)}\n\n"
        "import type { ProposalTemplate } from '@/types/rules'\n\n"
        f"export const PROPOSAL_TEMPLATES: ProposalTemplate[] = {json.dumps(templates, indent=2, ensure_ascii=False)}\n"
    )
print(len(templates), 'templates; skipped:', ', '.join(skipped))
