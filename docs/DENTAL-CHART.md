# Dental chart

How the odontogram of DentalMedic is built, which clinical rules it applies
and where the code lives.

## Decision: adaptation, not substitution

The chart was evaluated against
[React Advanced Odontogram](https://github.com/ZoliQua/React-Advanced-Odontogram)
(v2.9.0, MIT, by Zoltán Dul) — a full odontogram with 81 000 lines of
TypeScript, 17 locales, ~3.9 MB of embedded fonts, a 96 KB stylesheet with its
own design tokens, a FHIR layer and a 3.8 MB set of measured tooth SVGs driven
by a `data-active` activation engine.

Three options were compared:

| Option                     | Benefit                                    | Cost / risk                                                                                                                                                                                                           | Verdict    |
| -------------------------- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| **Substitution** (embed)   | Complete feature set, perio charting       | 81 k lines, own CSS engine and fonts, Vite-only asset pipeline (`?raw`), a different data model (`ToothRecord` + clinical axes) than `DentalChartEntry`, Next 16 + Tailwind 4 incompatibility risk, 3.8 MB of artwork | Rejected   |
| **Adaptation** (port)      | Reuse the clinical logic and the numbering | Requires isolating the portable parts from the coupled ones                                                                                                                                                           | **Chosen** |
| **Enhancement** (in place) | New anatomy, surface charting, DMFT index  | Contained in `lib/dental/` and `components/dental-chart/`, no schema change                                                                                                                                           | **Chosen** |

The substitution was rejected because it would have replaced a working,
translated, tested chart with a 3.8 MB dependency whose data model does not
fit `DentalChartEntry`, in a clinic application where the chart is used on
every patient record.

What was actually ported is the part that is genuinely portable and
clinically valuable — the tooth numbering conversions — plus new work written
for DentalMedic in its own idiom (Tailwind, shadcn, next-intl).

## Layout

| Path                                        | Contents                                                                |
| ------------------------------------------- | ----------------------------------------------------------------------- |
| `lib/dental/numbering.ts`                   | FDI / Universal / Palmer conversions (ported from the Odontogram, MIT)  |
| `lib/dental/teeth.ts`                       | Tooth model: arches, quadrants, classes, surfaces, mesial side          |
| `lib/dental/dmft.ts`                        | WHO DMFT index                                                          |
| `lib/dental/chart-summary.ts`               | Per-tooth aggregation and the summary numbers                           |
| `components/dental-chart/tooth-shapes.ts`   | Vector anatomy of the permanent dentition (pure geometry)               |
| `components/dental-chart/tooth-anatomy.tsx` | `ToothAnatomy` (facial view) and `SurfacePicker` (chewing surface)      |
| `components/dental-chart/dental-chart.tsx`  | The chart itself: notation switcher, chart, summary, DMFT panel, dialog |
| `components/dental-chart/tooth-picker.tsx`  | The same odontogram reduced to a tooth picker (treatment editor)        |
| `tests/unit/dental-*.test.ts`               | Unit tests of every calculation                                         |

## One odontogram

The app used to carry a **second** odontogram under `components/treatments/`: a
plain grid of buttons that read a shape the dental-chart API never returned (a
comma-joined `surfaces` string instead of the five surface columns) and offered
`EXTRACTION_NEEDED`, a condition the database enum does not have. It never
showed the recorded findings, and it drew teeth that looked nothing like the
chart on the patient record.

That implementation was removed. The odontogram is now a single thing:

- `components/dental-chart/dental-chart.tsx` — the chart on the patient record;
- `components/dental-chart/tooth-picker.tsx` — the same anatomy, the same data
  source (`/api/dental-chart`) and the same condition colours, reduced to what
  the treatment editor needs: picking the teeth a treatment applies to.

`tests/unit/dental-chart-standard.test.ts` fails if the old implementation
comes back.

## Validation against the upstream

The adaptation was validated against the upstream project itself, not only by
reading it.

**The upstream's own suite.** React Advanced Odontogram v2.9.0 (commit
`98b96cb`) was installed as-is — its repository was not modified — and its test
suite was run:

```
Test Files  243 passed | 1 skipped (244)
Tests       2414 passed | 2 skipped (2416)
```

No failures. The project is a sound baseline.

**Differential comparison of the numbering.** The ported `toLabel()` was run
side by side with the upstream implementation over the whole FDI space (0–99),
the three numbering systems, and a set of malformed inputs (floats, numeric
strings, `NaN`, `Infinity`, whitespace, empty). **439 cases, zero
divergences** — the tables were reproduced verbatim, so the labels DentalMedic
prints are the labels the upstream project prints.

