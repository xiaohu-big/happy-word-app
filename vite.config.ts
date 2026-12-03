import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import { VitePWA } from "vite-plugin-pwa"

const buildId =
  process.env.VITE_BUILD_ID?.trim() ||
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
const githubRepositoryName = process.env.GITHUB_REPOSITORY?.split("/")[1]

export default defineConfig({
  base:
    process.env.GITHUB_ACTIONS || process.env.GITEE_PAGES
      ? `/${githubRepositoryName || "happy-word"}/`
      : "/",
  define: {
    __BUILD_ID__: JSON.stringify(buildId),
  },
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["icon.svg"],
      manifest: {
        name: "今日有芬",
        short_name: "今日有芬",
        description: "英语默写、教材书架、每日热身、间隔复习与奖励进度",
        lang: "zh-CN",
        theme_color: "#f3f0e7",
        background_color: "#f3f0e7",
        display: "standalone",
        orientation: "portrait",
        start_url: "./",
        scope: "./",
        icons: [{ src: "icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,json,jpg,jpeg,png,webp}"],
        globIgnores: ["version.json", "sw-refresh.js"],
        importScripts: ["sw-refresh.js"],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
      },
    }),
    {
      name: "emit-app-version",
      generateBundle() {
        this.emitFile({
          type: "asset",
          fileName: "version.json",
          source: JSON.stringify({ version: buildId }),
        })
      },
    },
  ],
})
