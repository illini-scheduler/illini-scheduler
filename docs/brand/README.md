# Logo files

The mark is the "ili" of Illini drawn as three columns of a week timetable: the strokes are days and the orange squares
(the dots of the i's) are classes dropped into them. It is the same mark as `web/components/Logo.tsx` and
`web/app/icon.svg`. Flat colours, no gradient, and never the Block I, which is the University's trademark (this site
is unofficial; [docs/DESIGN.md](../DESIGN.md), Part 4).

| File | Use it on |
| --- | --- |
| `lockup-on-navy.svg`, `.png` | The mark and wordmark on a navy panel, ready to drop into a banner or slide |
| `lockup-white.svg`, `.png` | Mark and wordmark on a transparent background, for dark backgrounds |
| `lockup-navy.svg`, `.png` | Mark and wordmark on a transparent background, for light backgrounds |
| `mark-white.svg`, `.png` | The mark alone, for dark backgrounds |
| `mark-navy.svg`, `.png` | The mark alone, for light backgrounds |
| `icon.svg`, `.png` | The app icon: the mark on a rounded navy tile (512 and 1024 px) |
| [`web/public/illini-scheduler-icon.png`](../../web/public/illini-scheduler-icon.png) | The same icon at 512 px and 4 KB, for AI apps: ChatGPT takes PNGs up to 10 KB. The AI page links to it |

The SVGs scale to any size. The wordmark is Source Sans 3 ("Illini" bold, "Scheduler" regular), the site's font,
converted to outlines so it looks the same without the font installed. The PNGs are rendered at twice the SVG size.

| Colour | Hex | Used for |
| --- | --- | --- |
| Navy | `#13294b` | Backgrounds, the mark on light backgrounds |
| Orange | `#ff5f05` | The two dots, always |
| White | `#ffffff` | The mark and wordmark on navy |

Keep clear space around the lockup of at least the width of one column of the mark, and don't recolour the dots,
stretch the mark or set the wordmark in another font.
