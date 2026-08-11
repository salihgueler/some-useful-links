import { api } from "aws-blocks";
import type {
  AnalyticsPoint,
  AnalyticsQuery,
  AnalyticsStore,
  AnalyticsSummary,
} from "@/lib/services/interfaces/analytics-store.interface";
import { authenticated } from "./authenticated";

export class BlocksAnalyticsStore implements AnalyticsStore {
  query(input?: AnalyticsQuery): Promise<AnalyticsSummary> {
    return authenticated(() => api.query(input));
  }

  upsertDailySnapshot(
    pageSlug: string,
    point: AnalyticsPoint,
  ): Promise<void> {
    return authenticated(() => api.upsertDailySnapshot(pageSlug, point));
  }

  resetFromSeed(): Promise<void> {
    return authenticated(() => api.resetFromSeed());
  }
}
