"""Generate src/data/world/1983.json, the Start of the Modern Era world (hand-built sample).

Usage: python3 -I gen_world_1983.py <out.json>

PLACEHOLDER DATA until the county-based master geography is built (Data To Look Up). Same
geography as 2026 (the market ids, names, regions and economic strengths of
tools/gen_world_2026.py, read from that file) with approximate 1983 populations: cities are metro
areas near the 1980 Census plus three years' growth; markets are the 2026 markets scaled back by
regional growth since 1983. Interest follows Option B as in 2026: 82.5% sports and 55% football
(Popularity §4.2/§5.2 1980 rows) and 40% league nationally, one regional multiplier per market.
"""
import json
import os
import sys

out = sys.argv[1]

# The 2026 market table (names, regions, strengths) and regional multipliers, without running that script.
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'gen_world_2026.py'), encoding='utf-8').read()
scope = {}
exec(src[src.index('REGION = {'):src.index('# city id:')], scope)
MARKETS_2026, REGION = scope['MARKETS'], scope['REGION']

NATION_POP = 233_792_000  # Census estimate, July 1, 1983
SPORTS, FOOTBALL, LEAGUE = 0.825, 0.55, 0.40  # Popularity §4.2/§5.2 1980 rows; league ≈ 73% of football fans [review]

# 1983 population as a share of 2026, by region: the Sun Belt and the West grew fastest since.
BACK = {'northeast': 0.86, 'midwest': 0.84, 'plains': 0.74, 'south': 0.60, 'mountain': 0.52, 'pacific': 0.66}

