#!/usr/bin/env python3
"""Turn played leagues (play.ts) into src/data/benchmarks.json: python3 tools/benchmarks/distill.py <folder>"""
import glob, json, math, os, sys
from collections import defaultdict
from statistics import NormalDist, mean

Q = [5, 10, 25, 50, 75, 90, 95]
STEP = 2
Z = [NormalDist().inv_cdf(q / 100) for q in Q]
# Few leagues are played for each start, so a league's spread is shared by all of them, and is never
# less than this (natural log for money, log odds for shares).
FLOOR = {'value': .10, 'revenue': .08, 'profit': .15, 'share': .12}

def quantile(xs, q):
    xs = sorted(xs); k = (len(xs) - 1) * q / 100; i = int(k)
    return xs[i] if i + 1 >= len(xs) else xs[i] + (xs[i + 1] - xs[i]) * (k - i)

def smooth(rows, reach=2):
    out = []
    for i in range(len(rows)):
        r = min(reach, i, len(rows) - 1 - i)
        w = rows[i - r:i + r + 1]
        out.append([mean(c) for c in zip(*w)])
    return out

def sig(v): return float('%.3g' % v) if abs(v) < 1000 else int(float('%.3g' % v))

logit = lambda p: math.log(p / (1 - p))
unlogit = lambda x: 1 / (1 + math.exp(-x))

starts = defaultdict(list)
for f in sorted(glob.glob(os.path.join(sys.argv[1], '*.jsonl'))):
    rows = [json.loads(l) for l in open(f)]
    starts[f"{rows[0]['year']}-{rows[0]['type']}"].append((rows[0], [r for r in rows if 'y' in r]))

data = {}
for key, runs in starts.items():
    whole = max(len(r) for _, r in runs)
    runs = [r for r in runs if len(r[1]) == whole]     # only leagues played to the end
    year = runs[0][0]['year']
    team = defaultdict(lambda: defaultdict(list)); league = defaultdict(lambda: defaultdict(dict)); sport = defaultdict(lambda: defaultdict(dict))
    for n, (_, rows) in enumerate(runs):
        for r in rows:
            t = r['y'] - year
            for x in r['teams']:
                for k, f in (('value', 'v'), ('profit', 'p'), ('revenue', 'r')): team[k][t].append(x[f] / r['price'])
            league['value'][t][n] = r['combined'] / r['price']
            league['revenue'][t][n] = r['crev'] / r['price']
            league['profit'][t][n] = (r['crev'] - r['cexp']) / r['price']
            for w in r['world']:
                u = w['year'] - year
                if u in sport['share'] and n in sport['share'][u]: continue
                if u >= whole: continue
                N = {k: sum(c[k] for c in w['nations'].values()) for k in ('population', 'football', 'league')}
                sport['share'][u][n] = N['football'] / N['population']
                league['share'][u][n] = N['league'] / N['football']
                for x in w['franchises']:
                    team['fans'][u].append(sum(x['pops'][l] * (x['fans'][l]['casualFanPct'] + x['fans'][l]['dieHardFanPct']) for l in x['pops']))
    data[key] = dict(runs=len(runs), teams=runs[0][0]['teams'], years=whole, team=team, league=league, sport=sport)

# The shared spread, by years since the start.
def turned(k, v): return logit(v) if k == 'share' else math.log(v)
def spread(scope, k):
    acc = defaultdict(lambda: [0, 0])
    for d in data.values():
        for t, by in d[scope][k].items():
            vs = list(by.values())
            if len(vs) < 2 or min(vs) <= 0: continue
            xs = [turned(k, v) for v in vs]; m = mean(xs)
            acc[t][0] += sum((x - m) ** 2 for x in xs); acc[t][1] += len(xs) - 1
    last = 0; out = []
    for t in range(max(acc, default=0) + 1):
        if acc[t][1]: last = math.sqrt(acc[t][0] / acc[t][1])
        out.append([last])
    return [max(FLOOR[k], x[0]) for x in smooth(out, 4)] or [FLOOR[k]]

out = {}
for key, d in sorted(data.items()):
    o = dict(runs=d['runs'], teams=d['teams'], step=STEP, team={}, league={}, sport={})
    T = range(d['years'])
    for k, by in d['team'].items():
        o['team'][k] = [[sig(v) for v in row] for row in smooth([[quantile(by[t], q) for q in Q] for t in T])][::STEP]
    for scope in ('league', 'sport'):
        for k, by in d[scope].items():
            sd = spread(scope, k)
            rows = []
            for t in T:
                vs = list(by[t].values()); s = sd[min(t, len(sd) - 1)]
                if min(vs) <= 0:                         # a league losing money: plain dollars, spread by its size
                    m = mean(vs); w = max(abs(m), mean(abs(v) for v in vs)) * max(s, .3)
                    rows.append([m + z * w for z in Z]); continue
                m = mean(turned(k, v) for v in vs)
                rows.append([(unlogit if k == 'share' else math.exp)(m + z * s) for z in Z])
            o[scope][k] = [[sig(v) for v in row] for row in smooth(rows)][::STEP]
    out[key] = o
    print(key, d['runs'], 'runs,', d['years'], 'years; league spread', {k: [round(spread('league', k)[i], 3) for i in (0, 10, 20) if i < len(spread('league', k))] for k in FLOOR}, file=sys.stderr)
here = os.path.join(os.path.dirname(__file__), '../../src/data/benchmarks.json')
json.dump(out, open(here, 'w'), separators=(',', ':'))
