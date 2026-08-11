# Service Layer

## Architecture

Application code depends on contracts and the registry, never on local files:

```text
Public/Admin Server Components + Route Handlers
                       |
                       v
             src/lib/services/index.ts
                /          |          \
               v           v           v
          LinkStore  AnalyticsStore  VisitTracker
               \           |           /
                  AWS Blocks adapters
                           |
                           v
                    ApiNamespace RPC
                           |
          pages / analytics / visits DistributedTables
```

`index.ts` is the single provider swap point. Components and routes must not
import `local/*`.

## Interface Reference

### `LinkStore`

`interfaces/link-store.interface.ts`

- `getConfiguration()` returns the complete page collection.
- `getPages()` returns page summaries for selectors.
- `getPage(slug)` and `getDefaultPage()` return full page records.
- `getEnabledLinks(slug?)` removes hidden links and applies display order.
- `getLinkById(pageSlug, id)` resolves a link within its page.
- `createPage(page)`, `updatePage(slug, page)`, and `deletePage(slug)` persist
  page administration. The default page cannot be deleted.

The active Blocks implementation reads and writes the pages DistributedTable.
Authenticated reads and writes are scoped to the current AuthBasic user.
Public links resolve through globally unique slug reservations.
`src/lib/config/links.json` is the development seed, and the build validator
checks it against `src/lib/config/links.schema.json`.

### `AnalyticsStore`

`interfaces/analytics-store.interface.ts`

- `query({ pageSlug, startDate, endDate, linkId, aggregation })` returns one
  page's report, aggregated by day, week, or month.
- `upsertDailySnapshot(pageSlug, point)` inserts or replaces a daily aggregate.
- `resetFromSeed()` restores bundled development analytics in the active
  provider.

`AnalyticsSummary` contains totals, trends, timeline points, top links, and
normalized referrer percentages.

### `VisitTracker`

`interfaces/visit-tracker.interface.ts`

- `track(input)` writes a `page-view`, `link-click`, or `share` event.
- `getMetrics({ pageSlug, startDate, endDate })` derives page-scoped totals,
  CTR, per-link counts, and referrers.
- `clear()` removes raw events.

Every event requires `pageSlug`. Click events also require `linkId`.

## Provider Registration

`src/lib/services/index.ts` registers the three Blocks adapters. Consumers must
continue importing from `@/lib/services`; provider-specific imports stay in
`src/lib/services/blocks/`.

The local JSON implementations remain available for reference and fallback.
Switching back requires changing only the constructors in the registry.

## AWS Blocks Storage

- Pages use owner partitions, per-user default-page configuration records, and
  global slug reservations for public routing.
- Analytics records include the page owner and use an owner index for scoped
  reset operations.
- Visit events resolve and store the public page owner, with an owner/time
  index for scoped metrics and clearing.
- Administrative methods require AuthBasic and can only access the signed-in
  user's records. Public page reads and event tracking remain unauthenticated.

## Data Expectations

Page slugs are lowercase letters, digits, and hyphens. Dates use `YYYY-MM-DD`;
event timestamps use ISO 8601 UTC. Counts are non-negative integers.

Seed data is page keyed:

```ts
interface SeedData {
  pages: Record<string, {
    daily: Array<{
      date: string;
      views: number;
      clicks: number;
      shares: number;
    }>;
    links: Array<{
      id: string;
      label: string;
      clicks: number;
      rate?: number;
    }>;
    referrers: Array<{ source: string; visits: number }>;
    trends: {
      views: number;
      clicks: number;
      clickRate: number;
      shares: number;
    };
  }>;
}
```

## Local Persistence

AWS Blocks local mocks persist under `.bb-data/`. The source-controlled JSON
files are seed inputs only. Production tables use DynamoDB through
`DistributedTable`; application code contains no raw AWS SDK calls.
