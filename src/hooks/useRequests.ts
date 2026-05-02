import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { getJson } from "@/lib/api";

export type RequestRecord = Record<string, unknown>;

const withTimeout = async <T,>(promise: Promise<T>, timeoutMs = 10000) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Request timed out after ${timeoutMs}ms`)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
};

export function useRequests() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["requests", user?.id],
    enabled: Boolean(user?.id),
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    queryFn: async () => {
      if (!user) return [];
      const rows = await withTimeout(
        getJson<RequestRecord[]>("/requests", 10000, {
          "x-user-id": user.id,
        }),
        10000,
      );
      return rows || [];
    },
  });
}
