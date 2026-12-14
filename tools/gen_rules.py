"""Generate src/data/rules/catalog.ts from the Master Rules Catalog.

Usage: python3 -I gen_rules.py <catalog.xlsx> <out.ts>

The catalog's constraint columns are free text, so each accepted rule gets a structured spec
here (SPECS). Verbatim catalog text (name, category, effects, notes, raw limits) is copied
alongside so the screen can show it and a reviewer can check the interpretation.
"""
import json
import sys

import openpyxl

src, out = sys.argv[1], sys.argv[2]
wb = openpyxl.load_workbook(src, read_only=True, data_only=True)
rows = list(wb['Master Rules'].iter_rows(values_only=True))
H = {h: i for i, h in enumerate(rows[0])}

# ---- Structured interpretation, one entry per accepted rule --------------------------------
# kind: number | options | boolean
# init: 1890 enacted value (None = the rule's "None/Disabled/Unrestricted" state)
# none: label for the null state when a number rule may be switched off
# default: value used when the rule is first switched on / becomes active
# min/max may reference other rules: {'rule': ID, 'factor': f, 'offset': o} or {'leagueSize': True}
# limit: max net change per League Year (numbers); options always 1 transition/year
# requires: list of requirements for the rule to be in force and editable
#   {'rule': ID, 'is'|'not'|'atLeast': v}, {'concept': ID}, {'innovation': ID}, {'future': True}
# optionRequires: per-option requirements (options not listed are available whenever the rule is)
# reversal: always | window5 | proposals5 | transitions5 | proposalsAnyTime
N, O, B = 'number', 'options', 'boolean'
FIELD_HALF = {'rule': 'FIELD_LENGTH', 'factor': 0.5}
SPECS = {
    'FIELD_LENGTH': dict(kind=N, unit='yards', init=110, min=50, max=150, step=1, limit=10),
    'FIELD_WIDTH': dict(kind=N, unit='yards', init=160 / 3, min=30, max=80, step=1, limit=5),
    'END_ZONE_DEPTH': dict(kind=N, unit='yards', init=0, min=0, max=25, step=1, limit=5),
    'GAME_DURATION': dict(kind=N, unit='minutes', init=90, min=20, max=120, step=1, limit=5),
    'PERIOD_STRUCTURE': dict(kind=O, options=['2', '3', '4'], init='2'),
    'OVERTIME_FORMAT': dict(kind=O, options=['None', 'Sudden Death', 'Fixed Period', 'Equal Possession'], init='None',
                            requires=[{'concept': 'OVERTIME'}]),
    'OVERTIME_DURATION': dict(kind=N, unit='minutes', init=None, min=1, max=30, step=1, limit=5,
                              requires=[{'rule': 'OVERTIME_FORMAT', 'not': 'None'}]),
    'DOWNS_PER_SERIES': dict(kind=N, unit='downs', init=3, min=1, max=20, step=1, limit=1),
    'FIRST_DOWN_DISTANCE': dict(kind=N, unit='yards', init=5, min=1, max={'rule': 'FIELD_LENGTH'}, step=1, limit=5),
    'FORWARD_PASS_ALLOWED': dict(kind=B, init=False, requires=[{'concept': 'FORWARD_PASS'}], reversal='window5'),
    'PASSING_FREEDOM': dict(kind=N, unit='level', init=1, min=1, max=10, step=1, limit=1,
                            requires=[{'rule': 'FORWARD_PASS_ALLOWED', 'is': True}], reversal='proposals5'),
    'PRE_SNAP_MOTION': dict(kind=N, unit='level', init=5, min=1, max=5, step=1, limit=1),
    'BLOCKING_FREEDOM': dict(kind=N, unit='level', init=8, min=1, max=10, step=1, limit=1, reversal='proposals5'),
    'RECEIVER_CONTACT': dict(kind=N, unit='level', init=1, min=1, max=10, step=1, limit=1,
                             requires=[{'rule': 'FORWARD_PASS_ALLOWED', 'is': True}], reversal='proposals5'),
    'FORMATION_RESTRICTIONS': dict(kind=N, unit='level', init=1, min=1, max=10, step=1, limit=1, reversal='proposals5'),
    'IN_GAME_COACHING_INFLUENCE': dict(kind=N, unit='level', init=1, min=1, max=10, step=1, limit=1, reversal='proposalsAnyTime'),
    'HASH_MARK_WIDTH': dict(kind=N, unit='%', init=100, min=0, max=100, step=1, limit=10, requires=[{'concept': 'HASH_MARKS'}]),
    'TOUCHDOWN_POINTS': dict(kind=N, unit='points', init=4, min=1, max=20, step=1, limit=1),
    'FIELD_GOAL_POINTS': dict(kind=N, unit='points', init=5, min=1, max=20, step=1, limit=1),
    # One threshold plus a bonus (defaults 50 yards, +1). Only the threshold is modelled until the
    # rule becomes available; the catalog marks it Future.
    'FIELD_GOAL_DISTANCE_BONUS': dict(kind=N, unit='yards', init=None, none='Disabled', default=50, min=30, max=80, step=5, limit=None,
                                      requires=[{'future': True}]),
    'SAFETY_POINTS': dict(kind=N, unit='points', init=2, min=0, max=5, step=1, limit=1),
    'KICK_CONVERSION_POINTS': dict(kind=N, unit='points', init=2, min=0, max=5, step=1, limit=1),
    'PLAY_CONVERSION': dict(kind=N, unit='points', init=0, min=0, max=5, step=1, limit=1, requires=[{'concept': 'PLAY_CONVERSION'}]),
    'KICK_CONVERSION_DISTANCE': dict(kind=N, unit='yards', init=None, none='Unrestricted', default=2, min=1, max=50, step=1, limit=5,
                                     requires=[{'rule': 'KICK_CONVERSION_POINTS', 'atLeast': 1}]),
    'PLAY_CONVERSION_DISTANCE': dict(kind=N, unit='yards', init=2, min=1, max=50, step=1, limit=5,
                                     requires=[{'rule': 'PLAY_CONVERSION', 'atLeast': 1}]),
    'GOALPOST_WIDTH': dict(kind=N, unit='feet', init=18.5, min=10, max={'rule': 'FIELD_WIDTH', 'factor': 3}, step=0.5, limit=15),
    'GOALPOST_LOCATION': dict(kind=O, options=['Goal Line', 'End Line'], init='Goal Line',
                              optionRequires={'End Line': [{'rule': 'END_ZONE_DEPTH', 'atLeast': 1}]}),
    'KICKOFF_LOCATION': dict(kind=N, unit='yard line', init=55, min=0, max=FIELD_HALF, step=5, limit=20,
                             requires=[{'rule': 'KICKOFF_FORMAT', 'not': 'No Kickoff'}]),
    'TOUCHBACK_LOCATION': dict(kind=N, unit='yard line', init=25, min=0, max=FIELD_HALF, step=5, limit=20),
    'KICKOFF_FORMAT': dict(kind=O, options=['Rugby Style', 'Traditional', 'Protected', 'No Kickoff'], init='Rugby Style', reversal='transitions5',
                           optionRequires={'Traditional': [{'concept': 'KICKOFF_TRADITIONAL'}], 'Protected': [{'concept': 'KICKOFF_PROTECTED'}],
                                           'No Kickoff': [{'concept': 'KICKOFF_NONE'}]}),
    # Removing onside recovery has a 5-year reversal; the other transitions are always configurable.
    'PUNT_FORMAT': dict(kind=O, options=['Onside Recovery Permitted', 'Traditional', 'Prohibited'], init='Onside Recovery Permitted',
                        reversal='transitions5'),
    'RETURN_PROTECTION': dict(kind=N, unit='level', init=4, min=1, max=10, step=1, limit=1),
    'POSSESSION_RECOVERY_FORMAT': dict(kind=O, options=['None', 'Onside Kick', 'Scrimmage Attempt', 'Both'], init='Onside Kick',
                                       requires=[{'rule': 'KICKOFF_FORMAT', 'not': 'Rugby Style'}],
                                       optionRequires={'Scrimmage Attempt': [{'concept': 'SCRIMMAGE_RECOVERY'}],
                                                       'Both': [{'concept': 'SCRIMMAGE_RECOVERY'}]}),
    # Draft 22: where the defense takes over after a missed (not blocked) field goal.
    'MISSED_FG_POSSESSION': dict(kind=O, options=['Touchback', 'Line of Scrimmage', 'Spot of Kick'], init='Touchback'),
    'KICKOFF_TOUCHBACK_LOCATION': dict(kind=N, unit='yard line', init=None, none='Same as touchback', default=25, min=0, max=FIELD_HALF,
                                       step=5, limit=20, requires=[{'future': True}]),
    'OFFICIAL_COUNT': dict(kind=N, unit='officials', init=2, min=1, max=12, step=1, limit=1),
    'REPLAY_SYSTEM': dict(kind=O, options=['None', 'Official Review', 'Coach Challenges'], init='None',
                          requires=[{'innovation': 'TELEVISION_FOOTBALL_COVERAGE'}, {'concept': 'REPLAY'}]),
    # Each helmet discovery raises the highest level the owner may adopt (Jeff, Dec 9): 1 + helmets discovered.
    'PROTECTIVE_EQUIPMENT': dict(kind=N, unit='level', init=1, min=1,
                                 max={'base': 1, 'perEvent': ['HELMET_LEATHER', 'HELMET_PADDING', 'HELMET_HARD', 'HELMET_MASK', 'HELMET_MODERN', 'HELMET_IMPACT', 'HELMET_POSITION', 'HELMET_OUTER'], 'cap': 10}, step=1, limit=1, reversal='proposals5',
                                 requires=[{'innovation': 'LEATHER_HELMETS'}]),
    'CONTACT_SAFETY': dict(kind=N, unit='points', init=1, min=1, max=100, step=1, limit=None, reversal='proposals5'),
    'QB_PROTECTION': dict(kind=N, unit='level', init=1, min=1, max=10, step=1, limit=1, reversal='proposals5',
                          requires=[{'rule': 'FORWARD_PASS_ALLOWED', 'is': True}]),
    'MAX_ROSTER_SIZE': dict(kind=N, unit='players', init=16, min={'rule': 'PLAYERS_ON_FIELD'}, max=100, step=1, limit=5),
    'SUBSTITUTION_RULE': dict(kind=O, options=['No Re-entry', 'Limited Re-entry', 'Restricted', 'Unlimited'], init='No Re-entry',
                              optionRequires={'Limited Re-entry': [{'concept': 'SUBSTITUTION_LIMITED_REENTRY'}],
                                              'Restricted': [{'concept': 'SUBSTITUTION_RESTRICTED'}],
                                              'Unlimited': [{'concept': 'SUBSTITUTION_UNLIMITED'}]}),
    'PLAYERS_ON_FIELD': dict(kind=N, unit='players', init=11, min=6, max=20, step=1, limit=1),
    'DRAFT_FORMAT': dict(kind=O, options=['None', 'NFL-Style', 'Random', 'Random Snake', 'Worst-Team-First Snake'], init='None',
                         requires=[{'concept': 'DRAFT'}]),
    'DRAFT_ROUNDS': dict(kind=N, unit='rounds', init=9, min=1, max=50, step=1, limit=5, requires=[{'rule': 'DRAFT_FORMAT', 'not': 'None'}]),
    'FREE_AGENCY': dict(kind=O, options=['Unrestricted', 'Reserve', 'Limited', 'Service-Based'], init='Unrestricted',
                        optionRequires={'Reserve': [{'concept': 'RESERVE_CLAUSE'}], 'Limited': [{'concept': 'RIGHT_TO_MATCH'}],
                                        'Service-Based': [{'concept': 'RIGHT_TO_MATCH'}]}),
    'SALARY_CAP': dict(kind=N, unit='% of revenue', init=None, none='None', default=50, min=10, max=100, step=1, limit=10,
                       requires=[{'concept': 'SALARY_CAP'}]),
    'SALARY_FLOOR': dict(kind=N, unit='% of revenue', init=None, none='None', default=35, min=0, max=100, step=1, limit=10,
                         requires=[{'concept': 'SALARY_FLOOR'}]),
    'MINIMUM_SALARY': dict(kind=N, unit='x civilian salary', init=None, none='None', default=1, min=1, max=50, step=0.1, limit=10,
                           requires=[{'concept': 'MINIMUM_SALARY'}]),
    'REVENUE_SHARING': dict(kind=N, unit='%', init=0, min=0, max=100, step=0.1, limit=10, requires=[{'concept': 'REVENUE_SHARING'}]),
    'DISTRIBUTION_METHOD': dict(kind=O, options=['Equal', 'Revenue', 'Wins', 'Value', 'Financial Assistance'], init='Equal'),
    'REGULAR_SEASON_GAMES': dict(kind=N, unit='games', init=6, min=2, max=50, step=1, limit=2),
    'PRESEASON_GAMES': dict(kind=N, unit='games', init=0, min=0, max=10, step=1, limit=2),
    'DIVISION_STRUCTURE': dict(kind=O, options=['Single League', 'Divisions', 'Conferences', 'Conferences & Divisions'], init='Single League'),
    'CHAMPIONSHIP_FORMAT': dict(kind=O, options=['No Championship Game', 'Championship Game', 'Playoff Tournament'], init='No Championship Game',
                                optionRequires={'Championship Game': [{'concept': 'CHAMPIONSHIP_GAME'}],
                                                'Playoff Tournament': [{'concept': 'PLAYOFFS'}]}),
    # Range is 1 team (2 with conferences) a year up to 4; bounds 3 to league size. Conference rules checked in validation.
    'PLAYOFF_TEAMS': dict(kind=N, unit='teams', init=4, min=3, max={'leagueSize': True}, step=1, limit=4,
                          requires=[{'rule': 'CHAMPIONSHIP_FORMAT', 'is': 'Playoff Tournament'}]),
    'HOME_BLACKOUT': dict(kind=O, options=['No Blackouts', 'Conditional Blackouts', 'Home Market Blackouts'], init='No Blackouts',
                          requires=[{'innovation': 'TELEVISION_FOOTBALL_COVERAGE'}]),
    'COMMERCIAL_BREAKS': dict(kind=N, unit='level', init=1, min=1, max=10, step=1, limit=1,
                              requires=[{'innovation': 'RADIO_FOOTBALL_COVERAGE'}]),
    'PENALTY_SEVERITY': dict(kind=N, unit='level', init=9, min=1, max=10, step=1, limit=1, reversal='proposals5'),
    'OFFICIATING_TECHNOLOGY': dict(kind=N, unit='level', init=1, min=1, max=10, step=1, limit=1, reversal='proposals5'),
    'CONTACT_PRACTICE_RESTRICTIONS': dict(kind=O, options=['Unrestricted', 'Moderate', 'Limited', 'No Full Contact'], init='Unrestricted'),
    'FREE_AGENCY_SERVICE_YEARS': dict(kind=N, unit='seasons', init=4, min=1, max=10, step=1, limit=1,
                                      requires=[{'rule': 'FREE_AGENCY', 'is': 'Service-Based'}]),
    'CONTRACT_GUARANTEES': dict(kind=O, options=['Game-by-Game', 'Season Guaranteed', 'Fully Guaranteed'], init='Game-by-Game'),
    'PLAYER_TRADING': dict(kind=O, options=['Prohibited', 'Consent Required', 'Unrestricted'], init='Prohibited',
                           requires=[{'concept': 'PLAYER_TRADING'}]),
    'DRAFT_PICK_TRADING': dict(kind=B, init=False, requires=[{'rule': 'DRAFT_FORMAT', 'not': 'None'}]),
    'MAXIMUM_PLAYER_SALARY': dict(kind=N, unit='x median salary', init=None, none='None', default=10, min=1, max=100, step=0.1, limit=10,
                                  requires=[{'concept': 'MAXIMUM_SALARY'}]),
    'PLAYER_PENSION_CONTRIBUTION': dict(kind=N, unit='% of payroll', init=0, default=1, min=0, max=25, step=0.1, limit=2,
                                        requires=[{'concept': 'PENSION'}]),
    'SCHEDULE_BALANCE': dict(kind=O, options=['Regional', 'Group Exclusive', 'Group Focused', 'Balanced'], init='Regional',
                             optionRequires={'Group Exclusive': [{'rule': 'DIVISION_STRUCTURE', 'not': 'Single League'}],
                                             'Group Focused': [{'rule': 'DIVISION_STRUCTURE', 'not': 'Single League'}]}),
    'BYE_WEEKS': dict(kind=N, unit='byes', init=0, min=0, max=5, step=1, limit=1, requires=[{'concept': 'BYE_WEEKS'}]),
    'COMMERCIAL_ADVERTISING': dict(kind=N, unit='level', init=2, min=1, max=10, step=1, limit=1),
    'FOOTBALL_DESIGN': dict(kind=N, unit='level', init=1, min=1, max=10, step=1, limit=1, reversal='window5'),
    'CLOCK_STOPPAGE_RULES': dict(kind=O, options=['Continuous', 'Limited Stoppages', 'Traditional', 'Extended Stoppages', 'Stop After Every Play'],
                                 init='Continuous',
                                 optionRequires={o: [{'concept': 'CLOCK_' + o.upper().replace(' ', '_')}]
                                                 for o in ['Limited Stoppages', 'Traditional', 'Extended Stoppages', 'Stop After Every Play']}),
    'PLAY_CLOCK_DURATION': dict(kind=N, unit='seconds', init=None, none='Unrestricted', default=25, min=10, max=90, step=1, limit=10,
                                requires=[{'concept': 'PLAY_CLOCK'}]),
    'TEAM_TIMEOUTS': dict(kind=N, unit='per half', init=0, default=3, min=0, max=10, step=1, limit=1, requires=[{'concept': 'TIMEOUTS'}]),
    'HALFTIME_DURATION': dict(kind=N, unit='minutes', init=10, min=0, max=30, step=1, limit=5),
}


