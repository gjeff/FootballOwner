import type { HelpTopic } from './types'

// Ids: 'welcome', 'phase:<Phase>', 'screen:<screenId>'. Phase and screen topics come back as
// the new screens are built.
export const HELP_TOPICS: Record<string, HelpTopic> = {
  welcome: {
    title: 'Welcome, Owner',
    pages: [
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
    ],
  },
}

export const getHelpTopic = (id: string): HelpTopic | null => HELP_TOPICS[id] ?? null
