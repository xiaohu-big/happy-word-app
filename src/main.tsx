import React from "react"
import ReactDOM from "react-dom/client"
import { registerSW } from "virtual:pwa-register"
import App from "./App"
import "./styles.css"

const VERSION_CHECK_INTERVAL = 10 * 60 * 1000
const VERSION_CHECK_THROTTLE = 5 * 1000
const UPDATE_RELOAD_KEY = "happy-word-update-reload-v1"
const VERSION_URL = `${import.meta.env.BASE_URL}version.json`

let serviceWorkerRegistration: ServiceWorkerRegistration | undefined
let versionCheckInFlight = false
let lastVersionCheckAt = 0
let reloadRequested = false
let refreshingForUpdate = false
const wasControlledAtStartup = Boolean(navigator.serviceWorker?.controller)

const reloadForServiceWorkerUpdate = () => {
  if (refreshingForUpdate) return
  refreshingForUpdate = true
  window.location.reload()
}

const reloadForLatestBuild = (latestVersion: string) => {
  if (reloadRequested) return
  try {
    if (sessionStorage.getItem(UPDATE_RELOAD_KEY) === latestVersion) return
    sessionStorage.setItem(UPDATE_RELOAD_KEY, latestVersion)
  } catch {
    // Session storage can be unavailable in strict privacy modes; the guard below still prevents loops.
  }
  reloadRequested = true
  const reloadUrl = new URL(window.location.href)
  reloadUrl.searchParams.set("__app_v", latestVersion)
  window.location.replace(reloadUrl.toString())
}

const checkLatestBuild = async () => {
  if (
    import.meta.env.DEV ||
    versionCheckInFlight ||
    document.visibilityState !== "visible"
  ) {
    return
  }

  const now = Date.now()
  if (now - lastVersionCheckAt < VERSION_CHECK_THROTTLE) return
  lastVersionCheckAt = now
  versionCheckInFlight = true

  try {
    const response = await fetch(`${VERSION_URL}?t=${now}`, {
      cache: "no-store",
      headers: { "Cache-Control": "no-cache" },
    })
    if (!response.ok) return

    const payload = (await response.json()) as { version?: unknown }
    if (
      typeof payload.version !== "string" ||
      payload.version.length === 0 ||
      payload.version === __BUILD_ID__
    ) {
      return
    }

    if (!serviceWorkerRegistration || !navigator.serviceWorker?.controller) {
      reloadForLatestBuild(payload.version)
      return
    }

    await serviceWorkerRegistration.update()
    serviceWorkerRegistration.waiting?.postMessage({ type: "SKIP_WAITING" })
  } catch {
    // Offline use should keep working; the next foreground or online event checks again.
  } finally {
    versionCheckInFlight = false
  }
}

const requestVersionCheck = () => {
  if (document.visibilityState === "visible") void checkLatestBuild()
}

registerSW({
  immediate: true,
  onNeedRefresh: reloadForServiceWorkerUpdate,
  onRegisteredSW: (_serviceWorkerUrl, registration) => {
    if (!registration) return
    serviceWorkerRegistration = registration
    void registration.update().catch(() => undefined)
    requestVersionCheck()
  },
})

if (wasControlledAtStartup) {
  navigator.serviceWorker.addEventListener(
    "controllerchange",
    reloadForServiceWorkerUpdate,
  )
}

window.addEventListener("pageshow", requestVersionCheck)
window.addEventListener("focus", requestVersionCheck)
window.addEventListener("online", requestVersionCheck)
document.addEventListener("visibilitychange", requestVersionCheck)
window.setInterval(requestVersionCheck, VERSION_CHECK_INTERVAL)

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
