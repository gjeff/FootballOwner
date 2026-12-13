"""Generate src/data/world/1920.json, the Start of the NFL world (hand-built sample).

Usage: python3 -I gen_world_1920.py <out.json>

PLACEHOLDER DATA in the same spirit as 1890.json until the county-based master geography is
built (Data To Look Up). Cities are their home counties at the 1920 Census (approximate);
markets are hand-drawn groups (mostly states or parts of states, reusing the 1890 and 2026
market ids where the area matches) with approximate 1920 populations. Growth rates are the long
run (2025 / 1920) ^ (1/105) - 1, like 1890's. Interest: 55% sports and 20% football nationally
(Popularity §4.2, §5.2 1920 rows); no league fans, because the league is founded in 1920.
Football interest is highest in the small Midwestern towns where pro football took hold and
lowest in the biggest cities, as in 1890.
"""
import json
import sys

out = sys.argv[1]

NATION_POP = 106_021_537  # 1920 Census
SPORTS, FOOTBALL = 0.55, 0.20

# market id: (name, population, economic strength, football interest)
MARKETS = {
    'ne-ohio': ('Northeast Ohio', 2_100_000, 108, 0.24),
    'nw-ohio': ('Northwest Ohio', 700_000, 100, 0.22),
    'central-ohio': ('Central Ohio', 750_000, 98, 0.24),
    'sw-ohio': ('Southwest Ohio', 1_250_000, 105, 0.21),
    'western-pa': ('Western Pennsylvania', 2_200_000, 108, 0.21),
    'western-ny': ('Upstate New York', 2_000_000, 105, 0.19),
    'new-york': ('New York Region', 8_000_000, 122, 0.14),
    'delaware-valley': ('Delaware Valley', 3_000_000, 112, 0.16),
    'michigan': ('Michigan', 3_668_000, 110, 0.18),
    'chicagoland': ('Chicagoland', 3_500_000, 115, 0.17),
    'downstate-illinois': ('Downstate Illinois', 3_000_000, 92, 0.23),
    'indiana': ('Indiana', 2_770_000, 92, 0.23),
    'wisconsin': ('Wisconsin', 2_632_000, 98, 0.22),
    'upper-midwest': ('Upper Midwest', 2_387_000, 96, 0.22),
    'kentucky': ('Kentucky', 2_416_000, 82, 0.18),
}

# city id: (market, climate, 1920 county population, 2025 county population, economic strength, football interest)
CITIES = {
    'canton-oh': ('ne-ohio', 'temperateContinental', 177_218, 374_000, 105, 0.35),
    'akron-oh': ('ne-ohio', 'temperateContinental', 286_065, 540_000, 120, 0.30),
    'cleveland-oh': ('ne-ohio', 'temperateContinental', 943_495, 1_230_000, 115, 0.18),
    'youngstown-oh': ('ne-ohio', 'temperateContinental', 186_785, 226_000, 108, 0.25),
    'toledo-oh': ('nw-ohio', 'temperateContinental', 275_721, 427_000, 108, 0.22),
    'columbus-oh': ('central-ohio', 'temperateContinental', 283_951, 1_330_000, 105, 0.25),
    'dayton-oh': ('sw-ohio', 'temperateContinental', 209_532, 537_000, 108, 0.25),
    'cincinnati-oh': ('sw-ohio', 'temperateContinental', 493_678, 830_000, 110, 0.15),
    'pittsburgh-pa': ('western-pa', 'temperateContinental', 1_185_808, 1_230_000, 115, 0.20),
    'buffalo-ny': ('western-ny', 'northernContinental', 634_688, 950_000, 112, 0.20),
    'rochester-ny': ('western-ny', 'northernContinental', 352_034, 750_000, 110, 0.20),
    'new-york-ny': ('new-york', 'temperateContinental', 5_620_048, 8_480_000, 130, 0.12),
    'philadelphia-pa': ('delaware-valley', 'temperateContinental', 1_823_779, 1_570_000, 118, 0.15),
    'detroit-mi': ('michigan', 'northernContinental', 1_177_645, 1_750_000, 125, 0.15),
    'chicago-il': ('chicagoland', 'temperateContinental', 3_053_017, 5_090_000, 120, 0.15),
    'hammond-in': ('chicagoland', 'temperateContinental', 159_957, 500_000, 105, 0.25),
    'decatur-il': ('downstate-illinois', 'temperateContinental', 65_252, 102_000, 95, 0.30),
    'rock-island-il': ('downstate-illinois', 'temperateContinental', 92_297, 142_000, 98, 0.30),
    'muncie-in': ('indiana', 'temperateContinental', 56_377, 111_000, 95, 0.30),
    'evansville-in': ('indiana', 'temperateContinental', 92_293, 180_000, 95, 0.22),
    'milwaukee-wi': ('wisconsin', 'northernContinental', 539_449, 930_000, 110, 0.15),
    'green-bay-wi': ('wisconsin', 'northernContinental', 61_889, 270_000, 95, 0.35),
    'minneapolis-mn': ('upper-midwest', 'northernContinental', 415_419, 1_280_000, 110, 0.20),
    'louisville-ky': ('kentucky', 'temperateContinental', 286_369, 780_000, 98, 0.15),
}

