import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import { VitePWA } from "vite-plugin-pwa"

export default defineConfig({
  base:
    process.env.GITHUB_ACTIONS || process.env.GITEE_PAGES
      ? "/happy-word/"
      : "/",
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
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
      },
    }),
  ],
})
