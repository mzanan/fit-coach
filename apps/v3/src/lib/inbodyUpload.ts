import type { Id } from "@convex/_generated/dataModel";

const UPLOAD_FAILED = "Could not upload the image. Try again.";

export async function uploadImage(
  uploadUrl: string,
  image: Blob,
  contentType: string,
): Promise<Id<"_storage">> {
  const res = await fetch(uploadUrl, {
    method: "POST",
    headers: { "Content-Type": contentType },
    body: image,
  });
  if (!res.ok) throw new Error(UPLOAD_FAILED);
  const body = (await res.json().catch(() => null)) as {
    storageId?: string;
  } | null;
  if (!body?.storageId) throw new Error(UPLOAD_FAILED);
  return body.storageId as Id<"_storage">;
}
