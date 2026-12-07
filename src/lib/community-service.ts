import {
  CommentTone,
  CommentReactionType,
  LetterReactionType,
  LetterTone,
  PersonaType,
  PersonaVerificationStatus,
  PostCategory,
  ReactionType,
  VerdictChoice,
} from "@/generated/prisma/enums";
import type {
  CommentModel,
  CommentReactionModel,
  AnonymousLetterModel,
  LetterReactionModel,
  PostModel,
  ReactionModel,
  VerdictVoteModel,
} from "@/generated/prisma/models";
import type {
  CategoryKey,
  CommunityPost,
  GenderLabel,
  Letter,
  ReactionSelection,
  ReactionState,
  VerdictState,
} from "@/lib/community-data";
import {
  commentPersonaLabels,
  commentPersonaTypes,
  isCommentPersonaType,
  normalizeCommentPersonaRequests,
  normalizeCommentPersonaSnapshots,
  type CommentPersonaDisclosure,
  type CommentPersonaRequest,
  type CommentPersonaSnapshot,
  type CommentPersonaType,
} from "@/lib/comment-persona";
import {
  anonymousCommentAlias,
  anonymousCommentAliasCount,
} from "@/lib/anonymous-comment-alias";
import {
  COMMUNITY_POST_PAGE_SIZE,
  dailyMissionSelection,
  missions,
} from "@/lib/community-data";
import { isAdminEmail } from "@/lib/admin-access";
import { prisma } from "@/lib/db";
import { formatMarriageYear, parseMarriageYear } from "@/lib/marriage-persona";
import { normalizePersonaValue } from "@/lib/persona";
import { PostCooldownError, postRetryAfterSeconds } from "@/lib/post-rate-limit";
import { PostAccessError, postAccessError } from "@/lib/post-access";

type AuthorSummary = {
  name: string | null;
  email: string | null;
  role: string;
  nickname: string | null;
  personas: Array<{
    id: string;
    type: PersonaType;
    label: string;
    value: string;
    normalizedValue: string;
    isPublic: boolean;
    status: PersonaVerificationStatus;
  }>;
  _count: { personas: number };
} | null;

type CommentWithAuthor = CommentModel & {
  author: AuthorSummary;
  reactions: CommentReactionModel[];
};

type AnonymousAliasSource = Pick<
  CommentModel,
  "id" | "postId" | "authorId" | "anonKey" | "isAnonymous" | "anonymousAlias"
>;

type PostWithRelations = PostModel & {
  author: AuthorSummary;
  comments: CommentWithAuthor[];
  reactions: ReactionModel[];
  verdictVotes: VerdictVoteModel[];
};

const authorSelect = {
  name: true,
  email: true,
  role: true,
  nickname: true,
  personas: {
    select: {
      id: true,
      type: true,
      label: true,
      value: true,
      normalizedValue: true,
      isPublic: true,
      status: true,
    },
  },
  _count: {
    select: {
      personas: { where: { status: "VERIFIED" as const } },
    },
  },
};

export const categoryToDb = {
  talk: PostCategory.TALK,
  verdict: PostCategory.VERDICT,
  worry: PostCategory.WORRY,
  tips: PostCategory.TIPS,
  parenting: PostCategory.PARENTING,
  together: PostCategory.TOGETHER,
  letters: PostCategory.LETTERS,
} as const;

export const categoryFromDb = {
  [PostCategory.TALK]: "talk",
  [PostCategory.VERDICT]: "verdict",
  [PostCategory.WORRY]: "worry",
  [PostCategory.TIPS]: "tips",
  [PostCategory.PARENTING]: "parenting",
  [PostCategory.TOGETHER]: "together",
  [PostCategory.LETTERS]: "letters",
} as const;

export const reactionToDb = {
  empathy: ReactionType.EMPATHY,
  saved: ReactionType.SAVED,
} as const;

export const commentToneToDb = {
  support: CommentTone.SUPPORT,
  advice: CommentTone.ADVICE,
  question: CommentTone.QUESTION,
} as const;

const commentToneFromDb = {
  [CommentTone.SUPPORT]: "support",
  [CommentTone.ADVICE]: "advice",
  [CommentTone.QUESTION]: "question",
} as const;

const commentReactionToDb = {
  up: CommentReactionType.UP,
  down: CommentReactionType.DOWN,
} as const;

const commentReactionFromDb = {
  [CommentReactionType.UP]: "up",
  [CommentReactionType.DOWN]: "down",
} as const;

export const verdictToDb = {
  husband: VerdictChoice.HUSBAND,
  wife: VerdictChoice.WIFE,
  both: VerdictChoice.BOTH,
  notEnough: VerdictChoice.NOT_ENOUGH,
} as const;

const verdictFromDb = {
  [VerdictChoice.HUSBAND]: "husband",
  [VerdictChoice.WIFE]: "wife",
  [VerdictChoice.BOTH]: "both",
  [VerdictChoice.NOT_ENOUGH]: "notEnough",
} as const;

const letterReactionToDb = {
  up: LetterReactionType.UP,
  down: LetterReactionType.DOWN,
} as const;

const letterReactionFromDb = {
  [LetterReactionType.UP]: "up",
  [LetterReactionType.DOWN]: "down",
} as const;

type LetterWithReactions = AnonymousLetterModel & {
  reactions: LetterReactionModel[];
};

