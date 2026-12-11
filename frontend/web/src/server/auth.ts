import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

/** Quick analyse works without any of this; sign-in needs the platform. */
export const authConfig = () => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  return url && key ? { url, key } : null;
};

export async function supabase() {
  const config = authConfig();
  if (!config) throw new Error("sign-in is not configured");
  const store = await cookies();
  return createServerClient(config.url, config.key, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list)
            store.set(name, value, options);
        } catch {
          // Server Components cannot set cookies; src/proxy.ts refreshes them.
        }
      },
    },
  });
}
