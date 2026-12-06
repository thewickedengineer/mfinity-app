import { auth } from "@/lib/auth";

export interface Viewer {
  userId: string;
  isAdmin: boolean;
}

/** The session scope every store call is filtered by. Null when signed out. */
export async function getViewer(): Promise<Viewer | null> {
  const session = await auth();
  if (!session?.user?.id) return null;
  return {
    userId: session.user.id,
    isAdmin: (session.user as { isAdmin?: boolean }).isAdmin ?? false,
  };
}