export async function listCommunityPosts(
  userId?: string,
  anonKey?: string,
  viewerIsAdmin = false,
  page = 1,
  category?: CategoryKey,
) {
  const safePage = normalizePostPage(page);
  const posts = await prisma.post.findMany({
    where: communityPostListWhere(category),
    orderBy: [{ createdAt: "desc" }, { publicId: "desc" }],
    include: {
      author: { select: authorSelect },
      comments: {
        where: visibleCommentsWhere(userId, anonKey),
        orderBy: { createdAt: "asc" },
        include: {
          author: { select: authorSelect },
          reactions: true,
        },
      },
      reactions: true,
      verdictVotes: true,
    },
    skip: (safePage - 1) * COMMUNITY_POST_PAGE_SIZE,
    take: COMMUNITY_POST_PAGE_SIZE,
  });

  return posts.map((post) =>
    toCommunityPost(post, userId, anonKey, viewerIsAdmin),
  );
}

export async function countCommunityPosts(category?: CategoryKey) {
  return prisma.post.count({ where: communityPostListWhere(category) });
}

export async function getCommunityPostList(
  ...args: Parameters<typeof listCommunityPosts>
) {
  const [posts, total] = await Promise.all([
    listCommunityPosts(...args),
    countCommunityPosts(args[4]),
  ]);
  return { posts, total };
}

function normalizePostPage(page: number) {
  return Number.isSafeInteger(page) && page > 0 ? page : 1;
}

function communityPostListWhere(category?: CategoryKey) {
  if (!category || category === "all") return undefined;
  if (category === "verdict") return { category: PostCategory.VERDICT };
  if (category === "tips" || category === "together") {
    return { category: { in: [PostCategory.TIPS, PostCategory.TOGETHER] } };
  }
  return {
    category: {
      in: [
        PostCategory.TALK,
        PostCategory.WORRY,
        PostCategory.PARENTING,
        PostCategory.LETTERS,
      ],
    },
  };
}

export async function getCommunityPostByPublicId(
  publicId: number,
  userId?: string,
  anonKey?: string,
  viewerIsAdmin = false,
) {
  if (!Number.isSafeInteger(publicId) || publicId < 1) return null;

  const post = await prisma.post.findUnique({
    where: { publicId },
    include: {
      author: { select: authorSelect },
      comments: {
        where: visibleCommentsWhere(userId, anonKey),
        orderBy: { createdAt: "asc" },
        include: {
          author: { select: authorSelect },
          reactions: true,
        },
      },
      reactions: true,
      verdictVotes: true,
    },
  });

  return post
    ? toCommunityPost(post, userId, anonKey, viewerIsAdmin)
    : null;
}

export async function getCommunityPostSeoByPublicId(publicId: number) {
  if (!Number.isSafeInteger(publicId) || publicId < 1) return null;

  const post = await prisma.post.findUnique({
    where: { publicId },
    select: {
      publicId: true,
      category: true,
      title: true,
      body: true,
      authorName: true,
      createdAt: true,
      updatedAt: true,
      comments: {
        where: { pendingPersonaTypes: { isEmpty: true } },
        orderBy: { updatedAt: "desc" },
        take: 1,
        select: { updatedAt: true },
      },
    },
  });

  if (!post) return null;

  const { comments, ...postData } = post;
  return {
    ...postData,
    pageUpdatedAt:
      comments[0]?.updatedAt && comments[0].updatedAt > post.updatedAt
        ? comments[0].updatedAt
        : post.updatedAt,
  };
}

export async function listCommunityPostSeoEntries() {
  const posts = await prisma.post.findMany({
    select: {
      publicId: true,
      updatedAt: true,
      comments: {
        where: { pendingPersonaTypes: { isEmpty: true } },
        orderBy: { updatedAt: "desc" },
        take: 1,
        select: { updatedAt: true },
      },
    },
  });

  return posts
    .map(({ comments, ...post }) => ({
      ...post,
      pageUpdatedAt:
        comments[0]?.updatedAt && comments[0].updatedAt > post.updatedAt
          ? comments[0].updatedAt
          : post.updatedAt,
    }))
    .sort((a, b) => b.pageUpdatedAt.getTime() - a.pageUpdatedAt.getTime());
}

export async function listCommunityFeedPosts(limit = 50) {
  return prisma.post.findMany({
    orderBy: { createdAt: "desc" },
    take: limit,
    select: {
      publicId: true,
      category: true,
      title: true,
      body: true,
      authorName: true,
      createdAt: true,
      updatedAt: true,
    },
  });
}

