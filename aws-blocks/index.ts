import { createHash, randomUUID } from "node:crypto";
import {
  ApiError,
  ApiNamespace,
  AuthBasic,
  DistributedTable,
  DistributedTableErrors,
  Scope,
  isBlocksError,
} from "@aws-blocks/blocks";
import { z } from "zod";
import linksSeedInput from "../src/lib/config/links.json";
import analyticsSeedInput from "../src/lib/services/local/data/seed-data.json";
import type {
  LinkConfiguration,
  PageConfiguration,
} from "../src/lib/config/links.types";
import type {
  AnalyticsPoint,
  AnalyticsQuery,
  AnalyticsSummary,
} from "../src/lib/services/interfaces/analytics-store.interface";
import type {
  TrackVisitInput,
  VisitEvent,
  VisitMetrics,
  VisitMetricsQuery,
} from "../src/lib/services/interfaces/visit-tracker.interface";

const scope = new Scope("sul");
const auth = new AuthBasic(scope, "auth", {
  sessionDuration: 86400,
  passwordPolicy: {
    minLength: 8,
    requireDigits: true,
    requireLowercase: true,
  },
});

export const authApi = auth.createApi();

const SYSTEM_OWNER_ID = "__system__";
const PLATFORM_COLLECTION = "CONFIG";
const SLUG_COLLECTION = "SLUG";

const colorSchema = z.string().regex(/^#[0-9a-f]{6}$/i);
const linkSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  label: z.string().min(1).max(40),
  caption: z.string().max(60).optional(),
  url: z.string().url(),
  icon: z.object({
    emoji: z.string().min(1).max(2),
    backgroundColor: colorSchema.optional(),
  }),
  enabled: z.boolean().optional(),
  order: z.number().int().nonnegative().optional(),
});
const pageSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]{2,48}$/),
  meta: z.object({
    title: z.string().min(1).max(56),
    subtitle: z.string().max(80),
    url: z.string().url(),
    avatar: z.string().optional(),
  }),
  appearance: z.object({
    primaryColor: colorSchema,
    headerColor: colorSchema,
    backgroundColor: colorSchema,
    accentColor: colorSchema,
    logoColor: colorSchema,
    buttonStyle: z.enum(["raised", "flat", "outline"]),
  }),
  links: z.array(linkSchema).min(1).max(20),
});
const linkConfigurationSchema = z.object({
  $schema: z.string().optional(),
  defaultSlug: z.string().regex(/^[a-z0-9-]+$/),
  pages: z.array(pageSchema).min(1).max(50),
});

const pageRecordSchema = z.discriminatedUnion("recordType", [
  z.object({
    collection: z.literal(PLATFORM_COLLECTION),
    key: z.literal("ROOT"),
    recordType: z.literal("CONFIG"),
    defaultSlug: z.string(),
    schemaRef: z.string().optional(),
  }),
  z.object({
    collection: z.string(),
    key: z.literal("CONFIG"),
    recordType: z.literal("USER_CONFIG"),
    ownerId: z.string(),
    defaultSlug: z.string(),
    schemaRef: z.string().optional(),
  }),
  z.object({
    collection: z.string(),
    key: z.string(),
    recordType: z.literal("PAGE"),
    ownerId: z.string().default(SYSTEM_OWNER_ID),
    page: pageSchema,
    position: z.number().int().nonnegative(),
    version: z.number().int().positive(),
    seedSourceSlug: z.string().optional(),
  }),
  z.object({
    collection: z.literal(SLUG_COLLECTION),
    key: z.string(),
    recordType: z.literal("SLUG"),
    ownerId: z.string(),
  }),
]);

const analyticsPointSchema = z.object({
  date: z.string(),
  views: z.number().int().nonnegative(),
  clicks: z.number().int().nonnegative(),
  shares: z.number().int().nonnegative(),
});
const analyticsRecordBase = {
  pageSlug: z.string(),
  recordKey: z.string(),
  ownerId: z.string(),
  ownerRecordKey: z.string(),
  allRecords: z.literal("ANALYTICS"),
  globalKey: z.string(),
};
const analyticsRecordSchema = z.discriminatedUnion("recordType", [
  z.object({
    ...analyticsRecordBase,
    recordType: z.literal("DAY"),
    date: z.string(),
    views: z.number().int().nonnegative(),
    clicks: z.number().int().nonnegative(),
    shares: z.number().int().nonnegative(),
  }),
  z.object({
    ...analyticsRecordBase,
    recordType: z.literal("LINK"),
    id: z.string(),
    label: z.string(),
    clicks: z.number().int().nonnegative(),
    rate: z.number().nonnegative().optional(),
  }),
  z.object({
    ...analyticsRecordBase,
    recordType: z.literal("REFERRER"),
    source: z.string(),
    visits: z.number().int().nonnegative(),
  }),
  z.object({
    ...analyticsRecordBase,
    recordType: z.literal("TREND"),
    views: z.number(),
    clicks: z.number(),
    clickRate: z.number(),
    shares: z.number(),
  }),
]);

