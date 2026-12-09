const EARLY_FIRST_NAMES = [
  'John', 'William', 'James', 'George', 'Charles', 'Frank', 'Joseph', 'Henry', 'Robert', 'Thomas',
  'Edward', 'Samuel', 'Albert', 'Walter', 'Arthur', 'Fred', 'Harry', 'Louis', 'David', 'Peter',
  'Michael', 'Patrick', 'Daniel', 'Oscar', 'Herbert', 'Ernest', 'Harvey', 'Jesse', 'Lewis', 'Clarence',
  'Elmer', 'Edwin', 'Eugene', 'Allen', 'Ralph', 'Howard', 'Martin', 'Andrew', 'Jacob', 'August', 'Carl',

  // Additional early-era names
  'Alfred', 'Archie', 'Benjamin', 'Bernard', 'Calvin', 'Cecil', 'Chester', 'Claude', 'Clifford', 'Cornelius',
  'Curtis', 'Dennis', 'Earl', 'Edgar', 'Elliott', 'Emil', 'Felix', 'Francis', 'Frederick', 'Gilbert',
  'Gordon', 'Grover', 'Guy', 'Harrison', 'Horace', 'Hugh', 'Irving', 'Isaac', 'Julius', 'Leonard',
  'Lloyd', 'Luther', 'Milton', 'Morris', 'Nathan', 'Nelson', 'Norman', 'Otto', 'Percy', 'Raymond',
  'Reuben', 'Roland', 'Roy', 'Russell', 'Sidney', 'Stanley', 'Theodore', 'Vincent', 'Warren', 'Wilbur',
  'Willard', 'Willis', 'Winston', 'Wesley', 'Archibald', 'Amos', 'Abraham', 'Ezra', 'Elias', 'Solomon',
]

const FOOTBALL_NICKNAMES = [
  // Big and imposing
  'Bronco', 'Tiny', 'Moose', 'Bull', 'Babe', 
  'Tank', 'Ox', 'Bear', 'Crusher', 'Heavy',

  // Old-school colorful
  'Fats', 'Fatty', 'Chubby', 'Pudge', 'Tubby', 'Shorty', 'Slim',
  'Red', 'Lefty', 'Stumpy', 'Stubby', 'Skeets', 'Dizzy', 'Rags',
  'Buster', 'Buddy', 'Dutch', 'Tex', 'Hap', 'Hinkey', 'Pinky',

  // Tough-guy nicknames
  'Killer', 'Bull', 'Beast', 'Terrible', 
  'Hardrock', 'Roughhouse', 'Gunboat', 'Cannonball',
  'Bulldog', 'Dynamite', 'Battler', 

  // Odd and memorable
  'Goose', 'Possum', 'Skunk', 'Badger', 'Wolf', 'Frog', 'Mouse',
  'Peaches', 'Pickles', 'Porky', 'Ducky', 'Bunny', 'Mule',
  'Toots', 'Bubbles', 'Blinky', 'Snuffy', 'Spud', 'Tadpole', 
]
EARLY_FIRST_NAMES.concat(EARLY_FIRST_NAMES,FOOTBALL_NICKNAMES)

// Add buckets as eras get built, sorted by `from`. The last bucket at or before the year wins.
// (A modern bucket could be generated with faker if you ever want it.)
const FIRST_NAME_BUCKETS: { from: number; names: readonly string[] }[] = [
  { from: 1850, names: EARLY_FIRST_NAMES },
]


export function firstNamesFor(year: number): readonly string[] {
  let names: readonly string[] = EARLY_FIRST_NAMES
  for (const bucket of FIRST_NAME_BUCKETS) if (bucket.from <= year) names = bucket.names
  return names
}


// Sort names into tiers; a higher weight means the name turns up more often.
// Tune the three numbers to taste.
const COMMON = []
const FAMILIAR = []
const RARE = []