# ---- Later start years (Draft 18 adds 2026, Draft 19 adds 1920, Draft 20 adds 1983, Draft 21 adds 1966; Draft 22 accepts MISSED_FG_POSSESSION, Draft 24 adds 1933) ----------------------------------------------------
# Structured reading of each "<year> initial value" column. Rules not listed start at `init`.
# The generator checks every listed value against the rule's kind, options and bounds, and that
# every accepted rule with a non-N/A catalog value is listed.
START_VALUES = {
    2026: {
        'FIELD_LENGTH': 100, 'FIELD_WIDTH': 160 / 3, 'END_ZONE_DEPTH': 10, 'GAME_DURATION': 60, 'PERIOD_STRUCTURE': '4',
        'OVERTIME_FORMAT': 'Equal Possession', 'OVERTIME_DURATION': 10,  # catalog: 10 regular season, 15 postseason (one value in the game)
        'DOWNS_PER_SERIES': 4, 'FIRST_DOWN_DISTANCE': 10, 'FORWARD_PASS_ALLOWED': True, 'PASSING_FREEDOM': 8,
        'PRE_SNAP_MOTION': 3, 'BLOCKING_FREEDOM': 6, 'RECEIVER_CONTACT': 8, 'FORMATION_RESTRICTIONS': 7,
        'IN_GAME_COACHING_INFLUENCE': 9, 'HASH_MARK_WIDTH': 12, 'TOUCHDOWN_POINTS': 6, 'FIELD_GOAL_POINTS': 3,
        'FIELD_GOAL_DISTANCE_BONUS': None, 'SAFETY_POINTS': 2, 'KICK_CONVERSION_POINTS': 1, 'PLAY_CONVERSION': 2,
        'KICK_CONVERSION_DISTANCE': 15, 'PLAY_CONVERSION_DISTANCE': 2, 'GOALPOST_WIDTH': 18.5, 'GOALPOST_LOCATION': 'End Line',
        'KICKOFF_LOCATION': 35, 'TOUCHBACK_LOCATION': 20, 'KICKOFF_FORMAT': 'Protected', 'PUNT_FORMAT': 'Traditional', 'MISSED_FG_POSSESSION': 'Spot of Kick',
        'RETURN_PROTECTION': 8, 'POSSESSION_RECOVERY_FORMAT': 'Onside Kick', 'KICKOFF_TOUCHBACK_LOCATION': 35,
        'OFFICIAL_COUNT': 7, 'REPLAY_SYSTEM': 'Coach Challenges', 'PROTECTIVE_EQUIPMENT': 9, 'CONTACT_SAFETY': 85,
        'QB_PROTECTION': 9, 'MAX_ROSTER_SIZE': 53, 'SUBSTITUTION_RULE': 'Unlimited', 'PLAYERS_ON_FIELD': 11,
        'DRAFT_FORMAT': 'NFL-Style', 'DRAFT_ROUNDS': 7, 'FREE_AGENCY': 'Service-Based', 'SALARY_CAP': 42,
        'SALARY_FLOOR': 37, 'MINIMUM_SALARY': 12, 'REVENUE_SHARING': 15, 'DISTRIBUTION_METHOD': 'Equal',
        'REGULAR_SEASON_GAMES': 17, 'PRESEASON_GAMES': 3, 'DIVISION_STRUCTURE': 'Conferences & Divisions',
        'CHAMPIONSHIP_FORMAT': 'Playoff Tournament', 'PLAYOFF_TEAMS': 14, 'HOME_BLACKOUT': 'No Blackouts',
        'COMMERCIAL_BREAKS': 8, 'PENALTY_SEVERITY': 5, 'OFFICIATING_TECHNOLOGY': 8, 'CONTACT_PRACTICE_RESTRICTIONS': 'Limited',
        'FREE_AGENCY_SERVICE_YEARS': 4, 'CONTRACT_GUARANTEES': 'Season Guaranteed', 'PLAYER_TRADING': 'Unrestricted',
        'DRAFT_PICK_TRADING': True, 'MAXIMUM_PLAYER_SALARY': None, 'PLAYER_PENSION_CONTRIBUTION': 5,
        'SCHEDULE_BALANCE': 'Group Focused',  # catalog: Conference or Division Focused
        'BYE_WEEKS': 1, 'COMMERCIAL_ADVERTISING': 5, 'FOOTBALL_DESIGN': 9, 'CLOCK_STOPPAGE_RULES': 'Traditional',
        'PLAY_CLOCK_DURATION': 40, 'TEAM_TIMEOUTS': 3, 'HALFTIME_DURATION': 13,
    },
    # Draft 19 (Dec 12): Start of the NFL. A founding start like 1890, with the 1920 rulebook.
    # Inactive rules (their prerequisite rule is off) keep their 1890 value.
    1920: {
        'FIELD_LENGTH': 100, 'FIELD_WIDTH': 160 / 3, 'END_ZONE_DEPTH': 10, 'GAME_DURATION': 60, 'PERIOD_STRUCTURE': '4',
        'OVERTIME_FORMAT': 'None', 'DOWNS_PER_SERIES': 4, 'FIRST_DOWN_DISTANCE': 10, 'FORWARD_PASS_ALLOWED': True,
        'PASSING_FREEDOM': 2, 'PRE_SNAP_MOTION': 5, 'BLOCKING_FREEDOM': 5, 'RECEIVER_CONTACT': 1, 'FORMATION_RESTRICTIONS': 5,
        'IN_GAME_COACHING_INFLUENCE': 1, 'HASH_MARK_WIDTH': 100, 'TOUCHDOWN_POINTS': 6, 'FIELD_GOAL_POINTS': 3,
        'FIELD_GOAL_DISTANCE_BONUS': None, 'SAFETY_POINTS': 2, 'KICK_CONVERSION_POINTS': 1, 'PLAY_CONVERSION': 0,
        'KICK_CONVERSION_DISTANCE': None, 'PLAY_CONVERSION_DISTANCE': 2, 'GOALPOST_WIDTH': 18.5, 'GOALPOST_LOCATION': 'Goal Line',
        'KICKOFF_LOCATION': 40, 'TOUCHBACK_LOCATION': 20, 'KICKOFF_FORMAT': 'Traditional', 'PUNT_FORMAT': 'Traditional', 'MISSED_FG_POSSESSION': 'Touchback',
        'RETURN_PROTECTION': 5, 'POSSESSION_RECOVERY_FORMAT': 'Onside Kick', 'KICKOFF_TOUCHBACK_LOCATION': None,
        'OFFICIAL_COUNT': 3, 'REPLAY_SYSTEM': 'None', 'PROTECTIVE_EQUIPMENT': 1, 'CONTACT_SAFETY': 34, 'QB_PROTECTION': 1,
        'MAX_ROSTER_SIZE': 18, 'SUBSTITUTION_RULE': 'Limited Re-entry', 'PLAYERS_ON_FIELD': 11, 'DRAFT_FORMAT': 'None',
        'DRAFT_ROUNDS': 9, 'FREE_AGENCY': 'Unrestricted', 'SALARY_CAP': None, 'SALARY_FLOOR': None, 'MINIMUM_SALARY': None,
        'REVENUE_SHARING': 0, 'DISTRIBUTION_METHOD': 'Equal', 'REGULAR_SEASON_GAMES': 10, 'PRESEASON_GAMES': 0,
        'DIVISION_STRUCTURE': 'Single League', 'CHAMPIONSHIP_FORMAT': 'No Championship Game', 'PLAYOFF_TEAMS': 4,
        'HOME_BLACKOUT': 'No Blackouts', 'COMMERCIAL_BREAKS': 1, 'PENALTY_SEVERITY': 8, 'OFFICIATING_TECHNOLOGY': 1,
        'CONTACT_PRACTICE_RESTRICTIONS': 'Unrestricted', 'FREE_AGENCY_SERVICE_YEARS': 4, 'CONTRACT_GUARANTEES': 'Game-by-Game',
        'PLAYER_TRADING': 'Prohibited', 'DRAFT_PICK_TRADING': False, 'MAXIMUM_PLAYER_SALARY': None,
        'PLAYER_PENSION_CONTRIBUTION': 0, 'SCHEDULE_BALANCE': 'Regional', 'BYE_WEEKS': 0, 'COMMERCIAL_ADVERTISING': 3,
        'FOOTBALL_DESIGN': 2, 'CLOCK_STOPPAGE_RULES': 'Limited Stoppages', 'PLAY_CLOCK_DURATION': 25, 'TEAM_TIMEOUTS': 3,
        'HALFTIME_DURATION': 15,
    },
    # Draft 20 (Dec 13): Start of the Modern Era. A takeover start like 2026, with the 1983 rulebook.
    1983: {
        'FIELD_LENGTH': 100, 'FIELD_WIDTH': 160 / 3, 'END_ZONE_DEPTH': 10, 'GAME_DURATION': 60, 'PERIOD_STRUCTURE': '4',
        'OVERTIME_FORMAT': 'Sudden Death', 'OVERTIME_DURATION': 15, 'DOWNS_PER_SERIES': 4, 'FIRST_DOWN_DISTANCE': 10,
        'FORWARD_PASS_ALLOWED': True, 'PASSING_FREEDOM': 7, 'PRE_SNAP_MOTION': 3, 'BLOCKING_FREEDOM': 7, 'RECEIVER_CONTACT': 3,
        'FORMATION_RESTRICTIONS': 7, 'IN_GAME_COACHING_INFLUENCE': 5, 'HASH_MARK_WIDTH': 12, 'TOUCHDOWN_POINTS': 6,
        'FIELD_GOAL_POINTS': 3, 'FIELD_GOAL_DISTANCE_BONUS': None, 'SAFETY_POINTS': 2, 'KICK_CONVERSION_POINTS': 1,
        'PLAY_CONVERSION': 0, 'KICK_CONVERSION_DISTANCE': 2, 'PLAY_CONVERSION_DISTANCE': 2, 'GOALPOST_WIDTH': 18.5,
        'GOALPOST_LOCATION': 'End Line', 'KICKOFF_LOCATION': 35, 'TOUCHBACK_LOCATION': 20, 'KICKOFF_FORMAT': 'Traditional',
        'PUNT_FORMAT': 'Traditional', 'MISSED_FG_POSSESSION': 'Line of Scrimmage', 'RETURN_PROTECTION': 6, 'POSSESSION_RECOVERY_FORMAT': 'Onside Kick',
        'KICKOFF_TOUCHBACK_LOCATION': None, 'OFFICIAL_COUNT': 7, 'REPLAY_SYSTEM': 'None', 'PROTECTIVE_EQUIPMENT': 5,
        'CONTACT_SAFETY': 45, 'QB_PROTECTION': 4, 'MAX_ROSTER_SIZE': 49, 'SUBSTITUTION_RULE': 'Unlimited', 'PLAYERS_ON_FIELD': 11,
        'DRAFT_FORMAT': 'NFL-Style', 'DRAFT_ROUNDS': 12, 'FREE_AGENCY': 'Limited', 'SALARY_CAP': None, 'SALARY_FLOOR': None,
        'MINIMUM_SALARY': 2, 'REVENUE_SHARING': 25, 'DISTRIBUTION_METHOD': 'Equal', 'REGULAR_SEASON_GAMES': 16,
        'PRESEASON_GAMES': 4, 'DIVISION_STRUCTURE': 'Conferences & Divisions', 'CHAMPIONSHIP_FORMAT': 'Playoff Tournament',
        'PLAYOFF_TEAMS': 10, 'HOME_BLACKOUT': 'Conditional Blackouts', 'COMMERCIAL_BREAKS': 6, 'PENALTY_SEVERITY': 5,
        'OFFICIATING_TECHNOLOGY': 3, 'CONTACT_PRACTICE_RESTRICTIONS': 'Unrestricted', 'FREE_AGENCY_SERVICE_YEARS': 4,
        'CONTRACT_GUARANTEES': 'Game-by-Game', 'PLAYER_TRADING': 'Unrestricted', 'DRAFT_PICK_TRADING': True,
        'MAXIMUM_PLAYER_SALARY': None, 'PLAYER_PENSION_CONTRIBUTION': 3, 'SCHEDULE_BALANCE': 'Group Focused', 'BYE_WEEKS': 0,
        'COMMERCIAL_ADVERTISING': 5, 'FOOTBALL_DESIGN': 5, 'CLOCK_STOPPAGE_RULES': 'Traditional', 'PLAY_CLOCK_DURATION': 30,
        'TEAM_TIMEOUTS': 3, 'HALFTIME_DURATION': 15,
    },
    # Draft 21 (Dec 13): Super Bowl Era. A takeover start like 1983 and 2026, with the 1966 rulebook
    # (the NFL and AFL modelled as one league under NFL rules; see the catalog's Read Me).
    1966: {
        'FIELD_LENGTH': 100, 'FIELD_WIDTH': 160 / 3, 'END_ZONE_DEPTH': 10, 'GAME_DURATION': 60, 'PERIOD_STRUCTURE': '4',
        'OVERTIME_FORMAT': 'None', 'DOWNS_PER_SERIES': 4, 'FIRST_DOWN_DISTANCE': 10, 'FORWARD_PASS_ALLOWED': True,
        'PASSING_FREEDOM': 7, 'PRE_SNAP_MOTION': 3, 'BLOCKING_FREEDOM': 6, 'RECEIVER_CONTACT': 1, 'FORMATION_RESTRICTIONS': 7,
        'IN_GAME_COACHING_INFLUENCE': 5, 'HASH_MARK_WIDTH': 25, 'TOUCHDOWN_POINTS': 6, 'FIELD_GOAL_POINTS': 3,
        'FIELD_GOAL_DISTANCE_BONUS': None, 'SAFETY_POINTS': 2, 'KICK_CONVERSION_POINTS': 1, 'PLAY_CONVERSION': 0,
        'KICK_CONVERSION_DISTANCE': 2, 'PLAY_CONVERSION_DISTANCE': 2, 'GOALPOST_WIDTH': 18.5, 'GOALPOST_LOCATION': 'Goal Line',
        'KICKOFF_LOCATION': 40, 'TOUCHBACK_LOCATION': 20, 'KICKOFF_FORMAT': 'Traditional', 'PUNT_FORMAT': 'Traditional', 'MISSED_FG_POSSESSION': 'Touchback',
        'RETURN_PROTECTION': 5, 'POSSESSION_RECOVERY_FORMAT': 'Onside Kick', 'KICKOFF_TOUCHBACK_LOCATION': None,
        'OFFICIAL_COUNT': 6, 'REPLAY_SYSTEM': 'None', 'PROTECTIVE_EQUIPMENT': 4, 'CONTACT_SAFETY': 37, 'QB_PROTECTION': 3,
        'MAX_ROSTER_SIZE': 40, 'SUBSTITUTION_RULE': 'Unlimited', 'PLAYERS_ON_FIELD': 11, 'DRAFT_FORMAT': 'NFL-Style',
        'DRAFT_ROUNDS': 20, 'FREE_AGENCY': 'Reserve', 'SALARY_CAP': None, 'SALARY_FLOOR': None, 'MINIMUM_SALARY': None,
        'REVENUE_SHARING': 30, 'DISTRIBUTION_METHOD': 'Equal', 'REGULAR_SEASON_GAMES': 14, 'PRESEASON_GAMES': 5,
        'DIVISION_STRUCTURE': 'Conferences', 'CHAMPIONSHIP_FORMAT': 'Playoff Tournament', 'PLAYOFF_TEAMS': 4,
        'HOME_BLACKOUT': 'Home Market Blackouts', 'COMMERCIAL_BREAKS': 4, 'PENALTY_SEVERITY': 6, 'OFFICIATING_TECHNOLOGY': 3,
        'CONTACT_PRACTICE_RESTRICTIONS': 'Unrestricted', 'FREE_AGENCY_SERVICE_YEARS': 4, 'CONTRACT_GUARANTEES': 'Game-by-Game',
        'PLAYER_TRADING': 'Unrestricted', 'DRAFT_PICK_TRADING': True, 'MAXIMUM_PLAYER_SALARY': None,
        'PLAYER_PENSION_CONTRIBUTION': 2, 'SCHEDULE_BALANCE': 'Group Exclusive', 'BYE_WEEKS': 0, 'COMMERCIAL_ADVERTISING': 4,
        'FOOTBALL_DESIGN': 5, 'CLOCK_STOPPAGE_RULES': 'Traditional', 'PLAY_CLOCK_DURATION': 30, 'TEAM_TIMEOUTS': 3,
        'HALFTIME_DURATION': 15,
    },
    # Draft 24 (Dec 14): the 1933 start (replaces 1906 and 1936). A takeover of the 10-team NFL, with
    # the NFL's first rulebook of its own: passes from anywhere behind the line, hash marks, posts on
    # the goal line, two divisions and the first Championship Game.
    1933: {
        'FIELD_LENGTH': 100, 'FIELD_WIDTH': 160 / 3, 'END_ZONE_DEPTH': 10, 'GAME_DURATION': 60, 'PERIOD_STRUCTURE': '4',
        'OVERTIME_FORMAT': 'None', 'DOWNS_PER_SERIES': 4, 'FIRST_DOWN_DISTANCE': 10, 'FORWARD_PASS_ALLOWED': True,
        'PASSING_FREEDOM': 5, 'PRE_SNAP_MOTION': 3, 'BLOCKING_FREEDOM': 5, 'RECEIVER_CONTACT': 1, 'FORMATION_RESTRICTIONS': 6,
        'IN_GAME_COACHING_INFLUENCE': 1, 'HASH_MARK_WIDTH': 63, 'TOUCHDOWN_POINTS': 6, 'FIELD_GOAL_POINTS': 3,
        'FIELD_GOAL_DISTANCE_BONUS': None, 'SAFETY_POINTS': 2, 'KICK_CONVERSION_POINTS': 1, 'PLAY_CONVERSION': 0,
        'KICK_CONVERSION_DISTANCE': 2, 'PLAY_CONVERSION_DISTANCE': 2, 'GOALPOST_WIDTH': 18.5, 'GOALPOST_LOCATION': 'Goal Line',
        'KICKOFF_LOCATION': 40, 'TOUCHBACK_LOCATION': 20, 'KICKOFF_FORMAT': 'Traditional', 'PUNT_FORMAT': 'Traditional', 'MISSED_FG_POSSESSION': 'Touchback',
        'RETURN_PROTECTION': 5, 'POSSESSION_RECOVERY_FORMAT': 'Onside Kick', 'KICKOFF_TOUCHBACK_LOCATION': None,
        'OFFICIAL_COUNT': 4, 'REPLAY_SYSTEM': 'None', 'PROTECTIVE_EQUIPMENT': 1, 'CONTACT_SAFETY': 34, 'QB_PROTECTION': 1,
        'MAX_ROSTER_SIZE': 22, 'SUBSTITUTION_RULE': 'Limited Re-entry', 'PLAYERS_ON_FIELD': 11, 'DRAFT_FORMAT': 'None',
        'DRAFT_ROUNDS': 9, 'FREE_AGENCY': 'Unrestricted', 'SALARY_CAP': None, 'SALARY_FLOOR': None, 'MINIMUM_SALARY': None,
        'REVENUE_SHARING': 15, 'DISTRIBUTION_METHOD': 'Equal', 'REGULAR_SEASON_GAMES': 12, 'PRESEASON_GAMES': 0,
        'DIVISION_STRUCTURE': 'Divisions', 'CHAMPIONSHIP_FORMAT': 'Championship Game', 'PLAYOFF_TEAMS': 4,
        'HOME_BLACKOUT': 'No Blackouts', 'COMMERCIAL_BREAKS': 1, 'PENALTY_SEVERITY': 7, 'OFFICIATING_TECHNOLOGY': 1,
        'CONTACT_PRACTICE_RESTRICTIONS': 'Unrestricted', 'FREE_AGENCY_SERVICE_YEARS': 4, 'CONTRACT_GUARANTEES': 'Game-by-Game',
        'PLAYER_TRADING': 'Unrestricted', 'DRAFT_PICK_TRADING': False, 'MAXIMUM_PLAYER_SALARY': None,
        'PLAYER_PENSION_CONTRIBUTION': 0, 'SCHEDULE_BALANCE': 'Group Focused', 'BYE_WEEKS': 0, 'COMMERCIAL_ADVERTISING': 3,
        'FOOTBALL_DESIGN': 3, 'CLOCK_STOPPAGE_RULES': 'Limited Stoppages', 'PLAY_CLOCK_DURATION': 30, 'TEAM_TIMEOUTS': 3,
        'HALFTIME_DURATION': 15,
    },
}

