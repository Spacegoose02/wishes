import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([".next/**", "node_modules/**", "data/**", "next-env.d.ts", "android-app/**"]),
  {
    // The browser extension's scripts share helpers through plain <script> tags.
    files: ["browser-extension/shared.js"],
    rules: { "@typescript-eslint/no-unused-vars": "off" },
  },
  {
    rules: {
      // Store and avatar images are remote URLs we don't proxy; plain <img> is intended.
      "@next/next/no-img-element": "off",
    },
  },
]);