const visitRecordSchema = z.object({
  pageSlug: z.string().min(1),
  eventKey: z.string(),
  ownerId: z.string(),
  ownerEventKey: z.string(),
  allEvents: z.literal("EVENT"),
  globalEventKey: z.string(),
  id: z.string(),
  type: z.enum(["page-view", "link-click", "share"]),
  linkId: z.string().optional(),
  timestamp: z.string(),
  referrer: z.string().optional(),
  userAgent: z.string().optional(),
});

const analyticsSeedSchema = z.object({
  pages: z.record(
    z.string(),
    z.object({
      daily: z.array(analyticsPointSchema),
      links: z.array(
        z.object({
          id: z.string(),
          label: z.string(),
          clicks: z.number().int().nonnegative(),
          rate: z.number().nonnegative().optional(),
        }),
      ),
      referrers: z.array(
        z.object({
          source: z.string(),
          visits: z.number().int().nonnegative(),
        }),
      ),
      trends: z.object({
        views: z.number(),
        clicks: z.number(),
        clickRate: z.number(),
        shares: z.number(),
      }),
    }),
  ),
});

const pageSeed = linkConfigurationSchema.parse(linksSeedInput);
const analyticsSeed = analyticsSeedSchema.parse(analyticsSeedInput);

export const pagesTable = new DistributedTable(scope, "pages", {
  schema: pageRecordSchema,
  key: { partitionKey: "collection", sortKey: "key" },
  readValidation: "strict",
});

export const analyticsTable = new DistributedTable(scope, "analytics", {
  schema: analyticsRecordSchema,
  key: { partitionKey: "pageSlug", sortKey: "recordKey" },
  indexes: {
    allByKey: { partitionKey: "allRecords", sortKey: "globalKey" },
    byOwnerKey: { partitionKey: "ownerId", sortKey: "ownerRecordKey" },
  },
  readValidation: "strict",
});

export const visitsTable = new DistributedTable(scope, "visits", {
  schema: visitRecordSchema,
  key: { partitionKey: "pageSlug", sortKey: "eventKey" },
  indexes: {
    allByTime: { partitionKey: "allEvents", sortKey: "globalEventKey" },
    byOwnerTime: { partitionKey: "ownerId", sortKey: "ownerEventKey" },
  },
  readValidation: "strict",
});

type PageRecord = z.infer<typeof pageRecordSchema>;
type PageDataRecord = Extract<PageRecord, { recordType: "PAGE" }>;
type UserConfigRecord = Extract<PageRecord, { recordType: "USER_CONFIG" }>;
type AnalyticsSeed = z.infer<typeof analyticsSeedSchema>;
type AnalyticsRecord = z.infer<typeof analyticsRecordSchema>;
type VisitRecord = z.infer<typeof visitRecordSchema>;

const isoDatePattern = /^\d{4}-\d{2}-\d{2}$/;

function ownerCollection(ownerId: string): string {
  return `USER#${ownerId}`;
}

function pageKey(slug: string): string {
  return `PAGE#${slug}`;
}

function isConditionalFailure(error: unknown): boolean {
  return isBlocksError(
    error,
    DistributedTableErrors.ConditionalCheckFailed,
  );
}

function assertDate(value: string | undefined, name: string): void {
  if (!value) return;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (
    !isoDatePattern.test(value) ||
    Number.isNaN(parsed.valueOf()) ||
    parsed.toISOString().slice(0, 10) !== value
  ) {
    throw new ApiError(`${name} must use YYYY-MM-DD format`, 400, {
      name: "InvalidDateException",
    });
  }
}

function assertPage(page: PageConfiguration): PageConfiguration {
  const parsed = pageSchema.safeParse(page);
  if (!parsed.success) {
    throw new ApiError(parsed.error.issues[0]?.message ?? "Invalid page", 400, {
      name: "InvalidPageException",
    });
  }
  const ids = parsed.data.links.map((link) => link.id);
  if (new Set(ids).size !== ids.length) {
    throw new ApiError("Link IDs must be unique within a page", 400, {
      name: "DuplicateLinkException",
    });
  }
  return parsed.data;
}

function analyticsRecord(
  ownerId: string,
  pageSlug: string,
  record: Omit<
    AnalyticsRecord,
    | "pageSlug"
    | "ownerId"
    | "ownerRecordKey"
    | "allRecords"
    | "globalKey"
  >,
): AnalyticsRecord {
  return analyticsRecordSchema.parse({
    ...record,
    pageSlug,
    ownerId,
    ownerRecordKey: `${pageSlug}#${record.recordKey}`,
    allRecords: "ANALYTICS",
    globalKey: `${ownerId}#${pageSlug}#${record.recordKey}`,
  });
}

async function putInBatches<T>(
  values: T[],
  putBatch: (batch: T[]) => Promise<void>,
): Promise<void> {
  for (let index = 0; index < values.length; index += 25) {
    await putBatch(values.slice(index, index + 25));
  }
}

