import { QueryClient } from "@tanstack/react-query";

/** A failed API call. `code` matches a key under `errors.` in the translations. */
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    public data?: Record<string, unknown>,
  ) {
    super(code);
  }
}


type NetworkListener = () => void;
const networkErrorListeners = new Set<NetworkListener>();
const networkSuccessListeners = new Set<NetworkListener>();

export function onNetworkError(fn: NetworkListener) {
  networkErrorListeners.add(fn);
  return () => networkErrorListeners.delete(fn);
}

export function onNetworkSuccess(fn: NetworkListener) {
  networkSuccessListeners.add(fn);
  return () => networkSuccessListeners.delete(fn);
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      retry: (count, err) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2,
      networkMode: "always",
    },
    mutations: {
      networkMode: "always",
    },
  },
});

export async function api<T>(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    networkSuccessListeners.forEach((fn) => fn());
  } catch {
    networkErrorListeners.forEach((fn) => fn());
    throw new ApiError(0, "offline");
  }
  const data = (await res.json().catch(() => null)) as ({ error?: string } & Record<string, unknown>) | null;
  if (!res.ok) {
    // The session ended elsewhere (expired or signed out): send them to sign in.
    if (res.status === 401 && path !== "/me") queryClient.setQueryData(["me"], null);
    const { error, ...rest } = data ?? {};
    throw new ApiError(res.status, error ?? "server_error", rest);
  }
  return data as T;
}