YEARS = 2025 - 1920
r4 = lambda x: round(x, 4)
r5 = lambda x: round(x, 5)


def sports_pct(strength):
    # Cities and wealthier markets a little above the national 55% (1890 used +12.5% for cities).
    return r4(min(0.65, SPORTS * (1 + 0.1 * (strength - 95) / 25)))


markets = [
    {'id': mid, 'name': name, 'nationId': 'usa', 'population': pop, 'baselineGrowth': 0.008, 'economicStrength': es,
     'sportsFanPct': sports_pct(es), 'footballFanPct': fb, 'leagueFanPct': 0}
    for mid, (name, pop, es, fb) in MARKETS.items()
]
cities = [
    {'id': cid, 'marketId': m, 'climateType': clim, 'population': pop, 'baselineGrowth': r5((now / pop) ** (1 / YEARS) - 1),
     'economicStrength': es, 'sportsFanPct': r4(min(0.65, SPORTS * 1.1)), 'footballFanPct': fb, 'leagueFanPct': 0}
    for cid, (m, clim, pop, now, es, fb) in CITIES.items()
]

data = {
    'schemaVersion': 1,
    'dataVersion': '1920-sample-1',
    'startYear': 1920,
    'notes': (
        'Start of the NFL sample, generated by tools/gen_world_1920.py. Cities are their home counties at the 1920 Census '
        '(approximate); markets are hand-drawn groups with approximate 1920 populations. Growth rates are (2025 / 1920) ^ '
        '(1/105) - 1. Nationally 55% sports and 20% football interest (Popularity §4.2, §5.2); no league fans yet. '
        'All values are placeholders.'
    ),
    'economy': {
        # Price index (2000 = 100): CPI 1920 ≈ 20.0 / 172.2. Growth index (2000 = 100): real GDP per
        # person ≈ 21% of 2000's. Inflation and growth are long-run starting tendencies, not 1920's
        # post-war spike (Real Events bring the 1920-21 depression). Base rate: 1920 lending ≈ 6%.
        # National earnings: average full-time annual earnings ≈ $1,400 in 1920.
        'priceIndex': 11.6,
        'growthIndex': 21,
        'inflation': 0.02,
        'growth': 0.02,
        'baseRate': 0.06,
        'nationalEarnings': 1400,
    },
    'nations': [
        {'id': 'usa', 'name': 'United States', 'population': NATION_POP, 'baselineGrowth': 0.01,
         'economicStrength': 100, 'sportsFanPct': SPORTS, 'footballFanPct': FOOTBALL, 'leagueFanPct': 0},
    ],
    'markets': markets,
    'cities': cities,
    'franchiseFans': {
        'metro': {'casualFanPct': 0, 'dieHardFanPct': 0},
        'market': {'casualFanPct': 0, 'dieHardFanPct': 0},
        'national': {'casualFanPct': 0, 'dieHardFanPct': 0},
    },
}

# Hierarchy checks (the app validates the same way).
for m in markets:
    inside = [c for c in cities if c['marketId'] == m['id']]
    assert sum(c['population'] for c in inside) <= m['population'], m['id']
    for k in ('sportsFanPct', 'footballFanPct'):
        assert sum(c['population'] * c[k] for c in inside) <= m['population'] * m[k] + 1, (m['id'], k)
assert sum(m['population'] for m in markets) <= NATION_POP

with open(out, 'w', encoding='utf-8') as f:
    json.dump(data, f, indent=2, ensure_ascii=False)
    f.write('\n')
print(len(cities), 'cities,', len(markets), 'markets')
