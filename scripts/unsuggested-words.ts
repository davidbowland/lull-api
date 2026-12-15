// Words build-dictionary.ts never marks familiar, so the board never suggests one through "Give me a
// word". They stay in the dictionary: a player may still type them. Build-time only.
//
// A word that should be refused outright belongs in src/utils/charged-terms.ts instead, and
// excluded-seeds.ts already applies here. Uppercase, matching the dictionary.
export const unsuggestedWords: ReadonlySet<string> = new Set([
  'BROTHEL',
  'BROTHELS',
  'COCAINE',
  'GENOCIDE',
  'HOOKER',
  'HOOKERS',
  'PERVERT',
  'PERVERTED',
  'PERVERTS',
  'SUICIDAL',
  'SUICIDE',
  'SUICIDES',
])
