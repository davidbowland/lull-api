import {
  FAMILIAR_MAX_LETTERS,
  FAMILIAR_MIN_LETTERS,
  FAMILIAR_MIN_SUBTLEX,
  deriveFamiliarWords,
  deriveWords,
  renderList,
} from '../../../scripts/build-dictionary'
import { parseEntries } from '../../../scripts/build-word-lists'
import { excludedSeeds } from '../../../scripts/excluded-seeds'
import { unsuggestedWords } from '../../../scripts/unsuggested-words'

const HEADER = 'Word\tBigram\tConc.M\tConc.SD\tUnknown\tTotal\tPercent_known\tSUBTLEX\tDom_Pos'

// Built as dataset text, so a wrong column in parseEntries fails here too.
const entriesFor = (counts: Record<string, number>) =>
  parseEntries(
    [HEADER, ...Object.entries(counts).map(([word, count]) => `${word}\t0\t4\t1\t0\t30\t1\t${count}\tNoun`)].join('\n'),
  )

describe('build-dictionary', () => {
  describe('deriveWords', () => {
    it('uppercases, sorts and dedupes', () => {
      expect(deriveWords(['toe', 'hold', 'toe'])).toStrictEqual(['HOLD', 'TOE'])
    })

    it.each(['bastards', 'fuck', 'tits'])('drops the charged term %s', (term) => {
      expect(deriveWords([term, 'toe'])).toStrictEqual(['TOE'])
    })

    it('adds a contraction as the letters a player types for it', () => {
      expect(deriveWords(['toe'], ["don't", "o'clock"])).toStrictEqual(['DONT', 'OCLOCK', 'TOE'])
    })

    it('adds nothing for a contraction that spells a word already listed', () => {
      expect(deriveWords(['well'], ["we'll"])).toStrictEqual(['WELL'])
    })

    it('drops a contraction that spells a charged term', () => {
      expect(deriveWords(['toe'], ["who're"])).toStrictEqual(['TOE'])
    })

    it('keeps a word that merely contains a charged term', () => {
      expect(deriveWords(['cocktail', 'title'])).toStrictEqual(['COCKTAIL', 'TITLE'])
    })
  })

  describe('deriveFamiliarWords', () => {
    it('takes a word at the usage cutoff and not one below it', () => {
      const entries = entriesFor({ elephant: FAMILIAR_MIN_SUBTLEX, hospital: FAMILIAR_MIN_SUBTLEX - 1 })

      expect([...deriveFamiliarWords(['ELEPHANT', 'HOSPITAL'], entries)]).toStrictEqual(['ELEPHANT'])
    })

    it('takes only words of the lengths that offer a suggestion', () => {
      const inside = ['A'.repeat(FAMILIAR_MIN_LETTERS), 'A'.repeat(FAMILIAR_MAX_LETTERS)]
      const outside = ['A'.repeat(FAMILIAR_MIN_LETTERS - 1), 'A'.repeat(FAMILIAR_MAX_LETTERS + 1)]
      const words = [...inside, ...outside]
      const entries = entriesFor(Object.fromEntries(words.map((word) => [word.toLowerCase(), 1_000])))

      expect([...deriveFamiliarWords(words, entries)]).toStrictEqual(inside)
    })

    it('never takes a word the dictionary lacks', () => {
      expect([...deriveFamiliarWords(['ELEPHANT'], entriesFor({ elephant: 1_000, hospital: 1_000 }))]).toStrictEqual([
        'ELEPHANT',
      ])
    })

    // excludedSeeds is lowercase and the dictionary is uppercase, so a missed case change excludes nothing.
    it('takes no excluded seed', () => {
      const seeds = [...excludedSeeds]
      const entries = entriesFor(Object.fromEntries([...seeds, 'elephant'].map((word) => [word, 1_000])))
      const words = [...seeds, 'elephant'].map((word) => word.toUpperCase())

      expect([...deriveFamiliarWords(words, entries)]).toStrictEqual(['ELEPHANT'])
    })

    it('takes no unsuggested word', () => {
      const words = [...unsuggestedWords, 'ELEPHANT']
      const entries = entriesFor(Object.fromEntries(words.map((word) => [word.toLowerCase(), 1_000])))

      expect([...deriveFamiliarWords(words, entries)]).toStrictEqual(['ELEPHANT'])
    })
  })

  describe('renderList', () => {
    it('marks the familiar words without moving them', () => {
      expect(renderList(['ELEPHANT', 'ELEPHANTS', 'TOE'], new Set(['ELEPHANT']))).toEqual('ELEPHANT*\nELEPHANTS\nTOE\n')
    })
  })
})
