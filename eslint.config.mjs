import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Links and forms go through the wrappers, which turn prefetching off in draft mode (PrefetchOff.client.tsx).
  {
    files: ["src/**"],
    ignores: ["src/components/ui/Link.client.tsx", "src/components/ui/Form.client.tsx"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "next/link",
              importNames: ["default"],
              message: "Use Link from '@/components/ui/Link.client'.",
            },
            {
              name: "next/form",
              importNames: ["default"],
              message: "Use Form from '@/components/ui/Form.client'.",
            },
          ],
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Sanity TypeGen output.
    "src/sanity/types.ts",
    // Workspace packages under infra/ are not part of the Next app.
    "infra/**",
    // Sanity Studio build output (`sanity build`).
    "dist/**",
    ".sanity/**",
    // Docs hold notes and one-off scripts, not app code.
    "docs/**",
    // Agent worktrees are full checkouts, .next included.
    ".claude/worktrees/**",
  ]),
]);

export default eslintConfig;
