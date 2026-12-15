import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { DICTIONARY_MAX_WORD_LETTERS, DICTIONARY_MIN_WORD_LETTERS } from '../../../scripts/build-dictionary'
import { MAX_WORD_LETTERS, MIN_WORD_LETTERS } from '@generators/phrazle/difficulty'
import { chargedTerms } from '@utils/charged-terms'

// The committed assets, proved by their CONTENTS. CI's `npm run build-dictionary -- --check` proves
// v2's RECALL, which no intra-list assertion can. Nothing derives v1, so its digest is its only guard.
const ASSET_DIRECTORY = join(__dirname, '..', '..', '..', 'layers', 'dictionary', 'dictionary')

// Served and cached on devices under the name v1, so these bytes never change.
const EXPECTED_WORDS = 141_047
const EXPECTED_BYTES = 1_280_883
const EXPECTED_DIGEST = 'e32022b9711b3c78ed7994c10c23c879e3fab14c0d33dbd911560bd222d1117b'

const contents = readFileSync(join(ASSET_DIRECTORY, 'v1.txt'), 'utf8')
const words = contents.split('\n').filter(Boolean)

const V2_WORDS = 140_826
const V2_FAMILIAR_WORDS = 4_440
const V2_DIGEST = '35d339588ec3be8dac6631baa6fa0f15baea5ab29fc882738d4f3689ba72f5ff'

const v2Contents = readFileSync(join(ASSET_DIRECTORY, 'v2.txt'), 'utf8')
const v2Lines = v2Contents.split('\n').filter(Boolean)
const v2Words = v2Lines.map((line) => line.replace(/\*$/, ''))

describe('the committed v1 guess dictionary', () => {
  // First, deliberately: a hand-edited line fails here before any content assertion runs.
  it('matches its pinned digest', () => {
    expect(createHash('sha256').update(contents).digest('hex')).toEqual(EXPECTED_DIGEST)
  })

  it('holds the measured number of words', () => {
    expect(words).toHaveLength(EXPECTED_WORDS)
  })

  it('is the measured size', () => {
    expect(Buffer.byteLength(contents, 'utf8')).toEqual(EXPECTED_BYTES)
  })

  // everyWordInDictionary is case-sensitive, so a lowercase entry is a word the board rejects.
  it('holds nothing but uppercase A-Z', () => {
    expect(words.filter((word) => !/^[A-Z]+$/.test(word))).toStrictEqual([])
  })

  // The slice's own bounds, which is what the committed file is derived from.
  it('holds nothing outside the bounds it is derived from', () => {
    expect(
      words.filter((word) => word.length < DICTIONARY_MIN_WORD_LETTERS || word.length > DICTIONARY_MAX_WORD_LETTERS),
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

  it('is sorted and unique', () => {
    expect(words).toStrictEqual([...new Set(words)].sort())
  })

  // ENABLE holds no proper nouns, which narrows what "compact supply" means: any phrase carrying
  // a name, a place or a brand is invisible to Phrazle, and titles most often do.
  it('holds no proper noun, so a title carrying one is invisible to this type', () => {
    expect(words).not.toContain('GATSBY')
  })
})

describe('the committed v2 guess dictionary', () => {
  it('matches its pinned digest', () => {
    expect(createHash('sha256').update(v2Contents).digest('hex')).toEqual(V2_DIGEST)
  })

  it('holds the measured number of words and familiar words', () => {
    expect(v2Lines).toHaveLength(V2_WORDS)
    expect(v2Lines.filter((line) => line.endsWith('*'))).toHaveLength(V2_FAMILIAR_WORDS)
  })

  it('holds nothing but uppercase words, marked only at 7 to 9 letters', () => {
    expect(v2Lines.filter((line) => !/^([A-Z]+|[A-Z]{7,9}\*)$/.test(line))).toStrictEqual([])
  })

  // Answers are checked against v2, so a v2 word v1 lacks is an answer a v1 device refuses.
  it('holds no word v1 lacks', () => {
    const v1Words = new Set(words)

    expect(v2Words.filter((word) => !v1Words.has(word))).toStrictEqual([])
  })

  it('drops the charged terms and nothing else', () => {
    const present = new Set(v2Words)

    expect(words.filter((word) => !present.has(word))).toStrictEqual(words.filter((word) => chargedTerms.has(word)))
  })

  it('is sorted and unique by the bare word', () => {
    expect(v2Words).toStrictEqual([...new Set(v2Words)].sort())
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
    expect(v2Words).toContain(word)
  })
})
