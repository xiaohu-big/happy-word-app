import type { Word, WordPartOfSpeech, WordSense } from "./types"

const posLabels: Record<WordPartOfSpeech, string> = {
  n: "名词",
  v: "动词",
  adj: "形容词",
  adv: "副词",
  prep: "介词",
  pron: "代词",
  conj: "连词",
  num: "数词",
  int: "感叹词",
  abbr: "缩写",
  aux: "助动词",
  det: "限定词",
  art: "冠词",
  phr: "短语",
  other: "其他",
}

const normalizePos = (value: string): WordPartOfSpeech => {
  const pos = value.toLocaleLowerCase("en-US").replace(/\./g, "").trim()
  if (["n", "noun"].includes(pos)) return "n"
  if (["v", "vt", "vi", "verb"].includes(pos)) return "v"
  if (["adj", "a", "adjective"].includes(pos)) return "adj"
  if (["adv", "ad", "adverb"].includes(pos)) return "adv"
  if (["prep", "preposition"].includes(pos)) return "prep"
  if (["pron", "pronoun"].includes(pos)) return "pron"
  if (["conj", "conjunction"].includes(pos)) return "conj"
  if (["num", "number"].includes(pos)) return "num"
  if (["int", "interj", "interjection"].includes(pos)) return "int"
  if (["abbr", "abbreviation"].includes(pos)) return "abbr"
  if (["aux", "modal", "auxiliary"].includes(pos)) return "aux"
  if (["det", "determiner"].includes(pos)) return "det"
  if (["art", "article"].includes(pos)) return "art"
  if (["phrase", "phr"].includes(pos)) return "phr"
  return "other"
}

export const parseWordSenses = (word: Word): WordSense[] => {
  if (word.senses?.length) return word.senses

  const matches = Array.from(
    word.meaning.matchAll(
      /(?:^|[；;\s])((?:n|v|vt|vi|adj|adv|prep|pron|conj|num|int|abbr|aux|modal|det|art|phr)\.?)\s+/gi,
    ),
  )
  if (!matches.length) {
    return [
      {
        pos: "other",
        definition: word.meaning || "暂无中文释义。",
        example: word.example,
        exampleCn: word.exampleCn,
        source: word.example ? "local" : undefined,
      },
    ]
  }

  return matches.map((match, index) => {
    const start = (match.index || 0) + match[0].length
    const end = matches[index + 1]?.index ?? word.meaning.length
    return {
      pos: normalizePos(match[1]),
      definition: word.meaning
        .slice(start, end)
        .replace(/^[；;\s]+|[；;\s]+$/g, "")
        .trim(),
      example: index === 0 ? word.example : undefined,
      exampleCn: index === 0 ? word.exampleCn : undefined,
      source: index === 0 && word.example ? "local" : undefined,
    }
  })
}

export const wordSenseLabel = (pos: WordPartOfSpeech) => posLabels[pos]

export const wordExampleTexts = (word: Word) =>
  Array.from(
    new Set(
      parseWordSenses(word)
        .map((sense) => sense.example?.trim())
        .filter((example): example is string => Boolean(example)),
    ),
  )

export const oxfordDefinitionUrl = (word: string) =>
  `https://www.oxfordlearnersdictionaries.com/definition/english/${encodeURIComponent(
    word.toLocaleLowerCase("en-US"),
  )}`
