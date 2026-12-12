"""Copy the charts the report uses from the project's report figures notebook.

    python tools/copy_figures.py

The report lives in the project's `report/` folder, so the project is its
parent unless another path is given. The project's
`apps/backend/ml/notebooks/04_report_figures.ipynb` draws every chart and saves
it in `apps/web/public/report/figures/`, the same images the website's
technical pages show. Rerun the notebook first after retraining.
"""

import re
import shutil
import sys
from pathlib import Path

here = Path(__file__).resolve().parents[1]
project = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else here.parent
source = project / "apps" / "web" / "public" / "report" / "figures"
target = here / "src" / "media" / "figures"
target.mkdir(parents=True, exist_ok=True)

used = set()
for chapter in (here / "src" / "chapters").glob("*.typ"):
    used.update(re.findall(r'media/figures/([\w.-]+\.png)', chapter.read_text(encoding="utf-8")))

for name in sorted(used):
    shutil.copy2(source / name, target / name)
    print("copied", name)
for stale in target.glob("*.png"):
    if stale.name not in used:
        stale.unlink()
        print("removed", stale.name)
