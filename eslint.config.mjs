import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Local Playwright output (gitignored): its bundled trace viewer is minified JS that fails
    // lint with ~3000 problems after any local test run.
    "playwright-report/**",
    "test-results/**",
  ]),
]);

export default eslintConfig;
