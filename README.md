# Football Owner

Football franchise ownership and league simulation, 1890 to the present. Vue 3 + TypeScript + Pinia, built to run in a Capacitor WebView later (hash routing, IndexedDB saves, no Node-only APIs in `src`).

Design docs live in the Football Owner project; start with `README.txt` and *Detail - Owner Interaction & Personnel Management*. The port plan from the first draft is in *Rebuild - File Inventory.md*.

## Commands

```sh
npm install
npm run dev         # dev server
npm run test        # vitest
npm run type-check
npm run lint
npm run build
```

## Layout

```
src/
  assets/       styles, images
  components/   ui kit, charts, layout (MainScreen), help
  engine/       pure simulation code, no Vue; util/ holds rng, normal, interpolate
  help/         help and tutorial topics
  router/
  services/     storage (IndexedDB saves, settings)
  stores/       Pinia stores
  types/        shared types; types/game.ts is the save contract
  utils/        formatting
  views/        screens
```