def check_start_value(rid, s, v):
    if v is None:
        assert s['kind'] == N and ('none' in s or s['init'] is None), (rid, 'null not allowed')
        return
    if s['kind'] == B:
        assert isinstance(v, bool), (rid, v)
    elif s['kind'] == O:
        assert v in s['options'], (rid, v)
    else:
        assert isinstance(v, (int, float)) and not isinstance(v, bool), (rid, v)
        lo, hi = s['min'], s['max']
        if isinstance(lo, (int, float)):
            assert v >= lo, (rid, v, lo)
        if isinstance(hi, (int, float)):
            assert v <= hi, (rid, v, hi)

for year, values in START_VALUES.items():
    for rid, v in values.items():
        assert rid in SPECS, (year, rid)
        check_start_value(rid, SPECS[rid], v)

# ---- Discovery gates (Draft 14): Event Gates sheet of the Rules Catalog --------------------
# A gate event unlocks a rule or one of its options once it has happened; discovery never
# enacts anything. The placeholder `concept` / `innovation` requirements in SPECS mark what is
# gated; the gates replace them. Catalog event IDs that the game already has under another
# name are aliased until the IDs are reconciled.
EVENT_ALIASES: dict = {}  # the game's events now use the catalog IDs
# Option-discovery gates name the rule, not the option: which option each event unlocks.
GATE_OPTIONS = {
    'KICKOFF_TRADITIONAL': ('KICKOFF_FORMAT', ['Traditional']),
    'KICKOFF_PROTECTED': ('KICKOFF_FORMAT', ['Protected']),
    'SUB_LIMITED': ('SUBSTITUTION_RULE', ['Limited Re-entry']),
    'SUB_RESTRICTED': ('SUBSTITUTION_RULE', ['Restricted']),
    'SUB_UNLIMITED': ('SUBSTITUTION_RULE', ['Unlimited']),
    'FA_LIMITED': ('FREE_AGENCY', ['Limited']),
    'FA_SERVICE': ('FREE_AGENCY', ['Service-Based']),
    'CHAMPIONSHIP': ('CHAMPIONSHIP_FORMAT', ['Championship Game']),
    'PLAYOFF_TOURNAMENT_DISCOVERY': ('CHAMPIONSHIP_FORMAT', ['Playoff Tournament']),
    'KICKOFF_NO_KICK': ('KICKOFF_FORMAT', ['No Kickoff']),
    'POSSESSION_RECOVERY_SCRIMMAGE': ('POSSESSION_RECOVERY_FORMAT', ['Scrimmage Attempt', 'Both']),
    'REPLAY_OFFICIAL': ('REPLAY_SYSTEM', ['Official Review']),
    'REPLAY_CHALLENGE': ('REPLAY_SYSTEM', ['Coach Challenges']),
}
# Gates on composite / proposal-driven rules gate individual proposals (step 7b proposals), and
# Development gates improve adopted systems automatically; neither gates the rule itself.
PROPOSAL_LEVEL = {'PROTECTIVE_EQUIPMENT', 'FOOTBALL_DESIGN', 'IN_GAME_COACHING_INFLUENCE', 'OFFICIATING_TECHNOLOGY', 'COMMERCIAL_ADVERTISING'}
# Rule-level gates kept on composite rules: the rule exists once its first technology does.
RULE_LEVEL_ON_COMPOSITE = {'HELMET_LEATHER'}

