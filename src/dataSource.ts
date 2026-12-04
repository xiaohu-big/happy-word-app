const DATA_CDNS = [
  "https://cdn.jsdelivr.net/gh/xiaohu-big/happy-word-app@main/public/data",
  "https://fastly.jsdelivr.net/gh/xiaohu-big/happy-word-app@main/public/data",
]
const DATA_REVISION = encodeURIComponent(__BUILD_ID__)
const REQUEST_TIMEOUT = 8_000

const isWechatBrowser = () =>
  typeof navigator !== "undefined" &&
  /MicroMessenger/i.test(navigator.userAgent)

export const dataSourceUrls = (file: string) => {
  const local = `${import.meta.env.BASE_URL}data/${file}`
  const cdnUrls = DATA_CDNS.map((baseUrl) => `${baseUrl}/${file}`)
  const urls = isWechatBrowser() ? [...cdnUrls, local] : [local, ...cdnUrls]
  return urls.map(
    (url) => `${url}${url.includes("?") ? "&" : "?"}v=${DATA_REVISION}`,
  )
}

export const fetchDataJson = async <T>(
  file: string,
  label: string,
): Promise<T> => {
  let lastError: unknown = new Error(`${label}加载失败`)

  for (const url of dataSourceUrls(file)) {
    const controller = new AbortController()
    const timeout = window.setTimeout(
      () => controller.abort(),
      REQUEST_TIMEOUT,
    )
    try {
      const response = await fetch(url, {
        signal: controller.signal,
        cache: "no-cache",
      })
      if (!response.ok) {
        throw new Error(`${label}加载失败（${response.status}）`)
      }
      return (await response.json()) as T
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        lastError = new Error(`${label}加载超时`)
      } else if (
        error instanceof Error &&
        error.message.startsWith(label)
      ) {
        lastError = error
      } else {
        lastError = new Error(`${label}加载失败，请检查网络后重试`)
      }
    } finally {
      window.clearTimeout(timeout)
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error(`${label}加载失败，请检查网络后重试`)
}
