import { api } from "aws-blocks";
import type {
  LinkConfiguration,
  LinkEntry,
  PageConfiguration,
  PageSummary,
} from "@/lib/config/links.types";
import type {
  LinkStore,
  LinkStoreSnapshot,
} from "@/lib/services/interfaces/link-store.interface";
import { authenticated } from "./authenticated";

export class BlocksLinkStore implements LinkStore {
  getConfiguration(): Promise<LinkConfiguration> {
    return authenticated(() => api.getConfiguration());
  }

  getPages(): Promise<PageSummary[]> {
    return authenticated(() => api.getPages());
  }

  getPage(slug: string): Promise<PageConfiguration | null> {
    return authenticated(() => api.getPage(slug));
  }

  getDefaultPage(): Promise<PageConfiguration> {
    return authenticated(() => api.getDefaultPage());
  }

  getEnabledLinks(slug?: string): Promise<LinkStoreSnapshot> {
    return api.getEnabledLinks(slug);
  }

  getLinkById(pageSlug: string, id: string): Promise<LinkEntry | null> {
    return api.getLinkById(pageSlug, id);
  }

  createPage(page: PageConfiguration): Promise<PageConfiguration> {
    return authenticated(() => api.createPage(page));
  }

  updatePage(
    slug: string,
    page: PageConfiguration,
  ): Promise<PageConfiguration> {
    return authenticated(() => api.updatePage(slug, page));
  }

  deletePage(slug: string): Promise<boolean> {
    return authenticated(() => api.deletePage(slug));
  }
}
