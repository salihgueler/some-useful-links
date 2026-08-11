import { cookies } from "next/headers";
import { withAuth } from "@aws-blocks/blocks/server";
import { api } from "aws-blocks";

export async function getAdminSession() {
  const cookieHeader = (await cookies()).toString();
  if (!cookieHeader) return null;
  try {
    return await withAuth(() => api.getAdminSession(), cookieHeader);
  } catch {
    return null;
  }
}
