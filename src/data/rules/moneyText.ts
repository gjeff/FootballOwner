// What the Financial Rules mean, in plain words, for League Rules' "How it works" (Jeff, Dec 29: he
// couldn't tell how revenue sharing worked or what the options were). Describes what the game
// really does. The other rules are in ruleText.ts.

export interface MoneyText {
  about: string[]
  /** Each choice, for a rule with options. */
  options?: Record<string, string>
}

export const MONEY_TEXT: Record<string, MoneyText> = {
  REVENUE_SHARING: {
    about: [
      'Every team pays this percentage of what it earns itself (tickets, local media, concessions and other sales) into one pot at the league.',
      'The league adds its own income, such as national media deals, pays its bills, and splits what is left among the teams at year end. The League distribution method decides how it is split.',
      'Split equally, sharing moves money from the teams that earn the most to the teams that earn the least. At 0%, each team keeps everything it earns.',
    ],
  },
  DISTRIBUTION_METHOD: {
    about: [
      'The league keeps nothing. At year end, everything it has left is split among the teams, and this decides how. It covers national media money as well as revenue sharing.',
      'The split goes by last year\'s results and is set for the year when the New Year phase ends. If the league loses money, the loss is split the same way, except under Value and Financial Assistance, where it turns around.',
    ],
    options: {
      Equal: 'Every team gets the same amount.',
      Revenue: 'The more a team earned last year, the more it gets. This undoes most of what revenue sharing does.',
      Wins: 'The more games a team won last year, the more it gets.',
      Value: 'The less a franchise is worth, the more it gets. If the league loses money, the most valuable franchises pay the most. Helps the clubs with the least behind them, even after one good year.',
      'Financial Assistance': 'The less a team earned last year, the more it gets. If the league loses money, the teams that earned the most pay the most. Helps small markets the most.',
    },
  },
  SALARY_CAP: {
    about: [
      'The most any team can spend on players in a year, as a percentage of the average team\'s share of all football revenue. It grows when the league earns more.',
      'A team at the cap can\'t sign anyone until it frees up room. It keeps rich teams from buying every star, but players don\'t like it.',
    ],
  },
  SALARY_FLOOR: {
    about: [
      'The least any team must spend on players in a year, measured the same way as the salary cap. A team that spends less pays its players the difference at year end.',
      'It can\'t be higher than the cap.',
    ],
  },
  MINIMUM_SALARY: { about: ['The least a player can be paid for a season, as a multiple of what an ordinary worker earns in a year.', 'It mostly raises the pay of backups. Players like a higher minimum.'] },
  MAXIMUM_PLAYER_SALARY: { about: ['The most one player can be paid for a season, as a multiple of the middle player salary.', 'It mostly holds down the pay of stars. Contracts already signed aren\'t changed.'] },
  PLAYER_PENSION_CONTRIBUTION: { about: [
    'Money the league sets aside for players after football, as a percentage of what all players were paid last year. It isn\'t part of anyone\'s salary.',
    'The league pays it, so there is less to split among the teams at year end. A higher pension makes players happier with the league.',
  ] },
}
