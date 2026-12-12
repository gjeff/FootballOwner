"""Generate src/data/world/2026.json, the Into the Future world (hand-built sample).

Usage: python3 -I gen_world_2026.py <out.json>

PLACEHOLDER DATA until the county-based master geography is built (Into the Future §4.3,
"Data To Look Up"). Cities are Census metro areas (MSAs) with approximate 2024 populations;
markets are hand-drawn groups whose populations are approximate state and county sums. Football
and league interest follow Option B: one regional multiplier per market (§4.4), normalized so
the population-weighted national totals stay at 50% football and 40% league.
"""
import json
import sys

out = sys.argv[1]

NATION_POP = 341_784_857  # Census Vintage 2025, July 1, 2025
SPORTS, FOOTBALL, LEAGUE = 0.75, 0.50, 0.40  # Popularity §4.2/§5.2 2026 rows; league = 80% of football fans
REGION = {'south': 1.10, 'midwest': 1.10, 'plains': 1.00, 'mountain': 1.00, 'northeast': 0.95, 'pacific': 0.90}

# market id: (name, inclusive population, region, economic strength)
MARKETS = {
    'new-york': ('New York Region', 21_000_000, 'northeast', 128),
    'new-england': ('New England', 15_200_000, 'northeast', 118),
    'delaware-valley': ('Delaware Valley', 10_300_000, 'northeast', 105),
    'chesapeake': ('Chesapeake', 15_400_000, 'south', 112),
    'western-pa': ('Western Pennsylvania', 4_000_000, 'northeast', 96),
    'western-ny': ('Upstate New York', 5_300_000, 'northeast', 92),
    'ne-ohio': ('Northeast Ohio', 4_300_000, 'midwest', 94),
    'nw-ohio': ('Northwest Ohio', 1_500_000, 'midwest', 90),
    'central-ohio': ('Central Ohio', 2_800_000, 'midwest', 97),
    'sw-ohio': ('Southwest Ohio', 3_500_000, 'midwest', 97),
    'michigan': ('Michigan', 10_100_000, 'midwest', 94),
    'chicagoland': ('Chicagoland', 10_600_000, 'midwest', 108),
    'indiana': ('Indiana', 4_000_000, 'midwest', 93),
    'wisconsin': ('Wisconsin', 5_800_000, 'midwest', 96),
    'upper-midwest': ('Upper Midwest', 7_400_000, 'midwest', 104),
    'kansas-city': ('Kansas City Region', 6_400_000, 'plains', 96),
    'st-louis': ('St. Louis Region', 5_200_000, 'midwest', 95),
    'kentucky': ('Kentucky', 4_400_000, 'south', 86),
    'tennessee': ('Tennessee', 5_200_000, 'south', 92),
    'mid-south': ('Mid-South', 5_400_000, 'south', 82),
    'carolinas': ('The Carolinas', 16_500_000, 'south', 92),
    'georgia': ('Georgia', 11_000_000, 'south', 94),
    'alabama': ('Alabama', 5_100_000, 'south', 84),
    'north-florida': ('North Florida', 3_500_000, 'south', 88),
    'central-florida': ('Central Florida', 9_200_000, 'south', 90),
    'south-florida': ('South Florida', 9_100_000, 'south', 104),
    'gulf-coast': ('Gulf Coast', 5_200_000, 'south', 86),
    'houston-region': ('Houston Region', 8_800_000, 'south', 100),
    'north-texas': ('North Texas', 9_800_000, 'south', 102),
    'south-texas': ('South Texas', 8_500_000, 'south', 88),
    'oklahoma': ('Oklahoma', 4_100_000, 'plains', 86),
    'rocky-mountain': ('Rocky Mountain', 6_500_000, 'mountain', 112),
    'intermountain': ('Intermountain West', 5_500_000, 'mountain', 94),
    'arizona': ('Arizona', 7_600_000, 'mountain', 92),
    'nevada': ('Nevada', 3_200_000, 'mountain', 90),
    'southern-california': ('Southern California', 19_000_000, 'pacific', 104),
    'san-diego': ('San Diego Region', 3_500_000, 'pacific', 112),
    'bay-area': ('Bay Area', 9_200_000, 'pacific', 160),
    'sacramento-valley': ('Sacramento Valley', 3_700_000, 'pacific', 100),
    'puget-sound': ('Puget Sound', 5_600_000, 'pacific', 130),
    'oregon': ('Oregon', 4_500_000, 'pacific', 102),
}

