export interface City {
  id: string
  name: string
  state: string
  lat: number
  lon: number
  /** Usual team abbreviation when it isn't the default (first three letters, or initials of a multi-word name). */
  abbr?: string
}

// Sample entries; this is where the real cities DB grows.
export const CITIES: City[] = [
  { id: 'canton-oh',     name: 'Canton',     state: 'OH', lat: 40.7989, lon: -81.3784 },
  { id: 'portsmouth-oh', name: 'Portsmouth', state: 'OH', lat: 38.7317, lon: -82.9977 },
  { id: 'massillon-oh',  name: 'Massillon',  state: 'OH', lat: 40.7967, lon: -81.5215 },
  { id: 'akron-oh',      name: 'Akron',      state: 'OH', lat: 41.0814, lon: -81.5190 },
  { id: 'cleveland-oh',  name: 'Cleveland',  state: 'OH', lat: 41.4993, lon: -81.6944 },
  { id: 'youngstown-oh', name: 'Youngstown', state: 'OH', lat: 41.0998, lon: -80.6495 },
  { id: 'columbus-oh',   name: 'Columbus',   state: 'OH', lat: 39.9612, lon: -82.9988 },
  { id: 'toledo-oh',     name: 'Toledo',     state: 'OH', lat: 41.6528, lon: -83.5379 },
  { id: 'dayton-oh',     name: 'Dayton',     state: 'OH', lat: 39.7589, lon: -84.1916 },
  // 1920 Start of the NFL cities (APFA clubs and early joiners) not listed elsewhere.
  { id: 'rochester-ny',   name: 'Rochester',   state: 'NY', lat: 43.1566, lon: -77.6088 },
  { id: 'hammond-in',     name: 'Hammond',     state: 'IN', lat: 41.5834, lon: -87.5000 },
  { id: 'decatur-il',     name: 'Decatur',     state: 'IL', lat: 39.8403, lon: -88.9548 },
  { id: 'rock-island-il', name: 'Rock Island', state: 'IL', lat: 41.5095, lon: -90.5787 },
  { id: 'muncie-in',      name: 'Muncie',      state: 'IN', lat: 40.1934, lon: -85.3864 },
  { id: 'evansville-in',  name: 'Evansville',  state: 'IN', lat: 37.9716, lon: -87.5711 },


  { id: 'new-york-ny',       name: 'New York',       state: 'NY', lat: 40.7128, lon: -74.0060 },
  { id: 'los-angeles-ca',    name: 'Los Angeles',    state: 'CA', lat: 34.0522, lon: -118.2437 },
  { id: 'chicago-il',       name: 'Chicago',        state: 'IL', lat: 41.8781, lon: -87.6298 },
  { id: 'houston-tx',        name: 'Houston',        state: 'TX', lat: 29.7604, lon: -95.3698 },
  { id: 'phoenix-az',        name: 'Phoenix',        state: 'AZ', abbr: 'PHX', lat: 33.4484, lon: -112.0740 },
  { id: 'philadelphia-pa',  name: 'Philadelphia',   state: 'PA', lat: 39.9526, lon: -75.1652 },
  { id: 'san-antonio-tx',    name: 'San Antonio',    state: 'TX', lat: 29.4241, lon: -98.4936 },
  { id: 'san-diego-ca',      name: 'San Diego',      state: 'CA', lat: 32.7157, lon: -117.1611 },
  { id: 'dallas-tx',         name: 'Dallas',         state: 'TX', lat: 32.7767, lon: -96.7970 },
  { id: 'fort-worth-tx',    name: 'Fort Worth',     state: 'TX', lat: 32.7555, lon: -97.3308 },
  { id: 'jacksonville-fl',  name: 'Jacksonville',   state: 'FL', abbr: 'JAX', lat: 30.3322, lon: -81.6557 },
  { id: 'austin-tx',         name: 'Austin',         state: 'TX', lat: 30.2672, lon: -97.7431 },
  { id: 'san-jose-ca',       name: 'San Jose',       state: 'CA', lat: 37.3382, lon: -121.8863 },
  { id: 'charlotte-nc',      name: 'Charlotte',      state: 'NC', lat: 35.2271, lon: -80.8431 },
  { id: 'indianapolis-in',   name: 'Indianapolis',   state: 'IN', lat: 39.7684, lon: -86.1581 },
  { id: 'san-francisco-ca',  name: 'San Francisco',  state: 'CA', lat: 37.7749, lon: -122.4194 },
  { id: 'seattle-wa',        name: 'Seattle',        state: 'WA', lat: 47.6062, lon: -122.3321 },
  { id: 'denver-co',         name: 'Denver',         state: 'CO', lat: 39.7392, lon: -104.9903 },
  { id: 'nashville-tn',      name: 'Nashville',      state: 'TN', lat: 36.1627, lon: -86.7816 },
  { id: 'oklahoma-city-ok',  name: 'Oklahoma City',  state: 'OK', abbr: 'OKC', lat: 35.4676, lon: -97.5164 },
  { id: 'washington-dc',     name: 'Washington',     state: 'DC', lat: 38.9072, lon: -77.0369 },
  { id: 'el-paso-tx',        name: 'El Paso',        state: 'TX', lat: 31.7619, lon: -106.4850 },
  { id: 'las-vegas-nv',      name: 'Las Vegas',      state: 'NV', lat: 36.1699, lon: -115.1398 },
  { id: 'boston-ma',         name: 'Boston',         state: 'MA', lat: 42.3601, lon: -71.0589 },
  { id: 'detroit-mi',        name: 'Detroit',        state: 'MI', lat: 42.3314, lon: -83.0458 },
  { id: 'louisville-ky',     name: 'Louisville',     state: 'KY', lat: 38.2527, lon: -85.7585 },
  { id: 'portland-or',       name: 'Portland',       state: 'OR', lat: 45.5152, lon: -122.6784 },
  { id: 'memphis-tn',        name: 'Memphis',        state: 'TN', lat: 35.1495, lon: -90.0490 },
  { id: 'baltimore-md',      name: 'Baltimore',      state: 'MD', lat: 39.2904, lon: -76.6122 },
  { id: 'milwaukee-wi',      name: 'Milwaukee',      state: 'WI', lat: 43.0389, lon: -87.9065 },
  { id: 'albuquerque-nm',    name: 'Albuquerque',    state: 'NM', abbr: 'ABQ', lat: 35.0844, lon: -106.6504 },
  { id: 'fresno-ca',         name: 'Fresno',         state: 'CA', lat: 36.7378, lon: -119.7871 },
  { id: 'tucson-az',         name: 'Tucson',         state: 'AZ', lat: 32.2226, lon: -110.9747 },
  { id: 'sacramento-ca',     name: 'Sacramento',     state: 'CA', lat: 38.5816, lon: -121.4944 },
  { id: 'atlanta-ga',        name: 'Atlanta',        state: 'GA', lat: 33.7490, lon: -84.3880 },
  { id: 'kansas-city-mo',    name: 'Kansas City',    state: 'MO', lat: 39.0997, lon: -94.5786 },
  { id: 'mesa-az',           name: 'Mesa',           state: 'AZ', lat: 33.4152, lon: -111.8315 },
  { id: 'raleigh-nc',        name: 'Raleigh',        state: 'NC', lat: 35.7796, lon: -78.6382 },
  { id: 'colorado-springs-co', name: 'Colorado Springs', state: 'CO', lat: 38.8339, lon: -104.8214 },
  { id: 'miami-fl',          name: 'Miami',          state: 'FL', lat: 25.7617, lon: -80.1918 },
  { id: 'omaha-ne',          name: 'Omaha',          state: 'NE', lat: 41.2565, lon: -95.9345 },
  { id: 'virginia-beach-va', name: 'Virginia Beach', state: 'VA', lat: 36.8529, lon: -75.9780 },
  { id: 'long-beach-ca',     name: 'Long Beach',     state: 'CA', lat: 33.7701, lon: -118.1937 },
  { id: 'oakland-ca',        name: 'Oakland',        state: 'CA', lat: 37.8044, lon: -122.2712 },
  { id: 'minneapolis-mn',    name: 'Minneapolis',    state: 'MN', lat: 44.9778, lon: -93.2650 },
  { id: 'bakersfield-ca',    name: 'Bakersfield',    state: 'CA', lat: 35.3733, lon: -119.0187 },
  { id: 'tulsa-ok',          name: 'Tulsa',          state: 'OK', lat: 36.1540, lon: -95.9928 },
  { id: 'tampa-fl',          name: 'Tampa',          state: 'FL', abbr: 'TB', lat: 27.9506, lon: -82.4572 },
  { id: 'aurora-co',         name: 'Aurora',         state: 'CO', lat: 39.7294, lon: -104.8319 },
  { id: 'new-orleans-la',    name: 'New Orleans',    state: 'LA', abbr: 'NO', lat: 29.9511, lon: -90.0715 },
  { id: 'st-louis-mo',       name: 'St. Louis',      state: 'MO', abbr: 'STL', lat: 38.6270, lon: -90.1994 },
  { id: 'orlando-fl',        name: 'Orlando',        state: 'FL', lat: 28.5383, lon: -81.3792 },
  { id: 'birmingham-al',     name: 'Birmingham',     state: 'AL', lat: 33.5186, lon: -86.8104 },
  { id: 'riverside-ca',      name: 'Riverside',      state: 'CA', lat: 33.9806, lon: -117.3755 },

  // South Dakota
  { id: 'sioux-falls-sd',   name: 'Sioux Falls',   state: 'SD', lat: 43.5446, lon: -96.7311 },
  { id: 'rapid-city-sd',    name: 'Rapid City',    state: 'SD', lat: 44.0805, lon: -103.2310 },
  { id: 'aberdeen-sd',      name: 'Aberdeen',      state: 'SD', lat: 45.4647, lon: -98.4865 },
  { id: 'brookings-sd',     name: 'Brookings',     state: 'SD', lat: 44.3114, lon: -96.7984 },
  { id: 'watertown-sd',     name: 'Watertown',     state: 'SD', lat: 44.8994, lon: -97.1151 },
  { id: 'mitchell-sd',      name: 'Mitchell',      state: 'SD', lat: 43.7094, lon: -98.0298 },
  { id: 'yankton-sd',       name: 'Yankton',       state: 'SD', lat: 42.8711, lon: -97.3973 },
  { id: 'pierre-sd',        name: 'Pierre',        state: 'SD', lat: 44.3683, lon: -100.3510 },

  // North Dakota
  { id: 'fargo-nd',         name: 'Fargo',         state: 'ND', lat: 46.8772, lon: -96.7898 },
  { id: 'bismarck-nd',      name: 'Bismarck',      state: 'ND', lat: 46.8083, lon: -100.7837 },
  { id: 'grand-forks-nd',   name: 'Grand Forks',   state: 'ND', lat: 47.9253, lon: -97.0329 },
  { id: 'minot-nd',         name: 'Minot',         state: 'ND', lat: 48.2325, lon: -101.2963 },
  { id: 'williston-nd',     name: 'Williston',     state: 'ND', lat: 48.1470, lon: -103.6180 },
  { id: 'dickinson-nd',     name: 'Dickinson',     state: 'ND', lat: 46.8792, lon: -102.7896 },
  { id: 'jamestown-nd',     name: 'Jamestown',     state: 'ND', lat: 46.9105, lon: -98.7084 },

  // Montana
  { id: 'billings-mt',      name: 'Billings',      state: 'MT', lat: 45.7833, lon: -108.5007 },
  { id: 'missoula-mt',      name: 'Missoula',      state: 'MT', lat: 46.8721, lon: -113.9940 },
  { id: 'great-falls-mt',   name: 'Great Falls',   state: 'MT', lat: 47.5053, lon: -111.3008 },
  { id: 'bozeman-mt',       name: 'Bozeman',       state: 'MT', lat: 45.6770, lon: -111.0429 },
  { id: 'helena-mt',        name: 'Helena',        state: 'MT', lat: 46.5891, lon: -112.0391 },

  // Wyoming
  { id: 'cheyenne-wy',      name: 'Cheyenne',      state: 'WY', lat: 41.1400, lon: -104.8202 },
  { id: 'casper-wy',        name: 'Casper',        state: 'WY', lat: 42.8501, lon: -106.3252 },
  { id: 'laramie-wy',       name: 'Laramie',       state: 'WY', lat: 41.3114, lon: -105.5911 },

  // Idaho
  { id: 'boise-id',         name: 'Boise',         state: 'ID', lat: 43.6150, lon: -116.2023 },
  { id: 'idaho-falls-id',   name: 'Idaho Falls',   state: 'ID', lat: 43.4917, lon: -112.0339 },
  { id: 'pocatello-id',     name: 'Pocatello',     state: 'ID', lat: 42.8713, lon: -112.4455 },

  // Utah
  { id: 'salt-lake-city-ut', name: 'Salt Lake City', state: 'UT', lat: 40.7608, lon: -111.8910 },
  { id: 'provo-ut',         name: 'Provo',         state: 'UT', lat: 40.2338, lon: -111.6585 },
  { id: 'ogden-ut',         name: 'Ogden',         state: 'UT', lat: 41.2230, lon: -111.9738 },

  // Nebraska and Kansas
  { id: 'lincoln-ne',       name: 'Lincoln',       state: 'NE', lat: 40.8136, lon: -96.7026 },
  { id: 'wichita-ks',       name: 'Wichita',       state: 'KS', lat: 37.6872, lon: -97.3301 },

  // Iowa
  { id: 'des-moines-ia',    name: 'Des Moines',    state: 'IA', lat: 41.5868, lon: -93.6250 },
  { id: 'sioux-city-ia',    name: 'Sioux City',    state: 'IA', lat: 42.4999, lon: -96.4003 },
  { id: 'cedar-rapids-ia',  name: 'Cedar Rapids',  state: 'IA', lat: 41.9779, lon: -91.6656 },

  // Wisconsin
  { id: 'madison-wi',       name: 'Madison',       state: 'WI', lat: 43.0731, lon: -89.4012 },
  { id: 'green-bay-wi',     name: 'Green Bay',     state: 'WI', lat: 44.5133, lon: -88.0133 },

  // Other cities
  { id: 'toledo-oh',        name: 'Toledo',        state: 'OH', lat: 41.6528, lon: -83.5379 },
  { id: 'cincinnati-oh',    name: 'Cincinnati',    state: 'OH', lat: 39.1031, lon: -84.5120 },
  { id: 'pittsburgh-pa',    name: 'Pittsburgh',    state: 'PA', lat: 40.4406, lon: -79.9959 },
  { id: 'buffalo-ny',       name: 'Buffalo',       state: 'NY', lat: 42.8864, lon: -78.8784 },  

  // Maryland
  { id: 'baltimore-md',       name: 'Baltimore',       state: 'MD', lat: 39.2904, lon: -76.6122 },
  { id: 'annapolis-md',       name: 'Annapolis',       state: 'MD', lat: 38.9784, lon: -76.4922 },

  // Pennsylvania
  { id: 'philadelphia-pa',    name: 'Philadelphia',    state: 'PA', lat: 39.9526, lon: -75.1652 },
  { id: 'pittsburgh-pa',      name: 'Pittsburgh',      state: 'PA', lat: 40.4406, lon: -79.9959 },
  { id: 'bethlehem-pa',       name: 'Bethlehem',       state: 'PA', lat: 40.6259, lon: -75.3705 },
  { id: 'east-stroudsburg-pa',name: 'Easton',          state: 'PA', lat: 40.6884, lon: -75.2207 },
  { id: 'carlisle-pa',        name: 'Carlisle',        state: 'PA', lat: 40.2015, lon: -77.2003 },

  // New Jersey
  { id: 'newark-nj',          name: 'Newark',          state: 'NJ', lat: 40.7357, lon: -74.1724 },
  { id: 'new-brunswick-nj',   name: 'New Brunswick',   state: 'NJ', lat: 40.4862, lon: -74.4518 },
  { id: 'princeton-nj',       name: 'Princeton',       state: 'NJ', lat: 40.3573, lon: -74.6672 },

  // New York
  { id: 'new-york-ny',        name: 'New York',        state: 'NY', lat: 40.7128, lon: -74.0060 },
  { id: 'west-point-ny',      name: 'West Point',      state: 'NY', lat: 41.3915, lon: -73.9559 },
  { id: 'ithaca-ny',          name: 'Ithaca',           state: 'NY', lat: 42.4430, lon: -76.5019 },

  // Connecticut
  { id: 'new-haven-ct',       name: 'New Haven',       state: 'CT', lat: 41.3083, lon: -72.9279 },
  { id: 'middletown-ct',      name: 'Middletown',      state: 'CT', lat: 41.5623, lon: -72.6506 },
  { id: 'hartford-ct',        name: 'Hartford',        state: 'CT', lat: 41.7658, lon: -72.6734 },

  // Rhode Island
  { id: 'providence-ri',     name: 'Providence',     state: 'RI', lat: 41.8240, lon: -71.4128 },

  // Massachusetts
  { id: 'boston-ma',          name: 'Boston',          state: 'MA', lat: 42.3601, lon: -71.0589 },
  { id: 'cambridge-ma',       name: 'Cambridge',       state: 'MA', lat: 42.3736, lon: -71.1097 },
  { id: 'worcester-ma',       name: 'Worcester',       state: 'MA', lat: 42.2626, lon: -71.8023 },


]

const byId = new Map(CITIES.map((c) => [c.id, c]))
export function getCity(id: string): City {
     
  const city = byId.get(id)
  if (!city) throw new Error(`Unknown city: ${id}`)
  return city
}
