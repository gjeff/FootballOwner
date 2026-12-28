// Team identity data. Placeholder lists; extend freely.

/** Longest location name or mascot that fits the screens. */
export const TEAM_NAME_LENGTH = 24

export const MASCOTS: string[] = [
"Bulldogs", "Pioneers", "Cardinals", "Bobcats", "Warriors", "Vikings", "Yellow Jackets", "Golden Eagles", "Crusaders", "Knights",
"Bearcats", "Spartans", "Huskies", "Saints", "Blue Devils", "Chargers", "Titans", "Roadrunners", "Buccaneers", "Patriots",
"Trojans", "Aggies", "Scots", "Golden Bears", "Mountaineers", "Cavaliers", "Broncos", "Lancers", "Pirates", "Raiders",
"Braves", "Lakers", "Royals", "Lumberjacks", "Greyhounds", "Red Hawks", "Seahawks", "Blazers", "Bruins", "Stags",
"Highlanders", "Blue Jays", "Buffaloes", "Marauders", "Mavericks", "Colonels", "Terriers", "Cowboys", "Thunder", "Gators",
"Colonials", "Engineers", "Grizzlies", "Wolf Pack", "Bluejays", "Griffins", "Mariners", "Skyhawks", "Phoenix",
"Quakers", "Rangers", "Comets", "Pride", "Golden Knights", "Missionaries", "Blue Angels", "Hilltoppers", "Nighthawks",
"Argonauts", "Red Storm", "Seawolves", "Statesmen", "Monarchs", "Sagehens", "Warhawks", "Bengals", "Maroons", "Tritons",
"Barons", "Flames", "Pacers", "49ers", "Norse", "Lynx", "Mountain Lions", "Thoroughbreds", "Blue Knights", "Blue Raiders",
"Boll Weevils", "Timberwolves", "Ambassadors", "Golden Rams", "Red Dragons", "Red Raiders", "Catamounts", "Commodores", "Hurricanes",
"Orediggers", "Red Wolves", "Volunteers", "Defenders", "Foresters", "Gamecocks", "Clippers", "Corsairs", "Evangels",
"Mounties", "Paladins", "Rattlers", "Senators", "Bantams", "Beacons", "Big Red", "Deacons", "Express", 
"Muskies", "Ospreys", "Tartans", "Tommies", "Vulcans", "Aztecs", "Broncs", "Flyers", "Mules", "Rams",
"Miners", "Pilots", "Pipers", "Rebels", "Dukes", "Gaels", "Lyons", "Stars", "Storm", "Astronauts", "Blasters",
"Dons", "Fighting Irish", "Golden Flashes", "Golden Gophers", "Gothic Knights", "Mountain Hawks", "Prairie Wolves", "Purple Raiders",
"Runnin' Rebels", "Running Eagles", "Stormy Petrels", "Texans", "Tuks", "Black Knights", "Claim Jumpers", "Crimson Hawks", "Crimson Storm",
"Demon Deacons", "Golden Flyers", "Golden Tigers", "Green Knights", "Hustlin' Owls", "Little Giants", "Maroon Tigers", "Mighty Sabers", "Moundbuilders", "Mountain Cats",
"Nittany Lions", "Fighting Okra", "Purple Eagles", "Ragin' Cajuns", "Railsplitters", "Varsity Blues", "Banana Slugs", "Blue Dragons", "Blue Streaks",
"Boilermakers", "Broncbusters", "Chanticleers", "Continentals", "Crimson Tide", "Delta Devils", "Flying Fleet", "Golden Bulls", "Golden Gaels", "Golden Hawks",
"Golden Lions", "Gold Nuggets", "Golden Seals", "Great Lakers", "Green Terror", "Horned Frogs", "Leathernecks", "Little Johns",
"Prairie Fire", "Rough Riders", "Scarlet Wave", "Sea Warriors", "Silverswords", "Thunderhawks", "Trailblazers", 
"Bald Eagles", "Black Bears", "Bloodhounds", "Blue Demons", "Blue Tigers", "Boy Wonders", "Cornhuskers", "Golden Suns", "Great Danes", "Hardrockers",
"Jackrabbits", "Keelhaulers", "LumberJacks", "Maple Leafs", "Mighty Macs", "Mighty Oaks", "Nor'easters", "Purple Aces",
"River Hawks", "Sand Sharks", "Sea Beggars", "Sugar Bears", "Swamp Foxes", "White Mules", "Artichokes", "Blackbirds", "Blue Hawks", "Chaparrals",
"Conquerors", "DustDevils", "Gladiators", "Grenadiers", "Green Wave", "Harvesters", "Kohawks",
"Los Libros", "Mean Green", "Midshipmen", "Muleriders", "Musketeers", "Privateers", "Razorbacks", "Red Barons", "Red Devils", "Red Ravens",
"Retrievers", "Ridgebacks", "Riverhawks", "Roughnecks", "Sea Aggies", "Sea Devils", "Skylanders", "Sun Chiefs", "Sun Devils", "Thorobreds",
"Westerners", "Anchormen", "Athenians", "Athletics", "Big Blues", "Big Green", "Billikens", "Blue Boys", "Blue Hens", "Blue Hose",
"Blue Wave", "Canoneers", "Chippewas", "Diplomats", "Excalibur", "Explorers", "Fire Ants", "Firebirds", "Gentlemen",
"Gold Rush", "Governors", "Islanders", "Javelinas", "Lakehawks", "Lightning", "Longhorns",
"Maccabees", "Magicians", "Mastodons", "Mechanics", "Olympians", "Patriotes", "Preachers", "Red Flash", "Red Foxes",
"Red Lions", "Renegades", "Riverbats", "Sasquatch", "Scorpions", "Sea-Hawks", "Seasiders", "Seminoles", "Sentinels", "Skipjacks",
"Skylights", "Sycamores", "Tar Heels", "Terrapins", "Tornadoes", "Valkyries", "Voyageurs", "Avengers", "Battlers", "Bearkats",
"Big Blue", "Bluewave", "Blugolds", "Bronchos", "Buckeyes", "Builders", "Captains", "Carabins", "Cardinal", "Cascades",
"Centaurs", "Choctaws", "Citadins", "Cyclones", "Dirtbags", "Dutchmen", "Gee-Gees", "Generals", "Geoducks", 
"Gryphons", "Harriers", "Hawkeyes", "Hillcats", "Hoosiers", "Ice Dogs", "Ichabods", "Jayhawks", "Johnnies", "Kingsmen",
"Lemmings", "Matadors", "Pointers", "Pomeroys", "Radicals", "Ramblers", "Redbirds", "The Rock", "Rustlers", "Sailfish",
"Scotties", "Seagulls", "Shockers", "Shoremen", "Skippers", "Soldiers", "Stingers", "Sunbirds", "Trappers", "Tribunes",
"Valiants", "Vaqueros", "Apaches", "Archers", "Auggies", "Bishops", "Bombers", "Bonnies", "Brewers", "Bridges",
"Britons", "Bullets", "Caimans", "Celtics", "Cobbers", "Crimson", "Drovers", "Duhawks", "Gaiters",
"Gauchos", "Gorloks", "Gusties", "Gyrenes", "Hatters", "Inferno", "Ironmen", "Jaspers", "Jimmies",
"Keydets", "Kougars", "Loggers", "Marlins", "Mudcats", "Mystics", "Nanooks", "Parsons", "Platypi", 
"Regents", "Reivers", "Rockets", "Samsons", "Setters", "Sooners", "Spirits", "Tartars", "Toppers", "Toreros",
"Tornado", "Tracers", "V-Hawks", "Vandals", "Violets", "Webbies", "Wyverns", "AMCats", "Angels", "Arrows",
"Bison", "Boxers", "Cadets", "Capers", "Demons", "Devils", "Egrets", "Friars", "Giants", "Hokies",
"Judges", "Jumbos", "Lasers", "Lazers", "Lopers", "Majors", "Oilers", "Orange", "Penmen", "Racers",
"Regals", "Saxons", "Spires", "Tetons", "Wesmen", "Yeomen", "Blues", "Bucks", "Godlen Doodles",
"Celts", "Dinos", "Dutch", "Fords", "Hoyas", "Llama", "Lobos", "Lords", "Lutes", "Magic",
"Monks", "Poets", "Profs", "Shock", "Surge", "Toros", "Tribe", "Twins", "Vikes", "Waves",
"Yotes", "Blue", "Ephs", "Fire", "Fury", "Heat", "Jets", "Mocs", "Nads", "Oaks", "Puppies",
"Oles", "Suns", "Tars", "Utes", "Zias", "Zips", "Turtles", "Tarantulas", "Spiders", 
]

