# tech-demos

Daily tech demos from X bookmarks, collected in one sticky monorepo.

Each pick is a self-contained Bun app under `apps/<slug>/`. From that directory, run:

```sh
bun install && bun run dev
```

Cloud agents plan the work, then open a pull request that adds or updates only that app. Every PR must include at least one screenshot and at least one video of the running app.

## Live demos

Every app is deployed as a static build to a single Cloudflare Pages project on each push to `main`:

- Index of all demos: https://patflynn-tech-demos.pages.dev/
- Each app: `https://patflynn-tech-demos.pages.dev/<slug>/` (e.g. [/remotion-bookmark-reel/](https://patflynn-tech-demos.pages.dev/remotion-bookmark-reel/), [/hermes-approval-desk/](https://patflynn-tech-demos.pages.dev/hermes-approval-desk/))

(The Pages project is `patflynn-tech-demos` — the bare `tech-demos.pages.dev` subdomain belongs to an unrelated project.)

Server-backed features (MP4 rendering, live agent bridges) are disabled on the hosted builds with a note — run the app locally with `bun install && bun run dev` for the full experience. See `.github/workflows/deploy-pages.yml` and `scripts/build-pages.ts`; deploys need the `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repo secrets and are skipped with a notice when they're missing.
