import { prisma } from "@/lib/db";

export async function wasPostDeleted(publicId: number) {
  const log = await prisma.adminActionLog.findFirst({
    where: {
      action: { in: ["post_delete", "post_delete_and_suspend", "post_delete_spam", "posts_bulk_delete"] },
      OR: [
        { metadata: { path: ["publicId"], equals: publicId } },
        { metadata: { path: ["post", "publicId"], equals: publicId } },
        { metadata: { path: ["posts"], array_contains: [{ publicId }] } },
      ],
    },
    select: { id: true },
  });
  return log !== null;
}