# city id: (market, MSA population ~2024, economic strength, climate, baseline growth 2015-2024 trend)
CITIES = {
    # The 30 franchise metros
    'new-york-ny': ('new-york', 19_940_000, 135, 'temperateContinental', 0.002),
    'los-angeles-ca': ('southern-california', 12_930_000, 115, 'mediterranean', -0.001),
    'chicago-il': ('chicagoland', 9_410_000, 115, 'temperateContinental', -0.001),
    'dallas-tx': ('north-texas', 8_340_000, 108, 'southernTemperate', 0.019),
    'houston-tx': ('houston-region', 7_800_000, 105, 'hotHumid', 0.017),
    'washington-dc': ('chesapeake', 6_420_000, 140, 'temperateContinental', 0.008),
    'philadelphia-pa': ('delaware-valley', 6_330_000, 115, 'temperateContinental', 0.003),
    'miami-fl': ('south-florida', 6_460_000, 110, 'hotHumid', 0.008),
    'atlanta-ga': ('georgia', 6_410_000, 102, 'southernTemperate', 0.015),
    'boston-ma': ('new-england', 5_030_000, 145, 'temperateContinental', 0.004),
    'phoenix-az': ('arizona', 5_190_000, 97, 'hotDry', 0.017),
    'san-francisco-ca': ('bay-area', 4_650_000, 175, 'mediterranean', -0.001),
    'detroit-mi': ('michigan', 4_400_000, 100, 'northernContinental', 0.0),
    'seattle-wa': ('puget-sound', 4_150_000, 145, 'pacificNorthwest', 0.011),
    'minneapolis-mn': ('upper-midwest', 3_750_000, 120, 'northernContinental', 0.007),
    'tampa-fl': ('central-florida', 3_420_000, 96, 'hotHumid', 0.017),
    'denver-co': ('rocky-mountain', 3_050_000, 125, 'mountain', 0.012),
    'baltimore-md': ('chesapeake', 2_860_000, 115, 'temperateContinental', 0.002),
    'charlotte-nc': ('carolinas', 2_850_000, 102, 'southernTemperate', 0.018),
    'kansas-city-mo': ('kansas-city', 2_250_000, 100, 'temperateContinental', 0.008),
    'las-vegas-nv': ('nevada', 2_400_000, 88, 'hotDry', 0.017),
    'cincinnati-oh': ('sw-ohio', 2_300_000, 100, 'temperateContinental', 0.005),
    'cleveland-oh': ('ne-ohio', 2_170_000, 100, 'temperateContinental', -0.002),
    'pittsburgh-pa': ('western-pa', 2_430_000, 108, 'temperateContinental', -0.002),
    'indianapolis-in': ('indiana', 2_170_000, 100, 'temperateContinental', 0.011),
    'nashville-tn': ('tennessee', 2_150_000, 106, 'southernTemperate', 0.018),
    'jacksonville-fl': ('north-florida', 1_730_000, 96, 'hotHumid', 0.019),
    'new-orleans-la': ('gulf-coast', 960_000, 96, 'hotHumid', -0.004),
    'buffalo-ny': ('western-ny', 1_160_000, 95, 'northernContinental', 0.0),
    'green-bay-wi': ('wisconsin', 330_000, 96, 'northernContinental', 0.006),
    # Candidates for expansion and relocation
    'riverside-ca': ('southern-california', 4_740_000, 85, 'hotDry', 0.011),
    'san-diego-ca': ('san-diego', 3_300_000, 120, 'mediterranean', 0.004),
    'orlando-fl': ('central-florida', 2_820_000, 92, 'hotHumid', 0.021),
    'st-louis-mo': ('st-louis', 2_800_000, 104, 'temperateContinental', 0.001),
    'san-antonio-tx': ('south-texas', 2_760_000, 88, 'hotHumid', 0.017),
    'austin-tx': ('south-texas', 2_550_000, 115, 'hotHumid', 0.029),
    'portland-or': ('oregon', 2_510_000, 110, 'pacificNorthwest', 0.006),
    'sacramento-ca': ('sacramento-valley', 2_440_000, 105, 'mediterranean', 0.009),
    'columbus-oh': ('central-ohio', 2_180_000, 101, 'temperateContinental', 0.012),
    'san-jose-ca': ('bay-area', 2_000_000, 190, 'mediterranean', 0.0),
    'raleigh-nc': ('carolinas', 1_560_000, 108, 'southernTemperate', 0.022),
    'milwaukee-wi': ('wisconsin', 1_560_000, 103, 'northernContinental', -0.001),
    'oklahoma-city-ok': ('oklahoma', 1_470_000, 94, 'semiAridContinental', 0.012),
    'louisville-ky': ('kentucky', 1_370_000, 95, 'temperateContinental', 0.004),
    'memphis-tn': ('mid-south', 1_330_000, 90, 'southernTemperate', 0.001),
    'salt-lake-city-ut': ('intermountain', 1_290_000, 106, 'mountain', 0.012),
    'hartford-ct': ('new-england', 1_200_000, 125, 'temperateContinental', 0.0),
    'birmingham-al': ('alabama', 1_190_000, 95, 'southernTemperate', 0.003),
}

