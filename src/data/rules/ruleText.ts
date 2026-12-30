import type { MoneyText } from './moneyText'

// "How it works" for every rule the owner can set (Jeff, Dec 30): what it is and what it does, in
// plain words. Describes what the game really does today; change the words when that changes. The
// Financial Rules are in moneyText.ts, since they also show his own team's dollars.

export const RULE_TEXT: Record<string, MoneyText> = {
  // ---- Field & Game Structure ----
  FIELD_LENGTH: { about: ['The distance from goal line to goal line. End zones are extra.', 'On a longer field, drives take more plays to reach the end zone and there is less scoring. A shorter field does the opposite and brings field goals into range sooner.'] },
  FIELD_WIDTH: { about: ['The distance from sideline to sideline.', 'A wider field gives runners and receivers more room, so both running and passing gain more. A narrow one crowds everybody together and helps the defense.'] },
  END_ZONE_DEPTH: { about: ['How deep the end zones are.', 'A league needs an end zone before the goalposts can move to the back of it. With the posts there, a deeper end zone makes every kick longer.'] },
  GAME_DURATION: { about: ['Total playing time, not counting overtime. It is divided evenly among the periods.', 'A longer game has more plays, more points and more statistics, and leaves players more tired and more often hurt.'] },
  PERIOD_STRUCTURE: {
    about: ['How many periods the playing time is divided into. More breaks mean more rest for the players.'],
    options: { '2': 'Two halves with one long break.', '3': 'Three periods. The team with the ball keeps it across the breaks.', '4': 'Four quarters: halftime in the middle and a short break in each half.' },
  },
  OVERTIME_FORMAT: {
    about: ['What happens when a game is tied at the end. A playoff or title game always goes on until somebody wins.'],
    options: {
      None: 'The game ends in a tie.',
      'Sudden Death': 'The first team to score wins. Quick, but the other team may never get the ball.',
      'Fixed Period': 'One extra period is played to the end, however many times either team scores.',
      'Equal Possession': 'Each team gets a chance with the ball. After that, the next score wins.',
    },
  },
  OVERTIME_DURATION: { about: ['How long an overtime period lasts. A longer one leaves fewer ties, but more tired players.'] },
  CLOCK_STOPPAGE_RULES: {
    about: ['When the game clock stops between plays. The more it stops, the more plays fit in a game, which means more scoring, bigger statistics, longer games and more tired players.'],
    options: {
      Continuous: 'The clock runs from start to finish, stopping only for major interruptions.',
      'Limited Stoppages': 'The clock runs between plays, and stops for scores and when the ball changes hands.',
      Traditional: 'It also stops after an incomplete pass, and when a play goes out of bounds late in a half. This is close to today\'s NFL.',
      'Extended Stoppages': 'It also stops for every first down and every play out of bounds. College football did much the same for decades.',
      'Stop After Every Play': 'The clock runs only while a play is going on. Games get very long.',
    },
  },
  PLAY_CLOCK_DURATION: { about: ['How long the offense has to snap the ball once the last play is over.', 'A short clock speeds the game up. A long one, or none at all, lets a team that is ahead stand around and run out the game.'] },
  TEAM_TIMEOUTS: { about: ['How many times each team can stop the clock in a half. Unused ones are lost at halftime.', 'Coaches save them for the last minutes. More timeouts make comebacks easier.'] },
  HALFTIME_DURATION: { about: ['How long the break in the middle of the game is.', 'A longer one gives tired players more rest for the second half, but makes the day longer for the crowd.'] },

  // ---- Possession & Advancement ----
  DOWNS_PER_SERIES: { about: ['How many tries a team gets to make a first down.', 'An extra down keeps drives alive and raises scoring. With fewer, teams punt and kick much more.'] },
  FIRST_DOWN_DISTANCE: { about: ['How many yards a team has to gain to earn a new set of downs.', 'A longer distance ends more drives. It also makes passing worth the risk, since short runs no longer get there.'] },

  // ---- Offensive & Defensive Play ----
  FORWARD_PASS_ALLOWED: { about: ['Whether the ball can be thrown forward.', 'Without it, football is running and kicking. With it, quarterbacks, receivers and pass defenders become worth paying for, and Team Settings lets you choose between running and passing. Teams take years to learn to throw well.'] },
  PRE_SNAP_MOTION: { about: ['How much the offense can move before the snap: 1 is none at all, 3 is sideways or backward, 5 is anything goes.', 'More freedom helps both the run and the pass, because the defense has less time to get set.'] },
  HASH_MARK_WIDTH: { about: ['How close to the sideline a play can start, as a share of the field\'s width. At 100% the ball is put down where the last play ended, even right beside the sideline. At 0% every play starts in the middle.', 'The narrower it is, the more room the offense has on both sides, and the straighter the field goals.'] },

  // ---- Scoring ----
  TOUCHDOWN_POINTS: { about: ['What a touchdown is worth, before the try for extra points.', 'Coaches adjust to the values: when touchdowns are worth more than kicks, they go for it more and kick less.'] },
  FIELD_GOAL_POINTS: { about: ['What a field goal is worth.', 'When it is close to the value of a touchdown, teams kick as soon as they are in range, and a good kicker is worth a lot.'] },
  FIELD_GOAL_DISTANCE_BONUS: { about: ['A field goal from at least this far earns one extra point.', 'It rewards a strong leg and makes long tries worth the risk.'] },
  SAFETY_POINTS: { about: ['What the defense earns for stopping a team behind its own goal line.', 'It is rare. A higher value makes teams more careful near their own end zone.'] },
  KICK_CONVERSION_POINTS: { about: ['What a kick after a touchdown is worth. At 0, there is no kick after a touchdown.'] },
  PLAY_CONVERSION: { about: ['What a team earns for running or passing the ball in after a touchdown, instead of kicking. At 0, it isn\'t allowed.', 'If it is worth more than the kick, coaches have a real choice to make, mostly late in close games.'] },
  KICK_CONVERSION_DISTANCE: { about: ['How far from the goal line the kick after a touchdown is snapped.', 'From close in it is nearly automatic. Farther back, it gets missed, and some games are lost on it.'] },
  PLAY_CONVERSION_DISTANCE: { about: ['How far from the goal line a running or passing try after a touchdown starts.', 'The closer it is, the more often it works, and the more often coaches try it.'] },

  // ---- Kicking & Special Teams ----
  GOALPOST_WIDTH: { about: ['The distance between the goalposts.', 'Wider posts mean more good kicks, and longer ones worth trying.'] },
  GOALPOST_LOCATION: {
    about: ['Where the goalposts stand.'],
    options: { 'Goal Line': 'On the goal line. Kicks are as short as they can be, so there are more of them.', 'End Line': 'At the back of the end zone. Every kick is longer by the depth of the end zone. The NFL moved them there in 1974 to get more touchdowns.' },
  },
  KICKOFF_LOCATION: { about: ['The yard line the ball is kicked off from.', 'The farther up the field, the more kicks reach the end zone. That means fewer returns and fewer injuries.'] },
  TOUCHBACK_LOCATION: { about: ['Where a team starts when it doesn\'t bring a kick out of its own end zone.', 'The farther out it is, the more often the receiving team takes it instead of running the kick back.'] },
  KICKOFF_TOUCHBACK_LOCATION: { about: ['A separate starting spot for kickoffs, when it should differ from the one for punts and other touchbacks.', 'Moving it out discourages returns, which are among the most dangerous plays. It is also where teams start if there is no kickoff.'] },
  KICKOFF_FORMAT: {
    about: ['How play starts at the beginning of each half and after a score.'],
    options: {
      'Rugby Style': 'The kicking team taps the ball and keeps it, then charges in a mass from midfield. The most dangerous play in football.',
      Traditional: 'One team kicks deep, and the other runs it back. Exciting, with a real risk of injury.',
      Protected: 'The kick and the return stay, but the two teams line up close together, so nobody gets a running start. More returns, fewer injuries.',
      'No Kickoff': 'No kick at all. The other team just takes the ball at the touchback spot.',
    },
  },
  PUNT_FORMAT: {
    about: ['What teams can do when they kick the ball away.'],
    options: {
      'Onside Recovery Permitted': 'The kicking team can pick up its own punt and keep it, so a punt can be a trick as well as a surrender.',
      Traditional: 'A punt gives up the ball for a better place on the field.',
      Prohibited: 'No punting. A team must go for it or try a field goal on its last down. There is more scoring, often from short fields.',
    },
  },
  MISSED_FG_POSSESSION: {
    about: ['Where the defense takes over after a missed field goal. The more a miss costs, the more careful coaches are with long tries.'],
    options: {
      Touchback: 'At the touchback spot, or where a short kick comes down. A miss is about as good as a punt, so teams try from almost anywhere.',
      'Line of Scrimmage': 'Where the play started, or the touchback spot if that is better for the defense.',
      'Spot of Kick': 'Where the ball was kicked from, several yards farther back. The most expensive miss. This is today\'s NFL rule.',
    },
  },
  POSSESSION_RECOVERY_FORMAT: {
    about: ['How a team that has just scored can try to get the ball right back. Coaches use it when they are behind late.'],
    options: {
      None: 'They can\'t. The ball always goes to the other team.',
      'Onside Kick': 'A short kick that the kicking team can recover. It seldom works.',
      'Scrimmage Attempt': 'One long-yardage play from scrimmage. Make it and keep the ball, or miss and give it up. It rewards a good passer.',
      Both: 'Coaches can pick either one.',
    },
  },

  // ---- Penalties & Officiating ----
  OFFICIAL_COUNT: { about: ['How many officials work each game.', 'More of them see more fouls and make fewer mistakes, which fans notice. Each one added helps a little less than the one before, and the league pays them all.'] },
  REPLAY_SYSTEM: {
    about: ['Whether a wrong call can be looked at again and fixed. It makes the result fairer, but each review holds up the game.'],
    options: { None: 'The call on the field stands.', 'Official Review': 'The officials decide what gets a second look.', 'Coach Challenges': 'The coaches ask for it. It corrects as many calls as the officials\' own review.' },
  },

  // ---- Player Safety & Equipment ----
  CONTACT_PRACTICE_RESTRICTIONS: {
    about: ['How much full hitting is allowed in practice, in Training Camp and during the season. Less hitting means fewer injuries and fresher players, but players get a little less out of camp. Players like limits.'],
    options: { Unrestricted: 'Coaches hit as often as they want.', Moderate: 'About a quarter less hitting.', Limited: 'About half as much hitting.', 'No Full Contact': 'Hardly any. The fewest injuries and the least gained from camp.' },
  },

  // ---- Rosters & Substitutions ----
  MAX_ROSTER_SIZE: { about: ['The most players a team can carry who are fit to play. Injured players don\'t count.', 'A bigger roster covers injuries and lets players specialize, but every spot is a salary. A small one makes depth precious.'] },
  SUBSTITUTION_RULE: {
    about: ['When a player who has left the game can come back in. This decides whether men play both offense and defense.'],
    options: {
      'No Re-entry': 'Once a man leaves, he is done for the day. The same eleven play offense and defense.',
      'Limited Re-entry': 'A man who leaves can come back in a later period. Still both ways.',
      Restricted: 'Teams can change players when the ball changes hands, but not on every down.',
      Unlimited: 'Anyone, any time. Offense and defense become separate units, and every position can be a specialist.',
    },
  },
  PLAYERS_ON_FIELD: { about: ['How many men each team has on the field.', 'Fewer players leave more open space, so offenses gain more, and rosters can be smaller. More players crowd the field.'] },

  // ---- Player Acquisition & Contracts ----
  DRAFT_FORMAT: {
    about: ['How new players come into the league. Without a draft, they sign with whoever pays and appeals to them most. With one, the team that picks a player is the only one that can sign him. Players like a draft less, because they lose the choice.'],
    options: {
      None: 'New players are free agents. Rich and popular teams do best.',
      'NFL-Style': 'The worst team picks first, and the order is the same in every round. Helps losing teams the most.',
      Random: 'The order is drawn from a hat, and is the same in every round.',
      'Random Snake': 'The order is drawn from a hat and turns around every round, so nobody is always last.',
      'Worst-Team-First Snake': 'The worst team picks first, and the order turns around every round. Helps losing teams a little.',
    },
  },
  DRAFT_ROUNDS: { about: ['How many times each team picks. Players left over can sign with anyone.', 'The first few rounds hold nearly all the talent. More rounds mostly decide who gets the long shots.'] },
  FREE_AGENCY: {
    about: ['What happens to a player whose contract is up. More freedom raises pay and makes players happier. Less freedom keeps teams together and holds pay down.'],
    options: {
      Unrestricted: 'He can sign with anyone.',
      Limited: 'He can take an offer from anyone, but his old team keeps him if it matches.',
      'Service-Based': 'A young player\'s team can match any offer. After enough seasons, he is free.',
      Reserve: 'He can only sign with his old team, or sit out. Players hate it.',
    },
  },
  FREE_AGENCY_SERVICE_YEARS: { about: ['How many professional seasons a player needs before he can sign with anyone. Until then, his team can match any offer he gets.', 'A lower number moves more stars around sooner.'] },
  CONTRACT_GUARANTEES: {
    about: ['What a team still owes a player it lets go.'],
    options: {
      'Game-by-Game': 'Nothing. He is paid for the weeks he is on the roster and able to play. An injured man isn\'t paid.',
      'Season Guaranteed': 'The rest of this season\'s salary. Injured players are paid too.',
      'Fully Guaranteed': 'Every year left on the contract. A long deal becomes a real risk.',
    },
  },
  PLAYER_TRADING: {
    about: ['Whether clubs can trade a player without asking him. For now this changes how players feel about the league and how strong their hand is in pay talks. It doesn\'t stop trades yet.'],
    options: { Prohibited: 'No player is traded against his will. Players like this most.', 'Consent Required': 'A player has a say in where he goes.', Unrestricted: 'Clubs trade players as they like. Players like this least.' },
  },
  DRAFT_PICK_TRADING: { about: ['Whether draft picks can be part of a trade.', 'It makes trades easier to agree on, and lets a team give up future picks for help now, or do the reverse.'] },

  // ---- Schedule & Championship ----
  REGULAR_SEASON_GAMES: { about: ['How many games each team plays before the postseason.', 'More games mean more ticket and media money, and more injuries and wear. A long season also makes it likelier that the best team finishes on top.'] },
  PRESEASON_GAMES: { about: ['Games before the season that don\'t count.', 'They bring in some money from smaller crowds, and players can get hurt.'] },
  BYE_WEEKS: { about: ['Weeks off for each team during the season. The schedule may need a few more to fit every game in.', 'A week off lets tired and injured players recover, and makes the season longer.'] },
  DIVISION_STRUCTURE: {
    about: ['How the teams are grouped. Groups are drawn by where the teams are. Division winners get into the playoffs ahead of teams with better records.'],
    options: {
      'Single League': 'One table. Everybody is compared with everybody.',
      Divisions: 'Small groups of neighbors, each with its own winner.',
      Conferences: 'Two halves. In a playoff, each half sends its own champion to the final.',
      'Conferences & Divisions': 'Two halves, each split into divisions. This is today\'s NFL.',
    },
  },
  SCHEDULE_BALANCE: {
    about: ['Who plays whom. Playing neighbors and rivals often saves travel. Playing everyone makes the standings fairer.'],
    options: {
      Regional: 'Teams close to each other meet more often.',
      'Group Exclusive': 'Teams only play inside their own conference or division.',
      'Group Focused': 'Mostly inside the group, with some games against the rest.',
      Balanced: 'Everyone meets everyone as evenly as the number of games allows.',
    },
  },
  CHAMPIONSHIP_FORMAT: {
    about: ['How the champion is decided. A title game or a playoff brings in some of the biggest crowds of the year.'],
    options: {
      'No Championship Game': 'The best record wins. If teams are tied, the one that outscored its opponents by clearly more wins. If that is close too, it goes to a popular vote, and people argue about it.',
      'Championship Game': 'The best two teams (or the two group winners) play one game for the title.',
      'Playoff Tournament': 'Several teams qualify, and a loss sends you home. More teams have something to play for, but the best team doesn\'t always win.',
    },
  },
  PLAYOFF_TEAMS: { about: ['How many teams make the playoffs. With conferences, each gets half the places. Division winners go in first, then the best of the rest. If the numbers don\'t come out even, the best teams skip the first round.', 'More places keep more teams in the race and add playoff games. They also make the regular season matter less.'] },

  // ---- Commercial & Media ----
  HOME_BLACKOUT: {
    about: ['Whether a home game can be shown on television in its own city. Keeping it off fills more seats, but local stations pay less and fewer new fans see the team.'],
    options: { 'No Blackouts': 'Every game can be shown at home.', 'Conditional Blackouts': 'Shown at home only when the stadium is close to full. A small gain in crowds for a small loss in television money.', 'Home Market Blackouts': 'Never shown at home. The most seats sold, and the least local television money.' },
  },
  COMMERCIAL_BREAKS: { about: ['How often a televised game stops for advertising, from 1 (hardly ever) to 10 (constantly).', 'Broadcasters pay more for each step up. Every step also makes the game about a minute and a half longer, and fans enjoy a slow game less.'] },
  COMMERCIAL_ADVERTISING: { about: ['How much advertising the league allows in stadiums and on uniforms, from 1 (none) to 10 (nearly anything).', 'At level 5, teams can sell their stadium\'s name to a company. That is worth money every year, and is on the Stadium & Facilities screen. The other levels don\'t change income yet.'] },
}

/** While nobody has thought of a championship game (Jeff, Dec 30). */
export const CHAMPIONSHIP_HISTORY =
  'Nobody in the league has suggested a championship game yet. That sounds strange today, but it took a long time in real life too. College football named its champions by vote for generations. '
  + 'Then two seasons in a row, 1990 and 1991, ended with two teams each claiming the title. Only after that did the bowls start working together to match the top two teams. '
  + 'The NFL\'s first title game came about the same way, after two teams tied for first in 1932. A tie at the top of your standings is what could give somebody the idea here.'
/** With a title game, before anyone has thought of a tournament. */
export const PLAYOFF_HISTORY =
  'Nobody has suggested letting in more than two teams yet. The NFL ran for decades with one title game, and college football didn\'t have a four-team playoff until the 2014 season.'
