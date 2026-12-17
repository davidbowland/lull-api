import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { DICTIONARY_MAX_WORD_LETTERS, DICTIONARY_MIN_WORD_LETTERS } from '../../../scripts/build-dictionary'
import { contractions } from '../../../scripts/contractions'
import { MAX_WORD_LETTERS, MIN_WORD_LETTERS } from '@generators/phrazle/difficulty'
import { chargedTerms } from '@utils/charged-terms'

// The committed assets, proved by their CONTENTS. CI's `npm run build-dictionary -- --check` proves
// v3's RECALL, which no intra-list assertion can. Nothing derives v2, so its digest is its only guard.
const ASSET_DIRECTORY = join(__dirname, '..', '..', '..', 'layers', 'dictionary', 'dictionary')

// Served and cached on devices under the name v2, so these bytes never change.
const V2_DIGEST = '35d339588ec3be8dac6631baa6fa0f15baea5ab29fc882738d4f3689ba72f5ff'

const V3_WORDS = 140_901
const V3_FAMILIAR_WORDS = 4_440
const V3_DIGEST = '1a013dbee774204927937745b8b7b2d0cd8e2afaf1f1c5d1bee88a9e590e614f'

const bareWords = (contents: string): string[] =>
  contents
    .split('\n')
    .filter(Boolean)
    .map((line) => line.replace(/\*$/, ''))

const v2Contents = readFileSync(join(ASSET_DIRECTORY, 'v2.txt'), 'utf8')
const v2Words = bareWords(v2Contents)

const v3Contents = readFileSync(join(ASSET_DIRECTORY, 'v3.txt'), 'utf8')
const v3Lines = v3Contents.split('\n').filter(Boolean)
const v3Words = bareWords(v3Contents)

describe('the committed v2 guess dictionary', () => {
  it('matches its pinned digest', () => {
    expect(createHash('sha256').update(v2Contents).digest('hex')).toEqual(V2_DIGEST)
  })
})

describe('the committed v3 guess dictionary', () => {
  // First, deliberately: a hand-edited line fails here before any content assertion runs.
  it('matches its pinned digest', () => {
    expect(createHash('sha256').update(v3Contents).digest('hex')).toEqual(V3_DIGEST)
  })

  it('holds the measured number of words and familiar words', () => {
    expect(v3Lines).toHaveLength(V3_WORDS)
    expect(v3Lines.filter((line) => line.endsWith('*'))).toHaveLength(V3_FAMILIAR_WORDS)
  })

  // everyWordInDictionary is case-sensitive, so a lowercase entry is a word the board rejects.
  it('holds nothing but uppercase words, marked only at 7 to 9 letters', () => {
    expect(v3Lines.filter((line) => !/^([A-Z]+|[A-Z]{7,9}\*)$/.test(line))).toStrictEqual([])
  })

  // The slice's own bounds, which is what the committed file is derived from.
  it('holds nothing outside the bounds it is derived from', () => {
    expect(
      v3Words.filter((word) => word.length < DICTIONARY_MIN_WORD_LETTERS || word.length > DICTIONARY_MAX_WORD_LETTERS),
    ).toStrictEqual([])
  })

  // A containment, not an equality: a slice wider than the floor rejects nothing a player can
  // type, so equality would mean rewriting a cache-warm asset whenever the floor narrows. The
  // direction that IS a defect is a floor outside the list, which puts a word on the board the
  // device's dictionary refuses -- unrecoverable, since there is no server to patch it from.
  it('contains every word length the floor can produce', () => {
    expect(MIN_WORD_LETTERS).toBeGreaterThanOrEqual(DICTIONARY_MIN_WORD_LETTERS)
    expect(MAX_WORD_LETTERS).toBeLessThanOrEqual(DICTIONARY_MAX_WORD_LETTERS)
  })

  // Answers are checked against v2, so a v2 word v3 lacks is an answer a v3 device refuses.
  it('holds every v2 word', () => {
    const present = new Set(v3Words)

    expect(v2Words.filter((word) => !present.has(word))).toStrictEqual([])
  })

  it('adds contractions to v2 and nothing else', () => {
    const v2 = new Set(v2Words)
    const spelled = new Set(contractions.map((word) => word.replace(/'/g, '').toUpperCase()))

    expect(v3Words.filter((word) => !v2.has(word) && !spelled.has(word))).toStrictEqual([])
  })

  it('holds no charged term', () => {
    expect(v3Words.filter((word) => chargedTerms.has(word))).toStrictEqual([])
  })

  it.each(['DONT', 'CANT', 'WONT', 'DIDNT', 'ISNT', 'IM', 'YOURE', 'THATS', 'WERE', 'OCLOCK', 'WOMENS'])(
    'holds %s, typed for a word with an apostrophe',
    (word) => {
      expect(v3Words).toContain(word)
    },
  )

  it('is sorted and unique by the bare word', () => {
    expect(v3Words).toStrictEqual([...new Set(v3Words)].sort())
  })

  // ENABLE holds no proper nouns, which narrows what "compact supply" means: any phrase carrying
  // a name, a place or a brand is invisible to Phrazle, and titles most often do.
  it('holds no proper noun, so a title carrying one is invisible to this type', () => {
    expect(v3Words).not.toContain('GATSBY')
  })

  // The words every Phrazle fixture in this repo depends on, named here rather than discovered
  // by a message-less failure elsewhere: the generator's own self-check throws on a missing word.
  it.each([
    'TOE',
    'HOLD',
    'SPLIT',
    'SECOND',
    'BRAVE',
    'NEW',
    'WORLD',
    'UNDER',
    'THE',
    'WEATHER',
    'RADAR',
    'BITE',
    'BULLET',
    'SNAKE',
    'EYES',
    'KNOCK',
    'YOUR',
    'SOCKS',
    'OFF',
  ])('holds %s, which a committed fixture phrase needs', (word) => {
    expect(v3Words).toContain(word)
  })
})
