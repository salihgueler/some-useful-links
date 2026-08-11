import { withAuth } from "@aws-blocks/blocks/server";

export function authenticated<T>(operation: () => Promise<T>): Promise<T> {
  return withAuth(operation);
}