async function deleteInBatches<T>(
  values: T[],
  deleteBatch: (batch: T[]) => Promise<void>,
): Promise<void> {
  for (let index = 0; index < values.length; index += 25) {
    await deleteBatch(values.slice(index, index + 25));
  }
}

async function listPageRecords(ownerId: string): Promise<PageDataRecord[]> {
  const collection = ownerCollection(ownerId);
  const records = await Array.fromAsync(
    pagesTable.query({
      where: {
        collection: { equals: collection },
        key: { beginsWith: "PAGE#" },
      },
    }),
  );
  return records
    .map((record) => pageRecordSchema.parse(record))
    .filter(
      (record): record is PageDataRecord =>
        record.recordType === "PAGE" && record.ownerId === ownerId,
    )
    .sort((a, b) => a.position - b.position);
}

async function getOwnedPageRecord(
  ownerId: string,
  slug: string,
): Promise<PageDataRecord | null> {
  const record = await pagesTable.get({
    collection: ownerCollection(ownerId),
    key: pageKey(slug),
  });
  const parsed = record ? pageRecordSchema.parse(record) : null;
  return parsed?.recordType === "PAGE" && parsed.ownerId === ownerId
    ? parsed
    : null;
}

async function reserveSeedSlug(ownerId: string, slug: string): Promise<void> {
  const current = await pagesTable.get({
    collection: SLUG_COLLECTION,
    key: slug,
  });
  if (current?.recordType === "SLUG") {
    if (current.ownerId === ownerId) return;
    throw new ApiError(`Page "${slug}" already exists`, 409, {
      name: "PageAlreadyExistsException",
    });
  }
  try {
    await pagesTable.put(
      {
        collection: SLUG_COLLECTION,
        key: slug,
        recordType: "SLUG",
        ownerId,
      },
      { ifNotExists: true },
    );
  } catch (error) {
    if (isConditionalFailure(error)) {
      const winner = await pagesTable.get({
        collection: SLUG_COLLECTION,
        key: slug,
      });
      if (winner?.recordType === "SLUG" && winner.ownerId === ownerId) return;
      throw new ApiError(`Page "${slug}" already exists`, 409, {
        name: "PageAlreadyExistsException",
      });
    }
    throw error;
  }
}

async function releaseSlug(ownerId: string, slug: string): Promise<void> {
  const reservation = await pagesTable.get({
    collection: SLUG_COLLECTION,
    key: slug,
  });
  if (
    reservation?.recordType !== "SLUG" ||
    reservation.ownerId !== ownerId
  ) {
    return;
  }
  await pagesTable.delete(
    { collection: SLUG_COLLECTION, key: slug },
    { ifFieldEquals: { ownerId } },
  );
}

async function putSeedPage(
  ownerId: string,
  page: PageConfiguration,
  position: number,
  seedSourceSlug: string,
): Promise<void> {
  await reserveSeedSlug(ownerId, page.slug);
  const key = {
    collection: ownerCollection(ownerId),
    key: pageKey(page.slug),
  };
  if (await pagesTable.get(key)) return;
  try {
    await pagesTable.put(
      {
        ...key,
        recordType: "PAGE",
        ownerId,
        page,
        position,
        version: 1,
        seedSourceSlug,
      },
      { ifNotExists: true },
    );
  } catch (error) {
    if (!isConditionalFailure(error)) throw error;
  }
}

async function ensureSystemPages(): Promise<void> {
  let config = await pagesTable.get({
    collection: PLATFORM_COLLECTION,
    key: "ROOT",
  });
  if (!config) {
    await pagesTable.put({
      collection: PLATFORM_COLLECTION,
      key: "ROOT",
      recordType: "CONFIG",
      defaultSlug: pageSeed.defaultSlug,
      schemaRef: pageSeed.$schema,
    });
    config = await pagesTable.get({
      collection: PLATFORM_COLLECTION,
      key: "ROOT",
    });
  }
  if (!config || config.recordType !== "CONFIG") {
    throw new ApiError("The page configuration is unavailable", 500, {
      name: "ConfigurationUnavailableException",
    });
  }

  await Promise.all(
    pageSeed.pages.map((page, position) =>
      putSeedPage(
        SYSTEM_OWNER_ID,
        page,
        position,
        page.slug,
      ),
    ),
  );
}

function userSeedSlug(
  username: string,
  ownerId: string,
  sourceSlug: string,
): string {
  const userPart =
    username
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 20) || "user";
  const sourcePart = sourceSlug.slice(0, 12);
  const hash = createHash("sha256")
    .update(`${ownerId}:${sourceSlug}`)
    .digest("hex")
    .slice(0, 8);
  return `${userPart}-${sourcePart}-${hash}`.slice(0, 48);
}

function cloneSeedPage(
  page: PageConfiguration,
  slug: string,
): PageConfiguration {
  const url = new URL(page.meta.url);
  url.pathname = `/${slug}`;
  return {
    ...page,
    slug,
    meta: {
      ...page.meta,
      url: url.toString(),
    },
    links: page.links.map((link) => ({
      ...link,
      icon: { ...link.icon },
    })),
  };
}

