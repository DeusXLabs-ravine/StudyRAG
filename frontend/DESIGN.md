# StudyRAG web design system

Source of truth: the 2026-12 redesign mockups (`*.dc.html`). Register: product.

## Color
| Role | Value | Tailwind |
|---|---|---|
| Ink (text, dark buttons, rail) | `#0B1220` | `ink`, `gray-900` |
| Canvas behind the sheet | `#E9EEF2` | `canvas` |
| Sheet | `#FFFFFF` | `white` |
| Soft fill (pills, segmented track) | `#F1F4F7` | `gray-100` |
| Tile fill | `#F3F5F8` | `tile` |
| Border | `#E6EAF0` | `line`, `gray-200` |
| Secondary text | `#5B6576` | `gray-500` |
| Faint text | `#8C96A8` | `gray-400` |
| Primary action | `#0284C7` | `sky-600` |
| Accent (progress, selection) | `#0EA5E9` | `sky-500` |
| Selected fill / chip | `#F0F9FF` / `#075985` | `sky-50` / `sky-800` |
| Destructive | `#B42318` | `danger` |

One accent only. `violet/purple/indigo/blue` are aliased to the sky ramp; do not add new hues
or decorative gradients.

## Type
- Outfit: all UI. Weights 400/500/600/700.
- Archivo at `font-stretch: 125%`, weight 800: page titles (`title-xl`, `title-page`),
  section titles (`title-section`, 115%), big numbers (`numeral`). Never for body or buttons.
- Kalam: the lesson board only.
- Sizes: 11, 12, 13 (default UI), 14, 15, 18, 28, 40. Sentence case; no tracked-uppercase eyebrows.

## Shape and layout
- Shell: 12px canvas gutter, 64px ink rail (radius 20), white sheet (radius 22).
- Page: `.page` (28px side padding, 24px section gap).
- Radius: cards 16-18, inputs 10, controls fully round.
- Flat. Borders and tint fills separate things; shadows only on popovers and the composer.

## Components
`src/components/ui/kit.jsx` and the classes in `index.css`:
`.btn(-primary|-ink|-soft|-outline|-sm|-lg|-icon)`, `.card`, `.card-link`, `.card-tile`,
`.field`, `.chip`, `.bar`, `<Segmented>`, `<Toggle>`, `<Progress>`, `<PageHeader>`.
Icons: lucide-react, stroke 2. The Sage mark is `<SageMark>`.

## Motion
- Ease out `cubic-bezier(0.23, 1, 0.32, 1)`. UI feedback 140-220ms, entrances 360ms.
- Entrances: `.rise`, `.stagger`. Shared-element pill: framer `layoutId` (Segmented, Rail).
- Press: automatic 0.97 scale on buttons.
- Transform and opacity only. Reduced motion (OS or in-app setting) keeps fades, drops movement.
