#!/usr/bin/env ts-node
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { MAX_WORD_LETTERS, MIN_WORD_LETTERS } from '../src/generators/phrazle/difficulty'
import { chargedTerms } from '../src/utils/charged-terms'
import { Entry, parseEntries, readDataset } from './build-word-lists'
import { contractions } from './contractions'
import { excludedSeeds } from './excluded-seeds'
import { unsuggestedWords } from './unsuggested-words'

// Derives layers/dictionary/dictionary/v3.txt -- Phrazle's guess dictionary -- from scripts/data/enable.txt,
// pinned by the committed scripts/data/enable.sha256, adds the words in contractions.ts, and marks its familiar words from the Brysbaert
// dataset. Run by hand; `--check` re-derives in memory and exits non-zero when the committed file differs.
//
// Devices cache a served version for a year under its name, so a served version's bytes never change. Once
// v3 is deployed, a blocklist, contraction, familiarity or length change needs a new version, not a regenerated v3.
// v2.txt is served from its committed bytes and nothing derives it; dictionary-asset.test.ts pins its digest.
//
// The length filter is lossless: a guess word must match one of the answer's per-word lengths, and the
// structural floor caps an answer word at MIN_WORD_LETTERS..MAX_WORD_LETTERS.

const DATA_DIRECTORY = join(__dirname, 'data')

export const SOURCE_PATH = join(DATA_DIRECTORY, 'enable.txt')
export const DIGEST_PATH = join(DATA_DIRECTORY, 'enable.sha256')
export const OUTPUT_PATH = join(__dirname, '..', 'layers', 'dictionary', 'dictionary', 'v3.txt')

// A floor on committed slice size per band; an empty band is a board that refuses every guess of that
// word length. 90 rather than a rounder number because ENABLE holds only 96 two-letter words in total.
export const MIN_WORDS_PER_BAND = 90

// The committed slice's own length bounds. These must CONTAIN the structural floor's, and may be wider.
export const DICTIONARY_MIN_WORD_LETTERS = 2
export const DICTIONARY_MAX_WORD_LETTERS = 11

// The words "Give me a word" may suggest: only slots this long offer it.
export const FAMILIAR_MIN_LETTERS = 7
export const FAMILIAR_MAX_LETTERS = 9

// SUBTLEX-US occurrences, out of 51 million words of subtitles. At 50 about 4,500 words qualify.
export const FAMILIAR_MIN_SUBTLEX = 50

// Follows each familiar word in the file. Outside A-Z, so it cannot be read as part of a word.
export const FAMILIAR_MARK = '*'

const ENTRY_PATTERN = /^[a-z]+$/

/** Throws when the floor has outgrown the committed slice: a board that rejects the player's own answer. */
export const assertContainsFloor = (): void => {
  if (MIN_WORD_LETTERS < DICTIONARY_MIN_WORD_LETTERS || MAX_WORD_LETTERS > DICTIONARY_MAX_WORD_LETTERS) {
    throw new Error(
      `The structural floor (${MIN_WORD_LETTERS}-${MAX_WORD_LETTERS}) is not contained by the committed dictionary ` +
        `(${DICTIONARY_MIN_WORD_LETTERS}-${DICTIONARY_MAX_WORD_LETTERS}). Widen the dictionary bounds and rebuild.`,
    )
  }
}

/** The committed digest. The file's format is `shasum -a 256` output: digest, whitespace, filename. */
export const readPinnedDigest = (digestPath: string = DIGEST_PATH): string => {
  const [digest] = readFileSync(digestPath, 'utf8').trim().split(/\s+/)
  return digest
}

/** The source corpus, one entry per line. Throws -- never warns -- when the digest does not match its pin. */
export const readSource = (sourcePath: string = SOURCE_PATH, digestPath: string = DIGEST_PATH): string[] => {
  const contents = readFileSync(sourcePath)
  const digest = createHash('sha256').update(contents).digest('hex')
  const pinned = readPinnedDigest(digestPath)
  if (digest !== pinned) {
    throw new Error(`${sourcePath} does not match its pin: expected ${pinned}, read ${digest}`)
  }
  return contents.toString('utf8').split('\n').filter(Boolean)
}