# city id: (market, 1983 metro population, economic strength, climate, baseline growth, 1980s trend)
CITIES = {
    # The 28 slots: 26 franchise metros (New York and Los Angeles hold two)
    'new-york-ny': ('new-york', 16_100_000, 130, 'temperateContinental', 0.002),
    'los-angeles-ca': ('southern-california', 11_700_000, 120, 'mediterranean', 0.018),
    'chicago-il': ('chicagoland', 7_900_000, 115, 'temperateContinental', 0.002),
    'philadelphia-pa': ('delaware-valley', 5_500_000, 110, 'temperateContinental', 0.003),
    'detroit-mi': ('michigan', 4_650_000, 110, 'northernContinental', -0.003),
    'boston-ma': ('new-england', 4_000_000, 120, 'temperateContinental', 0.005),
    'washington-dc': ('chesapeake', 3_350_000, 130, 'temperateContinental', 0.015),
    'san-francisco-ca': ('bay-area', 1_950_000, 140, 'mediterranean', 0.008),
    'dallas-tx': ('north-texas', 3_150_000, 110, 'southernTemperate', 0.03),
    'houston-tx': ('houston-region', 3_250_000, 115, 'hotHumid', 0.025),
    'miami-fl': ('south-florida', 2_800_000, 105, 'hotHumid', 0.022),
    'cleveland-oh': ('ne-ohio', 1_880_000, 105, 'temperateContinental', -0.004),
    'pittsburgh-pa': ('western-pa', 2_350_000, 105, 'temperateContinental', -0.006),
    'st-louis-mo': ('st-louis', 2_400_000, 102, 'temperateContinental', 0.002),
    'baltimore-md': ('chesapeake', 2_220_000, 105, 'temperateContinental', 0.006),
    'atlanta-ga': ('georgia', 2_250_000, 105, 'southernTemperate', 0.03),
    'minneapolis-mn': ('upper-midwest', 2_170_000, 112, 'northernContinental', 0.013),
    'seattle-wa': ('puget-sound', 2_150_000, 115, 'pacificNorthwest', 0.02),
    'san-diego-ca': ('san-diego', 1_950_000, 105, 'mediterranean', 0.027),
    'denver-co': ('rocky-mountain', 1_700_000, 115, 'mountain', 0.015),
    'tampa-fl': ('central-florida', 1_700_000, 92, 'hotHumid', 0.025),
    'cincinnati-oh': ('sw-ohio', 1_470_000, 100, 'temperateContinental', 0.004),
    'kansas-city-mo': ('kansas-city', 1_460_000, 100, 'temperateContinental', 0.008),
    'buffalo-ny': ('western-ny', 1_220_000, 95, 'northernContinental', -0.004),
    'new-orleans-la': ('gulf-coast', 1_280_000, 100, 'hotHumid', 0.004),
    'green-bay-wi': ('wisconsin', 180_000, 95, 'northernContinental', 0.008),
    # Candidates for expansion and relocation
    'phoenix-az': ('arizona', 1_650_000, 98, 'hotDry', 0.035),
    'oakland-ca': ('bay-area', 1_700_000, 115, 'mediterranean', 0.012),
    'indianapolis-in': ('indiana', 1_180_000, 100, 'temperateContinental', 0.009),
    'milwaukee-wi': ('wisconsin', 1_400_000, 103, 'northernContinental', 0.001),
    'portland-or': ('oregon', 1_320_000, 102, 'pacificNorthwest', 0.013),
    'san-antonio-tx': ('south-texas', 1_150_000, 90, 'hotHumid', 0.02),
    'sacramento-ca': ('sacramento-valley', 1_150_000, 100, 'mediterranean', 0.028),
    'columbus-oh': ('central-ohio', 1_130_000, 100, 'temperateContinental', 0.01),
    'hartford-ct': ('new-england', 1_050_000, 120, 'temperateContinental', 0.005),
    'charlotte-nc': ('carolinas', 1_000_000, 98, 'southernTemperate', 0.02),
    'memphis-tn': ('mid-south', 930_000, 90, 'southernTemperate', 0.007),
    'louisville-ky': ('kentucky', 960_000, 95, 'temperateContinental', 0.002),
    'oklahoma-city-ok': ('oklahoma', 900_000, 100, 'semiAridContinental', 0.012),
    'nashville-tn': ('tennessee', 880_000, 98, 'southernTemperate', 0.015),
    'birmingham-al': ('alabama', 860_000, 92, 'southernTemperate', 0.004),
    'jacksonville-fl': ('north-florida', 780_000, 92, 'hotHumid', 0.025),
    'orlando-fl': ('central-florida', 800_000, 95, 'hotHumid', 0.04),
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
    sports = round(min(0.85, max(0.80, SPORTS + (strength - 100) * 0.0006)), 5)
    cities.append({'id': cid, 'marketId': mid, 'climateType': climate, 'population': pop, 'baselineGrowth': growth,
                   'economicStrength': strength, 'sportsFanPct': sports, 'footballFanPct': football, 'leagueFanPct': league})

assert total < NATION_POP, 'markets exceed the nation'

data = {
    'schemaVersion': 1,
    'dataVersion': '1983-12-13-draft',
    'startYear': 1983,
    'notes': ('Start of the Modern Era sample, generated by tools/gen_world_1983.py. Cities are metro areas at '
              'approximate 1983 populations; markets are the 2026 markets scaled back by regional growth, pending the '
              'county-based master geography. Interest: 82.5% sports, 55% football, 40% league nationally, with the '
              '2026 regional multipliers (Option B). Franchise fans for a takeover start are seeded by '
              'engine/world/takeover.ts, not franchiseFans.'),
    'economy': {
        # CPI-U 1983 average 99.6 / 2000 average 172.2; real GDP per person ≈ 64% of 2000's; 1983 prime rate ≈ 10.8%.
        'priceIndex': 57.8, 'growthIndex': 64, 'inflation': 0.032, 'growth': 0.03, 'baseRate': 0.105,
        'nationalEarnings': 15_240,  # SSA national average wage index 1983: 15,239.24
    },
    'nations': [{'id': 'usa', 'name': 'United States', 'population': NATION_POP, 'baselineGrowth': 0.009, 'economicStrength': 100,
                 'sportsFanPct': SPORTS, 'footballFanPct': FOOTBALL, 'leagueFanPct': LEAGUE}],
    'markets': markets,
    'cities': cities,
    'franchiseFans': {lvl: {'casualFanPct': 0, 'dieHardFanPct': 0} for lvl in ('metro', 'market', 'national')},
}
with open(out, 'w', encoding='utf-8') as f:
    json.dump(data, f, indent=2)
    f.write('\n')
print(len(markets), 'markets,', len(cities), 'cities; rest of nation', NATION_POP - total, '; multiplier scale', round(k, 4))
