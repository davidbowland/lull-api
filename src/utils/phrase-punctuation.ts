// What punctuation a corpus phrase may carry. A leaf importing nothing, so the phrase gate and
// Phrazle's structural floor read one rule.
//
// Marks are display only: every consumer folds a word to its letters before comparing, so the
// player never types one. No hyphen: splitPhrase splits on whitespace alone, so BRIGHT-EYED would
// fold to one ten-letter word the dictionary lacks and the board would draw one word for two.

const PHRASE_CHARACTERS = /^[A-Za-z ',?!]+$/
// A comma, ? or ! sits right after a letter and before a space or the end, so `!!`, ` ,` and a
// leading mark all fail.
const MISPLACED_MARK = /(^|[^A-Za-z])[,?!]|[,?!](?=[^ ])/
// Between two letters only: DON'T and MAN'S, never a quotation mark or a trailing BOYS'.
const MISPLACED_APOSTROPHE = /(^|[^A-Za-z])'|'(?![A-Za-z])/

export const isPunctuatedPhrase = (text: string): boolean =>
  PHRASE_CHARACTERS.test(text) && !MISPLACED_MARK.test(text) && !MISPLACED_APOSTROPHE.test(text)
