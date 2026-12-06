# Third-party notices

DentalMedic is released under the MIT license (see [LICENSE](LICENSE)). The
projects below are redistributed inside this repository, in whole or in part,
and keep their own licenses.

## React Advanced Odontogram

- **Project:** React Advanced Odontogram
- **Upstream:** https://github.com/ZoliQua/React-Advanced-Odontogram
- **Author:** Zoltán Dul
- **Version consulted:** v2.9.0
- **License:** MIT
- **What is reused:** the tooth numbering conversions of
  `src/utils/numbering.ts` (FDI / Universal / Palmer), ported to
  [`lib/dental/numbering.ts`](lib/dental/numbering.ts).

The conversion tables were reproduced verbatim so the labels rendered by
DentalMedic match the ones produced by the upstream project; only the
formatting follows this repository's conventions.

The MIT license of the upstream project:

```
MIT License

Copyright (c) 2025-2026 Zoltán Dul

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

No artwork, fonts, stylesheet or other asset of the upstream project is
redistributed here: the vector anatomy in `components/dental-chart/` was drawn
for DentalMedic.
