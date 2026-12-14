"""Generate src/data/world/1933.json, the 1933 start's world (hand-built sample).

Usage: python3 -I gen_world_1933.py <out.json>

PLACEHOLDER DATA until the county-based master geography is built (Data To Look Up). Same
geography as 2026 (the market ids, names, regions and economic strengths of
tools/gen_world_2026.py, read from that file) with approximate 1933 populations: cities are metro
areas near the 1930 Census (Portsmouth and Green Bay are their small cities); markets are the 2026
markets scaled back by regional growth since the 1930s (Census regions 1930 vs 2020s). Interest
follows Option B as in 1966: 65% sports and 26.5% football (Popularity §4.2/§5.2, between the 1920
and 1950 rows) and 9% league nationally (about a third of football fans: college football still
dominated), one regional multiplier per market.
"""
import json
import json
import os
import sys

out = sys.argv[1]

# The 2026 market table (names, regions, strengths) and regional multipliers, without running that script.
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'gen_world_2026.py'), encoding='utf-8').read()
scope = {}
exec(src[src.index('REGION = {'):src.index('# city id:')], scope)
MARKETS_2026, REGION = scope['MARKETS'], scope['REGION']

NATION_POP = 125_579_000  # Census estimate, July 1, 1933
SPORTS, FOOTBALL, LEAGUE = 0.65, 0.265, 0.09  # Popularity §4.2/§5.2 between 1920 and 1950; league ≈ 1/3 of football fans [review]

# 1933 population as a share of 2026, by region (1930 Census regions vs the 2020s): the South and the
# West grew several times over since.
BACK = {'northeast': 0.60, 'midwest': 0.54, 'plains': 0.60, 'south': 0.29, 'mountain': 0.14, 'pacific': 0.15}

# city id: (market, 1933 metro population, economic strength, climate, baseline growth)
CITIES = {
    # The 10 slots: the 1933 NFL (New York and Chicago hold two each)
    'new-york-ny': ('new-york', 10_900_000, 130, 'temperateContinental', 0.008),  # Giants, Brooklyn
    'chicago-il': ('chicagoland', 4_360_000, 115, 'temperateContinental', 0.008),  # Bears, Cardinals
    'boston-ma': ('new-england', 2_310_000, 115, 'temperateContinental', 0.005),
    'philadelphia-pa': ('delaware-valley', 2_850_000, 110, 'temperateContinental', 0.006),
    'pittsburgh-pa': ('western-pa', 1_950_000, 105, 'temperateContinental', 0.004),
    'portsmouth-oh': ('central-ohio', 60_000, 90, 'temperateContinental', 0.0),
    'green-bay-wi': ('wisconsin', 60_000, 95, 'northernContinental', 0.012),
    'cincinnati-oh': ('sw-ohio', 760_000, 100, 'temperateContinental', 0.006),
    # Candidates: soon-to-be NFL cities (Detroit 1934, Cleveland 1937, Washington 1937, Los Angeles 1946,
    # Baltimore 1950) and other 1920s-1930s NFL towns
    'detroit-mi': ('michigan', 2_100_000, 110, 'northernContinental', 0.012),
    'cleveland-oh': ('ne-ohio', 1_190_000, 105, 'temperateContinental', 0.006),
    'st-louis-mo': ('st-louis', 1_290_000, 100, 'temperateContinental', 0.006),
    'providence-ri': ('new-england', 640_000, 100, 'temperateContinental', 0.004),
    'washington-dc': ('chesapeake', 620_000, 115, 'temperateContinental', 0.02),
    'baltimore-md': ('chesapeake', 950_000, 100, 'temperateContinental', 0.008),
    'los-angeles-ca': ('southern-california', 2_320_000, 110, 'mediterranean', 0.025),
    'milwaukee-wi': ('wisconsin', 740_000, 100, 'northernContinental', 0.008),
    'buffalo-ny': ('western-ny', 820_000, 100, 'northernContinental', 0.006),
    'minneapolis-mn': ('upper-midwest', 830_000, 100, 'northernContinental', 0.01),
    'kansas-city-mo': ('kansas-city', 610_000, 95, 'temperateContinental', 0.008),
    'columbus-oh': ('central-ohio', 360_000, 95, 'temperateContinental', 0.01),
}