async function ensureOwnerPages(
  ownerId: string,
  username: string,
): Promise<UserConfigRecord> {
  await ensureSystemPages();
  const collection = ownerCollection(ownerId);
  const current = await pagesTable.get({ collection, key: "CONFIG" });
  if (current?.recordType === "USER_CONFIG" && current.ownerId === ownerId) {
    return current;
  }

  const systemPages = await listPageRecords(SYSTEM_OWNER_ID);
  const systemPagesBySource = new Map(
    systemPages.map((record) => [
      record.seedSourceSlug ?? record.page.slug,
      record,
    ]),
  );
  const copies = pageSeed.pages.map((seedPage) => {
    const record = systemPagesBySource.get(seedPage.slug);
    const sourcePage = record?.page ?? seedPage;
    const slug = userSeedSlug(username, ownerId, seedPage.slug);
    return {
      page: cloneSeedPage(sourcePage, slug),
      sourceSlug: seedPage.slug,
    };
  });
  await Promise.all(
    copies.map(({ page, sourceSlug }, position) =>
      putSeedPage(ownerId, page, position, sourceSlug),
    ),
  );
  const platformConfig = await pagesTable.get({
    collection: PLATFORM_COLLECTION,
    key: "ROOT",
  });
  const defaultSourceSlug =
    platformConfig?.recordType === "CONFIG"
      ? platformConfig.defaultSlug
      : pageSeed.defaultSlug;
  const defaultPage =
    copies.find(({ sourceSlug }) => sourceSlug === defaultSourceSlug) ??
    copies[0];
  if (!defaultPage) {
    throw new ApiError("No starter pages are available", 500, {
      name: "ConfigurationUnavailableException",
    });
  }
  try {
    await pagesTable.put(
      {
        collection,
        key: "CONFIG",
        recordType: "USER_CONFIG",
        ownerId,
        defaultSlug: defaultPage.page.slug,
        schemaRef: pageSeed.$schema,
      },
      { ifNotExists: true },
    );
  } catch (error) {
    if (!isConditionalFailure(error)) throw error;
  }
  const created = await pagesTable.get({ collection, key: "CONFIG" });
  if (
    !created ||
    created.recordType !== "USER_CONFIG" ||
    created.ownerId !== ownerId
  ) {
    throw new ApiError("The user configuration is unavailable", 500, {
      name: "ConfigurationUnavailableException",
    });
  }
  return created;
}

async function resolvePublicPage(
  slug: string,
): Promise<PageDataRecord | null> {
  await ensureSystemPages();
  const reservation = await pagesTable.get({
    collection: SLUG_COLLECTION,
    key: slug,
  });
  if (!reservation || reservation.recordType !== "SLUG") return null;
  return getOwnedPageRecord(reservation.ownerId, slug);
}

function enabledPage(page: PageConfiguration): PageConfiguration {
  const links = page.links
    .map((link, arrayIndex) => ({ link, arrayIndex }))
    .filter(({ link }) => link.enabled !== false)
    .sort(
      (a, b) =>
        (a.link.order ?? a.arrayIndex) - (b.link.order ?? b.arrayIndex),
    )
    .map(({ link }) => link);
  return { ...page, links };
}

function recordsForAnalyticsSeed(
  ownerId: string,
  pageSlug: string,
  sourceSlug: string,
): AnalyticsRecord[] {
  const data = analyticsSeed.pages[sourceSlug];
  if (!data) return [];
  const records: AnalyticsRecord[] = [];
  for (const point of data.daily) {
    records.push(
      analyticsRecord(ownerId, pageSlug, {
        recordType: "DAY",
        recordKey: `DAY#${point.date}`,
        ...point,
      }),
    );
  }
  for (const link of data.links) {
    records.push(
      analyticsRecord(ownerId, pageSlug, {
        recordType: "LINK",
        recordKey: `LINK#${link.id}`,
        ...link,
      }),
    );
  }
  data.referrers.forEach((referrer, index) => {
    records.push(
      analyticsRecord(ownerId, pageSlug, {
        recordType: "REFERRER",
        recordKey: `REFERRER#${index.toString().padStart(3, "0")}`,
        ...referrer,
      }),
    );
  });
  records.push(
    analyticsRecord(ownerId, pageSlug, {
      recordType: "TREND",
      recordKey: "TREND",
      ...data.trends,
    }),
  );
  return records;
}

async function seedAnalyticsForPages(
  ownerId: string,
  pages: PageDataRecord[],
): Promise<void> {
  const records = pages.flatMap((record) =>
    recordsForAnalyticsSeed(
      ownerId,
      record.page.slug,
      record.seedSourceSlug ?? record.page.slug,
    ),
  );
  await putInBatches(records, (batch) => analyticsTable.putBatch(batch));
}

async function analyticsRecords(
  ownerId: string,
  pageSlug: string,
  prefix: string,
): Promise<AnalyticsRecord[]> {
  const records = await Array.fromAsync(
    analyticsTable.query({
      where: {
        pageSlug: { equals: pageSlug },
        recordKey: { beginsWith: prefix },
      },
    }),
  );
  return records.filter((record) => record.ownerId === ownerId);
}