**What is DentalMedic's own work.** The upstream has no DMFT index, no summary
panel and no vector anatomy for the facial view; these were written for
DentalMedic and are covered by `tests/unit/dental-*.test.ts`.

**One deliberate difference.** The upstream stores a milk tooth under its
permanent number and remaps it for display (`getDisplayedToothNumber()`), because
its state engine keys everything by the permanent number. DentalMedic stores
primary teeth under their own FDI numbers (`PRIMARY_TEETH`), so no remap is
needed; the conversion tables are the same.

## Two gaps closed in 3.5.0

**Colours.** `ABSCESS` and `PERIODONTAL` were offered by the chart but had no
swatch and no fill: the legend showed them without a square and a tooth
charted with them came out green, like a healthy one. Both now have a colour
of their own, and `tests/unit/dental-chart-conditions.test.ts` fails if any
condition is ever offered without one.

**Primary teeth.** The API accepted only the permanent dentition
(`11-18, 21-28, 31-38, 41-48`), even though the numbering module and the data
model handle the primary one. It now accepts the twenty deciduous teeth
(`51-55, 61-65, 71-75, 81-85`) as well, and the summary reports findings on
them separately (`primaryTeeth`) — the WHO index covers the permanent
dentition only, so counting a deciduous tooth there would distort it, but the
finding must not disappear from the record either.

The chart grid still draws the permanent dentition; a dentition switch is the
next step (see _Out of scope_).

## Data model

**No Prisma schema change was made**, so no migration runs against a live
database. `DentalChartEntry` already stores the five charting surfaces
(`mesial`, `distal`, `occlusal`, `buccal`, `lingual`) as booleans, the
condition, the severity and the dates, and the API already scopes the queries
to the authenticated `hospitalId`.

The chart renders the 32 permanent teeth. The numbering module covers the 20
primary teeth too, and since 3.5.0 the API records them as well; the grid
still draws the permanent dentition only.

## Surfaces

The five surfaces are stored as booleans and are charted on the **chewing
surface** of the tooth — the standard clinical diagram:

- **mesial / distal** — the proximal faces;
- **occlusal** — the chewing surface, named **incisal** for incisors and
  canines;
- **buccal** — the outer face, named **facial** (labial) for incisors and
  canines;
- **lingual** — the inner face, named **palatal** in the maxilla.

The localized name of each surface depends on the tooth
(`getSurfaceNameKey()`), so an upper incisor is charted as _incisal / facial /
palatal_ and a molar as _occlusal / buccal / palatal_.

In the facial view of the chart the mesial and distal strips and the chewing
edge are highlighted; the lingual surface is not visible from the front and is
charted through the picker.

## Notation

The chart stores FDI numbers. The notation switcher only changes the **label**
rendered under each tooth:

| System    | Example (FDI 14) | Example (FDI 55) |
| --------- | ---------------- | ---------------- |
| FDI       | `14`             | `55`             |
| Universal | `5`              | `A`              |
| Palmer    | `UR-4`           | `UR-E`           |

The Universal sequence for the primary dentition runs around the arch like the
permanent one: `A` is the upper right second molar and `E` the upper right
central incisor. Palmer labels the primary teeth from the midline outwards, so
`51` is `UR-A`.

## DMFT index

The panel under the chart shows the WHO caries metric, computed from the
current state of every tooth:

- **D** — decayed: an active caries finding;
- **M** — missing: the tooth is absent (extracted, lost, or replaced by an
  implant — the natural tooth is gone either way);
- **F** — filled: a permanent restoration.

Rules:

- each tooth contributes to **at most one** component, with the precedence
  missing > decayed > filled;
- third molars are excluded (WHO), so the index covers 28 teeth; the panel
  states the number of teeth it was computed over;
- crowns, veneers and root-canal treatments are **not** counted as "filled":
  WHO's F component covers restorations only. They are still reported by the
  summary cards;
- the components are broken down per quadrant.

The score is banded for orientation only (0 / 1-3 / 4-6 / ≥ 7); this is a
descriptive banding of the score, **not** a validated caries-risk model.

## Summary numbers

The summary counts **distinct teeth**, following the condition displayed on
the tooth (the most significant active finding). The previous implementation
counted _entries_, so a tooth with two caries findings was counted twice.

## Accessibility

The chewing-surface diagram is keyboard operable: every region is a
`role="checkbox"` with an `aria-label` and reacts to <kbd>Space</kbd> and
<kbd>Enter</kbd>.

## Out of scope

**Periodontal charting** (probing depths, bleeding on probing, clinical
attachment level, furcation, mobility, staging and grading) is not part of
this work. It needs a new model — six sites per tooth — and therefore a
migration on a live database, which is a decision of its own. The Odontogram
implements the 2017 classification; when that phase starts, the reference is
the same project, but the data model has to be extended first.
