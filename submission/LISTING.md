# Listing Entry for `docs/agentic_websites.md`

Add this row to the table in `https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/agentic_websites.md` (do **not** open a PR automatically — run manually when ready):

```markdown
| Before You Spray | https://before-you-spray.vercel.app/before_you_spray | Farmer spray-window coordinator that checks three independent beekeeper sites using coarse 5×5 km cell blocks and Open-Meteo wind forecasts without sharing exact hive or field coordinates. Includes a local in-browser generator for new conformant apiary sites. |
| Ada's Apiary (demo peer) | https://ada-bees.vercel.app/ada_bees | Fictional independent apiary publishing coarse 3×3 notice cells and an after-sunset + 30 min timing rule. |
| Tomas's Clover & Hive (demo peer) | https://tomas-bees.vercel.app/tomas_bees | Fictional independent apiary publishing coarse 3×3 notice cells and a 24-hour advance notice rule. |
| June's Ridge Apiaries (demo peer) | https://june-bees.vercel.app/june_bees | Fictional independent east-ridge apiary publishing coarse 3×3 notice cells and a sunset cutoff with 12-hour notice. |
```

## Manual Pull Request Commands

```bash
git clone https://github.com/<your-github-username>/agentic-web.git
cd agentic-web
git remote add upstream https://github.com/cognizant-ai-labs/agentic-web.git
git fetch upstream
git checkout -b add-before-you-spray upstream/main
# Edit docs/agentic_websites.md and paste the row(s) above
git add docs/agentic_websites.md
git commit -m "Add Before You Spray to agentic websites list"
git push -u origin add-before-you-spray
# Open PR on GitHub UI targeting cognizant-ai-labs/agentic-web:main
```
