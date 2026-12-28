import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  base: "./",
  build: { target: "es2022", assetsInlineLimit: 0 },
  plugins: [react(), VitePWA({
    injectRegister: null,
    registerType: "autoUpdate",
    // Everything, content included, is saved on first visit so the app works with no signal.
    workbox: { globPatterns: ["**/*.{js,css,html,svg,png,woff2,ttf,json}"], maximumFileSizeToCacheInBytes: 12 * 1024 * 1024 },
    manifest: { name: "N5e Character Builder", short_name: "N5e Builder", description: "Build and manage N5e characters on your device.",
      start_url: "./", scope: "./", display: "standalone", orientation: "portrait", background_color: "#f5f0e3", theme_color: "#243d30",
      icons: [{ src: "icon-192.png", sizes: "192x192", type: "image/png" }, { src: "icon-512.png", sizes: "512x512", type: "image/png" },
        { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }] }
  })]
});
