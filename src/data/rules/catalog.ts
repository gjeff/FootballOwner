// GENERATED from the Master Rules Catalog (Draft 21) by tools/gen_rules.py. Don't edit by hand:
// change the catalog or the structured specs in the generator and regenerate.
// Accepted rules only. Football Education is a League Finances investment, not a rule.
// The structured fields (kind, bounds, requirements) interpret the catalog's text columns,
// which are kept verbatim under `catalog` for review.

import type { RuleDefinition } from '@/types/rules'

export const RULE_CATALOG: RuleDefinition[] = [
  {
    "id": "FIELD_LENGTH",
    "name": "Field length",
    "category": "Field & Game Structure",
    "control": "direct",
    "implementation": "Engine parameter",
    "kind": "number",
    "unit": "yards",
    "min": 50,
    "max": 150,
    "step": 1,
    "annualLimit": 10,
    "initial": 110,
    "startValues": {
      "2026": 100,
      "1920": 100,
      "1983": 100,
      "1966": 100,
      "1933": 100
    },
    "requires": [],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Drive length; scoring",
    "notes": "Goal-line to goal-line; excludes end zones.",
    "catalog": {
      "availability": "1890",
      "initial": "110 yards",
      "step": "1 yard; max 10/year",
      "limits": "50–150 yards",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "100 yards",
        "1920": "100 yards",
        "1983": "100 yards",
        "1966": "100 yards",
        "1933": "100 yards"
      }
    }
  },
  {
    "id": "FIELD_WIDTH",
    "name": "Field width",
    "category": "Field & Game Structure",
    "control": "direct",
    "implementation": "Baseline adjustment",
    "kind": "number",
    "unit": "yards",
    "min": 30,
    "max": 80,
    "step": 1,
    "annualLimit": 5,
    "initial": 53.333333333333336,
    "startValues": {
      "2026": 53.333333333333336,
      "1920": 53.333333333333336,
      "1983": 53.333333333333336,
      "1966": 53.333333333333336,
      "1933": 53.333333333333336
    },
    "requires": [],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Passing and rushing space",
    "notes": "Neutral baseline 160 feet; stadiums automatically accommodate dimensions.",
    "catalog": {
      "availability": "1890",
      "initial": "53⅓ yards",
      "step": "1 yard; max 5/year",
      "limits": "30–80 yards",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "53⅓ yards",
        "1920": "53⅓ yards",
        "1983": "53⅓ yards",
        "1966": "53⅓ yards",
        "1933": "53⅓ yards"
      }
    }
  },
  {
    "id": "END_ZONE_DEPTH",
    "name": "End zone depth",
    "category": "Field & Game Structure",
    "control": "direct",
    "implementation": "Engine parameter + baseline",
    "kind": "number",
    "unit": "yards",
    "min": 0,
    "max": 25,
    "step": 1,
    "annualLimit": 5,
    "initial": 0,
    "startValues": {
      "2026": 10,
      "1920": 10,
      "1983": 10,
      "1966": 10,
      "1933": 10
    },
    "requires": [],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Scoring space; kicking distance",
    "notes": "Depth of each end zone.",
    "catalog": {
      "availability": "1890",
      "initial": "0 yards",
      "step": "1 yard; max 5/year",
      "limits": "0–25 yards",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "10 yards",
        "1920": "10 yards",
        "1983": "10 yards",
        "1966": "10 yards",
        "1933": "10 yards"
      }
    }
  },
  {
    "id": "GAME_DURATION",
    "name": "Game duration",
    "category": "Field & Game Structure",
    "control": "direct",
    "implementation": "Engine parameter",
    "kind": "number",
    "unit": "minutes",
    "min": 20,
    "max": 120,
    "step": 1,
    "annualLimit": 5,
    "initial": 90,
    "startValues": {
      "2026": 60,
      "1920": 60,
      "1983": 60,
      "1966": 60,
      "1933": 60
    },
    "requires": [],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Plays; fatigue; scoring",
    "notes": "Total regulation duration; initially two 45-minute halves.",
    "catalog": {
      "availability": "1890",
      "initial": "90 minutes",
      "step": "1 minute; max 5/year",
      "limits": "20–120 minutes",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "60 minutes",
        "1920": "60 minutes",
        "1983": "60 minutes",
        "1966": "60 minutes",
        "1933": "60 minutes"
      }
    }
  },
  {
    "id": "PERIOD_STRUCTURE",
    "name": "Period structure",
    "category": "Field & Game Structure",
    "control": "direct",
    "implementation": "Engine parameter",
    "kind": "options",
    "options": [
      "2",
      "3",
      "4"
    ],
    "initial": "2",
    "startValues": {
      "2026": "4",
      "1920": "4",
      "1983": "4",
      "1966": "4",
      "1933": "4"
    },
    "requires": [],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Rest; clock; commercial inventory",
    "notes": "Number of periods; rest and commercial opportunities.",
    "catalog": {
      "availability": "1890",
      "initial": "2",
      "step": "Change option",
      "limits": "2, 3, 4",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "4",
        "1920": "4",
        "1983": "4",
        "1966": "4",
        "1933": "4"
      }
    }
  },
  {
    "id": "OVERTIME_FORMAT",
    "name": "Overtime format",
    "category": "Field & Game Structure",
    "control": "direct",
    "implementation": "Engine feature",
    "kind": "options",
    "options": [
      "None",
      "Sudden Death",
      "Fixed Period",
      "Equal Possession"
    ],
    "initial": "None",
    "startValues": {
      "2026": "Equal Possession",
      "1920": "None",
      "1983": "Sudden Death",
      "1966": "None",
      "1933": "None"
    },
    "requires": [
      {
        "event": "OVERTIME"
      }
    ],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Ties; fairness; duration",
    "notes": "Separate regular-season and postseason settings. None allows ties only outside elimination games; pre-overtime elimination tie resolution TBD.",
    "catalog": {
      "availability": "Concept discovery",
      "initial": "None",
      "step": "Change option",
      "limits": "Defined options",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "Equal possession (regular season and postseason)",
        "1920": "None",
        "1983": "Sudden Death",
        "1966": "None",
        "1933": "None"
      }
    }
  },
  {
    "id": "OVERTIME_DURATION",
    "name": "Overtime duration",
    "category": "Field & Game Structure",
    "control": "direct",
    "implementation": "Engine parameter",
    "kind": "number",
    "unit": "minutes",
    "min": 1,
    "max": 30,
    "step": 1,
    "annualLimit": 5,
    "initial": null,
    "startValues": {
      "2026": 10,
      "1983": 15
    },
    "requires": [
      {
        "rule": "OVERTIME_FORMAT",
        "not": "None"
      }
    ],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Ties; fatigue",
    "notes": "Separate regular-season and postseason durations; postseason duration is period length. Initial duration on activation TBD.",
    "catalog": {
      "availability": "Overtime enabled",
      "initial": "N/A",
      "step": "1 minute; max 5/year",
      "limits": "1–30 minutes",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "10 min regular season; 15 min postseason",
        "1920": "N/A",
        "1983": "15",
        "1966": "N/A",
        "1933": "N/A"
      }
    }
  },
  {
    "id": "DOWNS_PER_SERIES",
    "name": "Downs per series",
    "category": "Possession & Advancement",
    "control": "direct",
    "implementation": "Engine parameter",
    "kind": "number",
    "unit": "downs",
    "min": 1,
    "max": 20,
    "step": 1,
    "annualLimit": 1,
    "initial": 3,
    "startValues": {
      "2026": 4,
      "1920": 4,
      "1983": 4,
      "1966": 4,
      "1933": 4
    },
    "requires": [],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Drive continuation; scoring",
    "notes": "Additional downs affect outcomes through engine, not duplicate conversion bonus.",
    "catalog": {
      "availability": "1890",
      "initial": "3",
      "step": "1/year",
      "limits": "1–20",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "4",
        "1920": "4",
        "1983": "4",
        "1966": "4",
        "1933": "4"
      }
    }
  },
  {
    "id": "FIRST_DOWN_DISTANCE",
    "name": "First down distance",
    "category": "Possession & Advancement",
    "control": "direct",
    "implementation": "Engine parameter",
    "kind": "number",
    "unit": "yards",
    "min": 1,
    "max": {
      "rule": "FIELD_LENGTH"
    },
    "step": 1,
    "annualLimit": 5,
    "initial": 5,
    "startValues": {
      "2026": 10,
      "1920": 10,
      "1983": 10,
      "1966": 10,
      "1933": 10
    },
    "requires": [],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Drive continuation; play selection",
    "notes": "Cannot exceed field length.",
    "catalog": {
      "availability": "1890",
      "initial": "5",
      "step": "1 yard; max 5/year",
      "limits": "1–100 yards",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "10",
        "1920": "10",
        "1983": "10",
        "1966": "10",
        "1933": "10"
      }
    }
  },
  {
    "id": "FORWARD_PASS_ALLOWED",
    "name": "Forward passing",
    "category": "Offensive & Defensive Play",
    "control": "direct",
    "implementation": "Engine feature",
    "kind": "boolean",
    "initial": false,
    "startValues": {
      "2026": true,
      "1920": true,
      "1983": true,
      "1966": true,
      "1933": true
    },
    "requires": [
      {
        "event": "FORWARD_PASS"
      }
    ],
    "reversal": {
      "kind": "window",
      "years": 5,
      "scope": "rule"
    },
    "strikeEligible": false,
    "effects": "Enables passing game",
    "notes": "Initialize dependent properties when first enabled; retain values if deactivated.",
    "catalog": {
      "availability": "Concept discovery",
      "initial": "No",
      "step": "Toggle",
      "limits": "Boolean",
      "reversibility": "5 years; subject to dependencies",
      "startValues": {
        "2026": "Yes",
        "1920": "Yes",
        "1983": "Yes",
        "1966": "Yes",
        "1933": "Yes"
      }
    }
  },
  {
    "id": "PASSING_FREEDOM",
    "name": "Passing freedom",
    "category": "Offensive & Defensive Play",
    "control": "proposal",
    "implementation": "Baseline adjustment",
    "kind": "number",
    "unit": "level",
    "min": 1,
    "max": 10,
    "step": 1,
    "annualLimit": 1,
    "initial": 1,
    "startValues": {
      "2026": 8,
      "1920": 2,
      "1983": 7,
      "1966": 7,
      "1933": 5
    },
    "requires": [
      {
        "rule": "FORWARD_PASS_ALLOWED",
        "is": true
      }
    ],
    "reversal": {
      "kind": "window",
      "years": 5,
      "scope": "proposal"
    },
    "strikeEligible": false,
    "effects": "Passing efficiency; sacks; interceptions",
    "notes": "1 extremely restrictive; 10 extremely permissive.",
    "catalog": {
      "availability": "Forward passing enabled",
      "initial": "N/A; 1 when enabled",
      "step": "1 level/year",
      "limits": "1–10",
      "reversibility": "Individual proposals: 5 years, subject to dependencies",
      "startValues": {
        "2026": "8",
        "1920": "2",
        "1983": "7",
        "1966": "7",
        "1933": "5"
      }
    }
  },
  {
    "id": "PRE_SNAP_MOTION",
    "name": "Pre-snap motion",
    "category": "Offensive & Defensive Play",
    "control": "direct",
    "implementation": "Baseline adjustment",
    "kind": "number",
    "unit": "level",
    "min": 1,
    "max": 5,
    "step": 1,
    "annualLimit": 1,
    "initial": 5,
    "startValues": {
      "2026": 3,
      "1920": 5,
      "1983": 3,
      "1966": 3,
      "1933": 3
    },
    "requires": [],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Passing; rushing; explosive plays",
    "notes": "1 none; 2 restricted; 3 lateral/backward; 4 restricted forward; 5 unrestricted.",
    "catalog": {
      "availability": "1890; options TBD",
      "initial": "5 — Unrestricted",
      "step": "1 level/year",
      "limits": "1–5",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "3 — lateral/backward",
        "1920": "5 — Unrestricted",
        "1983": "3 — lateral/backward",
        "1966": "3 — lateral/backward",
        "1933": "3 — lateral/backward"
      }
    }
  },
  {
    "id": "BLOCKING_FREEDOM",
    "name": "Blocking freedom",
    "category": "Offensive & Defensive Play",
    "control": "proposal",
    "implementation": "Baseline adjustment",
    "kind": "number",
    "unit": "level",
    "min": 1,
    "max": 10,
    "step": 1,
    "annualLimit": 1,
    "initial": 8,
    "startValues": {
      "2026": 6,
      "1920": 5,
      "1983": 7,
      "1966": 6,
      "1933": 5
    },
    "requires": [],
    "reversal": {
      "kind": "window",
      "years": 5,
      "scope": "proposal"
    },
    "strikeEligible": false,
    "effects": "Rushing; sacks; penalties; injuries",
    "notes": "1 restrictive; 10 permissive. Early body-only obstruction, assisting runner and holding restrictions coexist.",
    "catalog": {
      "availability": "1890",
      "initial": "8",
      "step": "1 level/year",
      "limits": "1–10",
      "reversibility": "Individual proposals: 5 years, subject to dependencies",
      "startValues": {
        "2026": "6",
        "1920": "5",
        "1983": "7",
        "1966": "6",
        "1933": "5"
      }
    }
  },
  {
    "id": "RECEIVER_CONTACT",
    "name": "Receiver contact restrictions",
    "category": "Offensive & Defensive Play",
    "control": "proposal",
    "implementation": "Baseline adjustment",
    "kind": "number",
    "unit": "level",
    "min": 1,
    "max": 10,
    "step": 1,
    "annualLimit": 1,
    "initial": 1,
    "startValues": {
      "2026": 8,
      "1920": 1,
      "1983": 3,
      "1966": 1,
      "1933": 1
    },
    "requires": [
      {
        "rule": "FORWARD_PASS_ALLOWED",
        "is": true
      }
    ],
    "reversal": {
      "kind": "window",
      "years": 5,
      "scope": "proposal"
    },
    "strikeEligible": false,
    "effects": "Completion rate; penalties; injuries",
    "notes": "1 minimal restrictions; 10 near non-contact. Separate legal contact from enforcement.",
    "catalog": {
      "availability": "Forward passing enabled",
      "initial": "N/A; 1 when enabled",
      "step": "1 level/year",
      "limits": "1–10",
      "reversibility": "Individual proposals: 5 years, subject to dependencies",
      "startValues": {
        "2026": "8",
        "1920": "1",
        "1983": "3",
        "1966": "1",
        "1933": "1"
      }
    }
  },
  {
    "id": "FORMATION_RESTRICTIONS",
    "name": "Formation restrictions",
    "category": "Offensive & Defensive Play",
    "control": "proposal",
    "implementation": "Baseline adjustment",
    "kind": "number",
    "unit": "level",
    "min": 1,
    "max": 10,
    "step": 1,
    "annualLimit": 1,
    "initial": 1,
    "startValues": {
      "2026": 7,
      "1920": 5,
      "1983": 7,
      "1966": 7,
      "1933": 6
    },
    "requires": [],
    "reversal": {
      "kind": "window",
      "years": 5,
      "scope": "proposal"
    },
    "strikeEligible": false,
    "effects": "Offensive efficiency; play diversity; explosive plays",
    "notes": "1 unrestricted; 10 standardized. Safety effects only where justified by specific proposal.",
    "catalog": {
      "availability": "1890",
      "initial": "1",
      "step": "1 level/year",
      "limits": "1–10",
      "reversibility": "Individual proposals: 5 years, subject to dependencies",
      "startValues": {
        "2026": "7",
        "1920": "5",
        "1983": "7",
        "1966": "7",
        "1933": "6"
      }
    }
  },
  {
    "id": "IN_GAME_COACHING_INFLUENCE",
    "name": "In-game coaching influence",
    "category": "Offensive & Defensive Play",
    "control": "proposal",
    "implementation": "Baseline adjustment",
    "kind": "number",
    "unit": "level",
    "min": 1,
    "max": 10,
    "step": 1,
    "annualLimit": 1,
    "initial": 1,
    "startValues": {
      "2026": 9,
      "1920": 1,
      "1983": 5,
      "1966": 5,
      "1933": 1
    },
    "requires": [],
    "reversal": {
      "kind": "always",
      "scope": "proposal"
    },
    "strikeEligible": false,
    "effects": "In-game tactical coaching influence",
    "notes": "1 players call plays; 10 continuous multi-player communication. Modifies Tactician contribution only; technology prerequisites apply.",
    "catalog": {
      "availability": "1890",
      "initial": "1",
      "step": "1 level/year",
      "limits": "1–10",
      "reversibility": "Individual proposals reversible; no fixed expiry",
      "startValues": {
        "2026": "9",
        "1920": "1",
        "1983": "5",
        "1966": "5",
        "1933": "1"
      }
    }
  },
  {
    "id": "HASH_MARK_WIDTH",
    "name": "Hash mark width",
    "category": "Offensive & Defensive Play",
    "control": "direct",
    "implementation": "Baseline adjustment",
    "kind": "number",
    "unit": "%",
    "min": 0,
    "max": 100,
    "step": 1,
    "annualLimit": 10,
    "initial": 100,
    "startValues": {
      "2026": 12,
      "1920": 100,
      "1983": 12,
      "1966": 25,
      "1933": 63
    },
    "requires": [
      {
        "event": "HASH_MARKS"
      }
    ],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Passing; kicking; potentially rushing efficiency",
    "notes": "Percentage of field width between hash marks; 100% where ball died; 0% center. No lateral position tracking.",
    "catalog": {
      "availability": "Concept discovery",
      "initial": "100%",
      "step": "1 percentage point; max 10/year",
      "limits": "0–100%",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "12%",
        "1920": "100%",
        "1983": "12%",
        "1966": "25%",
        "1933": "63%"
      }
    }
  },
  {
    "id": "TOUCHDOWN_POINTS",
    "name": "Touchdown points",
    "category": "Scoring",
    "control": "direct",
    "implementation": "Engine parameter",
    "kind": "number",
    "unit": "points",
    "min": 1,
    "max": 20,
    "step": 1,
    "annualLimit": 1,
    "initial": 4,
    "startValues": {
      "2026": 6,
      "1920": 6,
      "1983": 6,
      "1966": 6,
      "1933": 6
    },
    "requires": [],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Scoring incentives",
    "notes": "Scoring incentives emerge through coaching decisions",
    "catalog": {
      "availability": "1890",
      "initial": "4",
      "step": "1 point/year",
      "limits": "1–20",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "6",
        "1920": "6",
        "1983": "6",
        "1966": "6",
        "1933": "6"
      }
    }
  },
  {
    "id": "FIELD_GOAL_POINTS",
    "name": "Field goal points",
    "category": "Scoring",
    "control": "direct",
    "implementation": "Engine parameter",
    "kind": "number",
    "unit": "points",
    "min": 1,
    "max": 20,
    "step": 1,
    "annualLimit": 1,
    "initial": 5,
    "startValues": {
      "2026": 3,
      "1920": 3,
      "1983": 3,
      "1966": 3,
      "1933": 3
    },
    "requires": [],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Kicking incentives",
    "notes": "Scoring incentives emerge through coaching decisions",
    "catalog": {
      "availability": "1890",
      "initial": "5",
      "step": "1 point/year",
      "limits": "1–20",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "3",
        "1920": "3",
        "1983": "3",
        "1966": "3",
        "1933": "3"
      }
    }
  },
  {
    "id": "FIELD_GOAL_DISTANCE_BONUS",
    "name": "Field goal distance bonus",
    "category": "Scoring",
    "control": "direct",
    "implementation": "Engine parameter",
    "kind": "number",
    "unit": "yards",
    "min": 30,
    "max": 80,
    "step": 5,
    "annualLimit": null,
    "noneLabel": "Disabled",
    "initial": null,
    "startValues": {
      "2026": null,
      "1920": null,
      "1983": null,
      "1966": null,
      "1933": null
    },
    "defaultValue": 50,
    "requires": [
      {
        "future": true
      }
    ],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Kicking incentives",
    "notes": "One threshold only; defaults 50 yards and +1. Proposed limits.",
    "catalog": {
      "availability": "Future",
      "initial": "Disabled",
      "step": "5 yards / 1 point",
      "limits": "30–80 yards; +1–5 points",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "Disabled",
        "1920": "Disabled",
        "1983": "Disabled",
        "1966": "Disabled",
        "1933": "Disabled"
      }
    }
  },
  {
    "id": "SAFETY_POINTS",
    "name": "Safety points",
    "category": "Scoring",
    "control": "direct",
    "implementation": "Engine parameter",
    "kind": "number",
    "unit": "points",
    "min": 0,
    "max": 5,
    "step": 1,
    "annualLimit": 1,
    "initial": 2,
    "startValues": {
      "2026": 2,
      "1920": 2,
      "1983": 2,
      "1966": 2,
      "1933": 2
    },
    "requires": [],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Scoring incentives",
    "notes": "Scoring incentives emerge through coaching decisions",
    "catalog": {
      "availability": "1890",
      "initial": "2",
      "step": "1 point/year",
      "limits": "0–5",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "2",
        "1920": "2",
        "1983": "2",
        "1966": "2",
        "1933": "2"
      }
    }
  },
  {
    "id": "KICK_CONVERSION_POINTS",
    "name": "Kick conversion points",
    "category": "Scoring",
    "control": "direct",
    "implementation": "Engine parameter",
    "kind": "number",
    "unit": "points",
    "min": 0,
    "max": 5,
    "step": 1,
    "annualLimit": 1,
    "initial": 2,
    "startValues": {
      "2026": 1,
      "1920": 1,
      "1983": 1,
      "1966": 1,
      "1933": 1
    },
    "requires": [],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Scoring incentives",
    "notes": "0 disables conversion",
    "catalog": {
      "availability": "1890",
      "initial": "2",
      "step": "1 point/year",
      "limits": "0–5",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "1",
        "1920": "1",
        "1983": "1",
        "1966": "1",
        "1933": "1"
      }
    }
  },
  {
    "id": "PLAY_CONVERSION",
    "name": "Scrimmage conversion",
    "category": "Scoring",
    "control": "direct",
    "implementation": "Engine feature",
    "kind": "number",
    "unit": "points",
    "min": 0,
    "max": 5,
    "step": 1,
    "annualLimit": 1,
    "initial": 0,
    "startValues": {
      "2026": 2,
      "1920": 0,
      "1983": 0,
      "1966": 0,
      "1933": 0
    },
    "requires": [
      {
        "event": "PLAY_CONVERSION"
      }
    ],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Conversion strategy",
    "notes": "0 disables conversion",
    "catalog": {
      "availability": "Concept discovery",
      "initial": "0",
      "step": "1 point/year",
      "limits": "0–5",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "2",
        "1920": "0",
        "1983": "0",
        "1966": "0",
        "1933": "0"
      }
    }
  },
  {
    "id": "KICK_CONVERSION_DISTANCE",
    "name": "Kick conversion distance",
    "category": "Scoring",
    "control": "direct",
    "implementation": "Engine parameter",
    "kind": "number",
    "unit": "yards",
    "min": 1,
    "max": 50,
    "step": 1,
    "annualLimit": 5,
    "noneLabel": "Unrestricted",
    "initial": null,
    "startValues": {
      "2026": 15,
      "1920": null,
      "1983": 2,
      "1966": 2,
      "1933": 2
    },
    "defaultValue": 2,
    "requires": [
      {
        "rule": "KICK_CONVERSION_POINTS",
        "atLeast": 1
      }
    ],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Conversion success",
    "notes": "Unrestricted uses assumed optimal equivalent 2-yard snap; historical kick backed up perpendicular to touchdown spot. No lateral simulation.",
    "catalog": {
      "availability": "Kick conversion available",
      "initial": "Unrestricted",
      "step": "1 yard; max 5/year",
      "limits": "1–50 yards or unrestricted",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "15 yards",
        "1920": "Unrestricted",
        "1983": "2 yards",
        "1966": "2 yards",
        "1933": "2 yards"
      }
    }
  },
  {
    "id": "PLAY_CONVERSION_DISTANCE",
    "name": "Scrimmage conversion distance",
    "category": "Scoring",
    "control": "direct",
    "implementation": "Engine parameter",
    "kind": "number",
    "unit": "yards",
    "min": 1,
    "max": 50,
    "step": 1,
    "annualLimit": 5,
    "initial": 2,
    "startValues": {
      "2026": 2,
      "1920": 2,
      "1983": 2,
      "1966": 2,
      "1933": 2
    },
    "requires": [
      {
        "rule": "PLAY_CONVERSION",
        "atLeast": 1
      }
    ],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Conversion success",
    "notes": "Retain value while disabled.",
    "catalog": {
      "availability": "Scrimmage conversion enabled",
      "initial": "Inactive; default 2",
      "step": "1 yard; max 5/year",
      "limits": "1–50 yards",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "2 yards",
        "1920": "Inactive; default 2",
        "1983": "Inactive; default 2",
        "1966": "Inactive; default 2",
        "1933": "Inactive; default 2"
      }
    }
  },
  {
    "id": "GOALPOST_WIDTH",
    "name": "Goalpost width",
    "category": "Kicking & Special Teams",
    "control": "direct",
    "implementation": "Baseline adjustment",
    "kind": "number",
    "unit": "feet",
    "min": 10,
    "max": {
      "rule": "FIELD_WIDTH",
      "factor": 3
    },
    "step": 0.5,
    "annualLimit": 15,
    "initial": 18.5,
    "startValues": {
      "2026": 18.5,
      "1920": 18.5,
      "1983": 18.5,
      "1966": 18.5,
      "1933": 18.5
    },
    "requires": [],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Field goal success by distance",
    "notes": "Clamp to field width; no upright/crossbar height or construction logistics. Affects kick success, not guaranteed at full width.",
    "catalog": {
      "availability": "1890",
      "initial": "18.5",
      "step": "0.5 ft; max 15 ft/year",
      "limits": "10 ft to full field width",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "18.5",
        "1920": "18.5",
        "1983": "18.5",
        "1966": "18.5",
        "1933": "18.5"
      }
    }
  },
  {
    "id": "GOALPOST_LOCATION",
    "name": "Goalpost location",
    "category": "Kicking & Special Teams",
    "control": "direct",
    "implementation": "Engine parameter",
    "kind": "options",
    "options": [
      "Goal Line",
      "End Line"
    ],
    "optionRequires": {
      "End Line": [
        {
          "rule": "END_ZONE_DEPTH",
          "atLeast": 1
        }
      ]
    },
    "initial": "Goal Line",
    "startValues": {
      "2026": "End Line",
      "1920": "Goal Line",
      "1983": "End Line",
      "1966": "Goal Line",
      "1933": "Goal Line"
    },
    "requires": [],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Effective kick distance",
    "notes": "Effective distance only; no collision injury effect.",
    "catalog": {
      "availability": "1890; end line requires end zone",
      "initial": "Goal line",
      "step": "Change option",
      "limits": "Two options",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "End line",
        "1920": "Goal Line",
        "1983": "End Line",
        "1966": "Goal Line",
        "1933": "Goal Line"
      }
    }
  },
  {
    "id": "KICKOFF_LOCATION",
    "name": "Kickoff location",
    "category": "Kicking & Special Teams",
    "control": "direct",
    "implementation": "Engine parameter",
    "kind": "number",
    "unit": "yard line",
    "min": 0,
    "max": {
      "rule": "FIELD_LENGTH",
      "factor": 0.5
    },
    "step": 5,
    "annualLimit": 20,
    "initial": 55,
    "startValues": {
      "2026": 35,
      "1920": 40,
      "1983": 35,
      "1966": 40,
      "1933": 40
    },
    "requires": [
      {
        "rule": "KICKOFF_FORMAT",
        "not": "No Kickoff"
      }
    ],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Returns; touchbacks; injuries",
    "notes": "Midfield always valid; clamp if field shrinks.",
    "catalog": {
      "availability": "Kickoffs enabled",
      "initial": "55",
      "step": "5 yd; max 20/year",
      "limits": "0 to midfield",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "35",
        "1920": "40",
        "1983": "35",
        "1966": "40",
        "1933": "40"
      }
    }
  },
  {
    "id": "TOUCHBACK_LOCATION",
    "name": "Touchback location",
    "category": "Kicking & Special Teams",
    "control": "direct",
    "implementation": "Engine parameter",
    "kind": "number",
    "unit": "yard line",
    "min": 0,
    "max": {
      "rule": "FIELD_LENGTH",
      "factor": 0.5
    },
    "step": 5,
    "annualLimit": 20,
    "initial": 25,
    "startValues": {
      "2026": 20,
      "1920": 20,
      "1983": 20,
      "1966": 20,
      "1933": 20
    },
    "requires": [],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Starting field position",
    "notes": "Midfield always valid; clamp if field shrinks; default for all touchbacks.",
    "catalog": {
      "availability": "1890",
      "initial": "25",
      "step": "5 yd; max 20/year",
      "limits": "0 to midfield",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "20",
        "1920": "20",
        "1983": "20",
        "1966": "20",
        "1933": "20"
      }
    }
  },
  {
    "id": "KICKOFF_FORMAT",
    "name": "Kickoff format",
    "category": "Kicking & Special Teams",
    "control": "direct",
    "implementation": "Engine feature",
    "kind": "options",
    "options": [
      "Rugby Style",
      "Traditional",
      "Protected",
      "No Kickoff"
    ],
    "optionRequires": {
      "Traditional": [
        {
          "event": "KICKOFF_TRADITIONAL"
        }
      ],
      "Protected": [
        {
          "event": "KICKOFF_PROTECTED"
        }
      ],
      "No Kickoff": [
        {
          "event": "KICKOFF_NO_KICK"
        }
      ]
    },
    "initial": "Rugby Style",
    "startValues": {
      "2026": "Protected",
      "1920": "Traditional",
      "1983": "Traditional",
      "1966": "Traditional",
      "1933": "Traditional"
    },
    "requires": [],
    "reversal": {
      "kind": "window",
      "years": 5,
      "scope": "transition"
    },
    "strikeEligible": false,
    "effects": "Returns; injury risk; field position",
    "notes": "Rugby retains possession near midfield; higher mass-momentum injury risk. Traditional deep kick; Protected reduces collisions; No Kickoff uses kickoff touchback placement.",
    "catalog": {
      "availability": "Rugby Style 1890; other options via discovery",
      "initial": "Rugby Style",
      "step": "Change option",
      "limits": "Four options",
      "reversibility": "Individual transitions: 5 years, subject to dependencies",
      "startValues": {
        "2026": "Protected",
        "1920": "Traditional",
        "1983": "Traditional",
        "1966": "Traditional",
        "1933": "Traditional"
      }
    }
  },
  {
    "id": "PUNT_FORMAT",
    "name": "Punting",
    "category": "Kicking & Special Teams",
    "control": "direct",
    "implementation": "Engine feature",
    "kind": "options",
    "options": [
      "Onside Recovery Permitted",
      "Traditional",
      "Prohibited"
    ],
    "initial": "Onside Recovery Permitted",
    "startValues": {
      "2026": "Traditional",
      "1920": "Traditional",
      "1983": "Traditional",
      "1966": "Traditional",
      "1933": "Traditional"
    },
    "requires": [],
    "reversal": {
      "kind": "window",
      "years": 5,
      "scope": "transition"
    },
    "strikeEligible": false,
    "effects": "Field position strategy",
    "notes": "Abstract recovery, returns, touchbacks, injury and penalties; no individual onside positioning.",
    "catalog": {
      "availability": "1890",
      "initial": "Onside Recovery Permitted",
      "step": "Change option",
      "limits": "Three options",
      "reversibility": "5-year reversal for removing onside recovery; traditional/prohibited always configurable",
      "startValues": {
        "2026": "Traditional",
        "1920": "Traditional",
        "1983": "Traditional",
        "1966": "Traditional",
        "1933": "Traditional"
      }
    }
  },
  {
    "id": "MISSED_FG_POSSESSION",
    "name": "Missed field goal placement",
    "category": "Kicking & Special Teams",
    "control": "direct",
    "implementation": "Engine feature",
    "kind": "options",
    "options": [
      "Touchback",
      "Line of Scrimmage",
      "Spot of Kick"
    ],
    "initial": "Touchback",
    "startValues": {
      "2026": "Spot of Kick",
      "1920": "Touchback",
      "1983": "Line of Scrimmage",
      "1966": "Touchback",
      "1933": "Touchback"
    },
    "requires": [],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Risk of long attempts; field goal frequency and accuracy",
    "notes": "Draft 22 (Dec 13 2026, Jeff): now configurable, was excluded as fixed engine behavior. Where the defense takes over after a missed (not blocked) field goal: Touchback = its touchback spot; Line of Scrimmage = the line of scrimmage or the touchback spot, whichever is farther from its goal; Spot of Kick = the spot of the kick or the touchback spot, likewise. Coaches price long attempts by it. All options available from 1890 (no discovery).",
    "catalog": {
      "availability": "1890",
      "initial": "Touchback",
      "step": "Change option",
      "limits": "Three options",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "Spot of Kick",
        "1920": "Touchback",
        "1983": "Line of Scrimmage",
        "1966": "Touchback",
        "1933": "Touchback"
      }
    }
  },
  {
    "id": "RETURN_PROTECTION",
    "name": "Returner protection",
    "category": "Kicking & Special Teams",
    "control": "composite",
    "implementation": "Baseline adjustment",
    "kind": "number",
    "unit": "level",
    "min": 1,
    "max": 10,
    "step": 1,
    "annualLimit": 1,
    "initial": 4,
    "startValues": {
      "2026": 8,
      "1920": 5,
      "1983": 6,
      "1966": 5,
      "1933": 5
    },
    "requires": [],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Return efficiency; injury risk",
    "notes": "Composite proposals; fair catch exists initially. Explicit abolition/reinstatement may change 3 levels; avoid duplicate injury effects.",
    "catalog": {
      "availability": "1890",
      "initial": "4",
      "step": "1 step/year normally",
      "limits": "1–10",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "8",
        "1920": "5",
        "1983": "6",
        "1966": "5",
        "1933": "5"
      }
    }
  },
  {
    "id": "POSSESSION_RECOVERY_FORMAT",
    "name": "Possession recovery format",
    "category": "Kicking & Special Teams",
    "control": "direct",
    "implementation": "Engine feature",
    "kind": "options",
    "options": [
      "None",
      "Onside Kick",
      "Scrimmage Attempt",
      "Both"
    ],
    "optionRequires": {
      "Scrimmage Attempt": [
        {
          "event": "POSSESSION_RECOVERY_SCRIMMAGE"
        }
      ],
      "Both": [
        {
          "event": "POSSESSION_RECOVERY_SCRIMMAGE"
        }
      ]
    },
    "initial": "Onside Kick",
    "startValues": {
      "2026": "Onside Kick",
      "1920": "Onside Kick",
      "1983": "Onside Kick",
      "1966": "Onside Kick",
      "1933": "Onside Kick"
    },
    "requires": [
      {
        "rule": "KICKOFF_FORMAT",
        "not": "Rugby Style"
      }
    ],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Comeback strategy",
    "notes": "Independent of normal kickoff; reasonable fixed recovery defaults; no detailed alignment or distances.",
    "catalog": {
      "availability": "Inactive under Rugby Style; Onside Kick default on Traditional; scrimmage via future discovery",
      "initial": "Inactive",
      "step": "Change option",
      "limits": "Four options",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "Onside Kick",
        "1920": "Onside Kick",
        "1983": "Onside Kick",
        "1966": "Onside Kick",
        "1933": "Onside Kick"
      }
    }
  },
  {
    "id": "KICKOFF_TOUCHBACK_LOCATION",
    "name": "Kickoff touchback location",
    "category": "Kicking & Special Teams",
    "control": "direct",
    "implementation": "Engine parameter",
    "kind": "number",
    "unit": "yard line",
    "min": 0,
    "max": {
      "rule": "FIELD_LENGTH",
      "factor": 0.5
    },
    "step": 5,
    "annualLimit": 20,
    "noneLabel": "Same as touchback",
    "initial": null,
    "startValues": {
      "2026": 35,
      "1920": null,
      "1983": null,
      "1966": null,
      "1933": null
    },
    "defaultValue": 25,
    "requires": [
      {
        "event": "KICKOFF_TOUCHBACK"
      }
    ],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Return incentives",
    "notes": "Separate only after adoption; also automatic start under No Kickoff.",
    "catalog": {
      "availability": "Future rule discovery",
      "initial": "Inactive; inherits general touchback",
      "step": "5 yd; max 20/year",
      "limits": "0 to midfield",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "35",
        "1920": "Inactive; inherits general touchback",
        "1983": "Inactive; inherits general touchback",
        "1966": "Inactive; inherits general touchback",
        "1933": "Inactive; inherits general touchback"
      }
    }
  },
  {
    "id": "OFFICIAL_COUNT",
    "name": "Number of officials",
    "category": "Penalties & Officiating",
    "control": "direct",
    "implementation": "Baseline + finance",
    "kind": "number",
    "unit": "officials",
    "min": 1,
    "max": 12,
    "step": 1,
    "annualLimit": 1,
    "initial": 2,
    "startValues": {
      "2026": 7,
      "1920": 3,
      "1983": 7,
      "1966": 6,
      "1933": 4
    },
    "requires": [],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Detection; accuracy; expense",
    "notes": "Diminishing returns; more officials increase cost, reduce missed calls and potentially injuries. Enjoyment emerges from fairness and interruptions.",
    "catalog": {
      "availability": "1890",
      "initial": "2",
      "step": "1 official/year",
      "limits": "1–12",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "7",
        "1920": "3",
        "1983": "7",
        "1966": "6",
        "1933": "4"
      }
    }
  },
  {
    "id": "REPLAY_SYSTEM",
    "name": "Instant replay",
    "category": "Penalties & Officiating",
    "control": "direct",
    "implementation": "Baseline + finance",
    "kind": "options",
    "options": [
      "None",
      "Official Review",
      "Coach Challenges"
    ],
    "optionRequires": {
      "Official Review": [
        {
          "event": "REPLAY_OFFICIAL"
        }
      ],
      "Coach Challenges": [
        {
          "event": "REPLAY_CHALLENGE"
        }
      ]
    },
    "initial": "None",
    "startValues": {
      "2026": "Coach Challenges",
      "1920": "None",
      "1983": "None",
      "1966": "None",
      "1933": "None"
    },
    "requires": [],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Accuracy; stoppages; expense",
    "notes": "Options unlocked by technology; accuracy, interruptions and expense.",
    "catalog": {
      "availability": "Video replay technology",
      "initial": "None",
      "step": "Change option",
      "limits": "None / Official Review / Coach Challenges",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "Coach Challenges",
        "1920": "None",
        "1983": "None",
        "1966": "None",
        "1933": "None"
      }
    }
  },
  {
    "id": "PROTECTIVE_EQUIPMENT",
    "name": "Protective equipment",
    "category": "Player Safety & Equipment",
    "control": "composite",
    "implementation": "Baseline + finance",
    "kind": "number",
    "unit": "level",
    "min": 1,
    "max": {
      "base": 1,
      "perEvent": [
        "HELMET_LEATHER",
        "HELMET_PADDING",
        "HELMET_HARD",
        "HELMET_MASK",
        "HELMET_MODERN",
        "HELMET_IMPACT",
        "HELMET_POSITION",
        "HELMET_OUTER"
      ],
      "cap": 10
    },
    "step": 1,
    "annualLimit": 1,
    "initial": 1,
    "startValues": {
      "2026": 9,
      "1920": 1,
      "1983": 5,
      "1966": 4,
      "1933": 1
    },
    "requires": [
      {
        "event": "HELMET_LEATHER"
      }
    ],
    "reversal": {
      "kind": "window",
      "years": 5,
      "scope": "proposal"
    },
    "strikeEligible": false,
    "effects": "Head injuries; equipment costs",
    "notes": "Renamed from HELMET_REQUIREMENTS; voluntary equipment availability distinct from mandates; equipment expense; adoption not inevitable.",
    "catalog": {
      "availability": "Equipment discovery",
      "initial": "1",
      "step": "Normally one new rule/year",
      "limits": "1–10",
      "reversibility": "Individual proposals: 5 years, subject to dependencies",
      "startValues": {
        "2026": "9",
        "1920": "1",
        "1983": "5",
        "1966": "4",
        "1933": "1"
      }
    }
  },
  {
    "id": "CONTACT_SAFETY",
    "name": "Dangerous contact restrictions",
    "category": "Player Safety & Equipment",
    "control": "composite",
    "implementation": "Baseline adjustment",
    "kind": "number",
    "unit": "points",
    "min": 1,
    "max": 100,
    "step": 1,
    "annualLimit": null,
    "initial": 1,
    "startValues": {
      "2026": 85,
      "1920": 34,
      "1983": 45,
      "1966": 37,
      "1933": 34
    },
    "requires": [],
    "reversal": {
      "kind": "window",
      "years": 5,
      "scope": "proposal"
    },
    "strikeEligible": false,
    "effects": "Injury risk; tackling efficiency; penalties",
    "notes": "Participation strongly affected by perceived safety; avoid duplicate effects; concussion proposals primarily affect recovery.",
    "catalog": {
      "availability": "1890",
      "initial": "1",
      "step": "Normally one new rule/year; variable point changes",
      "limits": "1–100",
      "reversibility": "Individual proposals: 5 years, subject to dependencies",
      "startValues": {
        "2026": "85",
        "1920": "34",
        "1983": "45",
        "1966": "37",
        "1933": "34"
      }
    }
  },
  {
    "id": "QB_PROTECTION",
    "name": "Quarterback protection",
    "category": "Player Safety & Equipment",
    "control": "composite",
    "implementation": "Baseline adjustment",
    "kind": "number",
    "unit": "level",
    "min": 1,
    "max": 10,
    "step": 1,
    "annualLimit": 1,
    "initial": 1,
    "startValues": {
      "2026": 9,
      "1920": 1,
      "1983": 4,
      "1966": 3,
      "1933": 1
    },
    "requires": [
      {
        "rule": "FORWARD_PASS_ALLOWED",
        "is": true
      }
    ],
    "reversal": {
      "kind": "window",
      "years": 5,
      "scope": "proposal"
    },
    "strikeEligible": false,
    "effects": "QB injuries; sacks; penalties",
    "notes": "Primarily QB-specific injury modifier; no automatic passing bonus.",
    "catalog": {
      "availability": "Forward passing enabled",
      "initial": "Inactive; 1 when enabled",
      "step": "Normally one new rule/year",
      "limits": "1–10",
      "reversibility": "Individual proposals: 5 years, subject to dependencies",
      "startValues": {
        "2026": "9",
        "1920": "1",
        "1983": "4",
        "1966": "3",
        "1933": "1"
      }
    }
  },
  {
    "id": "MAX_ROSTER_SIZE",
    "name": "Maximum roster size",
    "category": "Rosters & Substitutions",
    "control": "direct",
    "implementation": "Workflow parameter",
    "kind": "number",
    "unit": "players",
    "min": {
      "rule": "PLAYERS_ON_FIELD"
    },
    "max": 100,
    "step": 1,
    "annualLimit": 5,
    "initial": 16,
    "startValues": {
      "2026": 53,
      "1920": 18,
      "1983": 49,
      "1966": 40,
      "1933": 22
    },
    "requires": [],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Payroll; depth; talent demand",
    "notes": "Only available players count; unavailable injured, suspended, striking or other players remain contracted. Coach automatically releases excess available players before next Game Week, considering ability, depth, potential and guaranteed payout. No arbitrary healthy-player exemptions. 16 is a gameplay abstraction, not historical limit.",
    "catalog": {
      "availability": "1890",
      "initial": "16",
      "step": "1 player; max 5/year",
      "limits": "Players on field–100",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "53",
        "1920": "18",
        "1983": "49",
        "1966": "40",
        "1933": "22"
      }
    }
  },
  {
    "id": "SUBSTITUTION_RULE",
    "name": "Substitution restrictions",
    "category": "Rosters & Substitutions",
    "control": "direct",
    "implementation": "Engine + roster logic",
    "kind": "options",
    "options": [
      "No Re-entry",
      "Limited Re-entry",
      "Restricted",
      "Unlimited"
    ],
    "optionRequires": {
      "Limited Re-entry": [
        {
          "event": "SUB_LIMITED"
        }
      ],
      "Unlimited": [
        {
          "event": "SUB_UNLIMITED"
        }
      ],
      "Restricted": [
        {
          "event": "SUB_RESTRICTED"
        }
      ]
    },
    "initial": "No Re-entry",
    "startValues": {
      "2026": "Unlimited",
      "1920": "Limited Re-entry",
      "1983": "Unlimited",
      "1966": "Unlimited",
      "1933": "Limited Re-entry"
    },
    "requires": [],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Fatigue; specialization",
    "notes": "One primary position; coach assigns opposite-side roles using attributes or athletic ability and compatibility estimates. No stored secondary position or versatility rating. Unlimited permits but does not require specialization or 22-player roster.",
    "catalog": {
      "availability": "1890; additional options via concept discovery",
      "initial": "No Re-entry",
      "step": "One transition/year",
      "limits": "Four options",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "Unlimited",
        "1920": "Limited Re-entry",
        "1983": "Unlimited",
        "1966": "Unlimited",
        "1933": "Limited Re-entry"
      }
    }
  },
  {
    "id": "PLAYERS_ON_FIELD",
    "name": "Players on field",
    "category": "Rosters & Substitutions",
    "control": "direct",
    "implementation": "Engine feature",
    "kind": "number",
    "unit": "players",
    "min": 6,
    "max": 20,
    "step": 1,
    "annualLimit": 1,
    "initial": 11,
    "startValues": {
      "2026": 11,
      "1920": 11,
      "1983": 11,
      "1966": 11,
      "1933": 11
    },
    "requires": [],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Roster demand; efficiency",
    "notes": "Validate combined pending rules: roster limit >= players on field. Derive feasible formations from count and FORMATION_RESTRICTIONS. Player density from field area and count; avoid duplicate effects.",
    "catalog": {
      "availability": "1890",
      "initial": "11",
      "step": "1 player/year",
      "limits": "6–20",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "11",
        "1920": "11",
        "1983": "11",
        "1966": "11",
        "1933": "11"
      }
    }
  },
  {
    "id": "DRAFT_FORMAT",
    "name": "Draft format",
    "category": "Player Acquisition & Contracts",
    "control": "direct",
    "implementation": "Workflow feature",
    "kind": "options",
    "options": [
      "None",
      "NFL-Style",
      "Random",
      "Random Snake",
      "Worst-Team-First Snake"
    ],
    "initial": "None",
    "startValues": {
      "2026": "NFL-Style",
      "1920": "None",
      "1983": "NFL-Style",
      "1966": "NFL-Style",
      "1933": "None"
    },
    "requires": [
      {
        "event": "DRAFT"
      }
    ],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Talent allocation; competitive balance",
    "notes": "Default NFL-Style; random order drawn once; snake alternates. All formats unlocked together. Mandatory nonrefundable selection payment scaled by pick and salary environment; exclusive negotiating rights; teams may pass. No tanking or lottery. Draft commitment uses financial rules; supersedes earlier pick-position payment curve.",
    "catalog": {
      "availability": "Concept discovery",
      "initial": "None",
      "step": "One transition/year",
      "limits": "Five options",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "NFL-Style",
        "1920": "None",
        "1983": "NFL-Style",
        "1966": "NFL-Style",
        "1933": "None"
      }
    }
  },
  {
    "id": "DRAFT_ROUNDS",
    "name": "Draft rounds",
    "category": "Player Acquisition & Contracts",
    "control": "direct",
    "implementation": "Workflow parameter",
    "kind": "number",
    "unit": "rounds",
    "min": 1,
    "max": 50,
    "step": 1,
    "annualLimit": 5,
    "initial": 9,
    "startValues": {
      "2026": 7,
      "1920": 9,
      "1983": 12,
      "1966": 20,
      "1933": 9
    },
    "requires": [
      {
        "rule": "DRAFT_FORMAT",
        "not": "None"
      }
    ],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Talent allocation; roster supply",
    "notes": "Initial count selectable; preserve when disabled; teams may pass. Each selection commits 50% of minimum salary, or 10% of prior-year average salary if no minimum; credit toward earned compensation.",
    "catalog": {
      "availability": "DRAFT_FORMAT != None",
      "initial": "Inactive; default 9",
      "step": "1 round; max 5/year",
      "limits": "1–50",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "7",
        "1920": "Inactive; default 9",
        "1983": "12",
        "1966": "20",
        "1933": "Inactive; default 9"
      }
    }
  },
  {
    "id": "FREE_AGENCY",
    "name": "Free agency system",
    "category": "Player Acquisition & Contracts",
    "control": "direct",
    "implementation": "Workflow feature",
    "kind": "options",
    "options": [
      "Unrestricted",
      "Reserve",
      "Limited",
      "Service-Based"
    ],
    "optionRequires": {
      "Limited": [
        {
          "event": "FA_LIMITED"
        }
      ],
      "Service-Based": [
        {
          "event": "FA_SERVICE"
        }
      ]
    },
    "initial": "Unrestricted",
    "startValues": {
      "2026": "Service-Based",
      "1920": "Unrestricted",
      "1983": "Limited",
      "1966": "Reserve",
      "1933": "Unrestricted"
    },
    "requires": [],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Mobility; salaries; labor relations",
    "notes": "Limited: right to match preferred offer; Service-Based: Limited until completed professional seasons threshold. Reserve rights after expiration. Lost Trust on withdrawing benefits.",
    "catalog": {
      "availability": "Additional options through concept discovery",
      "initial": "Unrestricted",
      "step": "One transition/year",
      "limits": "Four options",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "Service-Based",
        "1920": "Unrestricted",
        "1983": "Limited",
        "1966": "Reserve",
        "1933": "Unrestricted"
      }
    }
  },
  {
    "id": "SALARY_CAP",
    "name": "Salary cap",
    "category": "Financial Rules",
    "control": "direct",
    "implementation": "Finance + workflow",
    "kind": "number",
    "unit": "% of revenue",
    "min": 10,
    "max": 100,
    "step": 1,
    "annualLimit": 10,
    "noneLabel": "None",
    "initial": null,
    "startValues": {
      "2026": 42,
      "1920": null,
      "1983": null,
      "1966": null,
      "1933": null
    },
    "defaultValue": 50,
    "requires": [
      {
        "event": "SALARY_CAP"
      }
    ],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": true,
    "effects": "Payroll; parity; labor",
    "notes": "Hard cap; prior-year consolidated revenue / prior-year franchise count; grandfather unavoidable commitments. Shared cap/floor basis including annual dead cap.",
    "catalog": {
      "availability": "Concept discovery",
      "initial": "None; default 50%",
      "step": "1 pp; max 10 pp/year",
      "limits": "10–100%",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "42%",
        "1920": "None",
        "1983": "None",
        "1966": "None",
        "1933": "None"
      }
    }
  },
  {
    "id": "SALARY_FLOOR",
    "name": "Salary floor",
    "category": "Financial Rules",
    "control": "direct",
    "implementation": "Finance + workflow",
    "kind": "number",
    "unit": "% of revenue",
    "min": 0,
    "max": 100,
    "step": 1,
    "annualLimit": 10,
    "noneLabel": "None",
    "initial": null,
    "startValues": {
      "2026": 37,
      "1920": null,
      "1983": null,
      "1966": null,
      "1933": null
    },
    "defaultValue": 35,
    "requires": [
      {
        "event": "SALARY_FLOOR"
      }
    ],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": true,
    "effects": "Payroll; labor",
    "notes": "Independent; same basis as cap; year-end shortfall charged to Player Salaries; floor <= cap.",
    "catalog": {
      "availability": "Concept discovery",
      "initial": "None; default 35%",
      "step": "1 pp; max 10 pp/year",
      "limits": "0–100%",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "37%",
        "1920": "None",
        "1983": "None",
        "1966": "None",
        "1933": "None"
      }
    }
  },
  {
    "id": "MINIMUM_SALARY",
    "name": "Minimum player salary",
    "category": "Financial Rules",
    "control": "direct",
    "implementation": "Finance + workflow",
    "kind": "number",
    "unit": "x civilian salary",
    "min": 1,
    "max": 50,
    "step": 0.1,
    "annualLimit": 10,
    "noneLabel": "None",
    "initial": null,
    "startValues": {
      "2026": 12,
      "1920": null,
      "1983": 2,
      "1966": null,
      "1933": null
    },
    "defaultValue": 1,
    "requires": [
      {
        "event": "MINIMUM_SALARY_DISCOVERY"
      }
    ],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": true,
    "effects": "Labor; payroll",
    "notes": "Frozen current-year civilian salary; drafted-player commitment 50% of minimum or 10% prior-year average salary if disabled.",
    "catalog": {
      "availability": "Concept discovery",
      "initial": "None; default 1x",
      "step": "0.1x; max 10x/year",
      "limits": "1–50x civilian salary",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "12x",
        "1920": "None",
        "1983": "2x",
        "1966": "None",
        "1933": "None"
      }
    }
  },
  {
    "id": "REVENUE_SHARING",
    "name": "Franchise revenue sharing",
    "category": "Financial Rules",
    "control": "direct",
    "implementation": "Finance parameter",
    "kind": "number",
    "unit": "%",
    "min": 0,
    "max": 100,
    "step": 0.1,
    "annualLimit": 10,
    "initial": 0,
    "startValues": {
      "2026": 15,
      "1920": 0,
      "1983": 25,
      "1966": 30,
      "1933": 15
    },
    "requires": [
      {
        "event": "REVENUE_SHARE"
      }
    ],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Franchise viability; incentives",
    "notes": "Eligible franchise revenue collected as earned; exclude internal distributions.",
    "catalog": {
      "availability": "Concept discovery",
      "initial": "0%",
      "step": "0.1 pp; max 10 pp/year",
      "limits": "0–100%",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "15%",
        "1920": "0%",
        "1983": "25%",
        "1966": "30%",
        "1933": "15%"
      }
    }
  },
  {
    "id": "DISTRIBUTION_METHOD",
    "name": "League distribution method",
    "category": "Financial Rules",
    "control": "direct",
    "implementation": "Finance parameter",
    "kind": "options",
    "options": [
      "Equal",
      "Revenue",
      "Wins",
      "Value",
      "Financial Assistance"
    ],
    "initial": "Equal",
    "startValues": {
      "2026": "Equal",
      "1920": "Equal",
      "1983": "Equal",
      "1966": "Equal",
      "1933": "Equal"
    },
    "requires": [],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Franchise cash distribution",
    "notes": "Equal; revenue; wins; value; Financial Assistance (low revenue favored for surplus; high revenue pays more for deficit). Freeze both weights annually.",
    "catalog": {
      "availability": "1890",
      "initial": "Equal",
      "step": "One transition/year",
      "limits": "Five options",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "Equal",
        "1920": "Equal",
        "1983": "Equal",
        "1966": "Equal",
        "1933": "Equal"
      }
    }
  },
  {
    "id": "REGULAR_SEASON_GAMES",
    "name": "Regular-season games",
    "category": "Schedule & Championship",
    "control": "direct",
    "implementation": "Schedule parameter",
    "kind": "number",
    "unit": "games",
    "min": 2,
    "max": 50,
    "step": 1,
    "annualLimit": 2,
    "initial": 6,
    "startValues": {
      "2026": 17,
      "1920": 10,
      "1983": 16,
      "1966": 14,
      "1933": 12
    },
    "requires": [],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Revenue; fatigue; injuries; practice",
    "notes": "Prefer Sep 1; Aug 1 earliest, Jan 31 latest. Compress intervals if needed; no direct labor penalty.",
    "catalog": {
      "availability": "1890",
      "initial": "6",
      "step": "1 game; max 2/year",
      "limits": "2–50",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "17",
        "1920": "10",
        "1983": "16",
        "1966": "14",
        "1933": "12"
      }
    }
  },
  {
    "id": "PRESEASON_GAMES",
    "name": "Preseason games",
    "category": "Schedule & Championship",
    "control": "direct",
    "implementation": "Schedule parameter",
    "kind": "number",
    "unit": "games",
    "min": 0,
    "max": 10,
    "step": 1,
    "annualLimit": 2,
    "initial": 0,
    "startValues": {
      "2026": 3,
      "1920": 0,
      "1983": 4,
      "1966": 5,
      "1933": 0
    },
    "requires": [],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Development; evaluation; injury; costs",
    "notes": "Earliest July 2; skip phase if zero; coach controls playing time; no direct labor penalty.",
    "catalog": {
      "availability": "1890",
      "initial": "0",
      "step": "1 game; max 2/year",
      "limits": "0–10",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "3",
        "1920": "0",
        "1983": "4",
        "1966": "5",
        "1933": "0"
      }
    }
  },
  {
    "id": "DIVISION_STRUCTURE",
    "name": "Division structure",
    "category": "Schedule & Championship",
    "control": "direct",
    "implementation": "Schedule feature",
    "kind": "options",
    "options": [
      "Single League",
      "Divisions",
      "Conferences",
      "Conferences & Divisions"
    ],
    "initial": "Single League",
    "startValues": {
      "2026": "Conferences & Divisions",
      "1920": "Single League",
      "1983": "Conferences & Divisions",
      "1966": "Conferences",
      "1933": "Divisions"
    },
    "requires": [],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Travel; rivalries; qualification",
    "notes": "Two conferences when enabled; target 4–6 per division. Automatic realignment after expansion, contraction or structure change; optional on relocation. Minimum group sizes TBD.",
    "catalog": {
      "availability": "League size requirement",
      "initial": "Single League",
      "step": "One transition/year",
      "limits": "Four options",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "Conferences & Divisions",
        "1920": "Single League",
        "1983": "Conferences & Divisions",
        "1966": "Conferences",
        "1933": "Divisions"
      }
    }
  },
  {
    "id": "CHAMPIONSHIP_FORMAT",
    "name": "Championship format",
    "category": "Schedule & Championship",
    "control": "direct",
    "implementation": "Schedule feature",
    "kind": "options",
    "options": [
      "No Championship Game",
      "Championship Game",
      "Playoff Tournament"
    ],
    "optionRequires": {
      "Championship Game": [
        {
          "event": "CHAMPIONSHIP"
        }
      ],
      "Playoff Tournament": [
        {
          "event": "PLAYOFF_TOURNAMENT_DISCOVERY"
        }
      ]
    },
    "initial": "No Championship Game",
    "startValues": {
      "2026": "Playoff Tournament",
      "1920": "No Championship Game",
      "1983": "Playoff Tournament",
      "1966": "Playoff Tournament",
      "1933": "Championship Game"
    },
    "requires": [],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Championship; revenue; game importance",
    "notes": "Always crown champion. Winning percentage (ties half), point differential per game if unequal schedules, total fans, random final tie. Single elimination.",
    "catalog": {
      "availability": "Concept discovery; league size",
      "initial": "No Championship Game",
      "step": "One transition/year",
      "limits": "Three options",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "Playoff Tournament",
        "1920": "No Championship Game",
        "1983": "Playoff Tournament",
        "1966": "Playoff Tournament",
        "1933": "Championship Game"
      }
    }
  },
  {
    "id": "PLAYOFF_TEAMS",
    "name": "Playoff qualifiers",
    "category": "Schedule & Championship",
    "control": "direct",
    "implementation": "Schedule parameter",
    "kind": "number",
    "unit": "teams",
    "min": 3,
    "max": {
      "leagueSize": true
    },
    "step": 1,
    "annualLimit": 4,
    "initial": 4,
    "startValues": {
      "2026": 14,
      "1920": 4,
      "1983": 10,
      "1966": 4,
      "1933": 4
    },
    "requires": [
      {
        "rule": "CHAMPIONSHIP_FORMAT",
        "is": "Playoff Tournament"
      }
    ],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Qualification; revenue",
    "notes": "Equal conference slots; separate brackets until final. Automatic byes; division winners prioritized, then wild cards.",
    "catalog": {
      "availability": "Playoff Tournament",
      "initial": "Inactive; default 4",
      "step": "1 team (2 with conferences); max 4/year",
      "limits": "3–league size; conferences: even, min 4, max twice smaller conference",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "14",
        "1920": "Inactive; default 4",
        "1983": "10",
        "1966": "4",
        "1933": "Inactive; default 4"
      }
    }
  },
  {
    "id": "HOME_BLACKOUT",
    "name": "Home broadcast blackout",
    "category": "Commercial & Media",
    "control": "direct",
    "implementation": "Baseline + finance",
    "kind": "options",
    "options": [
      "No Blackouts",
      "Conditional Blackouts",
      "Home Market Blackouts"
    ],
    "initial": "No Blackouts",
    "startValues": {
      "2026": "No Blackouts",
      "1920": "No Blackouts",
      "1983": "Conditional Blackouts",
      "1966": "Home Market Blackouts",
      "1933": "No Blackouts"
    },
    "requires": [
      {
        "event": "TV_FOOTBALL"
      }
    ],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Attendance; local video reach; media valuation",
    "notes": "Default No Blackouts; conditional threshold 90% projected attendance; streaming video also covered; radio unaffected. Existing payments fixed.",
    "catalog": {
      "availability": "Live TV",
      "initial": "Inactive",
      "step": "One option/year",
      "limits": "Three options",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "No Blackouts",
        "1920": "Inactive",
        "1983": "Conditional Blackouts",
        "1966": "Home Market Blackouts",
        "1933": "Inactive"
      }
    }
  },
  {
    "id": "COMMERCIAL_BREAKS",
    "name": "Commercial interruptions",
    "category": "Commercial & Media",
    "control": "direct",
    "implementation": "Baseline + finance",
    "kind": "number",
    "unit": "level",
    "min": 1,
    "max": 10,
    "step": 1,
    "annualLimit": 1,
    "initial": 1,
    "startValues": {
      "2026": 8,
      "1920": 1,
      "1983": 6,
      "1966": 4,
      "1933": 1
    },
    "requires": [
      {
        "event": "TV_FOOTBALL"
      }
    ],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Media valuation; enjoyment; event duration",
    "notes": "Default 1; direct control; no individual timeouts simulated; game clock unchanged; existing payments fixed.",
    "catalog": {
      "availability": "Commercial broadcasting",
      "initial": "Inactive",
      "step": "1 level/year",
      "limits": "1–10",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "8",
        "1920": "Inactive",
        "1983": "6",
        "1966": "4",
        "1933": "1"
      }
    }
  },
  {
    "id": "PENALTY_SEVERITY",
    "name": "Penalty severity",
    "category": "Penalties & Officiating",
    "control": "composite",
    "implementation": "Engine + baseline",
    "kind": "number",
    "unit": "level",
    "min": 1,
    "max": 10,
    "step": 1,
    "annualLimit": 1,
    "initial": 9,
    "startValues": {
      "2026": 5,
      "1920": 8,
      "1983": 5,
      "1966": 6,
      "1933": 7
    },
    "requires": [],
    "reversal": {
      "kind": "window",
      "years": 5,
      "scope": "proposal"
    },
    "strikeEligible": false,
    "effects": "Yardage; loss of down; possession forfeiture; automatic first down",
    "notes": "Modern-style midpoint 5; highest levels possession forfeiture.",
    "catalog": {
      "availability": "1890",
      "initial": "9",
      "step": "Normally one proposal/year",
      "limits": "1–10",
      "reversibility": "Individual proposals: 5 years, subject to dependencies",
      "startValues": {
        "2026": "5",
        "1920": "8",
        "1983": "5",
        "1966": "6",
        "1933": "7"
      }
    }
  },
  {
    "id": "OFFICIATING_TECHNOLOGY",
    "name": "Officiating technology",
    "category": "Penalties & Officiating",
    "control": "composite",
    "implementation": "Baseline + finance",
    "kind": "number",
    "unit": "level",
    "min": 1,
    "max": 10,
    "step": 1,
    "annualLimit": 1,
    "initial": 1,
    "startValues": {
      "2026": 8,
      "1920": 1,
      "1983": 3,
      "1966": 3,
      "1933": 1
    },
    "requires": [],
    "reversal": {
      "kind": "window",
      "years": 5,
      "scope": "proposal"
    },
    "strikeEligible": false,
    "effects": "Accuracy; resolution time; expense",
    "notes": "Adoption separate from invention; replay-specific benefits require replay.",
    "catalog": {
      "availability": "Technology discovery",
      "initial": "1",
      "step": "Normally one proposal/year",
      "limits": "1–10",
      "reversibility": "Individual proposals: 5 years, subject to dependencies",
      "startValues": {
        "2026": "8",
        "1920": "1",
        "1983": "3",
        "1966": "3",
        "1933": "1"
      }
    }
  },
  {
    "id": "CONTACT_PRACTICE_RESTRICTIONS",
    "name": "Contact practice restrictions",
    "category": "Player Safety & Equipment",
    "control": "direct",
    "implementation": "Baseline adjustment",
    "kind": "options",
    "options": [
      "Unrestricted",
      "Moderate",
      "Limited",
      "No Full Contact"
    ],
    "initial": "Unrestricted",
    "startValues": {
      "2026": "Limited",
      "1920": "Unrestricted",
      "1983": "Unrestricted",
      "1966": "Unrestricted",
      "1933": "Unrestricted"
    },
    "requires": [],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Contact development; practice injuries; fatigue",
    "notes": "User confirmed acceptance; contact-specific development, practice injuries and fatigue.",
    "catalog": {
      "availability": "1890",
      "initial": "Unrestricted",
      "step": "Change option",
      "limits": "Four options",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "Limited",
        "1920": "Unrestricted",
        "1983": "Unrestricted",
        "1966": "Unrestricted",
        "1933": "Unrestricted"
      }
    }
  },
  {
    "id": "FREE_AGENCY_SERVICE_YEARS",
    "name": "Free agency service years",
    "category": "Player Acquisition & Contracts",
    "control": "direct",
    "implementation": "Workflow + finance",
    "kind": "number",
    "unit": "seasons",
    "min": 1,
    "max": 10,
    "step": 1,
    "annualLimit": 1,
    "initial": 4,
    "startValues": {
      "2026": 4,
      "1920": 4,
      "1983": 4,
      "1966": 4,
      "1933": 4
    },
    "requires": [
      {
        "rule": "FREE_AGENCY",
        "is": "Service-Based"
      }
    ],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Mobility; labor",
    "notes": "Completed professional seasons across franchises; lowering threshold may resolve strike.",
    "catalog": {
      "availability": "Service-Based free agency",
      "initial": "Inactive; default 4",
      "step": "1 year; max 1/year",
      "limits": "1–10",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "4",
        "1920": "Inactive; default 4",
        "1983": "Inactive; default 4",
        "1966": "Inactive; default 4",
        "1933": "Inactive; default 4"
      }
    }
  },
  {
    "id": "CONTRACT_GUARANTEES",
    "name": "Contract guarantees",
    "category": "Player Acquisition & Contracts",
    "control": "direct",
    "implementation": "Workflow + finance",
    "kind": "options",
    "options": [
      "Game-by-Game",
      "Season Guaranteed",
      "Fully Guaranteed"
    ],
    "initial": "Game-by-Game",
    "startValues": {
      "2026": "Season Guaranteed",
      "1920": "Game-by-Game",
      "1983": "Game-by-Game",
      "1966": "Game-by-Game",
      "1933": "Game-by-Game"
    },
    "requires": [],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Payroll; labor; release decisions",
    "notes": "All options permit multi-year contracts. Current league rule at release determines remaining payout: none/current season/full term. Lost Trust on reduction; no individual negotiated guarantees.",
    "catalog": {
      "availability": "1890",
      "initial": "Game-by-Game",
      "step": "One transition/year",
      "limits": "Three options",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "Season Guaranteed",
        "1920": "Game-by-Game",
        "1983": "Game-by-Game",
        "1966": "Game-by-Game",
        "1933": "Game-by-Game"
      }
    }
  },
  {
    "id": "PLAYER_TRADING",
    "name": "Player trading",
    "category": "Player Acquisition & Contracts",
    "control": "direct",
    "implementation": "Workflow + finance",
    "kind": "options",
    "options": [
      "Prohibited",
      "Consent Required",
      "Unrestricted"
    ],
    "initial": "Prohibited",
    "startValues": {
      "2026": "Unrestricted",
      "1920": "Prohibited",
      "1983": "Unrestricted",
      "1966": "Unrestricted",
      "1933": "Unrestricted"
    },
    "requires": [
      {
        "event": "PLAYER_TRADING_DISCOVERY"
      }
    ],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Roster allocation; labor",
    "notes": "Needs-driven automatic coaching; high mutual benefit threshold; perceived ability and uncertainty; no exhaustive weekly search.",
    "catalog": {
      "availability": "Concept discovery",
      "initial": "Prohibited",
      "step": "One transition/year",
      "limits": "Three options",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "Unrestricted",
        "1920": "Prohibited",
        "1983": "Unrestricted",
        "1966": "Unrestricted",
        "1933": "Unrestricted"
      }
    }
  },
  {
    "id": "DRAFT_PICK_TRADING",
    "name": "Draft pick trading",
    "category": "Player Acquisition & Contracts",
    "control": "direct",
    "implementation": "Workflow + finance",
    "kind": "boolean",
    "initial": false,
    "startValues": {
      "2026": true,
      "1920": false,
      "1983": true,
      "1966": true,
      "1933": false
    },
    "requires": [
      {
        "rule": "DRAFT_FORMAT",
        "not": "None"
      }
    ],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Talent allocation; roster strategy",
    "notes": "Independent of player trading; Jimmy Johnson-style curve adapted to league size, draft depth, talent, uncertainty and Win Now/Future.",
    "catalog": {
      "availability": "Draft enabled",
      "initial": "Inactive; default No",
      "step": "One transition/year",
      "limits": "Yes / No",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "Yes",
        "1920": "Inactive; default No",
        "1983": "Yes",
        "1966": "Yes",
        "1933": "Inactive; default No"
      }
    }
  },
  {
    "id": "MAXIMUM_PLAYER_SALARY",
    "name": "Maximum individual salary",
    "category": "Financial Rules",
    "control": "direct",
    "implementation": "Finance + workflow",
    "kind": "number",
    "unit": "x median salary",
    "min": 1,
    "max": 100,
    "step": 0.1,
    "annualLimit": 10,
    "noneLabel": "None",
    "initial": null,
    "startValues": {
      "2026": null,
      "1920": null,
      "1983": null,
      "1966": null,
      "1933": null
    },
    "defaultValue": 10,
    "requires": [
      {
        "event": "SALARY_MAX"
      }
    ],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": true,
    "effects": "Labor; payroll",
    "notes": "Grandfather existing contracts; perceived value independent of salary restrictions.",
    "catalog": {
      "availability": "Concept discovery",
      "initial": "None; default 10x",
      "step": "0.1x; max 10x/year",
      "limits": "1–100x prior-year median",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "None",
        "1920": "None",
        "1983": "None",
        "1966": "None",
        "1933": "None"
      }
    }
  },
  {
    "id": "PLAYER_PENSION_CONTRIBUTION",
    "name": "Player pension contribution",
    "category": "Financial Rules",
    "control": "direct",
    "implementation": "Finance parameter",
    "kind": "number",
    "unit": "% of payroll",
    "min": 0,
    "max": 25,
    "step": 0.1,
    "annualLimit": 2,
    "initial": 0,
    "startValues": {
      "2026": 5,
      "1920": 0,
      "1983": 3,
      "1966": 2,
      "1933": 0
    },
    "defaultValue": 1,
    "requires": [
      {
        "event": "PLAYER_PENSION_DISCOVERY"
      }
    ],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": true,
    "effects": "Labor; career attractiveness",
    "notes": "League miscellaneous operating expense; no individual accounts or compensation statistics.",
    "catalog": {
      "availability": "Concept discovery",
      "initial": "0%; default 1%",
      "step": "0.1 pp; max 2 pp/year",
      "limits": "0–25%",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "5%",
        "1920": "0%",
        "1983": "3%",
        "1966": "2%",
        "1933": "0%"
      }
    }
  },
  {
    "id": "SCHEDULE_BALANCE",
    "name": "Schedule balance",
    "category": "Schedule & Championship",
    "control": "direct",
    "implementation": "Schedule parameter",
    "kind": "options",
    "options": [
      "Regional",
      "Group Exclusive",
      "Group Focused",
      "Balanced"
    ],
    "optionRequires": {
      "Group Exclusive": [
        {
          "rule": "DIVISION_STRUCTURE",
          "not": "Single League"
        }
      ],
      "Group Focused": [
        {
          "rule": "DIVISION_STRUCTURE",
          "not": "Single League"
        }
      ]
    },
    "initial": "Regional",
    "startValues": {
      "2026": "Group Focused",
      "1920": "Regional",
      "1983": "Group Focused",
      "1966": "Group Exclusive",
      "1933": "Group Focused"
    },
    "requires": [],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Travel; rivalries; opponent variety",
    "notes": "Use conference if present, otherwise division. Exclusive restricts opponents; focused prioritizes group opponents. Rotate unavoidable unequal game counts.",
    "catalog": {
      "availability": "1890; group options require grouping",
      "initial": "Regional",
      "step": "One transition/year",
      "limits": "Four options",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "Conference or Division Focused",
        "1920": "Regional",
        "1983": "Group Focused",
        "1966": "Group Exclusive",
        "1933": "Group Focused"
      }
    }
  },
  {
    "id": "BYE_WEEKS",
    "name": "Bye weeks",
    "category": "Schedule & Championship",
    "control": "direct",
    "implementation": "Schedule parameter",
    "kind": "number",
    "unit": "byes",
    "min": 0,
    "max": 5,
    "step": 1,
    "annualLimit": 1,
    "initial": 0,
    "startValues": {
      "2026": 1,
      "1920": 0,
      "1983": 0,
      "1966": 0,
      "1933": 0
    },
    "requires": [
      {
        "event": "BYE_WEEKS"
      }
    ],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Recovery; calendar",
    "notes": "Minimum configured byes per franchise; additional scheduling byes as needed. Recovery uses elapsed days.",
    "catalog": {
      "availability": "Concept discovery",
      "initial": "0",
      "step": "1 bye; max 1/year",
      "limits": "0–5",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "1",
        "1920": "0",
        "1983": "0",
        "1966": "0",
        "1933": "0"
      }
    }
  },
  {
    "id": "COMMERCIAL_ADVERTISING",
    "name": "Commercial advertising",
    "category": "Commercial & Media",
    "control": "direct",
    "implementation": "Baseline + finance",
    "kind": "number",
    "unit": "level",
    "min": 1,
    "max": 10,
    "step": 1,
    "annualLimit": 1,
    "initial": 2,
    "startValues": {
      "2026": 5,
      "1920": 3,
      "1983": 5,
      "1966": 4,
      "1933": 3
    },
    "requires": [],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Sponsorship; naming rights; spectator enjoyment",
    "notes": "1 none; 2 limited signage; 3 traditional signage unrestricted; 4 electronic signage; 5 naming rights; 6 limited uniform sponsors; 7 multiple sponsors; 8 extensive stadium/uniform/equipment; 9 field ads; 10 virtually unrestricted. Permissions cumulative; merchandise independent.",
    "catalog": {
      "availability": "1890; technology gates actual opportunities",
      "initial": "2",
      "step": "1 level/year",
      "limits": "1–10",
      "reversibility": "Always configurable",
      "startValues": {
        "2026": "5",
        "1920": "3",
        "1983": "5",
        "1966": "4",
        "1933": "3"
      }
    }
  },
  {
    "id": "FOOTBALL_DESIGN",
    "name": "Football design",
    "category": "Player Safety & Equipment",
    "control": "composite",
    "implementation": "Baseline modifier",
    "kind": "number",
    "unit": "level",
    "min": 1,
    "max": 10,
    "step": 1,
    "annualLimit": 1,
    "initial": 1,
    "startValues": {
      "2026": 9,
      "1920": 2,
      "1983": 5,
      "1966": 5,
      "1933": 3
    },
    "requires": [],
    "reversal": {
      "kind": "window",
      "years": 5,
      "scope": "rule"
    },
    "strikeEligible": false,
    "effects": "Passing accuracy, interceptions, fumbles; kicking accuracy and range",
    "notes": "K-ball adoption/preparation tracked separately within proposal state; do not apply kicking benefits to passing. Permitted kicking tees affect applicable kick types only; exact historical permissions TBD.",
    "catalog": {
      "availability": "1890; proposal-specific technology prerequisites",
      "initial": "1",
      "step": "One proposal/year",
      "limits": "1–10",
      "reversibility": "5-year reversal window",
      "startValues": {
        "2026": "9",
        "1920": "2",
        "1983": "5",
        "1966": "5",
        "1933": "3"
      }
    }
  },
  {
    "id": "CLOCK_STOPPAGE_RULES",
    "name": "Clock stoppage rules",
    "category": "Field & Game Structure",
    "control": "direct",
    "implementation": "Engine",
    "kind": "options",
    "options": [
      "Continuous",
      "Limited Stoppages",
      "Traditional",
      "Extended Stoppages",
      "Stop After Every Play"
    ],
    "optionRequires": {},
    "initial": "Continuous",
    "startValues": {
      "2026": "Traditional",
      "1920": "Limited Stoppages",
      "1983": "Traditional",
      "1966": "Traditional",
      "1933": "Limited Stoppages"
    },
    "requires": [],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Clock consumption, play count, fatigue",
    "notes": "Continuous except major interruptions; limited selected outcomes; traditional NFL-style; extended includes first downs; last live action only",
    "catalog": {
      "availability": "1890; additional options via proposals",
      "initial": "Continuous",
      "step": "One option/year",
      "limits": "Five options",
      "reversibility": "Always",
      "startValues": {
        "2026": "Traditional",
        "1920": "Limited Stoppages",
        "1983": "Traditional",
        "1966": "Traditional",
        "1933": "Limited Stoppages"
      }
    }
  },
  {
    "id": "PLAY_CLOCK_DURATION",
    "name": "Play clock duration",
    "category": "Field & Game Structure",
    "control": "direct",
    "implementation": "Engine",
    "kind": "number",
    "unit": "seconds",
    "min": 10,
    "max": 90,
    "step": 1,
    "annualLimit": 10,
    "noneLabel": "Unrestricted",
    "initial": null,
    "startValues": {
      "2026": 40,
      "1920": 25,
      "1983": 30,
      "1966": 30,
      "1933": 30
    },
    "defaultValue": 25,
    "requires": [
      {
        "event": "PLAY_CLOCK"
      }
    ],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Tempo, fatigue, procedural infractions, coaching",
    "notes": "Abstract ready-for-play vs end-of-play distinction; shorter clock limits preparation",
    "catalog": {
      "availability": "Discovery; default 25 seconds",
      "initial": "Unrestricted",
      "step": "1 second; max 10 seconds/year",
      "limits": "10–90 seconds",
      "reversibility": "Always",
      "startValues": {
        "2026": "40 seconds",
        "1920": "25 seconds",
        "1983": "30 seconds",
        "1966": "30 seconds",
        "1933": "30 seconds"
      }
    }
  },
  {
    "id": "TEAM_TIMEOUTS",
    "name": "Team timeouts",
    "category": "Field & Game Structure",
    "control": "direct",
    "implementation": "Engine",
    "kind": "number",
    "unit": "per half",
    "min": 0,
    "max": 10,
    "step": 1,
    "annualLimit": 1,
    "initial": 0,
    "startValues": {
      "2026": 3,
      "1920": 3,
      "1983": 3,
      "1966": 3,
      "1933": 3
    },
    "defaultValue": 3,
    "requires": [
      {
        "event": "TIMEOUTS"
      }
    ],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Clock management, recovery, challenges",
    "notes": "Automatic coach use; unused expire at halftime; overtime allocation TBD",
    "catalog": {
      "availability": "Discovery; default 3",
      "initial": "0",
      "step": "1/year",
      "limits": "0–10 per half",
      "reversibility": "Always",
      "startValues": {
        "2026": "3",
        "1920": "3",
        "1983": "3",
        "1966": "3",
        "1933": "3"
      }
    }
  },
  {
    "id": "HALFTIME_DURATION",
    "name": "Halftime duration",
    "category": "Field & Game Structure",
    "control": "direct",
    "implementation": "Engine",
    "kind": "number",
    "unit": "minutes",
    "min": 0,
    "max": 30,
    "step": 1,
    "annualLimit": 5,
    "initial": 10,
    "startValues": {
      "2026": 13,
      "1920": 15,
      "1983": 15,
      "1966": 15,
      "1933": 15
    },
    "requires": [],
    "reversal": {
      "kind": "always"
    },
    "strikeEligible": false,
    "effects": "Recovery, elapsed time, enjoyment",
    "notes": "Other period breaks fixed 2 minutes; three-period primary break closest to midpoint (tie TBD)",
    "catalog": {
      "availability": "1890",
      "initial": "10",
      "step": "1 minute; max 5/year",
      "limits": "0–30 minutes",
      "reversibility": "Always",
      "startValues": {
        "2026": "13",
        "1920": "15",
        "1983": "15",
        "1966": "15",
        "1933": "15"
      }
    }
  }
]
