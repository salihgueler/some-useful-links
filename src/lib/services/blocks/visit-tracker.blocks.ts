import { api } from "aws-blocks";
import type {
  TrackVisitInput,
  VisitEvent,
  VisitMetrics,
  VisitMetricsQuery,
  VisitTracker,
} from "@/lib/services/interfaces/visit-tracker.interface";
import { authenticated } from "./authenticated";

export class BlocksVisitTracker implements VisitTracker {
  track(input: TrackVisitInput): Promise<VisitEvent> {
    return api.track(input);
  }

  getMetrics(input?: VisitMetricsQuery): Promise<VisitMetrics> {
    return authenticated(() => api.getMetrics(input));
  }

  clear(): Promise<void> {
    return authenticated(() => api.clear());
  }
}