export async function createCommunityPost(input: {
  ipHash: string;
  category: keyof typeof categoryToDb;
  title: string;
  body: string;
  temperature?: number;
  tags: string[];
  userId?: string;
  isAnonymous: boolean;
  showAuthorGender: boolean;
  authorPersonaIds: string[];
  showCommenterGender: boolean;
  commentPersonaRequests: CommentPersonaRequest[];
}) {
  const isAnonymous = !input.userId || input.isAnonymous;
  const commentPersonaRequests = normalizeCommentPersonaRequests(
    input.commentPersonaRequests,
    input.showCommenterGender,
  );
  const author = input.userId
    ? await prisma.user.findUnique({
        where: { id: input.userId },
        select: authorSelect,
      })
    : null;
  const legacyGenderPersonaId = input.showAuthorGender
    ? author?.personas.find((persona) => persona.type === PersonaType.GENDER)?.id
    : undefined;
  const authorPersonaSnapshots = resolvePostAuthorPersonaSnapshots(
    input.authorPersonaIds.length > 0
      ? input.authorPersonaIds
      : legacyGenderPersonaId
        ? [legacyGenderPersonaId]
        : [],
    author?.personas ?? [],
  );

  const post = await prisma.$transaction(async (tx) => {
    const member = input.userId ? await tx.user.findUnique({
      where: { id: input.userId },
      select: { role: true, emailVerified: true, accounts: { select: { provider: true } } },
    }) : null;
    const accessError = postAccessError(member);
    if (accessError) throw new PostAccessError(accessError);
    await tx.$executeRaw`
      DELETE FROM "PostRateLimit" WHERE "lastPostedAt" < CURRENT_TIMESTAMP - INTERVAL '1 day'
    `;
    const accepted = await tx.$queryRaw<Array<{ accepted: number }>>`
      INSERT INTO "PostRateLimit" ("ipHash", "lastPostedAt")
      VALUES (${input.ipHash}, CURRENT_TIMESTAMP)
      ON CONFLICT ("ipHash") DO UPDATE
      SET "lastPostedAt" = EXCLUDED."lastPostedAt"
      WHERE "PostRateLimit"."lastPostedAt" <= CURRENT_TIMESTAMP - INTERVAL '3 minutes'
      RETURNING 1 AS accepted
    `;
    if (accepted.length === 0) {
      const [previous] = await tx.$queryRaw<Array<{ lastPostedAt: Date }>>`
        SELECT "lastPostedAt" FROM "PostRateLimit" WHERE "ipHash" = ${input.ipHash}
      `;
      throw new PostCooldownError(previous ? postRetryAfterSeconds(previous.lastPostedAt) : 180);
    }
    const created = await tx.post.create({
      data: {
        category: categoryToDb[input.category],
        title: input.title,
        body: input.body,
        authorId: input.userId,
        authorName: isAnonymous
          ? "익명의 부부"
          : author?.nickname ?? author?.name ?? "부부라이프 회원",
        coupleStage: "새 이야기",
        mood: moodFromTemperature(input.temperature),
        temperature: input.temperature,
        readMinutes: Math.max(1, Math.ceil(input.body.length / 180)),
        tags: input.tags.length > 0 ? input.tags : ["새글"],
        isAnonymous,
        showAuthorGender: authorPersonaSnapshots.some(
          (persona) => persona.type === "GENDER",
        ),
        authorPersonaSnapshots,
        showCommenterGender: commentPersonaRequests.some(
          (request) => request.type === "GENDER",
        ),
        commentPersonaRequests,
      },
      include: {
        author: { select: authorSelect },
        comments: {
          include: {
            author: { select: authorSelect },
            reactions: true,
          },
        },
        reactions: true,
        verdictVotes: true,
      },
    });
    return created;
  });

  return toCommunityPost(post);
}

export async function createCommunityComment(input: {
  postId: string;
  body: string;
  tone: keyof typeof commentToneToDb;
  userId?: string;
  anonKey?: string;
  isAnonymous: boolean;
  personaDisclosures: CommentPersonaDisclosure[];
  viewerIsAdmin?: boolean;
}) {
  const cooldownStartedAt = new Date(Date.now() - 10_000);
  const recentComment = await prisma.comment.findFirst({
    where: input.userId
      ? { authorId: input.userId, createdAt: { gt: cooldownStartedAt } }
      : {
          authorId: null,
          anonKey: input.anonKey,
          createdAt: { gt: cooldownStartedAt },
        },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });

  if (recentComment) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((recentComment.createdAt.getTime() + 10_000 - Date.now()) / 1000),
    );
    throw new CommentCooldownError(retryAfterSeconds);
  }

  const isAnonymous = !input.userId || input.isAnonymous;
  const [author, post] = await Promise.all([
    input.userId
      ? prisma.user.findUnique({
          where: { id: input.userId },
          select: {
            name: true,
            nickname: true,
            personas: { select: authorSelect.personas.select },
          },
        })
      : null,
    prisma.post.findUnique({
      where: { id: input.postId },
      select: {
        showCommenterGender: true,
        commentPersonaRequests: true,
      },
    }),
  ]);
  const personaRequests = normalizeCommentPersonaRequests(
    post?.commentPersonaRequests,
    post?.showCommenterGender ?? false,
  );
  const { snapshots: personaSnapshots, missingTypes: pendingPersonaTypes } = resolveCommentPersonaSnapshots(
    personaRequests,
    input.personaDisclosures,
    author?.personas ?? [],
  );
  const comment = await prisma.$transaction(async (transaction) => {
    let alias: string | null = null;

    if (isAnonymous) {
      await transaction.$executeRaw`
        SELECT pg_advisory_xact_lock(
          hashtext('booboolife-comment-alias'),
          hashtext(${input.postId})
        )
      `;

      const existingComments = await transaction.comment.findMany({
        where: { postId: input.postId, isAnonymous: true },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          postId: true,
          authorId: true,
          anonKey: true,
          isAnonymous: true,
          anonymousAlias: true,
        },
      });
      const fallbackAliases = assignFallbackAnonymousAliases(existingComments);
      const actorKey = commentActorKey(input.userId, input.anonKey);
      const previousComment = actorKey
        ? existingComments.find(
            (item) => storedCommentActorKey(item) === actorKey,
          )
        : undefined;

      alias = previousComment
        ? previousComment.anonymousAlias ??
          fallbackAliases.get(previousComment.id) ??
          null
        : null;
      if (!alias) {
        const usedAliases = new Set(
          existingComments.flatMap((item) =>
            item.anonymousAlias
              ? [item.anonymousAlias]
              : fallbackAliases.has(item.id)
                ? [fallbackAliases.get(item.id)!]
                : [],
          ),
        );
        const seed = `${input.postId}:${actorKey ?? crypto.randomUUID()}`;

        for (let offset = 0; offset < anonymousCommentAliasCount; offset += 1) {
          const candidate = anonymousCommentAlias(seed, offset);
          if (!usedAliases.has(candidate)) {
            alias = candidate;
            break;
          }
        }
      }
    }

    return transaction.comment.create({
      data: {
        postId: input.postId,
        body: input.body,
        tone: commentToneToDb[input.tone],
        authorId: input.userId,
        anonKey: input.userId ? null : input.anonKey,
        authorName: isAnonymous
          ? "익명"
          : author?.nickname ?? author?.name ?? "부부라이프 회원",
        isAnonymous,
        anonymousAlias: alias,
        personaSnapshots,
        pendingPersonaTypes,
      },
      include: {
        author: { select: authorSelect },
        reactions: true,
      },
    });
  });

  return toCommunityComment(
    comment,
    input.userId,
    input.anonKey,
    undefined,
    input.viewerIsAdmin,
  );
}