MARKETS = {mid: (name, int(round(pop * BACK[region], -4)), region, strength) for mid, (name, pop, region, strength) in MARKETS_2026.items()}

# Same normalization as 2026: the weighted multiplier over the markets averages 1.
total = sum(p for _, p, _, _ in MARKETS.values())
weighted = sum(p * REGION[r] for _, p, r, _ in MARKETS.values())
k = total / weighted


def interest(region):
    m = REGION[region] * k
    return round(FOOTBALL * m, 5), round(LEAGUE * m, 5)


markets, cities = [], []
for mid, (name, pop, region, strength) in MARKETS.items():
    members = [c for c in CITIES.values() if c[0] == mid]
    assert sum(c[1] for c in members) < pop, (mid, 'cities exceed the market', sum(c[1] for c in members), pop)
    football, league = interest(region)
    growth = round(sum(c[1] * c[4] for c in members) / max(1, sum(c[1] for c in members)) * 0.8, 5) if members else 0.008
    markets.append({'id': mid, 'name': name, 'nationId': 'usa', 'population': pop, 'baselineGrowth': growth,
                    'economicStrength': strength, 'sportsFanPct': SPORTS, 'footballFanPct': football, 'leagueFanPct': league})
for cid, (mid, pop, strength, climate, growth) in CITIES.items():
    region = MARKETS[mid][2]
    football, league = interest(region)
    sports = round(min(SPORTS + 0.03, max(SPORTS - 0.03, SPORTS + (strength - 100) * 0.0006)), 5)
    cities.append({'id': cid, 'marketId': mid, 'climateType': climate, 'population': pop, 'baselineGrowth': growth,
                   'economicStrength': strength, 'sportsFanPct': sports, 'footballFanPct': football, 'leagueFanPct': league})

assert total < NATION_POP, 'markets exceed the nation'

data = {
    'schemaVersion': 1,
    'dataVersion': '1933-12-14-draft',
    'startYear': 1933,
    'notes': ('1933 start sample, generated by tools/gen_world_1933.py. Cities are metro areas near the 1930 Census; '
              'markets are the 2026 markets scaled back by regional growth, pending the county-based master geography. '
              'Interest: 65% sports, 26.5% football, 9% league nationally, with the '
              '2026 regional multipliers (Option B). Franchise fans for a takeover start are seeded by '
              'engine/world/takeover.ts, not franchiseFans.'),
    'economy': {
        # CPI-U 1933 average 13.0 / 2000 average 172.2; real GDP per person ≈ 18% of 2000's (Depression trough,
        # below 1920's 21). Inflation and growth are recovery-era starting tendencies, not 1933's deflation
        # (-5%) and output (-1%), as 1920's are long-run tendencies; the prime rate was about 1.5-2%.
        'priceIndex': 7.5, 'growthIndex': 18, 'inflation': 0.02, 'growth': 0.03, 'baseRate': 0.02,
        'nationalEarnings': 1_050,  # PLACEHOLDER: average annual earnings, all employees, 1933 (≈ $1,050)
    },
    'nations': [{'id': 'usa', 'name': 'United States', 'population': NATION_POP, 'baselineGrowth': 0.008, 'economicStrength': 100,
                 'sportsFanPct': SPORTS, 'footballFanPct': FOOTBALL, 'leagueFanPct': LEAGUE}],
    'markets': markets,
    'cities': cities,
    'franchiseFans': {lvl: {'casualFanPct': 0, 'dieHardFanPct': 0} for lvl in ('metro', 'market', 'national')},
}
with open(out, 'w', encoding='utf-8') as f:
    json.dump(data, f, indent=2)
    f.write('\n')
print(len(markets), 'markets,', len(cities), 'cities; rest of nation', NATION_POP - total, '; multiplier scale', round(k, 4))
