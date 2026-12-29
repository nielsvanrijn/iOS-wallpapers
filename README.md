# Live Lock Screens

Animated iPhone lock screens from our own canvas effects (Topography, Bloom, Ink, Smoke and Electric, ported from `ui-vue/ui/labs/effects`). Pick an effect, a look, a lock screen arrangement (clean, or with room for widgets and the corner buttons) and an iPhone model, or tune seed, motion and colours in `tune.html`. The visitor's browser then makes the Live Photo to use as a wallpaper.

## How it works

An animated lock screen on iOS 17+ is a **Live Photo** wallpaper: a still and a short MOV that share an Apple content identifier. It plays once each time you wake the phone and rests on the still. The lock screen only accepts 60 fps movies of about a second, at most 1920 px on the long side, and plays just the frames before the still, slowed down. So a clip is 48 frames (0.8 s), each advancing the effect 5 steps, with the still on frame 30.

In the browser (`src/lib/livephoto/`):

1. `make.ts` runs the effect at the exact screen size, with fixed 1/60 s steps and seeded randomness, and encodes H.264 with WebCodecs. WebCodecs needs HTTPS.
2. `mov.ts` writes the samples into the tracks of a template movie (`template.ts`), filling in sizes, offsets and the content identifier. That template holds a working Live Photo movie's `live-photo-info` and `still-image-time` metadata tracks.
3. `files.ts` adds a JPEG still carrying the identifier in Apple maker note 17, and zips (stored) the `.pvt` folder with a `metadata.plist`. On iPhone, the Files app opens it as one Live Photo: tap its name at the top → Save to Photos. Websites can't save a Live Photo to Photos directly: the share sheet saves the two files separately.

For the site's posters and previews, `tools/render.ts` drives `src/render.ts` with Playwright (system Chrome). With `--live` it also builds Live Photos with the Swift tool (`tools/livephoto`, AVFoundation and ImageIO) and checks them with `PHLivePhoto` (`verify.swift`), for testing. That needs macOS, Google Chrome and ffmpeg. The site itself is static.

```sh
npm install
npm run render        # posters and previews → public/wallpapers (+ manifest.json)
npm run render -- --effect ink --look drops --arrangement widgets --size 1179x2556 --live --out /tmp/test
npm run dev
npm run build         # static site in dist/, deployed to GitHub Pages by .github/workflows/pages.yml
```

## Adding an effect

Port it under `src/effects/<name>/` with a `scene.ts` that implements `Scene` (`wake`, `step`, `draw`). Add its name and looks to `src/effects/catalog.ts` and register it in `src/effects/index.ts`. Then run `npm run render -- --effect <name>`.
