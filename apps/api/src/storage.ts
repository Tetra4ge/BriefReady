/** The private bucket created by the migrations. */
const BUCKET = "sources";

export type Storage = {
  createUpload(path: string): Promise<{ url: string; token: string }>;
  stat(path: string): Promise<{ size: number; mimeType: string } | null>;
  remove(paths: string[]): Promise<void>;
};

export function supabaseStorage(url: string, secretKey: string): Storage {
  const base = `${url.replace(/\/$/, "")}/storage/v1`;
  const request = (path: string, init: RequestInit = {}) =>
    fetch(base + path, {
      ...init,
      signal: AbortSignal.timeout(10_000),
      headers: {
        apikey: secretKey,
        authorization: `Bearer ${secretKey}`,
        ...(init.body ? { "content-type": "application/json" } : {}),
      },
    });
  const encoded = (path: string) =>
    path.split("/").map(encodeURIComponent).join("/");

  return {
    async createUpload(path) {
      const response = await request(
        `/object/upload/sign/${BUCKET}/${encoded(path)}`,
        { method: "POST" },
      );
      if (!response.ok) throw new Error(`storage sign ${response.status}`);
      const body = (await response.json()) as { url: string };
      const signed = new URL(base + body.url);
      return {
        url: signed.toString(),
        token: signed.searchParams.get("token")!,
      };
    },
    async stat(path) {
      const response = await request(`/object/info/${BUCKET}/${encoded(path)}`);
      // Storage answers 400 with "not_found" for a missing object
      if (response.status === 400 || response.status === 404) return null;
      if (!response.ok) throw new Error(`storage info ${response.status}`);
      const body = (await response.json()) as {
        size: number;
        content_type: string;
      };
      return {
        size: body.size,
        mimeType: body.content_type.split(";")[0]!.trim(),
      };
    },
    async remove(paths) {
      if (!paths.length) return;
      const response = await request(`/object/${BUCKET}`, {
        method: "DELETE",
        body: JSON.stringify({ prefixes: paths }),
      });
      if (!response.ok) throw new Error(`storage remove ${response.status}`);
    },
  };
}