export class CommentCooldownError extends Error {
  constructor(readonly retryAfterSeconds: number) {
    super("COMMENT_COOLDOWN");
  }
}

export class InvalidCommentPersonaError extends Error {}

export class CommentNotFoundError extends Error {}
export class CommentPermissionError extends Error {}

export async function updateCommunityCommentPersonas(input: {
  commentId: string;
  personaDisclosures: CommentPersonaDisclosure[];
  userId?: string;
  anonKey?: string;
  viewerIsAdmin?: boolean;
}) {
  const comment = await prisma.$transaction(async (transaction) => {
    // Serialize updates so two disclosure saves cannot overwrite one another.
    await transaction.$executeRaw`
      SELECT pg_advisory_xact_lock(hashtext('booboolife-comment-personas'), hashtext(${input.commentId}))
    `;
    const existing = await transaction.comment.findUnique({
      where: { id: input.commentId },
      include: {
        author: { select: authorSelect },
        post: { select: { commentPersonaRequests: true, showCommenterGender: true } },
        reactions: true,
      },
    });
    if (!existing) throw new CommentNotFoundError();
    assertCommentOwner(existing, input.userId, input.anonKey);
    const requests = normalizeCommentPersonaRequests(
      existing.post.commentPersonaRequests,
      existing.post.showCommenterGender,
    );
    const { snapshots, missingTypes } = resolveCommentPersonaSnapshots(
      requests,
      input.personaDisclosures,
      existing.author?.personas ?? [],
      normalizeCommentPersonaSnapshots(existing.personaSnapshots),
    );
    return transaction.comment.update({
      where: { id: input.commentId },
      data: { personaSnapshots: snapshots, pendingPersonaTypes: missingTypes },
      include: { author: { select: authorSelect }, reactions: true },
    });
  });
  return toCommunityComment(
    comment,
    input.userId,
    input.anonKey,
    undefined,
    input.viewerIsAdmin,
  );
}

export async function updateCommunityComment(input: {
  commentId: string;
  body: string;
  userId?: string;
  anonKey?: string;
  viewerIsAdmin?: boolean;
}) {
  const existing = await findCommentForManagement(input.commentId);
  assertCommentOwner(existing, input.userId, input.anonKey);

  const comment = await prisma.comment.update({
    where: { id: input.commentId },
    data: { body: input.body },
    include: {
      author: { select: authorSelect },
      reactions: true,
    },
  });

  return toCommunityComment(
    comment,
    input.userId,
    input.anonKey,
    undefined,
    input.viewerIsAdmin,
  );
}

export async function deleteCommunityComment(input: {
  commentId: string;
  userId?: string;
  anonKey?: string;
}) {
  const existing = await findCommentForManagement(input.commentId);
  assertCommentOwner(existing, input.userId, input.anonKey);
  await prisma.comment.delete({ where: { id: input.commentId } });
}

export async function reactToCommunityComment(input: {
  commentId: string;
  type: keyof typeof commentReactionToDb;
  userId?: string;
  anonKey?: string;
}) {
  const actorKey = commentActorKey(input.userId, input.anonKey);
  if (!actorKey) throw new CommentPermissionError();

  const comment = await findCommentForManagement(input.commentId);
  if (comment.pendingPersonaTypes.length > 0) throw new CommentNotFoundError();
  if (isCommentOwner(comment, input.userId, input.anonKey)) {
    throw new CommentPermissionError();
  }

  const type = commentReactionToDb[input.type];
  const existing = await prisma.commentReaction.findUnique({
    where: {
      commentId_actorKey: {
        commentId: input.commentId,
        actorKey,
      },
    },
  });

  if (existing?.type === type) {
    await prisma.commentReaction.delete({ where: { id: existing.id } });
  } else {
    await prisma.commentReaction.upsert({
      where: {
        commentId_actorKey: {
          commentId: input.commentId,
          actorKey,
        },
      },
      create: { commentId: input.commentId, actorKey, type },
      update: { type },
    });
  }

  const reactions = await prisma.commentReaction.findMany({
    where: { commentId: input.commentId },
  });
  return summarizeCommentReactions(reactions, actorKey);
}

export async function createCommunityReaction(input: {
  postId: string;
  userId: string;
  type: keyof typeof reactionToDb;
}) {
  const type = reactionToDb[input.type];
  const existing = await prisma.reaction.findUnique({
    where: {
      postId_type_userId: {
        postId: input.postId,
        type,
        userId: input.userId,
      },
    },
  });

  if (existing) {
    await prisma.reaction.delete({ where: { id: existing.id } });
  } else {
    await prisma.reaction.create({
      data: {
        postId: input.postId,
        userId: input.userId,
        type,
      },
    });
  }

  const reactions = await prisma.reaction.findMany({
    where: { postId: input.postId },
  });

  return summarizePostReactions(reactions, input.userId);
}

