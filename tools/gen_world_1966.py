"""Generate src/data/world/1966.json, the Super Bowl Era world (hand-built sample).

Usage: python3 -I gen_world_1966.py <out.json>

PLACEHOLDER DATA until the county-based master geography is built (Data To Look Up). Same
geography as 2026 (the market ids, names, regions and economic strengths of
tools/gen_world_2026.py, read from that file) with approximate 1966 populations: cities are metro
areas between the 1960 and 1970 Censuses; markets are the 2026 markets scaled back by regional
growth since 1966. Interest follows Option B as in 2026: 80% sports and 45% football (Popularity
§4.2/§5.2, between the 1950 and 1980 rows) and 30% league nationally, one regional multiplier per market.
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

NATION_POP = 196_560_000  # Census estimate, July 1, 1966
SPORTS, FOOTBALL, LEAGUE = 0.80, 0.45, 0.30  # Popularity §4.2/§5.2 between 1950 and 1980; league ≈ 2/3 of football fans [review]

# 1966 population as a share of 2026, by region: the Sun Belt and the West grew fastest since.
BACK = {'northeast': 0.80, 'midwest': 0.80, 'plains': 0.66, 'south': 0.46, 'mountain': 0.38, 'pacific': 0.52}

# city id: (market, 1966 metro population, economic strength, climate, baseline growth, 1960s trend)
CITIES = {
    # The 24 slots: the NFL's 15 and the AFL's 9 franchises (New York holds two)
    'new-york-ny': ('new-york', 15_000_000, 130, 'temperateContinental', 0.01),
    'los-angeles-ca': ('southern-california', 8_000_000, 120, 'mediterranean', 0.025),
    'chicago-il': ('chicagoland', 6_800_000, 115, 'temperateContinental', 0.012),
    'philadelphia-pa': ('delaware-valley', 4_700_000, 110, 'temperateContinental', 0.01),
    'detroit-mi': ('michigan', 4_300_000, 115, 'northernContinental', 0.012),
    'boston-ma': ('new-england', 3_600_000, 115, 'temperateContinental', 0.008),
    'san-francisco-ca': ('bay-area', 1_850_000, 135, 'mediterranean', 0.012),
    'oakland-ca': ('bay-area', 1_550_000, 115, 'mediterranean', 0.022),
    'washington-dc': ('chesapeake', 2_700_000, 125, 'temperateContinental', 0.035),
    'cleveland-oh': ('ne-ohio', 2_000_000, 110, 'temperateContinental', 0.008),
    'baltimore-md': ('chesapeake', 2_000_000, 105, 'temperateContinental', 0.014),
    'pittsburgh-pa': ('western-pa', 2_400_000, 105, 'temperateContinental', 0.0),
    'st-louis-mo': ('st-louis', 2_300_000, 105, 'temperateContinental', 0.012),
    'houston-tx': ('houston-region', 1_850_000, 105, 'hotHumid', 0.035),
    'minneapolis-mn': ('upper-midwest', 1_750_000, 110, 'northernContinental', 0.02),
    'dallas-tx': ('north-texas', 1_500_000, 105, 'southernTemperate', 0.035),
    'buffalo-ny': ('western-ny', 1_330_000, 100, 'northernContinental', 0.003),
    'kansas-city-mo': ('kansas-city', 1_200_000, 100, 'temperateContinental', 0.014),
    'atlanta-ga': ('georgia', 1_300_000, 100, 'southernTemperate', 0.03),
    'san-diego-ca': ('san-diego', 1_250_000, 100, 'mediterranean', 0.025),
    'miami-fl': ('south-florida', 1_150_000, 100, 'hotHumid', 0.03),
    'denver-co': ('rocky-mountain', 1_150_000, 105, 'mountain', 0.03),
    'green-bay-wi': ('wisconsin', 150_000, 95, 'northernContinental', 0.012),
    # Candidates for expansion and relocation
    'new-orleans-la': ('gulf-coast', 1_000_000, 92, 'hotHumid', 0.015),
    'cincinnati-oh': ('sw-ohio', 1_350_000, 100, 'temperateContinental', 0.01),
    'seattle-wa': ('puget-sound', 1_350_000, 110, 'pacificNorthwest', 0.025),
    'tampa-fl': ('central-florida', 950_000, 88, 'hotHumid', 0.03),
    'milwaukee-wi': ('wisconsin', 1_350_000, 105, 'northernContinental', 0.01),
    'phoenix-az': ('arizona', 900_000, 95, 'hotDry', 0.04),
    'memphis-tn': ('mid-south', 750_000, 88, 'southernTemperate', 0.015),
    'birmingham-al': ('alabama', 720_000, 88, 'southernTemperate', 0.005),
    'portland-or': ('oregon', 950_000, 100, 'pacificNorthwest', 0.02),
    'indianapolis-in': ('indiana', 1_050_000, 100, 'temperateContinental', 0.015),
    'jacksonville-fl': ('north-florida', 500_000, 88, 'hotHumid', 0.02),
    'louisville-ky': ('kentucky', 800_000, 95, 'temperateContinental', 0.012),
    'columbus-oh': ('central-ohio', 880_000, 100, 'temperateContinental', 0.02),
    'charlotte-nc': ('carolinas', 550_000, 92, 'southernTemperate', 0.02),
    'san-antonio-tx': ('south-texas', 830_000, 88, 'hotHumid', 0.02),
    'oklahoma-city-ok': ('oklahoma', 620_000, 95, 'semiAridContinental', 0.02),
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
    sports = round(min(0.83, max(0.77, SPORTS + (strength - 100) * 0.0006)), 5)
    cities.append({'id': cid, 'marketId': mid, 'climateType': climate, 'population': pop, 'baselineGrowth': growth,
                   'economicStrength': strength, 'sportsFanPct': sports, 'footballFanPct': football, 'leagueFanPct': league})

assert total < NATION_POP, 'markets exceed the nation'

data = {
    'schemaVersion': 1,
    'dataVersion': '1966-12-13-draft',
    'startYear': 1966,
    'notes': ('Super Bowl Era sample, generated by tools/gen_world_1966.py. Cities are metro areas at '
              'approximate 1966 populations; markets are the 2026 markets scaled back by regional growth, pending the '
              'county-based master geography. Interest: 80% sports, 45% football, 30% league nationally, with the '
              '2026 regional multipliers (Option B). Franchise fans for a takeover start are seeded by '
              'engine/world/takeover.ts, not franchiseFans.'),
    'economy': {
        # CPI-U 1966 average 32.4 / 2000 average 172.2; real GDP per person ≈ 48% of 2000's; 1966 prime rate ≈ 5.6%.
        'priceIndex': 18.8, 'growthIndex': 48, 'inflation': 0.029, 'growth': 0.04, 'baseRate': 0.056,
        'nationalEarnings': 4_938,  # SSA national average wage index 1966: 4,938.36
    },
    'nations': [{'id': 'usa', 'name': 'United States', 'population': NATION_POP, 'baselineGrowth': 0.012, 'economicStrength': 100,
                 'sportsFanPct': SPORTS, 'footballFanPct': FOOTBALL, 'leagueFanPct': LEAGUE}],
    'markets': markets,
    'cities': cities,
    'franchiseFans': {lvl: {'casualFanPct': 0, 'dieHardFanPct': 0} for lvl in ('metro', 'market', 'national')},
}
with open(out, 'w', encoding='utf-8') as f:
    json.dump(data, f, indent=2)
    f.write('\n')
print(len(markets), 'markets,', len(cities), 'cities; rest of nation', NATION_POP - total, '; multiplier scale', round(k, 4))
