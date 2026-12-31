import type { Position } from '@/types/people'

// What was actually wrong with him (Jeff, Dec 30). Words only: how long he is out is decided by
// the game, and one of these that fits is picked for it. Each finishes "Jim Smith ...". `from` is
// the first year anyone would have put it that way; `at` limits it to positions it suits.

export interface InjuryPhrase {
  text: string
  from?: number
  until?: number
  at?: Position[]
}
type Entry = string | InjuryPhrase

const CARRIERS: Position[] = ['QB', 'RB', 'WR', 'TE']
const BIG: Position[] = ['OL', 'DL', 'EDGE']

export const INJURIES: { days: number; what: Entry[] }[] = [
  {
    // Nothing he won't be over by next week.
    days: 6,
    what: [
      'broke a nail', 'skinned his knee', 'skinned both elbows', 'sprained an ankle', 'jammed a finger', 'bit his tongue', 'got a bloody nose', 'got the wind knocked out of him',
      'lost a tooth', 'stubbed his toe', 'got a charley horse', 'pulled something he would rather not discuss', 'got a mouthful of mud', 'got dirt in his eye', 'got a splinter from the bench',
      'got a black eye', 'got a fat lip', 'cramped up', 'cramped up while celebrating', 'bruised his ego', 'bruised his tailbone', 'got a nasty blister', 'got stepped on by his own teammate',
      'got the hiccups and couldn\'t shake them', 'banged his funny bone', 'tweaked his back tying his shoes', 'ran into the goalpost', 'tripped over a sideline bucket', 'got hit where nobody wants to get hit',
      'was stung by a bee', 'lost a fight with a water cooler', 'pulled a muscle yawning', 'twisted a knee', 'bruised a rib', 'rolled his ankle', 'got a stiff neck', 'scraped up his chin', 'got a goose egg on his forehead',
      'sat on a cleat', 'swallowed a bug', 'had an upset stomach from the pregame meal', 'got a bruise shaped like Ohio',
      { text: 'lost a shoe and most of a toenail' }, { text: 'got tangled up in his own suspenders', until: 1915 }, { text: 'was light-headed after the halftime cigar', until: 1940 },
      { text: 'got a scolding, and a mustard plaster, from the team doctor', until: 1930 }, { text: 'lost a contact lens and couldn\'t see a thing', from: 1965 }, { text: 'got turf burn on both arms', from: 1968 },
      { text: 'got a wedgie that needed medical attention', from: 1975 }, { text: 'pulled a hamstring doing his touchdown dance', from: 1970, at: CARRIERS }, { text: 'sprained his thumb playing video games', from: 1985 },
      { text: 'dropped his phone on his face', from: 2010 }, { text: 'got mascot fur in his eye', from: 1975 }, { text: 'was run over by the mascot', from: 1975 }, { text: 'split his pants and his dignity', at: BIG },
    ],
  },
  {
    // A week to three.
    days: 21,
    what: [
      'pulled a hamstring', 'sprained an ankle badly', 'strained his groin', 'cracked a rib', 'broke his nose', 'broke a finger', 'dislocated a finger', 'sprained his knee', 'bruised his ribs badly', 'strained his calf',
      'pulled a muscle in his back', 'separated his shoulder slightly', 'came away with a deep thigh bruise', 'strained his neck', 'hyperextended his elbow', 'sprained his wrist', 'needed stitches from a cleat to the shin', 'chipped a bone in his hand',
      { text: 'got his bell rung and was seeing double', until: 1980 }, { text: 'suffered a concussion', from: 1945 }, { text: 'came away with a hip pointer', from: 1930 }, { text: 'came down with turf toe', from: 1976 }, { text: 'came away with a stinger', from: 1960 },
      { text: 'strained his oblique', from: 1985 }, { text: 'came away with a high ankle sprain', from: 1990 }, { text: 'jammed his throwing thumb on a helmet', from: 1940, at: ['QB'] }, { text: 'was put to bed with water on the knee', until: 1950 },
    ],
  },
  {
    // Up to three months.
    days: 90,
    what: [
      'broke his collarbone', 'broke his hand', 'broke his wrist', 'broke two ribs', 'broke his jaw', 'dislocated his shoulder', 'dislocated his elbow', 'broke a bone in his foot', 'broke his forearm', 'tore a hamstring', 'tore a calf muscle',
      'separated his shoulder', 'tore a muscle in his groin', 'cracked his kneecap', 'broke his ankle', 'tore ligaments in his ankle', 'tore ligaments in his thumb', 'chipped a bone in his elbow',
      { text: 'wrenched his knee so badly he couldn\'t bend it', until: 1960 }, { text: 'tore cartilage in his knee', from: 1930 }, { text: 'sprained the MCL in his knee', from: 1975 }, { text: 'tore his meniscus', from: 1980 },
      { text: 'came away with a Lisfranc sprain in his foot', from: 1990 }, { text: 'came away with a stress fracture in his foot', from: 1960 }, { text: 'broke a finger on his throwing hand', from: 1933, at: ['QB'] }, { text: 'came away with a sports hernia', from: 1995 }, { text: 'came away with a herniated disc', from: 1945 },
    ],
  },
  {
    // The rest of the year, or longer.
    days: Infinity,
    what: [
      'broke his leg', 'broke his leg in two places', 'broke his thigh bone', 'shattered his ankle', 'dislocated his hip', 'tore up his shoulder', 'broke his upper arm', 'ruptured his Achilles tendon', 'tore the tendon in his kneecap', 'broke his shoulder blade',
      { text: 'wrecked his knee', until: 1975 }, { text: 'tore every ligament in his knee', from: 1950 }, { text: 'tore his ACL', from: 1975 }, { text: 'tore the ACL and MCL in his knee', from: 1980 }, { text: 'tore his pectoral muscle', from: 1960 },
      { text: 'tore his biceps', from: 1960 }, { text: 'tore his triceps', from: 1970 }, { text: 'tore his rotator cuff', from: 1970 }, { text: 'came away with a Lisfranc fracture in his foot', from: 1990 }, { text: 'tore the labrum in his shoulder', from: 1988 },
      { text: 'fractured a vertebra in his back', from: 1920 }, { text: 'tore a ligament in his throwing elbow', from: 1975, at: ['QB'] },
    ],
  },
]