gate_rows = list(wb['Event Gates'].iter_rows(values_only=True))[1:]
rule_gates, option_gates = {}, {}
for ev, rid, _props, gtype, _note in gate_rows:
    if not ev:
        continue
    eid = EVENT_ALIASES.get(ev, ev)
    if ev in GATE_OPTIONS:
        r, opts = GATE_OPTIONS[ev]
        assert r == rid, (ev, rid)
        for o in opts:
            option_gates.setdefault(rid, {}).setdefault(o, []).append({'event': eid})
    elif rid in PROPOSAL_LEVEL and ev not in RULE_LEVEL_ON_COMPOSITE:
        continue
    elif gtype == 'Development':
        continue
    else:
        rule_gates.setdefault(rid, []).append({'event': eid})

# Availability Reconciliation (Draft 17): options available from game start need no gate.
GAME_START = {(r[0], r[1]) for r in list(wb['Availability Reconciliation'].iter_rows(values_only=True))[1:] if r[3] == 'Game start'}

PLACEHOLDER = ('concept', 'innovation')
gaps = []
for rid, s in SPECS.items():
    reqs = s.get('requires', [])
    had_gate = any(k in q for q in reqs for k in PLACEHOLDER)
    kept = [q for q in reqs if not any(k in q for k in PLACEHOLDER)]
    if rid in rule_gates:
        kept = rule_gates[rid] + [q for q in kept if 'future' not in q]
    elif had_gate:
        kept = [{'event': f'TBD_{rid}'}] + kept  # gated in the catalog, no gate event yet
        gaps.append(rid)
    s['requires'] = kept
    if 'optionRequires' in s or rid in option_gates:
        opts = {}
        for o, q in s.get('optionRequires', {}).items():
            kept_o = [x for x in q if not any(k in x for k in PLACEHOLDER)]
            if (rid, o) in GAME_START:
                continue
            if any(k in x for x in q for k in PLACEHOLDER) and o not in option_gates.get(rid, {}):
                kept_o = [{'event': f'TBD_{rid}:{o}'}] + kept_o
                gaps.append(f'{rid}:{o}')
            if kept_o:
                opts[o] = kept_o
        for o, q in option_gates.get(rid, {}).items():
            opts[o] = q + opts.get(o, [])
        s['optionRequires'] = opts
