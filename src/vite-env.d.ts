/// <reference types="vite/client" />
// Ambient Vite client types (`import.meta.env.DEV`, …) for the `src` tree.
// `tsconfig.json` sets `types: ["node"]`, which suppresses the automatic inclusion
// of `vite/client`; this file is the opt-in that gives `src/app/main.tsx` its
// `import.meta.env` typing without widening the global `types` list.
