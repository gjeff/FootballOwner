// The first-time walk through Team Settings (Jeff, Dec 15): one step per section, in screen
// order. The note shows at the top of its section while a new game's setup is open.

export interface SetupStep {
  /** The CollapsibleSection it points to. */
  section: string
  title: string
  note: string
}

/** `philosophyLocked`: no forward pass yet, so the run-or-pass sliders can't be moved. */
export const teamSetupSteps = (philosophyLocked: boolean): SetupStep[] => [
  {
    section: 'allocation',
    title: 'Team Philosophy',
    note: 'Start here: which side of the ball matters most to you? Your GM follows this when he spends on salaries, trades and scouting. Raise one and the others come down to make room.',
  },
  {
    section: 'philosophy',
    title: 'Roster Construction',
    note: philosophyLocked
      ? 'What kind of players should your GM look for? The forward pass is not legal yet, so the first two sliders are locked. Set the last two: win now or build for later, and a deep roster or a few stars.'
      : 'What kind of players should your GM look for? Running or passing, win now or build for later, a deep roster or a few stars. When you hire coaches, look for ones who fit.',
  },
  {
    section: 'budgets',
    title: 'Budgets',
    note: 'What you spend on support staff, scouts and players. Watch the projected profit as you move a slider. The dotted line on each slider is the league average.',
  },
  {
    section: 'fans',
    title: 'Fan Base',
    note: 'Nothing to set here. These are the people who follow your team today; a brand-new team starts with very few. Winning, marketing and a good stadium bring in more.',
  },
  {
    section: 'identity',
    title: 'Team Identity',
    note: 'Your mascot, abbreviation and colors, if you want to change anything. When you are happy with your team, tap Hire Staff below.',
  },
]