# A rule whose every non-default option is gated is itself available (its 1890 option stays usable).
SPECS['REPLAY_SYSTEM']['requires'] = [q for q in SPECS['REPLAY_SYSTEM']['requires'] if not str(q.get('event', '')).startswith('TBD_')]
gaps = [g for g in gaps if g != 'REPLAY_SYSTEM']

CONTROL = {'Direct': 'direct', 'Discrete options': 'direct', 'Composite': 'composite', 'Proposal-driven': 'proposal'}
REVERSAL = {
    None: {'kind': 'always'},
    'always': {'kind': 'always'},
    'window5': {'kind': 'window', 'years': 5, 'scope': 'rule'},
    'proposals5': {'kind': 'window', 'years': 5, 'scope': 'proposal'},
    'transitions5': {'kind': 'window', 'years': 5, 'scope': 'transition'},
    'proposalsAnyTime': {'kind': 'always', 'scope': 'proposal'},
}

defs = []
seen = set()
for r in rows[1:]:
    rid = r[H['Rule ID']]
    if r[H['Review status']] != 'Accepted':
        continue
    if rid not in SPECS:
        raise SystemExit(f'No spec for accepted rule {rid}')
    seen.add(rid)
    s = SPECS[rid]
    d = {
        'id': rid,
        'name': r[H['Rule name']],
        'category': r[H['Category']],
        'control': CONTROL[r[H['Control mode']]],
        'implementation': r[H['Implementation type']],
        'kind': s['kind'],
    }
    if s['kind'] == N:
        d.update({k: s[k] for k in ('unit', 'min', 'max', 'step')})
        d['annualLimit'] = s['limit']
        if 'none' in s:
            d['noneLabel'] = s['none']
    if s['kind'] == O:
        d['options'] = s['options']
        if 'optionRequires' in s:
            d['optionRequires'] = s['optionRequires']
    d['initial'] = s['init']
    starts = {str(y): vals[rid] for y, vals in START_VALUES.items() if rid in vals}
    if starts:
        d['startValues'] = starts
    if 'default' in s:
        d['defaultValue'] = s['default']
    d['requires'] = s.get('requires', [])
    d['reversal'] = REVERSAL[s.get('reversal')]
    d['strikeEligible'] = 'strike' in (r[H['Effective timing']] or '').lower()
    d['effects'] = r[H['Potential effects']]
    d['notes'] = r[H['Design notes']]
    d['catalog'] = {
        'availability': r[H['Availability / prerequisites']],
        'initial': str(r[H['1890 initial value']]),
        'step': r[H['Range / annual step']],
        'limits': r[H['Absolute Limits']],
        'reversibility': r[H['Reversibility']],
    }
    for y in START_VALUES:
        col = H.get(f'{y} initial value')
        if col is not None:
            text = r[col]
            d['catalog'].setdefault('startValues', {})[str(y)] = str(text)
            # Every catalog value that isn't N/A must have a structured reading.
            if text not in (None, 'N/A') and rid not in START_VALUES[y]:
                raise SystemExit(f'No structured {y} value for {rid}: {text!r}')
    defs.append(d)

extra = set(SPECS) - seen
if extra:
    raise SystemExit(f'Specs for rules not accepted in the catalog: {extra}')

body = json.dumps(defs, indent=2, ensure_ascii=False)
with open(out, 'w', encoding='utf-8') as f:
    f.write(
        "// GENERATED from the Master Rules Catalog (Draft 21) by tools/gen_rules.py. Don't edit by hand:\n"
        "// change the catalog or the structured specs in the generator and regenerate.\n"
        "// Accepted rules only. Football Education is a League Finances investment, not a rule.\n"
        "// The structured fields (kind, bounds, requirements) interpret the catalog's text columns,\n"
        "// which are kept verbatim under `catalog` for review.\n\n"
        "import type { RuleDefinition } from '@/types/rules'\n\n"
        f"export const RULE_CATALOG: RuleDefinition[] = {body}\n"
    )
print(len(defs), 'rules;', 'gates without an event:', ', '.join(gaps))
