export interface LunarDateLabel {
  full: string
  short: string
  festival: string
}

const cache = new Map<string, LunarDateLabel>()

export const lunarDateLabels = async (dateKeys: string[]) => {
  const { Solar } = await import("lunar-typescript")
  const labels: Record<string, LunarDateLabel> = {}

  for (const dateKey of dateKeys) {
    const cached = cache.get(dateKey)
    if (cached) {
      labels[dateKey] = cached
      continue
    }

    const [year, month, day] = dateKey.split("-").map(Number)
    const lunar = Solar.fromYmd(year, month, day).getLunar()
    const monthLabel = lunar.getMonthInChinese()
    const dayLabel = lunar.getDayInChinese()
    const label = {
      full: `${lunar.getYearInChinese()}年${monthLabel}月${dayLabel}`,
      short: lunar.getDay() === 1 ? `${monthLabel}月` : dayLabel,
      festival: lunar.getFestivals()[0] || lunar.getJieQi() || "",
    }
    cache.set(dateKey, label)
    labels[dateKey] = label
  }

  return labels
}