async function clearAnalyticsForOwner(ownerId: string): Promise<void> {
  const records = await Array.fromAsync(
    analyticsTable.query({
      index: "byOwnerKey",
      where: { ownerId: { equals: ownerId } },
    }),
  );
  await deleteInBatches(
    records.map(({ pageSlug, recordKey }) => ({ pageSlug, recordKey })),
    (batch) => analyticsTable.deleteBatch(batch),
  );
}

async function clearAnalyticsForPage(
  ownerId: string,
  pageSlug: string,
): Promise<void> {
  const records = (
    await Array.fromAsync(
      analyticsTable.query({
        where: { pageSlug: { equals: pageSlug } },
      }),
    )
  ).filter((record) => record.ownerId === ownerId);
  await deleteInBatches(
    records.map(({ recordKey }) => ({ pageSlug, recordKey })),
    (batch) => analyticsTable.deleteBatch(batch),
  );
}

async function ensureAnalyticsSeeded(
  ownerId: string,
  page: PageDataRecord,
): Promise<void> {
  const records = await analyticsRecords(
    ownerId,
    page.page.slug,
    "DAY#",
  );
  if (records.length === 0 && page.seedSourceSlug) {
    await seedAnalyticsForPages(ownerId, [page]);
  }
}

function sum(
  points: AnalyticsPoint[],
  key: "views" | "clicks" | "shares",
): number {
  return points.reduce((total, point) => total + point[key], 0);
}

function bucketDate(
  date: string,
  aggregation: "day" | "week" | "month",
): string {
  if (aggregation === "day") return date;
  if (aggregation === "month") return date.slice(0, 7);
  const value = new Date(`${date}T00:00:00.000Z`);
  const day = value.getUTCDay() || 7;
  value.setUTCDate(value.getUTCDate() - day + 1);
  return value.toISOString().slice(0, 10);
}

function aggregatePoints(
  points: AnalyticsPoint[],
  aggregation: "day" | "week" | "month",
): AnalyticsPoint[] {
  if (aggregation === "day") return points;
  const buckets = new Map<string, AnalyticsPoint>();
  for (const point of points) {
    const date = bucketDate(point.date, aggregation);
    const current = buckets.get(date) ?? {
      date,
      views: 0,
      clicks: 0,
      shares: 0,
    };
    current.views += point.views;
    current.clicks += point.clicks;
    current.shares += point.shares;
    buckets.set(date, current);
  }
  return [...buckets.values()];
}

function normalizeTimestamp(timestamp?: string): string {
  if (!timestamp) return new Date().toISOString();
  const parsed = new Date(timestamp);
  if (Number.isNaN(parsed.valueOf())) {
    throw new ApiError("timestamp must be an ISO 8601 value", 400, {
      name: "InvalidTimestampException",
    });
  }
  return parsed.toISOString();
}

async function visitRecords(
  ownerId: string,
  input: VisitMetricsQuery,
): Promise<VisitRecord[]> {
  const records = input.pageSlug
    ? await Array.fromAsync(
        visitsTable.query({
          where: { pageSlug: { equals: input.pageSlug } },
        }),
      )
    : await Array.fromAsync(
        visitsTable.query({
          index: "byOwnerTime",
          where: { ownerId: { equals: ownerId } },
        }),
      );
  return records.filter((event) => {
    const date = event.timestamp.slice(0, 10);
    return (
      event.ownerId === ownerId &&
      (!input.startDate || date >= input.startDate) &&
      (!input.endDate || date <= input.endDate)
    );
  });
}

async function clearVisitsForOwner(ownerId: string): Promise<void> {
  const records = await Array.fromAsync(
    visitsTable.query({
      index: "byOwnerTime",
      where: { ownerId: { equals: ownerId } },
    }),
  );
  await deleteInBatches(
    records.map(({ pageSlug, eventKey }) => ({ pageSlug, eventKey })),
    (batch) => visitsTable.deleteBatch(batch),
  );
}

async function clearVisitsForPage(
  ownerId: string,
  pageSlug: string,
): Promise<void> {
  const records = (await Array.fromAsync(
    visitsTable.query({
      where: { pageSlug: { equals: pageSlug } },
    }),
  )).filter((record) => record.ownerId === ownerId);
  await deleteInBatches(
    records.map(({ eventKey }) => ({ pageSlug, eventKey })),
    (batch) => visitsTable.deleteBatch(batch),
  );
}