export async function listCommunityScraps(userId: string) {
  const scraps = await prisma.reaction.findMany({
    where: {
      userId,
      type: ReactionType.SAVED,
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      createdAt: true,
      post: {
        select: {
          publicId: true,
          category: true,
          title: true,
        },
      },
    },
  });

  return scraps.map((scrap) => ({
    id: scrap.id,
    savedAt: scrap.createdAt,
    post: {
      ...scrap.post,
      category: categoryFromDb[scrap.post.category],
    },
  }));
}

export async function createCommunityVerdictVote(input: {
  postId: string;
  userId: string;
  choice: keyof typeof verdictToDb;
}) {
  const post = await prisma.post.findUnique({
    where: { id: input.postId },
    select: { category: true },
  });
  if (post?.category !== PostCategory.VERDICT) return null;

  await prisma.verdictVote.upsert({
    where: {
      postId_userId: {
        postId: input.postId,
        userId: input.userId,
      },
    },
    create: {
      postId: input.postId,
      userId: input.userId,
      choice: verdictToDb[input.choice],
    },
    update: { choice: verdictToDb[input.choice] },
  });

  const grouped = await prisma.verdictVote.groupBy({
    by: ["choice"],
    where: { postId: input.postId },
    _count: { choice: true },
  });

  const verdicts = grouped.reduce<VerdictState>(
    (state, item) => {
      state[verdictFromDb[item.choice]] = item._count.choice;
      return state;
    },
    { husband: 0, wife: 0, both: 0, notEnough: 0 },
  );

  return { verdicts, myVerdict: input.choice };
}

async function ensureMissionRecord(mission: (typeof missions)[number]) {
  return prisma.mission.upsert({
    where: { id: mission.id },
    create: { id: mission.id, title: mission.title, prompt: mission.prompt, difficulty: mission.difficulty },
    update: {},
  });
}

export async function completeCommunityMission(input: {
  missionId: string;
  userId: string;
}) {
  const { missionDate, mission } = dailyMissionSelection();
  const missionId = mission.id;
  if (input.missionId !== missionId) return null;

  await ensureMissionRecord(mission);
  await prisma.missionCompletion.upsert({
    where: {
      missionId_userId_completedOn: {
        missionId,
        userId: input.userId,
        completedOn: missionDate,
      },
    },
    create: {
      missionId,
      userId: input.userId,
      completedOn: missionDate,
    },
    update: {},
  });

  return getTodayCommunityMission(input.userId);
}

export async function createCommunityMissionReflection(input: {
  missionId: string;
  userId: string;
  body: string;
}) {
  const { missionDate, mission } = dailyMissionSelection();
  const missionId = mission.id;
  if (input.missionId !== missionId) return null;

  await ensureMissionRecord(mission);
  await prisma.missionReflection.create({
    data: {
      missionId,
      userId: input.userId,
      body: input.body,
      missionDate,
    },
  });

  return getTodayCommunityMission(input.userId);
}

export async function getTodayCommunityMission(userId?: string) {
  const { missionDate, mission: selectedMission } = dailyMissionSelection();
  const missionId = selectedMission.id;
  const [mission, completions, ownCompletion, reflections] = await Promise.all([
    prisma.mission.findUnique({ where: { id: missionId } }),
    prisma.missionCompletion.count({
      where: { missionId, completedOn: missionDate },
    }),
    userId
      ? prisma.missionCompletion.findUnique({
          where: {
            missionId_userId_completedOn: {
              missionId,
              userId,
              completedOn: missionDate,
            },
          },
          select: { id: true },
        })
      : Promise.resolve(null),
    prisma.missionReflection.findMany({
      where: { missionId, missionDate },
      orderBy: { createdAt: "asc" },
      take: 50,
      include: {
        user: { select: { nickname: true, name: true } },
      },
    }),
  ]);
  const fallback = missions.find((item) => item.id === missionId) ?? selectedMission;

  return {
    id: mission?.id ?? fallback.id,
    title: mission?.title ?? fallback.title,
    prompt: mission?.prompt ?? fallback.prompt,
    difficulty: (mission?.difficulty ?? fallback.difficulty) as
      | "3분"
      | "10분"
      | "오늘 안에",
    completions,
    participated: Boolean(ownCompletion),
    reflections: reflections.map((reflection) => ({
      id: reflection.id,
      author: reflection.user.nickname ?? reflection.user.name ?? "부부라이프 회원",
      body: reflection.body,
      createdAt: relativeTime(reflection.createdAt),
    })),
  };
}

export async function listAnonymousLetters(anonKey?: string): Promise<Letter[]> {
  const records = await prisma.anonymousLetter.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      reactions: true,
    },
    take: 12,
  });

  return records.map((letter) => toAnonymousLetter(letter, anonKey));
}

export async function createAnonymousLetter(input: {
  body: string;
}) {
  const letter = await prisma.anonymousLetter.create({
    data: {
      // Kept only for compatibility with the currently deployed reader.
      title: input.body.split(/\r?\n/)[0]?.slice(0, 44) || "익명 편지",
      body: input.body,
      tone: LetterTone.HURT,
    },
    include: {
      reactions: true,
    },
  });

  return toAnonymousLetter(letter);
}

