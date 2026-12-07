export async function legacyPostExists(publicId: number, request = fetch): Promise<boolean> {
  if (!Number.isSafeInteger(publicId) || publicId < 1) return false;

  try {
    const response = await request("https://team.lawfirmy.com/api/post/action", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "Post정보",
        post_id_or_slug: String(publicId),
        BrandID: 11,
        view_count: false,
      }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return false;
    const data = await response.json();
    const post = data?.models;
    return data?.success === true
      && post?.id === publicId
      && post?.brand_id === 11
      && post?.status === "공개"
      && (post.deleted_at == null || post.deleted_at === "0000-00-00 00:00:00");
  } catch {
    // Never redirect without a confirmed public legacy record.
    return false;
  }
}
