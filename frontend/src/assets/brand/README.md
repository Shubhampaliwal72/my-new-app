# Lymora brand exports

## Copy-paste prompt for Canva / the designer

Attach the original screenshot shown in this conversation when using this prompt.

```text
Prepare production-ready logo assets for my desktop LAN messenger, Lymora,
using the attached screenshot as the exact visual reference.

Keep the SAME identity: the folded, faceted orange L-shaped symbol with its
black chat-bubble section and three white dots; the same orange gradients,
proportions, typography and Lymora wordmark with its orange "o". Preserve the
original design rather than inventing a new logo. Use the original editable
artwork if available. If only the screenshot is available, explain that and
do not claim an approximate reconstruction is the original artwork.

Create SEVEN SEPARATE export-ready pages/designs, each containing just the
asset described below. Use the filename stem as each Canva design title, and
use the exact pixel dimensions specified. Do not put all assets on one sheet.

1. logo-dark.png — 1200 x 400 px
   Horizontal logo: symbol on the left, Lymora wordmark on the right, with
   the small "LAN MESSENGER" subtitle beneath the wordmark as in the reference.
   Use light lettering for display on a dark app background. Preserve the
   orange "o". The exported background must be transparent, NOT black.

2. logo-light.png — 1200 x 400 px
   The identical horizontal composition, with dark lettering for display on
   a light app background. Preserve the orange "o". Transparent background,
   NOT white. Match logo-dark's scale, alignment and padding exactly.

3. mark-dark.png — 512 x 512 px
   Only the orange L/chat symbol from the dark-mode version. No wordmark,
   subtitle, square tile or black background. Transparent background.
   Center it with approximately 8% padding on each side.

4. mark-light.png — 512 x 512 px
   Only the same L/chat symbol, using the reference's light-mode treatment.
   No wordmark, subtitle, square tile or white background. Transparent
   background. Match mark-dark's position, size and padding exactly.

5. icon.png — 1024 x 1024 px
   The square app icon with the dark rounded tile shown under APP ICONS
   (DARK) in the screenshot. Center the orange L/chat symbol inside it.
   No Lymora text, subtitle, size labels or external drop shadow. Keep the
   area outside the rounded tile transparent. This is the single desktop,
   installer and taskbar app icon; it does not switch with the app theme.

6. tray-icon.png — 32 x 32 px
   Simplified orange L/chat symbol ONLY on transparency. No tile, wordmark,
   subtitle, glow or shadow. Preserve the recognizable silhouette while
   simplifying tiny facets/details so it remains clear at 16–32 px.
   Make it legible on BOTH light and dark Windows taskbars.

7. tray-icon@2x.png — 64 x 64 px
   Exactly the same tray composition as tray-icon.png, exported at 64 x 64.
   This is the high-density version, not a different dark/light design.

Export actual PNG files at the exact requested sizes, with transparency
enabled where specified. Do not include the screenshot's presentation
backgrounds, headings, borders, dimensions, other icons or mockup scenes.
Do not stretch the artwork or simply enlarge a tiny screenshot crop.

Keep the original editable Canva sources. Optional genuine vector SVG
masters are welcome if the artwork is vector; do not wrap a raster image
in SVG or merely change a filename extension. PNG is the required delivery
format. The developer will derive Windows ICO and favicon sizes later.

Deliver all seven PNGs separately, or in a ZIP containing these filenames:
logo-dark.png
logo-light.png
mark-dark.png
mark-light.png
icon.png
tray-icon.png
tray-icon@2x.png
```

## Where to save the downloads

All paths are relative to the project root (`D:\my-projects\my-new-app`).

- First four files: `frontend/src/assets/brand/` (this folder).
- Last three files: `electron/resources/`.
- Keep Canva design titles equal to the filename stems (for example,
  `logo-dark` and `tray-icon@2x`) so downloads are easy to identify.

## Export checklist

Save the individual Canva exports here. Export each asset separately, without
the presentation board, size labels, decorative scene, or surrounding whitespace.
Use transparent PNGs; the existing artwork contains gradients and raster effects.
Do not merely rename a PNG to SVG or ICO.

| Exact filename | Canvas size | Content and use |
| --- | --- | --- |
| `logo-dark.png` | 1200 x 400 px | Horizontal symbol + Lymora wordmark, with light lettering for dark app backgrounds. Transparent background. |
| `logo-light.png` | 1200 x 400 px | Same horizontal layout, with dark lettering for light app backgrounds. Transparent background. |
| `mark-dark.png` | 512 x 512 px | Symbol only, optimized for dark app backgrounds. Transparent background. |
| `mark-light.png` | 512 x 512 px | Symbol only, optimized for light app backgrounds. Transparent background. |

Keep both versions aligned with identical canvas dimensions and padding. For
marks, keep approximately 8% transparent padding on each side. For horizontal
logos, use a tightly framed horizontal layout; avoid the large stacked showcase
layout in the reference image. The subtitle is optional because it becomes very
small in the header. SVG is welcome instead of PNG only if the original artwork
is actually vector; tell the implementer before changing these extensions.

## Desktop exports

Save native desktop assets in `electron/resources/` at the repository root,
not in this frontend folder:

| Exact filename | Canvas size | Content and use |
| --- | --- | --- |
| `icon.png` | 1024 x 1024 px | One square app icon for Windows executable, taskbar, installer and shortcuts. Symbol only, no wordmark. A designed tile background is fine; keep its outer corners transparent if rounded. |
| `tray-icon.png` | 32 x 32 px | Simplified symbol only on transparency, legible on both light and dark Windows taskbars. Avoid text, glow, shadows and fine details. |
| `tray-icon@2x.png` | 64 x 64 px | Same tray composition for high-density displays. |

The implementer can derive the multi-resolution Windows ICO (16, 24, 32, 48,
64, 128 and 256 px) and favicon from the app master. You do not need to export
every app icon size manually. The 16 px tray appearance should be checked
visually after integration. If one tray design is not legible on both taskbar
colors, provide separate light/dark tray variants before implementation.

Optional showcase artwork belongs in `docs/branding/showcase.png` (1600 x 900 px,
or the original larger resolution). It is documentation/promotion material,
not an icon used inside the app.

## Integration status

The user-supplied PNGs are integrated. `components/Brand.tsx` selects the artwork
for each theme. The horizontal logo's measured visible bounds are x=77..840,
y=57..342 on its 1200 x 400 transparent canvas. The SVG frame removes only
surrounding transparent space; it does not redraw, recolor or distort the image.
The header renders at 166 x 65 CSS pixels (150 x 59 in narrower windows), with
a slightly larger logo in setup. The symbol is used in the welcome screen.

Desktop icons have separate app and tray resolvers. Run
`npm --prefix electron run build:icons` to regenerate app/tray multi-size ICOs
and `frontend/public/favicon.ico` from the supplied PNG masters. Electron's
build also runs this step. Rebuild the frontend after changing brand assets so
its recorded source manifest and copied favicon remain current.

See `docs/BRANDING_AND_SETUP.md` at the project root for first-run permissions,
verification, screenshots, and remaining installer/runtime verification limits.