export async function reactToAnonymousLetter(input: {
  letterId: string;
  anonKey: string;
  type: keyof typeof letterReactionToDb;
}) {
  const letter = await prisma.anonymousLetter.findUnique({
    where: { id: input.letterId },
    select: { id: true },
  });
  if (!letter) return null;

  const existing = await prisma.letterReaction.findUnique({
    where: {
      letterId_anonKey: {
        letterId: input.letterId,
        anonKey: input.anonKey,
      },
    },
  });
  const type = letterReactionToDb[input.type];

  if (existing?.type === type) {
    await prisma.letterReaction.delete({ where: { id: existing.id } });
  } else {
    await prisma.letterReaction.upsert({
      where: {
        letterId_anonKey: {
          letterId: input.letterId,
          anonKey: input.anonKey,
        },
      },
      create: {
        letterId: input.letterId,
        anonKey: input.anonKey,
        type,
      },
      update: { type },
    });
  }

  const reactions = await prisma.letterReaction.findMany({
    where: { letterId: input.letterId },
  });

  return summarizeLetterReactions(reactions, input.anonKey);
}

function toAnonymousLetter(
  letter: LetterWithReactions,
  anonKey?: string,
): Letter {
  const legacyTitle = letter.title.trim();
  const body = letter.body.trim();
  const combinedBody =
    legacyTitle && !body.startsWith(legacyTitle)
      ? `${legacyTitle}\n\n${body}`
      : body;

  return {
    id: letter.id,
    body: combinedBody,
    ...summarizeLetterReactions(letter.reactions, anonKey),
  };
}

function summarizeLetterReactions(
  reactions: LetterReactionModel[],
  anonKey?: string,
) {
  const ownReaction = anonKey
    ? reactions.find((reaction) => reaction.anonKey === anonKey)
    : undefined;

  return {
    upvotes: reactions.filter((reaction) => reaction.type === LetterReactionType.UP)
      .length,
    downvotes: reactions.filter(
      (reaction) => reaction.type === LetterReactionType.DOWN,
    ).length,
    myReaction: ownReaction ? letterReactionFromDb[ownReaction.type] : null,
  } satisfies Pick<Letter, "upvotes" | "downvotes" | "myReaction">;
}

export async function createTemperatureCheck(input: {
  score: number;
  note?: string;
  anonKey?: string;
}) {
  return prisma.temperatureCheck.create({
    data: {
      score: input.score,
      note: input.note,
      anonKey: input.anonKey,
    },
  });
}

function toCommunityPost(
  post: PostWithRelations,
  currentUserId?: string,
  currentAnonKey?: string,
  viewerIsAdmin = false,
): CommunityPost {
  const ownVerdict = currentUserId
    ? post.verdictVotes.find((vote) => vote.userId === currentUserId)
    : undefined;
  const pageUpdatedAt = post.comments.reduce(
    (latest, comment) =>
      comment.pendingPersonaTypes.length === 0 && comment.updatedAt > latest ? comment.updatedAt : latest,
    post.updatedAt,
  );
  const fallbackAnonymousAliases = assignFallbackAnonymousAliases(post.comments);

  return {
    id: post.id,
    publicId: post.publicId,
    ...(viewerIsAdmin ? { adminHasMemberAuthor: Boolean(post.authorId && post.author && post.author.role !== "ADMIN" && !isAdminEmail(post.author.email)) } : {}),
    category: categoryFromDb[post.category],
    title: post.title,
    body: post.body,
    author: post.isAnonymous
      ? post.authorName
      : post.author?.nickname ?? post.author?.name ?? post.authorName,
    authorGender: post.showAuthorGender
      ? genderFromAuthor(post.author, true)
      : undefined,
    authorPersonas: normalizeCommentPersonaSnapshots(
      post.authorPersonaSnapshots,
    ),
    authorVerifiedPersonaCount: post.isAnonymous
      ? 0
      : post.author?._count.personas ?? 0,
    coupleStage: post.coupleStage ?? "부부라이프",
    mood: normalizeMood(post.mood),
    temperature: post.temperature ?? 70,
    createdAt: relativeTime(post.createdAt),
    createdAtIso: post.createdAt.toISOString(),
    updatedAtIso: pageUpdatedAt.toISOString(),
    readMinutes: post.readMinutes,
    comments: post.comments.map((comment) =>
      toCommunityComment(
        comment,
        currentUserId,
        currentAnonKey,
        comment.anonymousAlias ?? fallbackAnonymousAliases.get(comment.id),
        viewerIsAdmin,
      ),
    ),
    ...summarizePostReactions(post.reactions, currentUserId),
    verdicts: post.verdictVotes.reduce<VerdictState>(
      (state, vote) => {
        state[verdictFromDb[vote.choice]] += 1;
        return state;
      },
      { husband: 0, wife: 0, both: 0, notEnough: 0 },
    ),
    myVerdict: ownVerdict ? verdictFromDb[ownVerdict.choice] : null,
    tags: post.tags,
    pinned: post.isPinned,
    showAuthorGender: post.showAuthorGender,
    showCommenterGender: post.showCommenterGender,
    commentPersonaRequests: normalizeCommentPersonaRequests(
      post.commentPersonaRequests,
      post.showCommenterGender,
    ),
  };
}

async function findCommentForManagement(commentId: string) {
  const comment = await prisma.comment.findUnique({
    where: { id: commentId },
    include: {
      author: { select: authorSelect },
      reactions: true,
      post: { select: { showCommenterGender: true } },
    },
  });
  if (!comment) throw new CommentNotFoundError();
  return comment;
}

function assertCommentOwner(
  comment: CommentWithAuthor,
  userId?: string,
  anonKey?: string,
) {
  if (!isCommentOwner(comment, userId, anonKey)) {
    throw new CommentPermissionError();
  }
}