COMMON.push('Smith', 'Johnson', 'Williams', 'Jones', 'Brown', 'Davis', 'Miller', 'Wilson', 'Moore', 'Taylor');
COMMON.push('Anderson', 'Thomas', 'Jackson', 'White', 'Harris', 'Martin', 'Thompson', 'Garcia', 'Martinez', 'Robinson');
COMMON.push('Clark', 'Rodriguez', 'Lewis', 'Lee', 'Walker', 'Hall', 'Allen', 'Young', 'Hernandez', 'King');
COMMON.push('Wright', 'Lopez', 'Hill', 'Scott', 'Green', 'Adams', 'Baker', 'Gonzalez', 'Nelson', 'Carter');
COMMON.push('Mitchell', 'Perez', 'Roberts', 'Turner', 'Phillips', 'Campbell', 'Parker', 'Evans', 'Edwards', 'Collins');
COMMON.push('Stewart', 'Sanchez', 'Morris', 'Rogers', 'Reed', 'Cook', 'Morgan', 'Bell', 'Murphy', 'Bailey');
COMMON.push('Rivera', 'Cooper', 'Richardson', 'Cox', 'Howard', 'Ward', 'Torres', 'Peterson', 'Gray', 'Ramirez');
COMMON.push('James', 'Watson', 'Brooks', 'Kelly', 'Sanders', 'Price', 'Bennett', 'Wood', 'Barnes', 'Ross');
COMMON.push('Henderson', 'Coleman', 'Jenkins', 'Perry', 'Powell', 'Long', 'Patterson', 'Hughes', 'Flores', 'Washington');
COMMON.push('Butler', 'Simmons', 'Foster', 'Gonzales', 'Bryant', 'Alexander', 'Russell', 'Griffin', 'Diaz', 'Hayes');
FAMILIAR.push('Myers', 'Ford', 'Hamilton', 'Graham', 'Sullivan', 'Wallace', 'Woods', 'Cole', 'West', 'Jordan');
FAMILIAR.push('Owens', 'Reynolds', 'Fisher', 'Ellis', 'Harrison', 'Gibson', 'McDonald', 'Cruz', 'Marshall', 'Ortiz');
FAMILIAR.push('Gomez', 'Murray', 'Freeman', 'Wells', 'Webb', 'Simpson', 'Stevens', 'Tucker', 'Porter', 'Hunter');
FAMILIAR.push('Hicks', 'Crawford', 'Henry', 'Boyd', 'Mason', 'Morales', 'Kennedy', 'Warren', 'Dixon', 'Ramos');
FAMILIAR.push('Reyes', 'Burns', 'Gordon', 'Shaw', 'Holmes', 'Rice', 'Robertson', 'Hunt', 'Black', 'Daniels');
FAMILIAR.push('Palmer', 'Mills', 'Nichols', 'Grant', 'Knight', 'Ferguson', 'Rose', 'Stone', 'Hawkins', 'Dunn');
FAMILIAR.push('Perkins', 'Hudson', 'Spencer', 'Gardner', 'Stephens', 'Payne', 'Pierce', 'Berry', 'Matthews', 'Arnold');
FAMILIAR.push('Wagner', 'Willis', 'Ray', 'Watkins', 'Olson', 'Carroll', 'Duncan', 'Snyder', 'Hart', 'Cunningham');
FAMILIAR.push('Bradley', 'Lane', 'Andrews', 'Ruiz', 'Harper', 'Fox', 'Riley', 'Armstrong', 'Carpenter', 'Weaver');
FAMILIAR.push('Greene', 'Lawrence', 'Elliott', 'Chavez', 'Sims', 'Austin', 'Peters', 'Kelley', 'Franklin', 'Lawson');
FAMILIAR.push('Fields', 'Gutierrez', 'Ryan', 'Schmidt', 'Carr', 'Vasquez', 'Castillo', 'Wheeler', 'Chapman', 'Oliver');
FAMILIAR.push('Montgomery', 'Richards', 'Williamson', 'Johnston', 'Banks', 'Meyer', 'Bishop', 'McCoy', 'Howell', 'Alvarez');
FAMILIAR.push('Morrison', 'Hansen', 'Fernandez', 'Garza', 'Harvey', 'Little', 'Burton', 'Stanley', 'Nguyen', 'George');
FAMILIAR.push('Jacobs', 'Reid', 'Kim', 'Fuller', 'Lynch', 'Dean', 'Gilbert', 'Garrett', 'Romero', 'Welch');
FAMILIAR.push('Larson', 'Frazier', 'Burke', 'Hanson', 'Day', 'Mendoza', 'Moreno', 'Bowman', 'Medina', 'Fowler');
FAMILIAR.push('Brewer', 'Hoffman', 'Carlson', 'Silva', 'Pearson', 'Holland', 'Douglas', 'Fleming', 'Jensen', 'Vargas');
FAMILIAR.push('Byrd', 'Davidson', 'Hopkins', 'May', 'Terry', 'Herrera', 'Wade', 'Soto', 'Walters', 'Curtis');
FAMILIAR.push('Neal', 'Caldwell', 'Lowe', 'Jennings', 'Barnett', 'Graves', 'Jimenez', 'Horton', 'Shelton', 'Barrett');
FAMILIAR.push('Obrien', 'Castro', 'Sutton', 'Gregory', 'McKinney', 'Lucas', 'Miles', 'Craig', 'Rodriquez', 'Chambers');
FAMILIAR.push('Holt', 'Lambert', 'Fletcher', 'Watts', 'Bates', 'Hale', 'Rhodes', 'Pena', 'Beck', 'Newman');
FAMILIAR.push('Haynes', 'McDaniel', 'Mendez', 'Bush', 'Vaughn', 'Parks', 'Dawson', 'Santiago', 'Norris', 'Hardy');
FAMILIAR.push('Love', 'Steele', 'Curry', 'Powers', 'Schultz', 'Barker', 'Guzman', 'Page', 'Munoz', 'Ball');
FAMILIAR.push('Keller', 'Chandler', 'Weber', 'Leonard', 'Walsh', 'Lyons', 'Ramsey', 'Wolfe', 'Schneider', 'Mullins');
FAMILIAR.push('Benson', 'Sharp', 'Bowen', 'Daniel', 'Barber', 'Cummings', 'Hines', 'Baldwin', 'Griffith', 'Valdez');
FAMILIAR.push('Hubbard', 'Salazar', 'Reeves', 'Warner', 'Stevenson', 'Burgess', 'Santos', 'Tate', 'Cross', 'Garner');
FAMILIAR.push('Mann', 'Mack', 'Moss', 'Thornton', 'Dennis', 'McGee', 'Farmer', 'Delgado', 'Aguilar', 'Vega');
FAMILIAR.push('Glover', 'Manning', 'Cohen', 'Harmon', 'Rodgers', 'Robbins', 'Newton', 'Todd', 'Blair', 'Higgins');
FAMILIAR.push('Ingram', 'Reese', 'Cannon', 'Strickland', 'Townsend', 'Potter', 'Goodwin', 'Walton', 'Rowe', 'Hampton');
FAMILIAR.push('Ortega', 'Patton', 'Swanson', 'Joseph', 'Francis', 'Goodman', 'Maldonado', 'Yates', 'Becker', 'Erickson');
FAMILIAR.push('Hodges', 'Rios', 'Conner', 'Adkins', 'Webster', 'Norman', 'Malone', 'Hammond', 'Flowers', 'Cobb');
FAMILIAR.push('Moody', 'Quinn', 'Blake', 'Maxwell', 'Pope', 'Floyd', 'Osborne', 'Paul', 'McCarthy', 'Guerrero');
FAMILIAR.push('Lindsey', 'Estrada', 'Sandoval', 'Gibbs', 'Tyler', 'Gross', 'Fitzgerald', 'Stokes', 'Doyle', 'Sherman');
FAMILIAR.push('Saunders', 'Wise', 'Colon', 'Gill', 'Alvarado', 'Greer', 'Padilla', 'Simon', 'Waters', 'Nunez');
FAMILIAR.push('Ballard', 'Schwartz', 'McBride', 'Houston', 'Christensen', 'Klein', 'Pratt', 'Briggs', 'Parsons', 'McLaughlin');
FAMILIAR.push('Zimmerman', 'French', 'Buchanan', 'Moran', 'Copeland', 'Roy', 'Pittman', 'Brady', 'McCormick', 'Holloway');
FAMILIAR.push('Brock', 'Poole', 'Frank', 'Logan', 'Owen', 'Bass', 'Marsh', 'Drake', 'Wong', 'Jefferson');
FAMILIAR.push('Park', 'Morton', 'Abbott', 'Sparks', 'Patrick', 'Norton', 'Huff', 'Clayton', 'Massey', 'Lloyd');
FAMILIAR.push('Figueroa', 'Carson', 'Bowers', 'Roberson', 'Barton', 'Tran', 'Lamb', 'Harrington', 'Casey', 'Boone');
FAMILIAR.push('Cortez', 'Clarke', 'Mathis', 'Singleton', 'Wilkins', 'Cain', 'Bryan', 'Underwood', 'Hogan', 'McKenzie');
FAMILIAR.push('Collier', 'Luna', 'Phelps', 'McGuire', 'Allison', 'Bridges', 'Wilkerson', 'Nash', 'Summers', 'Atkins');
FAMILIAR.push('Wilcox', 'Pitts', 'Conley', 'Marquez', 'Burnett', 'Richard', 'Cochran', 'Chase', 'Davenport', 'Hood');
FAMILIAR.push('Gates', 'Clay', 'Ayala', 'Sawyer', 'Roman', 'Vazquez', 'Dickerson', 'Hodge', 'Acosta', 'Flynn');
FAMILIAR.push('Espinoza', 'Nicholson', 'Monroe', 'Wolf', 'Morrow', 'Kirk', 'Randall', 'Anthony', 'Whitaker', 'Oconnor');
FAMILIAR.push('Skinner', 'Ware', 'Molina', 'Kirby', 'Huffman', 'Bradford', 'Charles', 'Gilmore', 'Dominguez', 'Oneal');
FAMILIAR.push('Bruce', 'Lang', 'Combs', 'Kramer', 'Heath', 'Hancock', 'Gallagher', 'Gaines', 'Shaffer', 'Short');
FAMILIAR.push('Wiggins', 'Mathews', 'McClain', 'Fischer', 'Wall', 'Small', 'Melton', 'Hensley', 'Bond', 'Dyer');
FAMILIAR.push('Cameron', 'Grimes', 'Contreras', 'Christian', 'Wyatt', 'Baxter', 'Snow', 'Mosley', 'Shepherd', 'Larsen');
FAMILIAR.push('Hoover', 'Beasley', 'Glenn', 'Petersen', 'Whitehead', 'Meyers', 'Keith', 'Garrison', 'Vincent', 'Shields');
FAMILIAR.push('Horn', 'Savage', 'Olsen', 'Schroeder', 'Hartman', 'Woodard', 'Mueller', 'Kemp', 'Deleon', 'Booth');
FAMILIAR.push('Patel', 'Calhoun', 'Wiley', 'Eaton', 'Cline', 'Navarro', 'Harrell', 'Lester', 'Humphrey', 'Parrish');
FAMILIAR.push('Duran', 'Hutchinson', 'Hess', 'Dorsey', 'Bullock', 'Robles', 'Beard', 'Dalton', 'Avila', 'Vance');
FAMILIAR.push('Rich', 'Blackwell', 'York', 'Johns', 'Blankenship', 'Trevino', 'Salinas', 'Campos', 'Pruitt', 'Moses');
FAMILIAR.push('Callahan', 'Golden', 'Montoya', 'Hardin', 'Guerra', 'McDowell', 'Carey', 'Stafford', 'Gallegos', 'Henson');
FAMILIAR.push('Wilkinson', 'Booker', 'Merritt', 'Miranda', 'Atkinson', 'Orr', 'Decker', 'Hobbs', 'Preston', 'Tanner');
FAMILIAR.push('Knox', 'Pacheco', 'Stephenson', 'Glass', 'Rojas', 'Serrano', 'Marks', 'Hickman', 'English', 'Sweeney');
FAMILIAR.push('Strong', 'Prince', 'McClure', 'Conway', 'Walter', 'Roth', 'Maynard', 'Farrell', 'Lowery', 'Hurst');
FAMILIAR.push('Nixon', 'Weiss', 'Trujillo', 'Ellison', 'Sloan', 'Juarez', 'Winters', 'McLean', 'Randolph', 'Leon');
FAMILIAR.push('Boyer', 'Villarreal', 'McCall', 'Gentry', 'Carrillo', 'Kent', 'Ayers', 'Lara', 'Shannon', 'Sexton');
FAMILIAR.push('Pace', 'Hull', 'Leblanc', 'Browning', 'Velasquez', 'Leach', 'Chang', 'House', 'Sellers', 'Herring');
FAMILIAR.push('Noble', 'Foley', 'Bartlett', 'Mercado', 'Landry', 'Durham', 'Walls', 'Barr', 'McKee', 'Bauer');
RARE.push('Rivers', 'Everett', 'Bradshaw', 'Pugh', 'Velez', 'Rush', 'Estes', 'Dodson', 'Morse', 'Sheppard');
RARE.push('Weeks', 'Camacho', 'Bean', 'Barron', 'Livingston', 'Middleton', 'Spears', 'Branch', 'Blevins', 'Chen');
RARE.push('Kerr', 'McConnell', 'Hatfield', 'Harding', 'Ashley', 'Solis', 'Herman', 'Frost', 'Giles', 'Blackburn');
RARE.push('William', 'Pennington', 'Woodward', 'Finley', 'McIntosh', 'Koch', 'Best', 'Solomon', 'McCullough', 'Dudley');
RARE.push('Nolan', 'Blanchard', 'Rivas', 'Brennan', 'Mejia', 'Kane', 'Benton', 'Joyce', 'Buckley', 'Haley');
RARE.push('Valentine', 'Maddox', 'Russo', 'McKnight', 'Buck', 'Moon', 'McMillan', 'Crosby', 'Berg', 'Dotson');
RARE.push('Mays', 'Roach', 'Church', 'Chan', 'Richmond', 'Meadows', 'Faulkner', 'Oneill', 'Knapp', 'Kline');
RARE.push('Barry', 'Ochoa', 'Jacobson', 'Gay', 'Avery', 'Hendricks', 'Horne', 'Shepard', 'Hebert', 'Cherry');
RARE.push('Cardenas', 'McIntyre', 'Whitney', 'Waller', 'Holman', 'Donaldson', 'Cantu', 'Terrell', 'Morin', 'Gillespie');
RARE.push('Fuentes', 'Tillman', 'Sanford', 'Bentley', 'Peck', 'Key', 'Salas', 'Rollins', 'Gamble', 'Dickson');
RARE.push('Battle', 'Santana', 'Cabrera', 'Cervantes', 'Howe', 'Hinton', 'Hurley', 'Spence', 'Zamora', 'Yang');
RARE.push('McNeil', 'Suarez', 'Case', 'Petty', 'Gould', 'McFarland', 'Sampson', 'Carver', 'Bray', 'Rosario');
RARE.push('MacDonald', 'Stout', 'Hester', 'Melendez', 'Dillon', 'Farley', 'Hopper', 'Galloway', 'Potts', 'Bernard');
RARE.push('Joyner', 'Stein', 'Aguirre', 'Osborn', 'Mercer', 'Bender', 'Franco', 'Rowland', 'Sykes', 'Benjamin');
RARE.push('Travis', 'Pickett', 'Crane', 'Sears', 'Mayo', 'Dunlap', 'Hayden', 'Wilder', 'McKay', 'Coffey');
RARE.push('McCarty', 'Ewing', 'Cooley', 'Vaughan', 'Bonner', 'Cotton', 'Holder', 'Stark', 'Ferrell', 'Cantrell');
RARE.push('Fulton', 'Lynn', 'Lott', 'Calderon', 'Rosa', 'Pollard', 'Hooper', 'Burch', 'Mullen', 'Fry');
RARE.push('Riddle', 'Levy', 'David', 'Duke', 'Odonnell', 'Guy', 'Michael', 'Britt', 'Frederick', 'Daugherty');
RARE.push('Berger', 'Dillard', 'Alston', 'Jarvis', 'Frye', 'Riggs', 'Chaney', 'Odom', 'Duffy', 'Fitzpatrick');
RARE.push('Valenzuela', 'Merrill', 'Mayer', 'Alford', 'McPherson', 'Acevedo', 'Donovan', 'Barrera', 'Albert', 'Cote');
RARE.push('Reilly', 'Compton', 'Raymond', 'Mooney', 'McGowan', 'Craft', 'Cleveland', 'Clemons', 'Wynn', 'Nielsen');
RARE.push('Baird', 'Stanton', 'Snider', 'Rosales', 'Bright', 'Witt', 'Stuart', 'Hays', 'Holden', 'Rutledge');
RARE.push('Kinney', 'Clements', 'Castaneda', 'Slater', 'Hahn', 'Emerson', 'Conrad', 'Burks', 'Delaney', 'Pate');
RARE.push('Lancaster', 'Sweet', 'Justice', 'Tyson', 'Sharpe', 'Whitfield', 'Talley', 'Macias', 'Irwin', 'Burris');
RARE.push('Ratliff', 'McCray', 'Madden', 'Kaufman', 'Beach', 'Goff', 'Cash', 'Bolton', 'McFadden', 'Levine');
RARE.push('Good', 'Byers', 'Kirkland', 'Kidd', 'Workman', 'Carney', 'Dale', 'McLeod', 'Holcomb', 'England');
RARE.push('Finch', 'Head', 'Burt', 'Hendrix', 'Sosa', 'Haney', 'Franks', 'Sargent', 'Nieves', 'Downs');
RARE.push('Rasmussen', 'Bird', 'Hewitt', 'Lindsay', 'Le', 'Foreman', 'Valencia', 'Oneil', 'Delacruz', 'Vinson');
RARE.push('Dejesus', 'Hyde', 'Forbes', 'Gilliam', 'Guthrie', 'Wooten', 'Huber', 'Barlow', 'Boyle', 'McMahon');
RARE.push('Buckner', 'Rocha', 'Puckett', 'Langley', 'Knowles', 'Cooke', 'Velazquez', 'Whitley', 'Noel', 'Vang');
RARE.push('Adderley', 'Aikman', 'Alworth', 'Badgro', 'Barney', 'Battles', 'Baugh', 'Bednarik', 'Bethea', 'Bidwill');
RARE.push('Biletnikoff', 'Blanda', 'Blount', 'Buoniconti', 'Butkus', 'Canadeo', 'Casper', 'Chamberlin', 'Christiansen', 'Connor');
RARE.push('Conzelman', 'Creekmur', 'Csonka', 'Culp', 'DeLamielleure', 'Dent', 'Dierdorf', 'Ditka', 'Doleman', 'Dorsett');
RARE.push('Driscoll', 'Eller', 'Elway', 'Ewbank', 'Faulk', 'Fears', 'Finks', 'Flaherty', 'Fortmann', 'Fouts');
RARE.push('Friedman', 'Gatski', 'Gifford', 'Gillman', 'Grange', 'Gregg', 'Griese', 'Grimm', 'Groza', 'Guyon');
RARE.push('Halas', 'Ham', 'Hanburger', 'Hannah', 'Healey', 'Hein', 'Herber', 'Hickerson', 'Hinkle');
RARE.push('Hirsch', 'Hornung', 'Hutson', 'Irvin', 'Joiner', 'Jurgensen', 'Kiesling', 'Kinard', 'Krause', 'Lambeau');
RARE.push('Langer', 'Lanier', 'Largent', 'Lary', 'Lavelli', 'Layne', 'LeBeau', 'Leemans', 'Lilly', 'Lofton');
RARE.push('Lombardi', 'Luckman', 'Lyman', 'Mackey', 'Marchetti', 'Marino', 'Matson', 'McAfee', 'McCormack', 'McElhenny');
RARE.push('McNally', 'Michalske', 'Millner', 'Mix', 'Monk', 'Montana', 'Motley', 'Munchak', 'Muñoz', 'Musso');
RARE.push('Nagurski', 'Namath', 'Neale', 'Nevers', 'Newsome', 'Nitschke', 'Noll', 'Nomellini', 'Ogden', 'Otto');
RARE.push('Parcells', 'Payton', 'Pihos', 'Randle', 'Renfro', 'Richter', 'Riggins', 'Ringo', 'Roaf', 'Robustelli');
RARE.push('Rozelle', 'Sabol', 'Sapp', 'Sayers', 'Schramm', 'Selmon', 'Shell', 'Shula', 'Singletary', 'St. Clair');
RARE.push('Stallworth', 'Starr', 'Staubach', 'Stautner', 'Stenerud', 'Stram', 'Stydahar', 'Swann', 'Tarkenton', 'Thorpe');
RARE.push('Tippett', 'Tittle', 'Trafton', 'Trippi', 'Tunnell', 'Unitas', 'Upshaw', 'Van Brocklin', 'Van Buren', 'Warfield');
RARE.push('Waterfield', 'Wehrli', 'Weinmeister', 'Winslow', 'Wojciechowicz', 'Woodson', 'Yary', 'Youngblood', 'Mara', 'Rooney');
RARE.push('Bierman', 'Lynner', 'Haselhorst', 'Marcuson', 'Weidebush', 'Brehe', 'Haugan');


export const SURNAMES: readonly (readonly [string, number])[] = [
  ...COMMON.map((name) => [name, 10] as const),
  ...FAMILIAR.map((name) => [name, 3] as const),
  ...RARE.map((name) => [name, 1] as const),
]
