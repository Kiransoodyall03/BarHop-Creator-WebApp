# Landing page assets

Drop the Figma exports here using these exact filenames — `src/pages/Landing.js`
references them via the `ASSETS` map at the top of the file. Until a file
exists, its slot renders a dashed placeholder at the same aspect ratio, so
adding the real export never shifts the layout.

| File | Used in | Aspect / notes |
| --- | --- | --- |
| `Logo.png` | **Source only — never referenced by the app.** | Transparent background. The Figma export centres a 3.6:1 wordmark on 1500×1000, so ~68% of it is padding. Drop a new revision here, then run `npm run icons`. |
| `logo-wordmark.png` | Navbar + Footer + dashboard `TopNav` | **Generated — do not hand-edit.** The tight crop of `Logo.png` (1160×321, 3.614:1). This is what `LOGO_SRC` in `src/components/ui/Decor.js` points at, and because it carries no padding the `Logo` component sizes it with a height alone. |
| `shot-venue-card.png` | Section 1 (hero) | ~424×524 (portrait). The consumer-app venue card, no surrounding slabs — the coloured slabs are drawn in CSS. |
| `shot-dashboard.png` | Section 2 | ~1000×693 (landscape). The analytics dashboard screenshot only. |
| `hero-person.png` | Section 3 | ~4:5, **transparent background** cutout. The orbit rings behind it are CSS. |
| `shot-pricing.png` | Section 4 | ~980×750. The dark 3-tier pricing panel only. |

Export the screenshots **without** the coloured offset rectangles and without
the ring/orb decorations from the comp — both are recreated in CSS
(`LAYERS` and `RINGS` in `Landing.js`) so they scale crisply.

## Replacing the logo

`Logo.png` is the only file you touch. Everything else derives from it:

```bash
npm run icons            # regenerate all five outputs
npm run icons -- --check # CI guard: exit 1 if any output is stale
```

| Generated | Where it shows |
| --- | --- |
| `assets/logo-wordmark.png` | Every in-app logo (nav, footer, dashboard) |
| `../favicon.ico` (16/32/48) | Browser tab |
| `../logo192.png`, `../logo512.png` | PWA install + Android home screen |
| `../apple-touch-icon.png` (180) | iOS home screen |

The square icons are flattened onto **white**, not left transparent — the
wordmark's type is `#033947`, and iOS composites `apple-touch-icon` onto black,
which would erase it. They inset the mark to 76% width so the one file survives
Android's maskable-icon circle crop without clipping the "B" or the glass.

**A 3.6:1 wordmark cannot read at 16px.** The favicon is legible as a
colour-and-shape signature, not as the word "BarHop". Fixing that properly means
a dedicated square glyph (the spilled glass alone is the obvious candidate) —
add it as `Icon.png` and give the generator a second source.
