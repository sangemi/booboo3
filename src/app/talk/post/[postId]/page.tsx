import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { legacyPostExists } from "@/lib/legacy-post";
import { wasPostDeleted } from "@/lib/deleted-post";

import { auth } from "@/auth";
import { BoobooApp } from "@/components/booboo/booboo-app";
import { JsonLd } from "@/components/seo/json-ld";
import {
  categoryLabels,
  type CategoryKey,
  dailyMissionSelection,
  letters as seedLetters,
} from "@/lib/community-data";
import {
  categoryFromDb,
  getCommunityPostByPublicId,
  getCommunityPostList,
  getCommunityPostSeoByPublicId,
  getTodayCommunityMission,
  listAnonymousLetters,
} from "@/lib/community-service";
import {
  legacyTalkUrl,
  type LegacyTalkSearchParams,
} from "@/lib/legacy-talk";
import { SITE_NAME, SITE_URL, postUrl, seoDescription } from "@/lib/seo";
import { isAdminEmail } from "@/lib/admin-access";

type PostPageProps = {
  params: Promise<{ postId: string }>;
  searchParams: Promise<LegacyTalkSearchParams>;
};

export async function generateMetadata({
  params,
}: PostPageProps): Promise<Metadata> {
  const { postId } = await params;
  const post = await getCommunityPostSeoByPublicId(Number(postId));

  if (!post) {
    return {
      title: "삭제되었거나 존재하지 않는 글입니다",
      robots: { index: false, follow: false },
    };
  }

  return {
    title: post.title,
    description: seoDescription(post.body),
    alternates: {
      canonical: `/talk/post/${post.publicId}`,
    },
    openGraph: {
      type: "article",
      locale: "ko_KR",
      siteName: SITE_NAME,
      title: post.title,
      description: seoDescription(post.body),
      url: `/talk/post/${post.publicId}`,
      publishedTime: post.createdAt.toISOString(),
      modifiedTime: post.pageUpdatedAt.toISOString(),
      authors: [post.authorName],
      section: categoryLabels[categoryFromDb[post.category]],
    },
    twitter: {
      card: "summary_large_image",
      title: post.title,
      description: seoDescription(post.body),
    },
  };
}

export default async function PostPage({ params, searchParams }: PostPageProps) {
  const { postId } = await params;
  if (!/^[1-9]\d*$/.test(postId) || !Number.isSafeInteger(Number(postId))) notFound();
  const resolvedSearchParams = await searchParams;
  const { category, page: pageParam } = resolvedSearchParams;
  const activeCategory = normalizeCategory(category);
  const page = normalizePage(pageParam);
  const [session, cookieStore] = await Promise.all([auth(), cookies()]);
  const [post, postList, letters, mission] = await Promise.all([
    getCommunityPostByPublicId(
      Number(postId),
      session?.user?.id,
      cookieStore.get("booboo_anon_id")?.value,
      isAdminEmail(session?.user?.email),
    ),
    getCommunityPostList(
      session?.user?.id,
      cookieStore.get("booboo_anon_id")?.value,
      isAdminEmail(session?.user?.email),
      page,
      activeCategory,
    ).catch(() => null),
    listAnonymousLetters(cookieStore.get("booboo_anon_id")?.value).catch(
      () => seedLetters,
    ),
    getTodayCommunityMission(session?.user?.id).catch(
      () => dailyMissionSelection().mission,
    ),
  ]);

  if (!post) {
    if (!(await wasPostDeleted(Number(postId))) && await legacyPostExists(Number(postId))) {
      redirect(legacyTalkUrl(["post", postId], resolvedSearchParams));
    }
    notFound();
  }

  const url = postUrl(post.publicId);
  const publicComments = post.comments.filter((comment) => comment.isPublished !== false);
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "DiscussionForumPosting",
    "@id": `${url}#post`,
    mainEntityOfPage: url,
    url,
    headline: post.title,
    text: post.body,
    author: {
      "@type": "Person",
      name: post.author,
    },
    datePublished: post.createdAtIso,
    dateModified: post.updatedAtIso,
    commentCount: publicComments.length,
    comment: publicComments.map((comment) => ({
      "@type": "Comment",
      "@id": `${url}#comment-${comment.id}`,
      text: comment.body,
      author: {
        "@type": "Person",
        name: comment.author,
      },
      datePublished: comment.createdAtIso,
      dateModified: comment.updatedAtIso,
      url: `${url}#comment-${comment.id}`,
      ...(comment.upvotes
        ? {
            interactionStatistic: {
              "@type": "InteractionCounter",
              interactionType: "https://schema.org/LikeAction",
              userInteractionCount: comment.upvotes,
            },
          }
        : {}),
    })),
    interactionStatistic: {
      "@type": "InteractionCounter",
      interactionType: "https://schema.org/CommentAction",
      userInteractionCount: publicComments.length,
    },
    isPartOf: { "@id": `${SITE_URL}/#website` },
    inLanguage: "ko-KR",
  };

  return (
    <>
      <JsonLd data={jsonLd} />
      <BoobooApp
        initialPost={post}
        initialPosts={postList?.posts ?? null}
        initialPostListPage={page}
        initialPostListTotal={postList?.total}
        initialLetters={letters}
        initialMission={mission}
        initialCategory={activeCategory}
      />
    </>
  );
}

function normalizeCategory(value?: string | string[]): CategoryKey {
  const category = Array.isArray(value) ? value[0] : value;
  return category === "talk" || category === "verdict" || category === "tips"
    ? category
    : "all";
}

function normalizePage(value?: string | string[]) {
  const raw = Array.isArray(value) ? value[0] : value;
  const page = Number.parseInt(raw ?? "1", 10);
  return Number.isSafeInteger(page) && page > 0 ? page : 1;
}
