// Real game-show sound effects from Mixkit (free under the Mixkit License).
// They're played straight from Mixkit's site (not copied into the repo, since
// the license doesn't allow sharing the raw files). If one fails to load, the
// built-in sound plays instead.

const mixkit = (id) => `https://assets.mixkit.co/active_storage/sfx/${id}/${id}-preview.mp3`

export const LIBRARY = {
  // Buzz-in / time's up
  buzzin: { name: 'Game show buzz in', url: mixkit(3090) },
  basketball: { name: 'Basketball buzzer', url: mixkit(1647) },
  hockey: { name: 'Hockey horn buzzer', url: mixkit(941) },
  alarm: { name: 'Digital alarm', url: mixkit(992) },
  longbuzz: { name: 'Long wrong buzzer', url: mixkit(954) },
  // Correct
  reward: { name: 'Correct answer reward', url: mixkit(952) },
  correcttone: { name: 'Correct answer tone', url: mixkit(2870) },
  correctpositive: { name: 'Correct positive answer', url: mixkit(949) },
  // Wrong
  wrongbuzz: { name: 'Game show wrong buzz', url: mixkit(950) },
  bassbuzz: { name: 'Wrong answer bass buzzer', url: mixkit(948) },
  wronggameshow: { name: 'Wrong answer game show', url: mixkit(3219) },
  failtone: { name: 'Funny fail low tone', url: mixkit(2876) },
  // Reveals / bonuses
  bonusreveal: { name: 'Revealing bonus', url: mixkit(958) },
  arcadebonus: { name: 'Arcade bonus alert', url: mixkit(767) },
  tilereveal: { name: 'Tile game reveal', url: mixkit(960) },
  musicalreveal: { name: 'Musical reveal', url: mixkit(961) },
  chimes: { name: 'Winning chimes', url: mixkit(2015) },
  bonuscollect: { name: 'Melodic bonus collect', url: mixkit(1938) },
  casino: { name: 'Retro casino notification', url: mixkit(211) },
  magichint: { name: 'Game magic hint', url: mixkit(962) },
  // Big wins
  slotwin: { name: 'Slot machine win alarm', url: mixkit(1995) },
  slotpayout: { name: 'Slot machine payout', url: mixkit(1996) },
  payout: { name: 'Payout award', url: mixkit(1934) },
  slotsmall: { name: 'Slot machine win', url: mixkit(1928) },
  crowdcheer: { name: 'Huge crowd cheering', url: mixkit(462) },
  clapping: { name: 'End of show clapping', url: mixkit(477) },
  whistlecheer: { name: 'Cheering crowd + whistle', url: mixkit(610) },
  applause: { name: 'Small group applause', url: mixkit(523) },
  fanfare: { name: 'Fanfare announcement', url: mixkit(226) },
  // Drama
  drums: { name: 'Ominous drums', url: mixkit(227) },
  drumsappear: { name: 'Ominous drums appear', url: mixkit(228) },
  // Soundboard extras
  sadtrombone: { name: 'Sad trombone', url: mixkit(472) },
  cartoonfail: { name: 'Cartoon failure piano', url: mixkit(473) },
  fart: { name: 'Cartoon fail (fart)', url: mixkit(3053) },
  gameover: { name: 'Musical game over', url: mixkit(959) },
  malecheer: { name: 'Male "yes!" cheer', url: mixkit(2012) },
  dingdong: { name: 'Ding dong', url: mixkit(109) },
  countdown: { name: 'Simple countdown', url: mixkit(921) },
  suspensetimer: { name: 'Game show suspense timer (54s)', url: mixkit(665) },
  suspensewait: { name: 'Game show suspense waiting (41s)', url: mixkit(667) },
  funsuspense: { name: 'Game show fun suspense (44s)', url: mixkit(942) },
}

// Options offered for each moment (first = the default).
// 'builtin' keeps the game's own generated sound.
export const MOMENT_OPTIONS = {
  buzz: ['buzzin', 'basketball', 'hockey', 'builtin'],
  correct: ['reward', 'correcttone', 'correctpositive', 'builtin'],
  wrong: ['wrongbuzz', 'bassbuzz', 'wronggameshow', 'failtone', 'builtin'],
  timesup: ['basketball', 'longbuzz', 'alarm', 'builtin'],
  wheel: ['bonusreveal', 'fanfare', 'drumsappear', 'builtin'],
  wheel_land: ['tilereveal', 'musicalreveal', 'chimes', 'builtin'],
  bonus: ['arcadebonus', 'bonuscollect', 'bonusreveal', 'builtin'],
  bonus_accept: ['fanfare', 'crowdcheer', 'applause', 'builtin'],
  break_even: ['slotwin', 'payout', 'crowdcheer', 'builtin'],
  bonus_room: ['casino', 'magichint', 'bonusreveal', 'builtin'],
  bonus_room_win: ['slotsmall', 'slotpayout', 'crowdcheer', 'builtin'],
  winner: ['crowdcheer', 'whistlecheer', 'clapping', 'builtin'],
  phone_friend: ['builtin'],
  hotseat: ['drumsappear', 'drums', 'fanfare', 'builtin'],
  santa: ['builtin', 'chimes', 'fanfare'],
  final: ['drumsappear', 'fanfare', 'drums', 'builtin'],
  final_think: ['suspensetimer', 'suspensewait', 'funsuspense', 'builtin'],
  board_music: ['none'],
}

// Library sounds that make good soundboard buttons.
export const SOUNDBOARD_PICKS = [
  'sadtrombone', 'crowdcheer', 'applause', 'drums', 'fart', 'cartoonfail', 'gameover',
  'malecheer', 'fanfare', 'wrongbuzz', 'reward', 'basketball', 'dingdong', 'countdown',
]
