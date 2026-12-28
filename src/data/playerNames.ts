// Edit Player (Jeff, Dec 28): how long a name can be and still fit the screens (the longest
// generated surname is 13 letters), and the story behind a new one.

export const NAME_LENGTH = { first: 12, last: 15 } as const

/** {old} and {new} are full names, {oldLast} and {newLast} surnames, {team} his club, {pos} his position. */
export const NAME_CHANGE_STORIES: readonly { headline: string; body: string }[] = [
  { headline: '{old} is now {new}. Nobody will say why', body: 'The {pos} arrived at practice wearing sunglasses and a fake mustache. Asked about the witness protection program, {newLast} said there was no such program and he had never heard of {oldLast}.' },
  { headline: '{old} loses bet, becomes {new}', body: '"A deal is a deal," the {pos} told reporters. He would not say what the bet was, only that he will never again doubt how many hot dogs a lineman can eat.' },
  { headline: 'Fortune teller sees bright future for {new}', body: 'The {pos} once known as {old} says a fortune teller promised him greatness under another name. She also told him to avoid tall men in helmets, which may prove difficult.' },
  { headline: "Clerk's typing error turns {old} into {new}", body: 'He only went in to renew his fishing license. After four hours in line to have it corrected, the {pos} decided he liked {newLast} better anyway.' },
  { headline: '{old} changes name to {new} to dodge autograph seekers', body: 'The plan lasted eleven minutes. "Hey, it\'s {newLast}!" shouted a boy outside the stadium.' },
  { headline: '{new} insists he has never met {old}', body: 'Teammates say the {pos} looks the same, runs the same and still owes the equipment man five dollars. {newLast} says they must be thinking of someone else.' },
  { headline: 'Mother of {new} finally gets her way', body: '"I wanted {newLast} from the beginning," she said. "His father filled out the form." The {pos} formerly known as {old} says it was easier than arguing.' },
  { headline: '{old} is {new} after reading own name in a dull book', body: 'The {pos} found a character called {oldLast} who gets lost at sea in the first chapter. He was at the courthouse by noon.' },
]
