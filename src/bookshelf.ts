import { fetchDataJson } from "./dataSource"
import type {
  TextbookBook,
  TextbookIndex,
  TextbookIndexBook,
} from "./types"

const textbookCache = new Map<string, TextbookBook>()
let indexPromise: Promise<TextbookIndex> | null = null

export const loadBookshelfIndex = async () => {
  if (!indexPromise) {
    indexPromise = fetchDataJson<TextbookIndex>(
      "textbooks/index.json",
      "教材书架",
    )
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

  const book = await fetchDataJson<TextbookBook>(
    `textbooks/${entry.file}`,
    `《${entry.shortTitle}》词表`,
  )
  textbookCache.set(entry.id, book)
  return book
}
