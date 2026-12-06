# Fontex

Variable font explorer: Svelte 5, TypeScript, Vite. Overview:
`README.md`.

## Workflow

- Before a PR: `npm run build` (runs `svelte-check`) and `npm test`
  pass.
- Check UI changes in a real browser, in both themes.
- Build UI from `src/ui/`: its tokens, icons and components, one
  component per job.
- `~/public/fontex` links to the main checkout's `dist/`. Rebuild
  there after a merge.
