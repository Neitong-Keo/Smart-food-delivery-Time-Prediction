# Smart Food Delivery Time Prediction: ML Report (Typst)

The machine learning course report for this project, by Sao Visal,
Keo Hengneitong and Rith Seyhak. The finished report is
[`ML_Report.pdf`](ML_Report.pdf); the Typst source is in `src/`.

It is built on the [CADT report template](https://github.com/salxz696969/report-template).
The formatting is the template's; the chapters follow the structure of an ML
course report instead of an internship report.

Run every command below from this `report/` folder.

## Report structure

| Pages | Content | File |
|---|---|---|
| Cover | CADT-style cover (background and ministry logo in `src/media/cover-*`), title, team, lecturers | `src/chapters/0_cover.typ` |
| I – VI | Abstract, Table of Contents, List of Figures, List of Tables, List of Abbreviations | `src/chapters/0_intro.typ` |
| 1 … | I. INTRODUCTION | `1_introduction.typ` |
| | II. LITERATURE REVIEW | `2_literature.typ` |
| | III. METHODOLOGY | `3_methodology.typ` |
| | IV. IMPLEMENTATION (with results) | `4_implementation.typ` |
| | V. CONCLUSION | `5_conclusion.typ` |
| | REFERENCES | `src/references.bib` |
| | APPENDICES | `x_appendices.typ` |

## Build

Without Docker, install [Typst 0.15](https://github.com/typst/typst/releases)
and the Times New Roman font, then:

```bash
typst compile src/report.typ out/ML_Report.pdf
typst watch src/report.typ out/ML_Report.pdf   # rebuild on every save
```

Without Fira Code installed, Typst warns about the code font and uses DejaVu
Sans Mono, which is built into Typst;
the output is otherwise the same.

`out/` is not committed. When the report changes, copy the new
`out/ML_Report.pdf` over `ML_Report.pdf` and commit it with the source. The
`Build report` GitHub workflow also builds it on every change to `report/`
and keeps the PDF as a downloadable artifact.

With Docker (the image has every font), run the scripts from Git Bash or WSL:

```bash
./scripts/body-run.sh      # out/report-body.pdf
./scripts/merge-run.sh     # out/ML_Report.pdf
```

To check the layout, render pages to PNG:
`typst compile src/report.typ "out/p{0p}.png" --ppi 100`.

## Figures

Every chart and screenshot in `src/media/` can be regenerated.

**Charts** are the Matplotlib figures drawn by the project notebook
`apps/backend/ml/notebooks/04_report_figures.ipynb`, the same images the app's
technical pages show. The notebook saves them to
`apps/web/public/report/figures/`. Copy the ones the chapters use into
`src/media/figures/`:

```powershell
python tools\copy_figures.py
```

The script copies every `media/figures/*.png` the chapters reference and
removes copies no chapter uses. After retraining, rerun the notebook, rerun
the script, then update the numbers in the text: they are written out in the
chapters, not read from the data.

**Screenshots** come from the live site,
<https://ml-final-projecct.saovisal.me>, through headless Microsoft Edge:

```powershell
python -m venv .venv-shots
.\.venv-shots\Scripts\python.exe -m pip install playwright
.\.venv-shots\Scripts\python.exe tools\take_screenshots.py src\media
.\.venv-shots\Scripts\python.exe tools\take_screenshots.py src\media --technical-only
```

The second command retakes only the two technical-page screenshots.

The predict-page screenshots use the current time, so the order time and the
predictions in them change with each run. Section 4.5.2 describes the run used
in the report.

**Diagrams** (pipeline, application flow, architecture) are drawn in Typst with
the helpers in `src/func/diagram.typ`.

## Writing rules

- Each chapter starts with `= TITLE <label>` in uppercase.
- Every figure and table uses `#figure()` with a `caption:` and a `<label>`,
  and is cited in the text with `@label`, which prints a bold **Figure X** or
  **Table X**.
- Sources go in `src/references.bib` and are cited with `@key`; they print in
  IEEE style, and only cited sources appear.
- Keep the abbreviations table in alphabetical order.
- Change spacing in the theme files, not in the chapters.
- The CADT guideline warns against AI-generated text: the team must review and
  rewrite the text in their own words.
