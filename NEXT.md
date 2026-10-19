# The `next` branch

`next` is the rebuild of Starches. It lives in the same repo as the code that live sites (Quartz, Catalina, QLD) build from, so it is fenced off. The Go module is `github.com/flaxandteal/starches/v3`, so live sites, which pin the old module path by tag, cannot pick it up by accident.

## Rules

- Never merge `next` into `master` before the per-site cut-over.
- Live fixes land on `master` and are cherry-picked forward to `next`. Never the other way round.
- The only tags allowed on `next` are `v3.0.0-next.N`. Never run `git push --tags`. `npm run verify` fails if a commit after `origin/master` carries any other tag.
- When fetching other repos (starches-builder, starches-docs), use `--no-tags`, so their `v2.0.0-alpha.*` tags do not enter this repo.
- Test a site against `next` through a local copy only, by changing the copy's import to `/v3`. Never commit to a site repo.
- There is no deploy from `next`. The CI workflow runs `npm run verify` and nothing else.
