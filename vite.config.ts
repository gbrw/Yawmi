import { readFileSync } from "node:fs";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
import { productionPush } from "./src/domain/push-deployment";

export default defineConfig(({ mode }) => {
  const address =
    loadEnv(mode, process.cwd(), "VITE_").VITE_PUSH_API ||
    (mode === "production" ? productionPush.apiOrigin : undefined);
  const pushOrigin = address ? new URL(address) : undefined;
  if (
    pushOrigin &&
    (pushOrigin.origin !== address ||
      (pushOrigin.protocol !== "https:" &&
        !(
          pushOrigin.protocol === "http:" &&
          ["localhost", "127.0.0.1"].includes(pushOrigin.hostname)
        )))
  ) {
    throw new Error(
      "VITE_PUSH_API must be an HTTPS origin, or a loopback HTTP origin for local testing",
    );
  }
  const headersFile = readFileSync(
    new URL("./public/_headers", import.meta.url),
    "utf8",
  );
  const headers = pushOrigin
    ? headersFile.replace(
        "connect-src 'self';",
        `connect-src 'self' ${pushOrigin.origin};`,
      )
    : headersFile;
  const globalRules = headers.split(/\r?\n\//, 1)[0] ?? "";
  const globalHeaders = Object.fromEntries(
    [...globalRules.matchAll(/^ {2}([\w-]+): (.+)$/gm)].map(
      ([, name, value]) => [name, value],
    ),
  );
  return {
    preview: { headers: globalHeaders },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes("/node_modules/dexie/")) return "indexed-db";
          },
        },
      },
    },
    plugins: [
      react(),
      {
        name: "yawmi-push-origin-csp",
        apply: "build",
        generateBundle() {
          if (!pushOrigin) return;
          this.emitFile({
            type: "asset",
            fileName: "_headers",
            source: headers,
          });
        },
      },
      tailwind(),
      VitePWA({
        injectRegister: null,
        registerType: "prompt",
        manifest: {
          id: "/",
          name: "يومي | Yawmi",
          short_name: "يومي",
          description: "مساحتك الشخصية لتنظيم يومك",
          lang: "ar",
          dir: "rtl",
          start_url: "/",
          scope: "/",
          display: "standalone",
          background_color: "#f5f5f7",
          theme_color: "#f5f5f7",
          icons: [
            {
              src: "/icon-192.png",
              sizes: "192x192",
              type: "image/png",
              purpose: "any",
            },
            {
              src: "/icon-512.png",
              sizes: "512x512",
              type: "image/png",
              purpose: "any maskable",
            },
          ],
        },
        workbox: {
          globPatterns: ["**/*.{js,css,html,png,woff,woff2,webmanifest,txt}"],
          navigateFallback: "/index.html",
          clientsClaim: true,
          cleanupOutdatedCaches: true,
          importScripts: ["/push-events.js"],
        },
      }),
    ],
    test: { include: ["src/**/*.test.ts", "worker/**/*.test.ts"] },
  };
});