export async function seedDevelopmentData(): Promise<void> {
  await ensureSystemPages();
  await pagesTable.put({
    collection: PLATFORM_COLLECTION,
    key: "ROOT",
    recordType: "CONFIG",
    defaultSlug: pageSeed.defaultSlug,
    schemaRef: pageSeed.$schema,
  });
  for (const [position, page] of pageSeed.pages.entries()) {
    await reserveSeedSlug(SYSTEM_OWNER_ID, page.slug);
    await pagesTable.put({
      collection: ownerCollection(SYSTEM_OWNER_ID),
      key: pageKey(page.slug),
      recordType: "PAGE",
      ownerId: SYSTEM_OWNER_ID,
      page,
      position,
      version: 1,
      seedSourceSlug: page.slug,
    });
  }
  const allPages = await listPageRecords(SYSTEM_OWNER_ID);
  const seedSlugs = new Set(pageSeed.pages.map((page) => page.slug));
  const extraPages = allPages.filter(
    (record) => !seedSlugs.has(record.seedSourceSlug ?? record.page.slug),
  );
  for (const record of extraPages) {
    await pagesTable.delete({
      collection: ownerCollection(SYSTEM_OWNER_ID),
      key: pageKey(record.page.slug),
    });
    await releaseSlug(SYSTEM_OWNER_ID, record.page.slug);
  }
  const pages = allPages.filter(
    (record) => seedSlugs.has(record.seedSourceSlug ?? record.page.slug),
  );
  await clearAnalyticsForOwner(SYSTEM_OWNER_ID);
  await seedAnalyticsForPages(SYSTEM_OWNER_ID, pages);
}

