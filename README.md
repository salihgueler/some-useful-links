# Some Useful Links

A multi-page LinkTree-style Next.js application backed by AWS Blocks. Every
page has its own slug, links, appearance, analytics, public share card, and
authenticated admin tools.

## Setup

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The `predev` hook validates
the source page collection before AWS Blocks starts its local backend and
proxies Next.js through the same port.

Populate the local Blocks tables explicitly when needed:

```bash
npm run seed
```

The backend also initializes the bundled development pages and analytics on
first access when the local tables are empty.

Production verification:

```bash
npm run build
npm start
```

## Pages and URLs

The sample configuration includes:

- `/` for the default `home` page
- `/reinvent2026` for the re:Invent field guide

Create another page with the plus button in the admin header. Its slug becomes
the public URL, for example `someusefullinks.com/team-reading`.

Each page has scoped admin routes:

```text
/admin/:slug/links
/admin/:slug/analytics
/admin/:slug/appearance
/admin/:slug/share
```

The page selector switches between collections without losing the active admin
section.

## Admin Tools

Start at [http://localhost:3000/admin](http://localhost:3000/admin). The app
redirects to the signed-in user's default collection.

- **Links:** edit page identity, add/remove links, set visibility, and reorder.
- **Analytics:** page-scoped totals, chart, top links, and referrers.
- **Appearance:** edit five color tokens and choose raised, flat, or outline
  link buttons with a live preview.
- **Share card:** preview, download a 1200x630 PNG, or copy the canonical URL.

Admin routes use AWS Blocks `AuthBasic`. Open `/admin` and create the first
local account or sign in with an existing account. Sessions use an HTTP-only
cookie and protected service methods validate it in the Blocks API. Each
account owns an isolated set of collections, analytics, and visit metrics;
public collection URLs remain globally unique and readable without signing in.

## Edit Configuration Directly

`src/lib/config/links.json` remains the source-controlled development seed.
Agents can edit it and rerun the seed:

1. Keep the `$schema` reference to `links.schema.json`.
2. Add or modify a page under `pages`.
3. Keep page slugs globally unique and link IDs unique within each page.
4. Run `npm run validate:links`.
5. Run `npm run seed`.

Each page requires `slug`, `meta`, `appearance`, and one or more `links`.
Set a link's `enabled` field to `false` to retain it without rendering it.

## AWS Blocks Backend

Application code accesses AWS Blocks only through interfaces in
`src/lib/services/interfaces` and the registry in `src/lib/services/index.ts`.

- Backend and API: `aws-blocks/index.ts`
- Local mock persistence: `.bb-data/`
- Page seed: `src/lib/config/links.json`
- Analytics seed: `src/lib/services/local/data/seed-data.json`
- Provider adapters: `src/lib/services/blocks/`

The local JSON service implementations remain under `src/lib/services/local/`
as fallback documentation and are no longer registered. See
`src/lib/services/README.md` for the provider contract.

AWS workflows:

```bash
npm run sandbox
npm run sandbox:destroy
npm run deploy
npm run destroy
```

Sandbox and deployment commands require configured AWS credentials. Production
deployment includes Next.js SSR hosting through Blocks Hosting.

## Rendering

- `/` and `/:slug`: dynamic SSR with small client islands for tracking/sharing
- `/admin/:slug/*`: dynamic SSR with focused client editors and charts
- Share cards: Canvas API plus QRCode, generated entirely in the browser
- Font: Manrope through `next/font/google`

No cloud SDK, deployment descriptor, or external API is required.