# Normalize the regional multipliers so the weighted average over the markets is 1; the rest of
# the nation (outside every market) then works out at the national value.
total = sum(p for _, p, _, _ in MARKETS.values())
weighted = sum(p * REGION[r] for _, p, r, _ in MARKETS.values())
k = total / weighted


def interest(region):
    m = REGION[region] * k
    return round(FOOTBALL * m, 5), round(LEAGUE * m, 5)


markets, cities = [], []
for mid, (name, pop, region, strength) in MARKETS.items():
    members = [c for c in CITIES.values() if c[0] == mid]
    assert sum(c[1] for c in members) < pop, (mid, 'cities exceed the market')
    football, league = interest(region)
    growth = round(sum(c[1] * c[4] for c in members) / max(1, sum(c[1] for c in members)) * 0.8, 5) if members else 0.004
    markets.append({'id': mid, 'name': name, 'nationId': 'usa', 'population': pop, 'baselineGrowth': growth,
                    'economicStrength': strength, 'sportsFanPct': SPORTS, 'footballFanPct': football, 'leagueFanPct': league})
for cid, (mid, pop, strength, climate, growth) in CITIES.items():
    region = MARKETS[mid][2]
    football, league = interest(region)
    # Sports interest a little higher where people have more to spend (±0.03).
    sports = round(min(0.78, max(0.72, SPORTS + (strength - 100) * 0.0006)), 5)
    cities.append({'id': cid, 'marketId': mid, 'climateType': climate, 'population': pop, 'baselineGrowth': growth,
                   'economicStrength': strength, 'sportsFanPct': sports, 'footballFanPct': football, 'leagueFanPct': league})

assert total < NATION_POP, 'markets exceed the nation'

data = {
    'schemaVersion': 1,
    'dataVersion': '2026-12-12-draft',
    'startYear': 2026,
    'notes': ('Into the Future sample, generated by tools/gen_world_2026.py. Cities are Census metro areas (MSAs, '
              'approximate 2024 populations); markets are hand-drawn county groups with approximate populations, '
              'pending the county-based master geography. Interest: 75% sports, 50% football, 40% league nationally, '
              'with one regional multiplier per market (Option B). Franchise fans for a takeover start are seeded by '
              'engine/world/takeover.ts, not franchiseFans.'),
    'economy': {
        # CPI-U 2025 average ~322 / 2000 average 172.2; real GDP per person ~1.5x 2000 (to confirm, Data To Look Up).
        'priceIndex': 187, 'growthIndex': 150, 'inflation': 0.026, 'growth': 0.02, 'baseRate': 0.045,
        'nationalEarnings': 72_800,  # SSA national average wage index 2025: 72,800.33
    },
    'nations': [{'id': 'usa', 'name': 'United States', 'population': NATION_POP, 'baselineGrowth': 0.005, 'economicStrength': 100,
                 'sportsFanPct': SPORTS, 'footballFanPct': FOOTBALL, 'leagueFanPct': LEAGUE}],
    'markets': markets,
    'cities': cities,
    'franchiseFans': {lvl: {'casualFanPct': 0, 'dieHardFanPct': 0} for lvl in ('metro', 'market', 'national')},
}
with open(out, 'w', encoding='utf-8') as f:
    json.dump(data, f, indent=2)
    f.write('\n')
print(len(markets), 'markets,', len(cities), 'cities; rest of nation', NATION_POP - total, '; multiplier scale', round(k, 4))
