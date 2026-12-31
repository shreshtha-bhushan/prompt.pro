/**
 * Next.js's own preset needs typescript-eslint, which doesn't support TypeScript 7 yet
 * (typescript-eslint issue 10940). tsc checks the types; this reads the syntax with
 * Next's Babel parser and checks the rules of Next and of hooks.
 */
import nextParser from "eslint-config-next/parser";
import next from "@next/eslint-plugin-next";
import hooks from "eslint-plugin-react-hooks";

export default [
  { ignores: [".next/**", "next-env.d.ts"] },
  {
    files: ["**/*.{js,jsx,mjs,ts,tsx}"],
    plugins: { "@next/next": next, "react-hooks": hooks },
    languageOptions: {
      parser: nextParser,
      parserOptions: { requireConfigFile: false, sourceType: "module", babelOptions: { presets: ["next/babel"], caller: { supportsTopLevelAwait: true } } },
    },
    rules: {
      ...next.configs.recommended.rules,
      ...next.configs["core-web-vitals"].rules,
      ...hooks.configs.recommended.rules,
      // Advice about rendering, which older pages here don't follow yet
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/purity": "warn",
    },
  },
  // The parts of the side panel keep their latest props in a ref while they draw. They have no compiler and no
  // concurrent drawing to fear, and their tests cover it.
  { files: ["src/ui/**"], rules: { "react-hooks/refs": "warn" } },
  // bklit-ui's charts, kept as they come from its registry
  { files: ["src/components/charts/**"], rules: { "react-hooks/refs": "warn" } },
];