/**
 * ENABLE's entries, plus each contraction as the letters a player types for it: DON'T is DONT.
 *
 * Uppercased because everyWordInDictionary is case-sensitive and matches splitPhrase's output; sorted after
 * uppercasing, so the committed order is the order stored. Charged terms are dropped because the board lists
 * these words to the player; matching is whole-word, so COCKTAIL survives.
 */
export const deriveWords = (entries: string[], withApostrophes: readonly string[] = []): string[] =>
  [
    ...new Set(
      [...entries, ...withApostrophes.map((word) => word.replace(/'/g, ''))]
        .filter(
          (entry) =>
            entry.length >= DICTIONARY_MIN_WORD_LETTERS &&
            entry.length <= DICTIONARY_MAX_WORD_LETTERS &&
            ENTRY_PATTERN.test(entry),
        )
        .map((entry) => entry.toUpperCase())
        .filter((word) => !chargedTerms.has(word)),
    ),
  ].sort()

/** The members of `words` common enough to suggest to a player, minus those unfit to suggest. */
export const deriveFamiliarWords = (words: string[], entries: Entry[]): Set<string> => {
  const common = new Set(
    entries
      .filter((entry) => entry.subtlex >= FAMILIAR_MIN_SUBTLEX && !excludedSeeds.has(entry.word.toLowerCase()))
      .map((entry) => entry.word.toUpperCase()),
  )
  return new Set(
    words.filter(
      (word) =>
        word.length >= FAMILIAR_MIN_LETTERS &&
        word.length <= FAMILIAR_MAX_LETTERS &&
        common.has(word) &&
        !unsuggestedWords.has(word),
    ),
  )
}

export const countByBand = (words: string[]): Record<number, number> => {
  const counts: Record<number, number> = {}
  for (let length = DICTIONARY_MIN_WORD_LETTERS; length <= DICTIONARY_MAX_WORD_LETTERS; length += 1) {
    counts[length] = 0
  }
  for (const word of words) {
    counts[word.length] += 1
  }
  return counts
}

export const assertBandFloor = (counts: Record<number, number>): void => {
  const thin = Object.entries(counts).filter(([, count]) => count < MIN_WORDS_PER_BAND)
  if (thin.length > 0) {
    throw new Error(`Band supply below ${MIN_WORDS_PER_BAND}: ${JSON.stringify(Object.fromEntries(thin))}`)
  }
}

/**
 * One word per line in the order given, with the mark added last so it never affects the sort.
 *
 * Plain text rather than gzip keeps the asset diffable and hashable; the route gzips at first use.
 * `.prettierignore` carries `layers/`, so `npm run lint` cannot reformat what `--check` compares against.
 */
export const renderList = (words: string[], familiar: ReadonlySet<string>): string =>
  words.map((word) => `${word}${familiar.has(word) ? FAMILIAR_MARK : ''}\n`).join('')

export interface DictionarySummary {
  counts: Record<number, number>
  familiar: number
}

export const buildDictionary = (check: boolean): DictionarySummary => {
  assertContainsFloor()
  const words = deriveWords(readSource(), contractions)
  const counts = countByBand(words)
  assertBandFloor(counts)

  const familiar = deriveFamiliarWords(words, parseEntries(readDataset()))
  const summary = { counts, familiar: familiar.size }
  const rendered = renderList(words, familiar)
  if (check) {
    const committed = readFileSync(OUTPUT_PATH, 'utf8')
    if (committed !== rendered) {
      throw new Error(
        `${OUTPUT_PATH} is not what scripts/build-dictionary.ts derives from scripts/data. If this version has never been deployed, run \`npm run build-dictionary\` and commit the result. If it has, devices hold it for a year: publish a new version instead.`,
      )
    }
    return summary
  }

  writeFileSync(OUTPUT_PATH, rendered, 'utf8')
  return summary
}

if (require.main === module) {
  // Exit non-zero here rather than inside the body, so every exported function above propagates instead.
  try {
    const check = process.argv.includes('--check')
    const { counts, familiar } = buildDictionary(check)
    const total = Object.values(counts).reduce((sum, count) => sum + count, 0)
    console.log(check ? 'dictionary matches the committed file' : `wrote ${OUTPUT_PATH}`)
    console.log(`${total} words, ${familiar} familiar; per band ${JSON.stringify(counts)}`)
  } catch (error: unknown) {
    console.error('Could not build the dictionary', error)
    process.exit(1)
  }
}