function isCommentOwner(
  comment: CommentModel,
  userId?: string,
  anonKey?: string,
) {
  if (userId) return comment.authorId === userId;
  return Boolean(anonKey && !comment.authorId && comment.anonKey === anonKey);
}

function visibleCommentsWhere(userId?: string, anonKey?: string) {
  const published = { pendingPersonaTypes: { isEmpty: true } };
  if (userId) return { OR: [published, { authorId: userId }] };
  if (anonKey) return { OR: [published, { authorId: null, anonKey }] };
  return published;
}

function commentActorKey(userId?: string, anonKey?: string) {
  if (userId) return `user:${userId}`;
  return anonKey ? `anon:${anonKey}` : undefined;
}

function toCommunityComment(
  comment: CommentWithAuthor,
  currentUserId?: string,
  currentAnonKey?: string,
  resolvedAnonymousAlias?: string,
  viewerIsAdmin = false,
) {
  const actorKey = commentActorKey(currentUserId, currentAnonKey);
  const personas = normalizeCommentPersonaSnapshots(comment.personaSnapshots);
  const gender = personas.find((persona) => persona.type === "GENDER")?.value;
  const authorGender: GenderLabel | undefined =
    gender === "남성" || gender === "여성" ? gender : undefined;

  return {
    id: comment.id,
    author: comment.isAnonymous
      ? resolvedAnonymousAlias ??
        comment.anonymousAlias ??
        anonymousCommentAlias(`${comment.postId}:comment:${comment.id}`)
      : comment.author?.nickname ?? comment.author?.name ?? comment.authorName,
    isAnonymous: comment.isAnonymous,
    isGuest: !comment.authorId && !isAiOperatorComment(comment),
    authorGender,
    personas,
    authorVerifiedPersonaCount: comment.isAnonymous
      ? 0
      : comment.author?._count.personas ?? 0,
    body: comment.body,
    tone: commentToneFromDb[comment.tone],
    createdAt: relativeTime(comment.createdAt),
    createdAtIso: comment.createdAt.toISOString(),
    updatedAtIso: comment.updatedAt.toISOString(),
    canManage: isCommentOwner(comment, currentUserId, currentAnonKey),
    isPublished: comment.pendingPersonaTypes.length === 0,
    ...(isCommentOwner(comment, currentUserId, currentAnonKey)
      ? { pendingPersonaTypes: comment.pendingPersonaTypes.filter(isCommentPersonaType) }
      : {}),
    ...summarizeCommentReactions(comment.reactions, actorKey),
    ...(viewerIsAdmin
      ? { adminAuthorKind: adminCommentAuthorKind(comment) }
      : {}),
  };
}

function adminCommentAuthorKind(comment: CommentWithAuthor) {
  if (isAiOperatorComment(comment)) return "ai" as const;
  if (isAdminEmail(comment.author?.email)) return "admin" as const;
  return comment.authorId ? ("member" as const) : ("visitor" as const);
}

function isAiOperatorComment(comment: CommentWithAuthor) {
  return (
    comment.authorName === "운영자A" ||
    comment.authorName === "운영자I" ||
    comment.authorName === "부부라이프 AI 운영자" ||
    comment.id.startsWith("booboolife-ai-")
  );
}

function assignFallbackAnonymousAliases(comments: AnonymousAliasSource[]) {
  const aliasesByCommentId = new Map<string, string>();
  const aliasesByActor = new Map<string, string>();
  const usedAliases = new Set(
    comments.flatMap((comment) =>
      comment.anonymousAlias ? [comment.anonymousAlias] : [],
    ),
  );

  for (const comment of comments) {
    if (!comment.isAnonymous || !comment.anonymousAlias) continue;
    const actorKey = storedCommentActorKey(comment);
    if (actorKey) aliasesByActor.set(actorKey, comment.anonymousAlias);
  }

  for (const comment of comments) {
    if (!comment.isAnonymous || comment.anonymousAlias) continue;
    const actorKey = storedCommentActorKey(comment);
    const existingAlias = actorKey ? aliasesByActor.get(actorKey) : undefined;
    if (existingAlias) {
      aliasesByCommentId.set(comment.id, existingAlias);
      continue;
    }

    const seed = `${comment.postId}:${actorKey ?? `comment:${comment.id}`}`;
    for (let offset = 0; offset < anonymousCommentAliasCount; offset += 1) {
      const candidate = anonymousCommentAlias(seed, offset);
      if (!usedAliases.has(candidate)) {
        aliasesByCommentId.set(comment.id, candidate);
        usedAliases.add(candidate);
        if (actorKey) aliasesByActor.set(actorKey, candidate);
        break;
      }
    }
  }

  return aliasesByCommentId;
}

function storedCommentActorKey(comment: AnonymousAliasSource) {
  if (comment.authorId) return `user:${comment.authorId}`;
  return comment.anonKey ? `anon:${comment.anonKey}` : undefined;
}

