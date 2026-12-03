import type {
  TextbookBook,
  TextbookIndex,
  TextbookIndexBook,
} from "./types"

const dataUrl = (file: string) => `${import.meta.env.BASE_URL}data/${file}`
const textbookCache = new Map<string, TextbookBook>()
let indexPromise: Promise<TextbookIndex> | null = null

export const loadBookshelfIndex = async () => {
  if (!indexPromise) {
    indexPromise = fetch(dataUrl("textbooks/index.json"))
      .then(async (response) => {
        if (!response.ok) throw new Error("教材书架加载失败")
        return (await response.json()) as TextbookIndex
      })
      .catch((error) => {
        indexPromise = null
        throw error
      })
  }
  return indexPromise
}

export const loadTextbook = async (entry: TextbookIndexBook) => {
  const cached = textbookCache.get(entry.id)
  if (cached) return cached

  const response = await fetch(dataUrl(`textbooks/${entry.file}`))
  if (!response.ok) throw new Error(`《${entry.shortTitle}》词表加载失败`)
  const book = (await response.json()) as TextbookBook
  textbookCache.set(entry.id, book)
  return book
}
