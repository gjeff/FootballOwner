import type { HelpPage, HelpTopic } from './types'

// Ids: 'welcome', 'help' (the Overview's menu), 'screen:<ScreenId>' and 'hiring' / 'personnel'
// (the choice popups). Each opens by itself the first time its screen or popup does, once per
// device; a screen's menu opens it again. Screens without a topic show 'help'.

const WELCOME: HelpPage[] = [
  {
    title: 'Two jobs',
    body: [
      'You own a football franchise, and you also run the league: its rules, its money, its future.',
      'What helps your team does not always help the league. Balancing the two is the game.',
    ],
  },
  {
    title: 'Delegate',
    body: 'You set direction and priorities. Your GM, coaches and scouts do the day-to-day work.',
  },
  {
    title: 'Money matters',
    body: 'You can win championships and still go broke. Spend aggressively if you like, but watch your cash.',
  },
]

const OVERVIEW: HelpPage[] = [
  {
    title: 'Your home base',
    body: [
      'When something is waiting for you, it shows at the top under Needs Your Attention. Anything marked Required has to be settled before the year can go on.',
      'The buttons at the bottom move time forward, to the next phase or the next game.',
    ],
  },
  {
    title: 'Getting around',
    body: [
      'Tap the arrows at the top, or swipe left and right, to go through your screens.',
      'The ⋮ menu has Help for the screen you are on. Your game saves itself as you play.',
    ],
  },
  {
    title: 'Before you move on',
    body: 'Ticket prices, marketing and stadium spending can only be set at the Start of the League Year. Find them under Franchise Finances.',
  },
]

export const HELP_TOPICS: Record<string, HelpTopic> = {
  welcome: {
    title: 'Welcome, Owner',
    pages: [
      ...WELCOME,
      {
        title: 'First things first',
        body: 'Before you hire anyone, decide what kind of team you want. We will go through your Team Settings one section at a time. You can change them later, so there are no wrong answers.',
      },
    ],
  },
  help: { title: 'Help', pages: [...OVERVIEW, ...WELCOME] },

  'screen:game': { title: 'The Overview', pages: OVERVIEW },
  'screen:team-settings': {
    title: 'Team Settings',
    pages: [
      {
        body: [
          'This is the direction you give your GM, scouts and coaches. They follow it whenever they act, and you can change it at any time.',
          'The dotted line on each slider is the league average. Player Compensation can only be set at the Start of the League Year.',
        ],
      },
    ],
  },
  'screen:staff': {
    title: 'Staff',
    pages: [
      {
        body: [
          'Your GM and coaches. Tap a name to see how the industry rates him.',
          'You can dismiss anyone, but you pay him severance, and a replacement may have to wait until the next Start of League Year.',
        ],
      },
    ],
  },
  'screen:roster': {
    title: 'Roster',
    pages: [
      {
        body: [
          'Nobody knows exactly how good a player is. Your scouts, GM and coach each have their own opinion: switch between them with View.',
          'Tap a player to open his card.',
        ],
      },
    ],
  },
  'screen:franchise-finances': {
    title: 'Franchise Finances',
    pages: [
      {
        body: [
          'Where your money comes from and where it goes. Tap a section to open it.',
          'At the Start of the League Year you can set ticket prices, stadium spending and marketing here, and answer media offers.',
          'If cash runs out you borrow automatically. Finish a year with a D credit rating and debt still owed, and you lose the team.',
        ],
      },
    ],
  },
  'screen:stadium': {
    title: 'Stadium & Facilities',
    pages: [
      {
        body: [
          'Under Crowds you can see how full your stadium is and how many would come if there were room.',
          'Renovating, expanding or moving is paid in full right away, so check your cash first.',
        ],
      },
    ],
  },
  'screen:league-finances': {
    title: 'League Finances',
    pages: [
      {
        body: [
          'This is your other job. Here you see how the whole league is doing: its popularity, its money, and the health of every team.',
          'A more popular league means more fans for everyone, including you.',
        ],
      },
    ],
  },
  'screen:league-rules': {
    title: 'League Rules',
    pages: [
      {
        body: [
          'You decide the rules of the game. People will bring you proposals: accept them, reject them, or leave them open.',
          'Accepted changes take effect on March 1, when the next League Year starts. You never have to accept one.',
        ],
      },
    ],
  },

  hiring: {
    title: 'Hiring your staff',
    pages: [
      {
        body: [
          'You hire your GM first, then your head coach, then any coordinators. Each one gives you his opinion on the next hire.',
          'The bands show what the industry thinks of a candidate. A wide band means less is known about him. The salary he asks is firm.',
        ],
      },
    ],
  },
  personnel: {
    title: 'Choosing players',
    pages: [
      {
        body: [
          'Your GM handles the routine moves and brings the big decisions to you. The terms shown are final, and his favorite is marked.',
          'The numbered dot is your GM\'s rating, the colored marks are what others on your staff think, and the wide bar shows how unsure he is. Tap a name to see the player\'s card.',
        ],
      },
    ],
  },
}

export const getHelpTopic = (id: string): HelpTopic | null => HELP_TOPICS[id] ?? null
