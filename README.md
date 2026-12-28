# Live Lock Screens

Animated iPhone lock screens from our own canvas effects (Topography, Bloom, Ink and Smoke, ported from `ui-vue/ui/labs/effects`: topography, petals and ink-smoke). Pick an effect, a look, a lock screen arrangement (clean, or with room for widgets and the corner buttons) and an iPhone model, and download a Live Photo to use as a wallpaper.

## How it works

An animated lock screen on iOS 17+ is a **Live Photo** wallpaper: a still HEIC and a short MOV that share an Apple content identifier. It plays once each time you wake the phone and rests on the still.

1. `src/render.ts` runs an effect in a page at the exact screen size, keeping the areas from `src/lib/layout.ts` calm, with fixed 1/60 s steps and seeded randomness.
2. `tools/render.ts` drives that page with Playwright (system Chrome), saves 60 PNG frames per wallpaper (1 s at 60 fps), then calls the Swift tool.
3. `tools/livephoto/main.swift` (AVFoundation and ImageIO) encodes H.264 at most 1920 px on the long side (larger movies show "Motion Not Available" on the Lock Screen; the still keeps full resolution) and writes the content identifier. It copies the `live-photo-info` and `still-image-time` metadata tracks from `tools/template/live-photo-meta.mov`, which holds the metadata tracks of a real, working wallpaper Live Photo with no image data. It then writes the HEIC still with the same identifier in maker note 17.
4. `tools/livephoto/verify.swift` checks each pair with `PHLivePhoto`, Photos' own loader.
5. The pair and a `metadata.plist` go in a `.pvt` folder, zipped (stored) into `.build/release/`. The downloads are too large for the repo, so `npm run release` uploads them to the `wallpapers` GitHub release, which the manifest links to; posters, previews and `manifest.json` stay in `public/wallpapers`. On iPhone, the Files app opens it as one Live Photo; tap its name at the top → Save to Photos. Websites can't save a Live Photo to Photos directly: the share sheet saves the two files separately.

Rendering needs macOS (Swift, AVFoundation), Google Chrome and ffmpeg. The site itself is static.

```sh
npm install
npm run render        # all effects × variants × arrangements × screen sizes → .build/release + public/wallpapers/manifest.json
npm run release       # upload .build/release to the GitHub release (needs write access with gh)
npm run render -- --effect ink --look sumi --arrangement widgets --size 1206x2622
npm run dev
npm run build         # static site in dist/, deployed to GitHub Pages by .github/workflows/pages.yml
```

## Adding an effect

Port it under `src/effects/<name>/` with a `scene.ts` that implements `Scene` (`wake`, `step`, `draw`). Add its name and looks to `src/effects/catalog.ts` and register it in `src/effects/index.ts`. Then run `npm run render -- --effect <name>`.
