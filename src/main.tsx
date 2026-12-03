import React from "react"
import ReactDOM from "react-dom/client"
import { registerSW } from "virtual:pwa-register"
import App from "./App"
import "./styles.css"

registerSW({
  immediate: true,
  onNeedRefresh: () => window.location.reload(),
  onRegisteredSW: (_serviceWorkerUrl, registration) => {
    if (!registration) return
    const checkForUpdate = () => {
      if (document.visibilityState === "visible") {
        void registration.update()
      }
    }
    window.setInterval(checkForUpdate, 30 * 60 * 1000)
    document.addEventListener("visibilitychange", checkForUpdate)
  },
})

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
