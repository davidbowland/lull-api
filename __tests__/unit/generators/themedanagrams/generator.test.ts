import { themedAnagramsGenerator } from '@generators/themedanagrams/generator'
import { reviewAnagramSets } from '@generators/themedanagrams/review'
import { AnagramSet, fetchAnagramSets } from '@services/anagram-sets'
import { Difficulty, Pack, ThemedAnagramsData } from '@types'
import { log } from '@utils/logging'

jest.mock('@services/anagram-sets')
jest.mock('@generators/themedanagrams/review')
jest.mock('@utils/logging')

describe('themedAnagramsGenerator', () => {
  const WORDS = ['KETTLE', 'SPATULA', 'SKILLET', 'SAUCEPAN', 'RAMEKIN', 'TEAPOT']

  const batch = (sets: { theme: string; words: string[] }[]) => ({
    droppedByGate: {
      blocklist: 0,
      charset: 0,
      displacedForm: 0,
      duplicateInBatch: 0,
      length: 0,
      multiplicity: 0,
      notUnique: 2,
      paddedForm: 0,
      permutations: 0,
      recentlyUsed: 0,
      tokens: 0,
    },
    formsNamed: sets.length,
    sets,
    setsDiscardedByReason: { belowWordFloor: 1, shape: 0, themeGate: 0, themeLeak: 0 },
    setsReturned: sets.length + 1,
  })

  // No live randomness anywhere: a fixed sequence, so every scramble in this file is reproducible.
  const seededRandom = (seed: number): (() => number) => {
    let state = seed
    return () => {
      state = (state + 0x6d2b79f5) | 0
      let t = Math.imul(state ^ (state >>> 15), 1 | state)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }

  const emptyPacks: Pack[] = []

  beforeAll(() => {
    jest.mocked(fetchAnagramSets).mockResolvedValue(batch([{ theme: 'Kitchen tools', words: WORDS }]) as never)
    // A pass-through by default, so every row below exercises the gated sets as they arrived.
    jest.mocked(reviewAnagramSets).mockImplementation(async (sets: AnagramSet[]) => sets)
  })

  describe('the contribution it ships', () => {
    it('declares three puzzles at bands 2, 3 and 4 with no best-effort claim', () => {
      expect(themedAnagramsGenerator.countPerDay).toEqual(3)
      expect(themedAnagramsGenerator.difficulties).toStrictEqual([1, 3, 4])
      expect(themedAnagramsGenerator.bestEffort).toBeUndefined()
      expect(themedAnagramsGenerator.type).toEqual('themedanagrams')
    })
  })

  describe('fetchCandidates', () => {
    // The reviewer sits between the gates and the scrambler: what it removes never reaches a board.
    it('builds candidates from the reviewed sets, not the gated ones', async () => {
      jest.mocked(fetchAnagramSets).mockResolvedValueOnce(
        batch([
          { theme: 'Kitchen tools', words: WORDS },
          { theme: 'Odd kitchen', words: WORDS },
        ]) as never,
      )
      jest.mocked(reviewAnagramSets).mockResolvedValueOnce([{ theme: 'Kitchen tools', words: WORDS.slice(1) }])

      const candidates = await themedAnagramsGenerator.fetchCandidates(3, emptyPacks, '2026-09-02', seededRandom(9))
      const puzzle = await candidates[0].build('2026-09-02', 3, () => 'abcd1234')

      expect(candidates).toHaveLength(1)
      expect((puzzle.data as ThemedAnagramsData).entries.map((entry) => entry.answer)).not.toContain('KETTLE')
      expect(jest.mocked(log)).toHaveBeenCalledWith(
        'Anagram set pool spent',
        expect.objectContaining({ setsDroppedByReview: 1 }),
      )
    })

    it('reads both repeat units off the recent packs and passes them separately', async () => {
      const recent: Pack[] = [
        {
          complete: true,
          date: '2026-09-02',
          puzzles: [
            {
              data: {
                entries: [
                  { answer: 'BLIZZARD', scrambles: ['ZDIBRZAL'] },
                  { answer: 'THUNDER', scrambles: ['RUTNEDH'] },
                  { answer: 'DRIZZLE', scrambles: ['ZELIRDZ'] },
                  { answer: 'CYCLONE', scrambles: ['NEOLCCY'] },
                ],
                theme: 'Weather',
              },
              difficulty: 3,
              estimatedSeconds: 90,
              id: '2026-09-02:themedanagrams:abcd1234',
              type: 'themedanagrams',
            },
          ],
        },
      ]

      await themedAnagramsGenerator.fetchCandidates(3, recent, '2026-09-02')

      expect(jest.mocked(fetchAnagramSets)).toHaveBeenCalledWith(
        3,
        ['Weather'],
        ['BLIZZARD', 'THUNDER', 'DRIZZLE', 'CYCLONE'],
        expect.any(Function),
      )
    })

    describe('history windows', () => {
      const packOn = (date: string, theme: string, answer: string): Pack => ({
        complete: true,
        date,
        puzzles: [
          {
            data: { entries: [{ answer, scrambles: [answer.split('').reverse().join('')] }], theme },
            difficulty: 3,
            estimatedSeconds: 90,
            id: `${date}:themedanagrams:abcd1234`,
            type: 'themedanagrams',
          },
        ],
      })

      // ANAGRAM_WORD_HISTORY_DAYS is 90 and ANAGRAM_THEME_HISTORY_DAYS is 365 in the test environment.
      const recent: Pack[] = [
        packOn('2026-09-12', 'Weather', 'THUNDER'),
        // Exactly 90 days after: the window is inclusive.
        packOn('2026-12-11', 'Hot drinks', 'ESPRESSO'),
        // 91 days before: past the word window, inside the theme window.
        packOn('2026-06-13', 'Kitchen tools', 'KETTLE'),
        // 366 days before: past both.
        packOn('2025-09-11', 'Garden birds', 'SPARROW'),
      ]

      it('bans a word for 90 days and a theme for 365', async () => {
        await themedAnagramsGenerator.fetchCandidates(3, recent, '2026-09-12', seededRandom(9))

        expect(jest.mocked(fetchAnagramSets)).toHaveBeenCalledWith(
          3,
          ['Weather', 'Hot drinks', 'Kitchen tools'],
          ['THUNDER', 'ESPRESSO'],
          expect.any(Function),
        )
      })

      // The argument of fetchAnagramSets each window feeds: themes second, words third.
      describe.each([
        ['ANAGRAM_THEME_HISTORY_DAYS', '', 1],
        ['ANAGRAM_WORD_HISTORY_DAYS', '', 2],
        ['ANAGRAM_THEME_HISTORY_DAYS', '-90', 1],
        ['ANAGRAM_WORD_HISTORY_DAYS', '-90', 2],
      ])('with %s set to "%s"', (variable, value, argument) => {
        const original = process.env[variable]

        beforeAll(() => {
          process.env[variable] = value
          jest.resetModules()
          const sets = require('../../../../src/services/anagram-sets')
          const review = require('../../../../src/generators/themedanagrams/review')
          jest.mocked(sets.fetchAnagramSets).mockResolvedValue(batch([]) as never)
          jest.mocked(review.reviewAnagramSets).mockResolvedValue([] as never)
        })

        afterAll(() => {
          process.env[variable] = original
          jest.resetModules()
        })

        it('logs an error and excludes every loaded pack for that unit', async () => {
          const generator = require('../../../../src/generators/themedanagrams/generator')
          const sets = require('../../../../src/services/anagram-sets')
          const logging = require('../../../../src/utils/logging')

          await generator.themedAnagramsGenerator.fetchCandidates(3, recent, '2026-09-12', seededRandom(9))

          expect(jest.mocked(logging.logError)).toHaveBeenCalledWith(
            `${variable} is not a non-negative number; excluding every loaded pack`,
            expect.anything(),
          )
          expect(jest.mocked(sets.fetchAnagramSets).mock.calls[0][argument]).toHaveLength(4)
        })
      })
    })

    it('lists every declared difficulty the set can carry', async () => {
      const [candidate] = await themedAnagramsGenerator.fetchCandidates(3, emptyPacks, '2026-09-02', seededRandom(9))

      expect(candidate.usableAt).toStrictEqual([1, 3, 4])
    })

    it('drops a set that can carry no declared difficulty', async () => {
      // One word, so no band reaches four entries -- the only case that produces no candidate at all.
      jest.mocked(fetchAnagramSets).mockResolvedValueOnce(batch([{ theme: 'Odds', words: ['ROBOT'] }]) as never)

      expect(await themedAnagramsGenerator.fetchCandidates(3, emptyPacks, '2026-09-02', seededRandom(9))).toStrictEqual(
        [],
      )
    })

    it('logs one line naming every gate, every set reason and the usable count per band', async () => {
      await themedAnagramsGenerator.fetchCandidates(3, emptyPacks, '2026-09-02', seededRandom(9))

      expect(jest.mocked(log)).toHaveBeenCalledWith('Anagram set pool spent', {
        droppedByGate: expect.objectContaining({ notUnique: 2 }),
        formsNamed: 1,
        scrambleExhausted: 0,
        scramblesPerEntry: expect.any(Object),
        setsDiscarded: 1,
        setsDiscardedByReason: expect.objectContaining({ belowWordFloor: 1 }),
        setsDroppedByReview: 0,
        setsReturned: 2,
        setsUsable: 1,
        usableByDifficulty: { 1: 1, 3: 1, 4: 1 },
      })
    })

    // A distribution rather than a mean: 3.5 reads the same for a pack where every entry got 3 or 4
    // and one where a quarter got 1, which want opposite fixes. Zero buckets stay present so "no
    // entry got 1" cannot read as "nobody looked". Seeded: one set, three bands, four entries = 12.
    it('logs how many scrambles each entry got, with every bucket present', async () => {
      await themedAnagramsGenerator.fetchCandidates(3, emptyPacks, '2026-09-02', seededRandom(9))

      const { scramblesPerEntry } = jest
        .mocked(log)
        .mock.calls.find(([message]) => message === 'Anagram set pool spent')?.[1] as {
        scramblesPerEntry: Record<string, number>
      }

      expect(Object.keys(scramblesPerEntry)).toStrictEqual(['1', '2', '3', '4'])
      expect(Object.values(scramblesPerEntry).reduce((total, count) => total + count, 0)).toEqual(12)
    })
  })

  describe('build', () => {
    const buildAt = async (difficulty: Difficulty) => {
      const [candidate] = await themedAnagramsGenerator.fetchCandidates(3, emptyPacks, '2026-09-02', seededRandom(9))
      return candidate.build('2026-09-02', difficulty, () => 'abcd1234')
    }

    it('ships exactly four entries and the theme', async () => {
      const puzzle = await buildAt(3)
      const data = puzzle.data as ThemedAnagramsData

      expect(data.entries).toHaveLength(4)
      expect(data.theme).toEqual('Kitchen tools')
    })

    // The key list is the assertion rather than three separate absences. Rung choice depends on which
    // entries are still unsolved, so it belongs to the board builder in lull-ui, not here.
    it('ships no answer, no category and no ladder, none of which this type has', async () => {
      const data = (await buildAt(3)).data as ThemedAnagramsData & { answer?: string; category?: string }

      expect(data.answer).toBeUndefined()
      expect(data.category).toBeUndefined()
      expect(Object.keys(data).sort()).toStrictEqual(['entries', 'theme'])
    })

    it('makes every scramble a permutation of its own answer', async () => {
      const data = (await buildAt(4)).data as ThemedAnagramsData

      for (const entry of data.entries) {
        for (const scramble of entry.scrambles) {
          expect([...scramble].sort().join('')).toEqual([...entry.answer].sort().join(''))
          expect(scramble).not.toEqual(entry.answer)
        }
      }
    })

    // The lower bound is load-bearing: an entry the board cannot render is worse than one that
    // cannot reshuffle, and the tuple type says this only to the compiler.
    it('gives every entry between one and four scrambles', async () => {
      const data = (await buildAt(4)).data as ThemedAnagramsData

      for (const entry of data.entries) {
        expect(entry.scrambles.length).toBeGreaterThanOrEqual(1)
        expect(entry.scrambles.length).toBeLessThanOrEqual(4)
      }
    })

    // baseSeconds 60 plus secondsPerDifficulty 15 per band above the first; band 1 is the base itself.
    it.each([
      [1, 60],
      [3, 90],
      [4, 105],
    ])('estimates band %i at %i seconds', async (difficulty, seconds) => {
      expect((await buildAt(difficulty as Difficulty)).estimatedSeconds).toEqual(seconds)
    })

    it('addresses the puzzle by date, type and a generated short id', async () => {
      expect((await buildAt(1)).id).toEqual('2026-09-02:themedanagrams:abcd1234')
    })

    // An assertion rather than a gate: mismatched letters mean the redraw loop is broken, and a gate
    // would quietly ship an unsolvable board. Doctored through the first build's cached entry array.
    it('throws when an entry is doctored so its scramble is not a permutation', async () => {
      const [candidate] = await themedAnagramsGenerator.fetchCandidates(3, emptyPacks, '2026-09-02', seededRandom(9))
      const puzzle = await candidate.build('2026-09-02', 3)
      const data = puzzle.data as ThemedAnagramsData
      data.entries[0].scrambles[0] = 'XXXXXX'

      await expect(candidate.build('2026-09-02', 3)).rejects.toThrow('Scramble is not a permutation of')
    })

    // Watched red against an assertion that checks scrambles[0] and stops. The length precondition
    // stops this passing vacuously when the last member is also the first.
    it('throws when a doctored scramble is not the first one in its entry', async () => {
      const [candidate] = await themedAnagramsGenerator.fetchCandidates(3, emptyPacks, '2026-09-02', seededRandom(9))
      const puzzle = await candidate.build('2026-09-02', 3)
      const data = puzzle.data as ThemedAnagramsData
      const { scrambles } = data.entries[0]
      expect(scrambles.length).toBeGreaterThan(1)
      scrambles[scrambles.length - 1] = 'XXXXXX'

      await expect(candidate.build('2026-09-02', 3)).rejects.toThrow('Scramble is not a permutation of')
    })
  })
})
