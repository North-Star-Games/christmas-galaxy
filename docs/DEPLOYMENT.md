# Deployment

The game is served by the Cloudflare Worker **`christmas-galaxy`** as **static assets only**: there is no Worker script.
Configuration is in `wrangler.jsonc`, which points the worker at the `dist/` build.

## Pipeline (`.github/workflows/ci.yml`)

| Job       | Runs on                                 | What it does                                                                                                                     |
| --------- | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `check`   | every push and pull request             | `npm ci`, lint, format check, unit tests, build, end-to-end tests; uploads `dist/`                                               |
| `preview` | pull requests from this repository      | uploads a preview version of the worker (`wrangler versions upload`) with the alias `pr-<number>`; the URL is in the job summary |
| `deploy`  | pushes to `main`, manual runs on `main` | deploys the tested `dist/` with `wrangler deploy` (the `production` environment)                                                 |

`deploy` and `preview` reuse the exact build that `check` tested. A preview never changes what players get.

## Cloudflare setup

The repository needs:

- the secret **`CLOUDFLARE_API_TOKEN`**: an API token allowed to edit the `christmas-galaxy` worker
  (Workers Scripts: Edit);
- the variable **`CLOUDFLARE_ACCOUNT_ID`**: the Cloudflare account that owns the worker.

Both are set under _Settings → Secrets and variables → Actions_. Preview URLs require them as well, and need preview
URLs enabled on the worker (`"preview_urls": true` in `wrangler.jsonc` does this on the next deploy).

## Headers and caching

`public/_headers` is applied by Cloudflare to the static assets: the page, `sw.js` and the manifest are always
revalidated (`no-cache`), so a deploy reaches players on their next load; icons are cached for a day. The service
worker keeps an offline copy per build.

## Releasing

Merge to `main`. The `deploy` job publishes the build within a couple of minutes. To redeploy without a change, run
the **CI/CD** workflow manually on `main` (_Actions → CI/CD → Run workflow_).

To roll back, revert the change on `main`, or pick an earlier version in the Cloudflare dashboard (_Workers →
christmas-galaxy → Deployments_).

## Deploying by hand

```sh
export CLOUDFLARE_API_TOKEN=…  CLOUDFLARE_ACCOUNT_ID=…
npm run deploy            # build + wrangler deploy
npx wrangler deploy --dry-run   # check the configuration without uploading
```
