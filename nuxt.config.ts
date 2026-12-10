import tailwindcss from "@tailwindcss/vite";

export default defineNuxtConfig({
  compatibilityDate: "2026-12-01",
  devtools: { enabled: false },
  css: ["~/assets/css/main.css"],
  vite: { plugins: [tailwindcss()] },
  app: { head: { title: "COdesign Kit Builder", link: [{ rel: "icon", type: "image/svg+xml", href: "/favicon.svg" }] } },
});