export const api = new ApiNamespace(scope, "api", (context) => ({
  async getAdminSession() {
    return auth.getCurrentUser(context);
  },

  async getConfiguration(): Promise<LinkConfiguration> {
    const user = await auth.requireAuth(context);
    const config = await ensureOwnerPages(user.userId, user.username);
    const records = await listPageRecords(user.userId);
    return {
      ...(config.schemaRef ? { $schema: config.schemaRef } : {}),
      defaultSlug: config.defaultSlug,
      pages: records.map((record) => record.page),
    };
  },

  async getPages() {
    const user = await auth.requireAuth(context);
    await ensureOwnerPages(user.userId, user.username);
    const records = await listPageRecords(user.userId);
    return records.map(({ page }) => ({
      slug: page.slug,
      title: page.meta.title,
      url: page.meta.url,
      linkCount: page.links.length,
    }));
  },

  async getPage(slug: string): Promise<PageConfiguration | null> {
    const user = await auth.requireAuth(context);
    await ensureOwnerPages(user.userId, user.username);
    return (await getOwnedPageRecord(user.userId, slug))?.page ?? null;
  },

  async getDefaultPage(): Promise<PageConfiguration> {
    const user = await auth.requireAuth(context);
    const config = await ensureOwnerPages(user.userId, user.username);
    const page = await getOwnedPageRecord(user.userId, config.defaultSlug);
    if (!page) {
      throw new ApiError("The configured default page does not exist", 500, {
        name: "DefaultPageNotFoundException",
      });
    }
    return page.page;
  },

  async getEnabledLinks(slug?: string): Promise<PageConfiguration> {
    let targetSlug = slug;
    if (!targetSlug) {
      await ensureSystemPages();
      const config = await pagesTable.get({
        collection: PLATFORM_COLLECTION,
        key: "ROOT",
      });
      if (!config || config.recordType !== "CONFIG") {
        throw new ApiError("The page configuration is unavailable", 500, {
          name: "ConfigurationUnavailableException",
        });
      }
      targetSlug = config.defaultSlug;
    }
    const page = await resolvePublicPage(targetSlug);
    if (!page) {
      throw new ApiError(`Page "${targetSlug}" was not found`, 404, {
        name: "PageNotFoundException",
      });
    }
    return enabledPage(page.page);
  },

  async getLinkById(pageSlug: string, id: string) {
    const page = await resolvePublicPage(pageSlug);
    return page?.page.links.find((link) => link.id === id) ?? null;
  },

  async createPage(pageInput: PageConfiguration): Promise<PageConfiguration> {
    const user = await auth.requireAuth(context);
    await ensureOwnerPages(user.userId, user.username);
    const page = assertPage(pageInput);
    const records = await listPageRecords(user.userId);
    if (records.length >= 50) {
      throw new ApiError("No more than 50 pages can be configured", 400, {
        name: "PageLimitExceededException",
      });
    }
    try {
      await pagesTable.put(
        {
          collection: SLUG_COLLECTION,
          key: page.slug,
          recordType: "SLUG",
          ownerId: user.userId,
        },
        { ifNotExists: true },
      );
    } catch (error) {
      if (isConditionalFailure(error)) {
        throw new ApiError(`Page "${page.slug}" already exists`, 409, {
          name: "PageAlreadyExistsException",
        });
      }
      throw error;
    }

    const position =
      records.reduce(
        (maximum, record) => Math.max(maximum, record.position),
        -1,
      ) + 1;
    try {
      await pagesTable.put(
        {
          collection: ownerCollection(user.userId),
          key: pageKey(page.slug),
          recordType: "PAGE",
          ownerId: user.userId,
          page,
          position,
          version: 1,
        },
        { ifNotExists: true },
      );
    } catch (error) {
      await releaseSlug(user.userId, page.slug);
      if (isConditionalFailure(error)) {
        throw new ApiError(`Page "${page.slug}" already exists`, 409, {
          name: "PageAlreadyExistsException",
        });
      }
      throw error;
    }
    return page;
  },

  async updatePage(
    slug: string,
    pageInput: PageConfiguration,
  ): Promise<PageConfiguration> {
    const user = await auth.requireAuth(context);
    await ensureOwnerPages(user.userId, user.username);
    if (slug !== pageInput.slug) {
      throw new ApiError("A page slug cannot be changed", 400, {
        name: "PageSlugImmutableException",
      });
    }
    const page = assertPage(pageInput);
    const current = await getOwnedPageRecord(user.userId, slug);
    if (!current) {
      throw new ApiError(`Page "${slug}" was not found`, 404, {
        name: "PageNotFoundException",
      });
    }
    try {
      await pagesTable.put(
        {
          ...current,
          page,
          version: current.version + 1,
        },
        { ifFieldEquals: { version: current.version } },
      );
    } catch (error) {
      if (isConditionalFailure(error)) {
        throw new ApiError(
          "The page changed while it was being saved. Reload and try again.",
          409,
          { name: "PageConflictException", retriable: true },
        );
      }
      throw error;
    }
    return page;
  },

  async deletePage(slug: string): Promise<boolean> {
    const user = await auth.requireAuth(context);
    const config = await ensureOwnerPages(user.userId, user.username);
    if (config.defaultSlug === slug) {
      throw new ApiError("The default page cannot be deleted", 400, {
        name: "DefaultPageDeleteException",
      });
    }
    const current = await getOwnedPageRecord(user.userId, slug);
    if (!current) return false;
    await pagesTable.delete(
      {
        collection: ownerCollection(user.userId),
        key: pageKey(slug),
      },
      { ifFieldEquals: { version: current.version } },
    );
    await releaseSlug(user.userId, slug);
    await Promise.all([
      clearAnalyticsForPage(user.userId, slug),
      clearVisitsForPage(user.userId, slug),
    ]);
    return true;
  },

  async query(input: AnalyticsQuery = {}): Promise<AnalyticsSummary> {
    const user = await auth.requireAuth(context);
    const config = await ensureOwnerPages(user.userId, user.username);
    assertDate(input.startDate, "startDate");
    assertDate(input.endDate, "endDate");
    if (
      input.aggregation &&
      !["day", "week", "month"].includes(input.aggregation)
    ) {
      throw new ApiError("Unsupported analytics aggregation", 400, {
        name: "InvalidAggregationException",
      });
    }
    const pageSlug = input.pageSlug ?? config.defaultSlug;
    const page = await getOwnedPageRecord(user.userId, pageSlug);
    if (!page) {
      throw new ApiError(`Page "${pageSlug}" was not found`, 404, {
        name: "PageNotFoundException",
      });
    }
    await ensureAnalyticsSeeded(user.userId, page);
    const [dayRecords, linkRecords, referrerRecords, trendCandidate] =
      await Promise.all([
        analyticsRecords(user.userId, pageSlug, "DAY#"),
        analyticsRecords(user.userId, pageSlug, "LINK#"),
        analyticsRecords(user.userId, pageSlug, "REFERRER#"),
        analyticsTable.get({ pageSlug, recordKey: "TREND" }),
      ]);
    const trendRecord =
      trendCandidate?.ownerId === user.userId ? trendCandidate : undefined;
    const allPoints = dayRecords
      .filter((record) => record.recordType === "DAY")
      .map(({ date, views, clicks, shares }) => ({
        date,
        views,
        clicks,
        shares,
      }))
      .sort((a, b) => a.date.localeCompare(b.date));
    const startDate = input.startDate ?? allPoints[0]?.date ?? "";
    const endDate = input.endDate ?? allPoints.at(-1)?.date ?? "";
    const points = allPoints.filter(
      (point) => point.date >= startDate && point.date <= endDate,
    );
    const links = linkRecords
      .filter((record) => record.recordType === "LINK")
      .filter((record) => !input.linkId || record.id === input.linkId);
    const allClicks = sum(points, "clicks");
    const selectedClicks = input.linkId ? links[0]?.clicks ?? 0 : allClicks;
    const views = sum(points, "views");
    const referrers = referrerRecords.filter(
      (record) => record.recordType === "REFERRER",
    );
    const referrerTotal = referrers.reduce(
      (total, record) => total + record.visits,
      0,
    );
    const trends =
      trendRecord?.recordType === "TREND"
        ? {
            views: trendRecord.views,
            clicks: trendRecord.clicks,
            clickRate: trendRecord.clickRate,
            shares: trendRecord.shares,
          }
        : { views: 0, clicks: 0, clickRate: 0, shares: 0 };

    return {
      range: { startDate, endDate },
      totals: {
        views,
        clicks: selectedClicks,
        clickRate: views === 0 ? 0 : (selectedClicks / views) * 100,
        shares: sum(points, "shares"),
      },
      trends,
      timeline: aggregatePoints(points, input.aggregation ?? "day"),
      topLinks: links
        .toSorted((a, b) => b.clicks - a.clicks)
        .map((link) => ({
          id: link.id,
          label: link.label,
          clicks: link.clicks,
          rate:
            link.rate ??
            (allClicks === 0 ? 0 : (link.clicks / allClicks) * 100),
        })),
      referrers: referrers.map((record) => ({
        source: record.source,
        visits: record.visits,
        percentage:
          referrerTotal === 0
            ? 0
            : Math.round((record.visits / referrerTotal) * 100),
      })),
    };
  },

  async upsertDailySnapshot(
    pageSlug: string,
    pointInput: AnalyticsPoint,
  ): Promise<void> {
    const user = await auth.requireAuth(context);
    await ensureOwnerPages(user.userId, user.username);
    if (!(await getOwnedPageRecord(user.userId, pageSlug))) {
      throw new ApiError(`Page "${pageSlug}" was not found`, 404, {
        name: "PageNotFoundException",
      });
    }
    assertDate(pointInput.date, "point.date");
    const point = analyticsPointSchema.parse(pointInput);
    await analyticsTable.put(
      analyticsRecord(user.userId, pageSlug, {
        recordType: "DAY",
        recordKey: `DAY#${point.date}`,
        ...point,
      }),
    );
  },

  async resetFromSeed(): Promise<void> {
    const user = await auth.requireAuth(context);
    await ensureOwnerPages(user.userId, user.username);
    const pages = await listPageRecords(user.userId);
    await clearAnalyticsForOwner(user.userId);
    await seedAnalyticsForPages(user.userId, pages);
  },

  async track(input: TrackVisitInput): Promise<VisitEvent> {
    if (!["page-view", "link-click", "share"].includes(input.type)) {
      throw new ApiError("Invalid event type", 400, {
        name: "InvalidEventTypeException",
      });
    }
    if (!input.pageSlug) {
      throw new ApiError("pageSlug is required for tracking events", 400, {
        name: "PageSlugRequiredException",
      });
    }
    if (input.type === "link-click" && !input.linkId) {
      throw new ApiError("linkId is required for link-click events", 400, {
        name: "LinkIdRequiredException",
      });
    }
    const page = await resolvePublicPage(input.pageSlug);
    if (!page) {
      throw new ApiError(`Page "${input.pageSlug}" was not found`, 404, {
        name: "PageNotFoundException",
      });
    }
    if (
      input.type === "link-click" &&
      !page.page.links.some((link) => link.id === input.linkId)
    ) {
      throw new ApiError(`Link "${input.linkId}" was not found`, 404, {
        name: "LinkNotFoundException",
      });
    }
    const id = randomUUID();
    const timestamp = normalizeTimestamp(input.timestamp);
    const event: VisitEvent = { ...input, id, timestamp };
    await visitsTable.put({
      ...event,
      ownerId: page.ownerId,
      eventKey: `${timestamp}#${id}`,
      ownerEventKey: `${timestamp}#${input.pageSlug}#${id}`,
      allEvents: "EVENT",
      globalEventKey: `${timestamp}#${input.pageSlug}#${id}`,
    });
    return event;
  },

  async getMetrics(input: VisitMetricsQuery = {}): Promise<VisitMetrics> {
    const user = await auth.requireAuth(context);
    await ensureOwnerPages(user.userId, user.username);
    assertDate(input.startDate, "startDate");
    assertDate(input.endDate, "endDate");
    if (
      input.pageSlug &&
      !(await getOwnedPageRecord(user.userId, input.pageSlug))
    ) {
      throw new ApiError(`Page "${input.pageSlug}" was not found`, 404, {
        name: "PageNotFoundException",
      });
    }
    const events = await visitRecords(user.userId, input);
    const pageViews = events.filter(
      (event) => event.type === "page-view",
    ).length;
    const clicks = events.filter((event) => event.type === "link-click");
    const shares = events.filter((event) => event.type === "share").length;
    const perLink = new Map<string, number>();
    const referrers = new Map<string, number>();
    for (const event of events) {
      if (event.type === "link-click" && event.linkId) {
        perLink.set(event.linkId, (perLink.get(event.linkId) ?? 0) + 1);
      }
      if (event.type === "page-view") {
        const referrer = event.referrer || "Direct";
        referrers.set(referrer, (referrers.get(referrer) ?? 0) + 1);
      }
    }
    return {
      pageViews,
      clicks: clicks.length,
      shares,
      clickThroughRate:
        pageViews === 0 ? 0 : (clicks.length / pageViews) * 100,
      perLink: [...perLink].map(([linkId, count]) => ({
        linkId,
        clicks: count,
      })),
      topReferrers: [...referrers]
        .map(([referrer, visits]) => ({ referrer, visits }))
        .toSorted((a, b) => b.visits - a.visits),
    };
  },

  async clear(): Promise<void> {
    const user = await auth.requireAuth(context);
    await ensureOwnerPages(user.userId, user.username);
    await clearVisitsForOwner(user.userId);
  },
}));