export interface StadiumSuffix {
  name: string
  /** Only fits a stadium with a roof. */
  enclosedOnly?: boolean
}

export const STADIUM_SUFFIXES: StadiumSuffix[] = [
  { name: 'Field' }, { name: 'Stadium' }, { name: 'Bowl' }, { name: 'Coliseum' }, { name: 'Arena', enclosedOnly: true },
  { name: 'Park' }, { name: 'Dome', enclosedOnly: true }, { name: 'Grounds' }, { name: 'Center' },
  { name: 'Yard' }, { name: 'Gridiron' }, { name: 'Turf' }, { name: 'Complex' },
  { name: 'Pavilion', enclosedOnly: true }, { name: 'Fortress' }, { name: 'Pit' }, { name: 'Oval' },
  { name: 'Forge' }, { name: 'Temple' },
]

/** Chance a stadium is named after the mascot rather than the city. */
export const MASCOT_STADIUM_CHANCE = 0.3

/**
 * Team color pairs (Jeff, Dec 14): main + accent. AI franchises draw from this list without
 * repeating a main color while the list lasts; the owner picks his own at New Game.
 */
export const TEAM_COLORS: { primary: string; accent: string }[] = [
  { primary: '#0b2265', accent: '#a71930' }, // navy / red
  { primary: '#203731', accent: '#ffb612' }, // forest / gold
  { primary: '#c8102e', accent: '#ffffff' }, // red / white
  { primary: '#4f2683', accent: '#ffc62f' }, // purple / gold
  { primary: '#fb4f14', accent: '#002244' }, // orange / navy
  { primary: '#008e97', accent: '#fc4c02' }, // aqua / orange
  { primary: '#000000', accent: '#a5acaf' }, // black / silver
  { primary: '#002244', accent: '#69be28' }, // navy / lime
  { primary: '#97233f', accent: '#ffb612' }, // cardinal / gold
  { primary: '#0076b6', accent: '#b0b7bc' }, // honolulu blue / silver
  { primary: '#311d00', accent: '#ff3c00' }, // brown / orange
  { primary: '#ffb612', accent: '#101820' }, // gold / black
  { primary: '#004c54', accent: '#a5acaf' }, // midnight green / silver
  { primary: '#d50a0a', accent: '#34302b' }, // red / pewter
  { primary: '#03202f', accent: '#fb4f14' }, // dark navy / orange
  { primary: '#5a1414', accent: '#d3bc8d' }, // maroon / tan
  { primary: '#0085ca', accent: '#101820' }, // carolina blue / black
  { primary: '#125740', accent: '#ffffff' }, // kelly green / white
  { primary: '#002c5f', accent: '#ff7900' }, // blue / orange
  { primary: '#241773', accent: '#9e7c0c' }, // royal purple / metallic gold
  { primary: '#e31837', accent: '#ffb81c' }, // red / gold
  { primary: '#006778', accent: '#d7a22a' }, // teal / gold
  { primary: '#4b92db', accent: '#ffffff' }, // powder blue / white
  { primary: '#a71930', accent: '#000000' }, // crimson / black
]