function resolveCommentPersonaSnapshots(
  requests: CommentPersonaRequest[],
  disclosures: CommentPersonaDisclosure[],
  personas: NonNullable<AuthorSummary>["personas"],
  previousSnapshots: CommentPersonaSnapshot[] = [],
) {
  const missingTypes: CommentPersonaType[] = [];
  const snapshots = requests.flatMap((request): CommentPersonaSnapshot[] => {
    const disclosure = disclosures.find((item) => item.type === request.type);
    const previous = previousSnapshots.find((item) => item.type === request.type);
    if (!disclosure && previous) return [previous];
    if (disclosure?.skip) {
      if (request.level === "REQUIRED") missingTypes.push(request.type);
      return [];
    }
    const selectedPersona = disclosure?.personaId
      ? personas.find(
          (persona) =>
            persona.id === disclosure.personaId && persona.type === request.type,
        )
      : !disclosure?.value && request.level === "REQUIRED"
        ? personas.find((persona) => persona.type === request.type && persona.isPublic) ??
          personas.find((persona) => persona.type === request.type)
        : undefined;

    if (disclosure?.personaId && !selectedPersona) {
      throw new InvalidCommentPersonaError("선택한 정보를 다시 확인해 주세요.");
    }

    if (selectedPersona) return [snapshotFromPersona(selectedPersona)];

    if (disclosure?.value) {
      try {
        const normalized = normalizePersonaValue(
          request.type as PersonaType,
          disclosure.value,
        );
        return [
          {
            type: request.type,
            label: commentPersonaLabels[request.type],
            value: displayPersonaValue(
              request.type,
              normalized.value,
              normalized.normalizedValue,
            ),
            verified: false,
          },
        ];
      } catch {
        throw new InvalidCommentPersonaError(`${commentPersonaLabels[request.type]} 정보를 확인해 주세요.`);
      }
    }

    if (request.level === "REQUIRED") missingTypes.push(request.type);
    return [];
  });

  return { snapshots, missingTypes };
}


function snapshotFromPersona(
  persona: NonNullable<AuthorSummary>["personas"][number],
): CommentPersonaSnapshot {
  const type = persona.type as CommentPersonaType;
  return {
    type,
    label: commentPersonaLabels[type],
    value: displayPersonaValue(type, persona.value, persona.normalizedValue),
    verified: persona.status === PersonaVerificationStatus.VERIFIED,
  };
}

function resolvePostAuthorPersonaSnapshots(
  personaIds: string[],
  personas: NonNullable<AuthorSummary>["personas"],
) {
  const selectedIds = new Set(personaIds);
  const seenTypes = new Set<CommentPersonaType>();

  return personas
    .filter(
      (persona) =>
        selectedIds.has(persona.id) &&
        commentPersonaTypes.includes(persona.type as CommentPersonaType),
    )
    .sort(
      (left, right) =>
        commentPersonaTypes.indexOf(left.type as CommentPersonaType) -
        commentPersonaTypes.indexOf(right.type as CommentPersonaType),
    )
    .flatMap((persona): CommentPersonaSnapshot[] => {
      const type = persona.type as CommentPersonaType;
      if (seenTypes.has(type)) return [];
      seenTypes.add(type);
      return [snapshotFromPersona(persona)];
    });
}

function displayPersonaValue(
  type: CommentPersonaType,
  value: string,
  normalizedValue: string,
) {
  if (type !== "MARRIAGE_YEARS") return value;
  const marriageYear = parseMarriageYear(normalizedValue);
  return marriageYear === null ? value : formatMarriageYear(marriageYear);
}

function genderFromAuthor(
  author: AuthorSummary,
  includePrivate = false,
): GenderLabel | undefined {
  const persona = author?.personas.find(
    (item) => includePrivate || item.isPublic,
  );

  return persona?.value === "남성" || persona?.value === "여성"
    ? persona.value
    : undefined;
}

function summarizeCommentReactions(
  reactions: CommentReactionModel[],
  actorKey?: string,
) {
  const ownReaction = actorKey
    ? reactions.find((reaction) => reaction.actorKey === actorKey)
    : undefined;

  return {
    upvotes: reactions.filter(
      (reaction) => reaction.type === CommentReactionType.UP,
    ).length,
    downvotes: reactions.filter(
      (reaction) => reaction.type === CommentReactionType.DOWN,
    ).length,
    myReaction: ownReaction ? commentReactionFromDb[ownReaction.type] : null,
  };
}

function summarizePostReactions(
  reactions: ReactionModel[],
  currentUserId?: string,
): { reactions: ReactionState; myReactions: ReactionSelection } {
  const counts: ReactionState = {
    empathy: reactions.filter(
      (reaction) => reaction.type === ReactionType.EMPATHY,
    ).length,
    saved: reactions.filter(
      (reaction) => reaction.type === ReactionType.SAVED,
    ).length,
  };
  const selected: ReactionSelection = {
    empathy: reactions.some(
      (reaction) =>
        reaction.type === ReactionType.EMPATHY &&
        Boolean(currentUserId) &&
        reaction.userId === currentUserId,
    ),
    saved: reactions.some(
      (reaction) =>
        reaction.type === ReactionType.SAVED &&
        Boolean(currentUserId) &&
        reaction.userId === currentUserId,
    ),
  };

  return { reactions: counts, myReactions: selected };
}

function moodFromTemperature(score?: number) {
  if (score == null) return "warm";
  if (score >= 80) return "thankful";
  if (score >= 65) return "warm";
  if (score >= 45) return "need-talk";
  return "tired";
}

function normalizeMood(mood?: string | null): CommunityPost["mood"] {
  if (
    mood === "warm" ||
    mood === "tired" ||
    mood === "need-talk" ||
    mood === "thankful"
  ) {
    return mood;
  }

  return "warm";
}

function relativeTime(date: Date) {
  const diffMs = Date.now() - date.getTime();
  const diffMinutes = Math.max(0, Math.floor(diffMs / 60000));

  if (diffMinutes < 1) return "방금 전";
  if (diffMinutes < 60) return `${diffMinutes}분 전`;

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}시간 전`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}일 전`;

  return date.toLocaleDateString("ko-KR", {
    month: "long",
    day: "numeric",
    timeZone: "Asia/Seoul",
  });
}
