import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Danish is shown only when enabled (always in development; in production with VITE_ENABLE_DANISH=true,
// after proofreading). Only then do the pages say they exist in Danish (hreflang); see src/i18n/index.ts.
const SITE = "https://varroavarsel.org";
function hreflang(enabled: boolean): Plugin {
  return {
    name: "varroavarsel-hreflang",
    transformIndexHtml: (html) =>
      enabled
        ? html.replace(
            "</head>",
            `    <link rel="alternate" hreflang="nb" href="${SITE}/" />\n` +
              `    <link rel="alternate" hreflang="da" href="${SITE}/?lang=da" />\n` +
              `    <link rel="alternate" hreflang="x-default" href="${SITE}/" />\n` +
              `    <meta property="og:locale:alternate" content="da_DK" />\n  </head>`,
          )
        : html,
  };
}

export default defineConfig(({ mode, command }) => ({
  plugins: [
    react(),
    tailwindcss(),
    hreflang(command === "serve" || loadEnv(mode, process.cwd(), "VITE_").VITE_ENABLE_DANISH === "true"),
  ],
  worker: { format: "es" },
  build: {
    rolldownOptions: {
      output: {
        // Separate long-lived vendor chunks so they download in parallel and cache well.
        codeSplitting: {
          groups: [
            { name: "maplibre", test: /node_modules[\\/]maplibre-gl/ },
            { name: "supabase", test: /node_modules[\\/]@supabase/ },
            { name: "h3", test: /node_modules[\\/]h3-js/ },
            { name: "react", test: /node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/ },
          ],
        },
      },
    },
  },
}));
