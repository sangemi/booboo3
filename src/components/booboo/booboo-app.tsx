"use client";

import {
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Flame,
  Heart,
  Lock,
  MessageCircle,
  Pencil,
  Plus,
  Send,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";

import { CommentPersonaLayer } from "@/components/booboo/comment-persona-layer";
import { useCommentDrafts } from "@/components/booboo/use-comment-drafts";
import { usePostReading } from "@/components/booboo/use-post-reading";
import { PostModerationControls } from "@/components/booboo/post-moderation-controls";
import { VerifiedName } from "@/components/booboo/verified-name";
import {
  AuthorPersonaPicker,
  CommentPersonaRequestEditor,
  type ProfilePersonaOption,
} from "@/components/booboo/comment-persona-controls";
import {
  categories,
  categoryLabels,
  CategoryKey,
  COMMUNITY_POST_PAGE_SIZE,
  CommentItem,
  CommunityPost,
  dailyMissionSelection,
  emptyVerdicts,
  Letter,
  letters,
  Mission,
  VerdictState,
} from "@/lib/community-data";
import { cn } from "@/lib/utils";
import { isAdminEmail } from "@/lib/admin-access";
import type { PostEngagement } from "@/lib/post-engagement";
import {
  commentPersonaLabels,
  defaultCommentPersonaRequests,
  type CommentPersonaDisclosure,
  type CommentPersonaRequest,
} from "@/lib/comment-persona";
import { SiteFooter } from "@/components/booboo/site-footer";
import { SiteHeader } from "@/components/booboo/site-header";
import { TodayHavruta } from "@/components/booboo/today-havruta";
import type { HavrutaPreview, HomeDailyFeature } from "@/lib/daily-feature";

const verdictOptions: Array<{
  key: keyof VerdictState;
  label: string;
  description: string;
}> = [
  { key: "husband", label: "남편 의견", description: "남편의 생각에 더 공감해요" },
  { key: "wife", label: "아내 의견", description: "아내의 생각에 더 공감해요" },
  { key: "both", label: "두 사람 모두", description: "두 사람의 생각 모두 이해돼요" },
  {
    key: "notEnough",
    label: "조금 더 듣고 싶어요",
    description: "판단하려면 이야기가 더 필요해요",
  },
];

const goalMessages = [
  "더 다정하게 살고, 더 건강하게 다투기",
  "다른 보통 부부는 어떻게 살아갈까요?",
] as const;

const adminCommentAuthorLabels: Record<
  NonNullable<CommentItem["adminAuthorKind"]>,
  string
> = {
  admin: "관리자",
  member: "회원",
  visitor: "비회원",
  ai: "AI 운영",
};

type BoobooAppProps = {
  initialPost?: CommunityPost;
  initialPosts: CommunityPost[] | null;
  initialPostListPage?: number;
  initialPostListTotal?: number;
  initialLetters?: Letter[];
  initialMission?: Mission;
  initialDailyFeature?: HomeDailyFeature;
  initialCategory?: CategoryKey;
};

function withSelectedPost(posts: CommunityPost[], selected?: CommunityPost) {
  return selected && !posts.some((post) => post.publicId === selected.publicId)
    ? [selected, ...posts]
    : posts;
}

export function BoobooApp({
  initialPost,
  initialPosts,
  initialPostListPage = 1,
  initialPostListTotal,
  initialLetters,
  initialMission,
  initialDailyFeature,
  initialCategory,
}: BoobooAppProps) {
  const GoalHeading = initialPost ? "p" : "h1";
  const PostHeading = initialPost ? "h1" : "h2";
  const router = useRouter();
  const { data: session, status: sessionStatus } = useSession();
  const [posts, setPosts] = useState(() => withSelectedPost(initialPosts ?? [], initialPost));
  const [postPage, setPostPage] = useState(initialPostListPage);
  const [postTotal, setPostTotal] = useState(
    initialPostListTotal ?? initialPosts?.length ?? 0,
  );
  const [postListUnavailable, setPostListUnavailable] = useState(initialPosts === null);
  const [postListAttempt, setPostListAttempt] = useState(0);
  const [activeCategory, setActiveCategory] = useState<CategoryKey>(
    initialCategory ?? "all",
  );
  const [goalMessageIndex, setGoalMessageIndex] = useState(0);
  const [showGoal, setShowGoal] = useState(false);
  const [adminViewCounts, setAdminViewCounts] = useState<Record<number, number>>({});
  const [adminEngagement, setAdminEngagement] = useState<Record<number, PostEngagement>>({});
  const canReadViews = isAdminEmail(session?.user?.email);
  const [query, setQuery] = useState("");
  const [todayMission, setTodayMission] = useState<Mission>(
    () => initialDailyFeature && "mission" in initialDailyFeature
      ? initialDailyFeature.mission
      : initialMission ?? dailyMissionSelection().mission,
  );
  const [todayHavruta, setTodayHavruta] = useState<HavrutaPreview | null | undefined>(
    initialDailyFeature && "havruta" in initialDailyFeature ? initialDailyFeature.havruta : undefined,
  );
  const [missionOpen, setMissionOpen] = useState(false);
  const [missionReflectionDraft, setMissionReflectionDraft] = useState("");
  const [pendingMissionAction, setPendingMissionAction] = useState(false);
  const [communityLetters, setCommunityLetters] = useState(
    initialLetters !== undefined ? initialLetters : letters,
  );
  const [selectedPostId, setSelectedPostId] = useState(
    initialPost?.id ?? initialPosts?.[0]?.id ?? "",
  );
  const [mobileDetailOpen, setMobileDetailOpen] = useState(Boolean(initialPost));
  const [composerOpen, setComposerOpen] = useState(false);
  const [newPost, setNewPost] = useState({
    title: "",
    body: "",
    category: "talk" as Exclude<CategoryKey, "all">,
    authorPersonaIds: [] as string[],
    commentPersonaRequests: [...defaultCommentPersonaRequests],
  });
  const [commentDrafts, setCommentDrafts] = useCommentDrafts(
    sessionStatus === "loading"
      ? "loading"
      : session?.user?.id ? `member:${session.user.id}` : "visitor",
  );
  const [commentSubmitErrors, setCommentSubmitErrors] = useState<
    Record<string, string>
  >({});
  const [commentCooldownSeconds, setCommentCooldownSeconds] = useState(0);
  const [postAsMe, setPostAsMe] = useState(false);
  const [commentAsMe, setCommentAsMe] = useState(false);
  const [letterDraft, setLetterDraft] = useState("");
  const [selectedLetterId, setSelectedLetterId] = useState<string | null>(null);
  const [pendingLetterReaction, setPendingLetterReaction] = useState(false);
  const [postSubmitError, setPostSubmitError] = useState("");
  const [profilePersonas, setProfilePersonas] = useState<
    ProfilePersonaOption[] | null
  >(null);
  const [personaPromptIds, setPersonaPromptIds] = useState<string[]>([]);
  const commentSubmitting = useRef(false);
  const [commentPending, setCommentPending] = useState(false);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      setGoalMessageIndex(Math.floor(Math.random() * goalMessages.length));
      setShowGoal(Math.random() < 0.1);
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    async function loadPosts() {
      try {
        const params = new URLSearchParams({ page: String(initialPostListPage) });
        if (initialCategory && initialCategory !== "all") {
          params.set("category", initialCategory);
        }
        const response = await fetch(`/api/community/posts?${params.toString()}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Could not load community posts");

        const payload = (await response.json()) as {
          posts?: CommunityPost[];
          page?: number;
          total?: number;
          source?: string;
        };

        if (controller.signal.aborted) return;
        if (payload.source !== "database" || !Array.isArray(payload.posts)) {
          throw new Error("Missing database post list");
        }
        const nextPosts = withSelectedPost(payload.posts, initialPost);
        setPosts(nextPosts);
        setPostPage(payload.page ?? initialPostListPage);
        setPostTotal(payload.total ?? nextPosts.length);
        setPostListUnavailable(false);
        const requestedPost = initialPost
          ? nextPosts.find((post) => post.publicId === initialPost.publicId)
          : undefined;
        setSelectedPostId(requestedPost?.id ?? nextPosts[0]?.id ?? "");
      } catch {
        if (controller.signal.aborted) return;
        setPosts(withSelectedPost(initialPosts ?? [], initialPost));
        setPostPage(initialPostListPage);
        setPostTotal(initialPostListTotal ?? initialPosts?.length ?? 0);
        setPostListUnavailable(initialPosts === null);
        setSelectedPostId(initialPost?.id ?? initialPosts?.[0]?.id ?? "");
      }
    }

    loadPosts();
    return () => controller.abort();
  }, [initialCategory, initialPost, initialPostListPage, initialPostListTotal, initialPosts, postListAttempt]);

  useEffect(() => {
    let active = true;

    async function loadLetters() {
      try {
        const response = await fetch("/api/community/letters", {
          cache: "no-store",
        });
        if (!response.ok) return;

        const payload = (await response.json()) as {
          letters?: typeof letters;
        };
        if (!active || !payload.letters) return;
        setCommunityLetters(payload.letters);
      } catch {
        return;
      }
    }

    async function loadTodayMission() {
      try {
        const response = await fetch(initialPost ? "/api/community/missions/today" : "/api/community/daily-feature", {
          cache: "no-store",
        });
        if (!response.ok) return;

        const payload = (await response.json()) as HomeDailyFeature;
        if (!active) return;
        if ("mission" in payload) {
          setTodayMission(payload.mission);
          setTodayHavruta(undefined);
        } else {
          setTodayHavruta(payload.havruta);
        }
      } catch {
        return;
      }
    }

    loadLetters();
    loadTodayMission();

    const refreshMission = () => {
      if (document.visibilityState === "visible") loadTodayMission();
    };
    const missionTimer = window.setInterval(refreshMission, 60_000);
    document.addEventListener("visibilitychange", refreshMission);

    return () => {
      active = false;
      window.clearInterval(missionTimer);
      document.removeEventListener("visibilitychange", refreshMission);
    };
  }, [initialPost]);

  const filteredPosts = useMemo(() => {
    const normalized = query.trim().toLowerCase();

    return posts.filter((post) => {
      const inCategory =
        activeCategory === "all" ||
        activeCategory === visibleCategoryForPost(post.category);
      const inQuery =
        normalized.length === 0 ||
        `${post.title} ${post.body} ${post.author} ${post.tags.join(" ")}`
          .toLowerCase()
          .includes(normalized);

      return inCategory && inQuery;
    });
  }, [activeCategory, posts, query]);

  const selectedPost =
    filteredPosts.find((post) => post.id === selectedPostId) ?? filteredPosts[0];
  const viewPostId = selectedPost?.publicId;
  const viewPostIds = posts.map((post) => post.publicId).slice(0, 100).join(",");

  usePostReading(viewPostId, sessionStatus !== "loading" && !canReadViews &&
    (initialPost?.publicId === viewPostId || (mobileDetailOpen && selectedPostId === selectedPost?.id)));

  useEffect(() => {
    if (!canReadViews || !viewPostIds) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/community/post-views?ids=${viewPostIds}`, { cache: "no-store" });
        if (!response.ok) return;
        const payload = await response.json() as { counts: Record<number, number>; engagement?: Record<number, PostEngagement> };
        if (active) {
          setAdminViewCounts(payload.counts);
          setAdminEngagement(payload.engagement ?? {});
        }
      } catch {
        // View tracking must never interrupt reading or commenting.
      }
    }, 500);
    return () => { active = false; window.clearTimeout(timer); };
  }, [viewPostId, viewPostIds, canReadViews]);
  const selectedLetter = communityLetters.find(
    (letter) => letter.id === selectedLetterId,
  );
  const commentCoolingDown = commentCooldownSeconds > 0;
  const selectedPostIndex = selectedPost
    ? filteredPosts.findIndex((post) => post.id === selectedPost.id)
    : -1;
  const canGoPrevious = selectedPostIndex > 0;
  const canGoNext =
    selectedPostIndex >= 0 && selectedPostIndex < filteredPosts.length - 1;
  const postTotalPages = Math.max(
    1,
    Math.ceil(postTotal / COMMUNITY_POST_PAGE_SIZE),
  );
  const pageLinkCount = Math.min(5, postTotalPages);
  const firstPageLink = Math.max(
    1,
    Math.min(postPage - 2, postTotalPages - pageLinkCount + 1),
  );

  useEffect(() => {
    if (!mobileDetailOpen || !window.matchMedia("(max-width: 1279px)").matches) {
      return;
    }

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, [mobileDetailOpen]);

  useEffect(() => {
    if (commentCooldownSeconds <= 0) return;

    const timeout = window.setTimeout(
      () => setCommentCooldownSeconds((current) => Math.max(0, current - 1)),
      1000,
    );
    return () => window.clearTimeout(timeout);
  }, [commentCooldownSeconds]);

  useEffect(() => {
    if (!selectedLetterId) return;

    const originalOverflow = document.body.style.overflow;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelectedLetterId(null);
    };

    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", closeOnEscape);

    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [selectedLetterId]);

  useEffect(() => {
    if (!missionOpen) return;

    const originalOverflow = document.body.style.overflow;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMissionOpen(false);
    };

    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", closeOnEscape);

    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [missionOpen]);

  useEffect(() => {
    if (!composerOpen || !session?.user || profilePersonas !== null) return;

    let active = true;
    void fetch("/api/profile", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) return [];
        const payload = (await response.json()) as {
          personas?: ProfilePersonaOption[];
        };
        return payload.personas ?? [];
      })
      .then((personas) => {
        if (active) setProfilePersonas(personas);
      })
      .catch(() => {
        if (active) setProfilePersonas([]);
      });

    return () => {
      active = false;
    };
  }, [composerOpen, profilePersonas, session?.user]);

  function selectPost(post: CommunityPost) {
    setSelectedPostId(post.id);
    setMobileDetailOpen(true);
  }

  function listPageHref(page: number) {
    const params = new URLSearchParams();
    if (activeCategory !== "all") params.set("category", activeCategory);
    if (page > 1) params.set("page", String(page));
    const query = params.toString();
    return initialPost
      ? `/talk/post/${initialPost.publicId}${query ? `?${query}` : ""}`
      : `/${query ? `?${query}` : ""}`;
  }

  function postHref(publicId: number) {
    const params = new URLSearchParams();
    if (activeCategory !== "all") params.set("category", activeCategory);
    if (postPage > 1) params.set("page", String(postPage));
    const query = params.toString();
    return `/talk/post/${publicId}${query ? `?${query}` : ""}`;
  }

  function homeHref(category: CategoryKey, page = 1) {
    const params = new URLSearchParams();
    if (category !== "all") params.set("category", category);
    if (page > 1) params.set("page", String(page));
    const query = params.toString();
    return `/${query ? `?${query}` : ""}`;
  }

  function onPostModerated(postId: string) {
    setPosts((current) => current.filter((post) => post.id !== postId));
    setMobileDetailOpen(false);
    router.replace(homeHref(activeCategory, postPage));
  }

  function selectCategory(category: CategoryKey) {
    setActiveCategory(category);
    if (!initialPost) {
      router.replace(homeHref(category), { scroll: false });
    }
    if (category !== "all") {
      setNewPost((current) => ({ ...current, category }));
    }
  }

  function moveSelectedPost(direction: -1 | 1) {
    if (selectedPostIndex < 0) return;

    const nextPost = filteredPosts[selectedPostIndex + direction];
    if (!nextPost) return;

    selectPost(nextPost);
    router.push(postHref(nextPost.publicId), { scroll: false });
  }

  async function reactToPost(
    postId: string,
    type: keyof CommunityPost["reactions"],
  ) {
    if (sessionStatus === "loading") return;
    if (!session?.user) {
      const callbackUrl = `${window.location.pathname}${window.location.search}`;
      router.push(`/login?callbackUrl=${encodeURIComponent(callbackUrl)}`);
      return;
    }

    try {
      const response = await fetch(
        type === "saved"
          ? "/api/profile/scraps"
          : `/api/community/posts/${postId}/reactions`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(type === "saved" ? { postId } : { type }),
        },
      );
      if (!response.ok) return;

      const payload = (await response.json()) as {
        reactions?: CommunityPost["reactions"];
        myReactions?: CommunityPost["myReactions"];
      };
      if (!payload.reactions || !payload.myReactions) return;

      setPosts((current) =>
        current.map((post) =>
          post.id === postId
            ? {
                ...post,
                reactions: payload.reactions!,
                myReactions: payload.myReactions,
              }
            : post,
        ),
      );
    } catch {
      return;
    }
  }

  async function submitPost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session?.user?.id) {
      setPostSubmitError("로그인 후 글을 올릴 수 있습니다.");
      return;
    }
    if (!newPost.title.trim() || !newPost.body.trim()) return;
    setPostSubmitError("");

    try {
      const response = await fetch("/api/community/posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: newPost.category,
          title: newPost.title,
          body: newPost.body,
          tags: ["새글"],
          isAnonymous: !postAsMe,
          showAuthorGender: newPost.authorPersonaIds.some((id) =>
            profilePersonas?.some(
              (persona) => persona.id === id && persona.type === "GENDER",
            ),
          ),
          authorPersonaIds: newPost.authorPersonaIds,
          showCommenterGender: newPost.commentPersonaRequests.some(
            (request) => request.type === "GENDER",
          ),
          commentPersonaRequests: newPost.commentPersonaRequests,
        }),
      });

      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          const result = await response.json();
          setPostSubmitError(result.error === "EMAIL_VERIFICATION_REQUIRED"
            ? "이메일 인증 후 글을 올릴 수 있습니다. 로그인 화면에서 인증해 주세요."
            : "로그인 상태와 계정 이용 권한을 확인해 주세요.");
          return;
        }
        if (response.status === 429) {
          const result = (await response.json()) as { retryAfterSeconds?: number };
          const minutes = Math.ceil((result.retryAfterSeconds ?? 180) / 60);
          setPostSubmitError(`같은 IP에서는 3분에 글을 하나만 올릴 수 있습니다. ${minutes}분 뒤 다시 시도해 주세요.`);
          return;
        }
        setPostSubmitError("글을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.");
        return;
      }

      const payload = (await response.json()) as { post?: CommunityPost };
      if (!payload.post) {
        setPostSubmitError("글을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.");
        return;
      }

      setPosts((current) => [payload.post!, ...current]);
      setSelectedPostId(payload.post.id);
      router.push(postHref(payload.post.publicId), { scroll: false });
    } catch {
      setPostSubmitError("글을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.");
      return;
    }

    setNewPost({
      title: "",
      body: "",
      category: "talk",
      authorPersonaIds: [],
      commentPersonaRequests: [...defaultCommentPersonaRequests],
    });
    setPostAsMe(false);
    setComposerOpen(false);
  }

  async function voteVerdict(postId: string, choice: keyof VerdictState) {
    if (!session?.user) {
      const callbackUrl = `${window.location.pathname}${window.location.search}`;
      router.push(`/login?callbackUrl=${encodeURIComponent(callbackUrl)}`);
      return;
    }

    try {
      const response = await fetch(`/api/community/posts/${postId}/verdicts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ choice }),
      });
      if (!response.ok) return;

      const payload = (await response.json()) as {
        verdicts?: VerdictState;
        myVerdict?: keyof VerdictState;
      };
      if (!payload.verdicts || !payload.myVerdict) return;

      setPosts((current) =>
        current.map((post) =>
          post.id === postId
            ? {
                ...post,
                verdicts: payload.verdicts!,
                myVerdict: payload.myVerdict,
              }
            : post,
        ),
      );
    } catch {
      return;
    }
  }

  async function submitComment(postId: string, event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const draft = commentDrafts[postId]?.trim();
    if (!draft || commentCoolingDown || commentSubmitting.current) return;
    commentSubmitting.current = true;
    setCommentPending(true);
    try {
      await persistComment(postId, draft);
    } finally {
      commentSubmitting.current = false;
      setCommentPending(false);
    }
  }

  async function updateCommentPersonas(
    postId: string,
    commentId: string,
    personaDisclosures: CommentPersonaDisclosure[],
  ) {
    const response = await fetch(`/api/community/comments/${commentId}/personas`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ personaDisclosures }),
    });
    const payload = (await response.json()) as { comment?: CommentItem; error?: string };
    if (!response.ok || !payload.comment) {
      throw new Error(payload.error ?? "정보를 저장하지 못했습니다. 다시 시도해 주세요.");
    }
    setPosts((current) => current.map((post) => post.id === postId
      ? { ...post, comments: post.comments.map((comment) => comment.id === commentId ? payload.comment! : comment) }
      : post));
  }

  function dismissPersonaPrompt(commentId: string) {
    setPersonaPromptIds((current) => current.filter((id) => id !== commentId));
  }

  async function persistComment(
    postId: string,
    draft: string,
  ) {
    setCommentSubmitErrors((current) => ({ ...current, [postId]: "" }));

    try {
      const response = await fetch(`/api/community/posts/${postId}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          body: draft,
          tone: "support",
          isAnonymous: !commentAsMe,
        }),
      });

      const payload = (await response.json()) as {
        comment?: CommentItem;
        error?: string;
        retryAfterSeconds?: number;
      };

      if (response.status === 429) {
        const retryAfterSeconds = payload.retryAfterSeconds ?? 10;
        setCommentCooldownSeconds(retryAfterSeconds);
        setCommentSubmitErrors((current) => ({
          ...current,
          [postId]: `댓글은 10초에 한 번 작성할 수 있습니다. ${retryAfterSeconds}초 후 다시 시도해 주세요.`,
        }));
        return false;
      }

      if (response.ok && payload.comment) {
        setPosts((current) =>
          current.map((post) =>
            post.id === postId
              ? { ...post, comments: [...post.comments, payload.comment!] }
              : post,
          ),
        );
        setCommentDrafts((current) => ({ ...current, [postId]: "" }));
        setCommentCooldownSeconds(10);
        setPersonaPromptIds((current) => [...current, payload.comment!.id]);
        return true;
      }
    } catch {
      // The error below keeps unsaved comments from looking published.
    }
    setCommentSubmitErrors((current) => ({
      ...current,
      [postId]:
        "댓글을 저장하지 못했습니다. 작성한 내용은 그대로 두었으니 다시 시도해 주세요.",
    }));
    return false;
  }

  async function updateComment(
    postId: string,
    commentId: string,
    body: string,
  ) {
    try {
      const response = await fetch(`/api/community/comments/${commentId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body }),
      });
      if (!response.ok) return false;

      const payload = (await response.json()) as { comment?: CommentItem };
      if (!payload.comment) return false;
      setPosts((current) =>
        current.map((post) =>
          post.id === postId
            ? {
                ...post,
                comments: post.comments.map((comment) =>
                  comment.id === commentId ? payload.comment! : comment,
                ),
              }
            : post,
        ),
      );
      return true;
    } catch {
      return false;
    }
  }

  async function deleteComment(postId: string, commentId: string) {
    try {
      const response = await fetch(`/api/community/comments/${commentId}`, {
        method: "DELETE",
      });
      if (!response.ok) return false;

      setPosts((current) =>
        current.map((post) =>
          post.id === postId
            ? {
                ...post,
                comments: post.comments.filter(
                  (comment) => comment.id !== commentId,
                ),
              }
            : post,
        ),
      );
      return true;
    } catch {
      return false;
    }
  }

  async function reactToComment(
    postId: string,
    commentId: string,
    type: "up" | "down",
  ) {
    try {
      const response = await fetch(
        `/api/community/comments/${commentId}/reactions`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ type }),
        },
      );
      if (!response.ok) return false;

      const payload = (await response.json()) as {
        reaction?: Pick<CommentItem, "upvotes" | "downvotes" | "myReaction">;
      };
      if (!payload.reaction) return false;
      setPosts((current) =>
        current.map((post) =>
          post.id === postId
            ? {
                ...post,
                comments: post.comments.map((comment) =>
                  comment.id === commentId
                    ? { ...comment, ...payload.reaction }
                    : comment,
                ),
              }
            : post,
        ),
      );
      return true;
    } catch {
      return false;
    }
  }

  async function participateInMission() {
    if (pendingMissionAction || todayMission.participated) return;
    if (sessionStatus === "loading") return;
    if (!session?.user) {
      const callbackUrl = `${window.location.pathname}${window.location.search}`;
      router.push(`/login?callbackUrl=${encodeURIComponent(callbackUrl)}`);
      return;
    }

    setPendingMissionAction(true);
    try {
      const response = await fetch(
        `/api/community/missions/${todayMission.id}/complete`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        },
      );
      if (!response.ok) return;

      const payload = (await response.json()) as { mission?: Mission };
      if (payload.mission) setTodayMission(payload.mission);
    } catch {
      return;
    } finally {
      setPendingMissionAction(false);
    }
  }

  async function submitMissionReflection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = missionReflectionDraft.trim();
    if (!body || pendingMissionAction) return;
    if (sessionStatus === "loading") return;
    if (!session?.user) {
      const callbackUrl = `${window.location.pathname}${window.location.search}`;
      router.push(`/login?callbackUrl=${encodeURIComponent(callbackUrl)}`);
      return;
    }

    setPendingMissionAction(true);
    try {
      const response = await fetch(
        `/api/community/missions/${todayMission.id}/reflections`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ body }),
        },
      );
      if (!response.ok) return;

      const payload = (await response.json()) as { mission?: Mission };
      if (!payload.mission) return;
      setTodayMission(payload.mission);
      setMissionReflectionDraft("");
    } catch {
      return;
    } finally {
      setPendingMissionAction(false);
    }
  }

  async function submitLetter() {
    const body = letterDraft.trim();
    if (!body) return;

    try {
      const response = await fetch("/api/community/letters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body }),
      });
      if (!response.ok) return;

      const payload = (await response.json()) as {
        letter?: (typeof letters)[number];
      };
      if (!payload.letter) return;

      setCommunityLetters((current) => [payload.letter!, ...current]);
      setLetterDraft("");
    } catch {
      return;
    }
  }

  async function reactToLetter(letterId: string, type: "up" | "down") {
    if (pendingLetterReaction) return;
    setPendingLetterReaction(true);

    try {
      const response = await fetch(
        `/api/community/letters/${letterId}/reactions`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ type }),
        },
      );
      if (!response.ok) return;

      const payload = (await response.json()) as {
        reaction?: Pick<Letter, "upvotes" | "downvotes" | "myReaction">;
      };
      if (!payload.reaction) return;

      setCommunityLetters((current) =>
        current.map((letter) =>
          letter.id === letterId ? { ...letter, ...payload.reaction } : letter,
        ),
      );
    } catch {
      return;
    } finally {
      setPendingLetterReaction(false);
    }
  }

  return (
    <main className="min-h-screen bg-[var(--background)]">
      <SiteHeader
        active="community"
        query={query}
        onQueryChange={setQuery}
        muted
        hiddenOnMobile={mobileDetailOpen}
      />

      <section className="mx-auto grid w-full max-w-[1440px] gap-4 px-4 py-5 md:px-8 lg:grid-cols-[minmax(0,1fr)_260px] xl:grid-cols-[minmax(0,1fr)_280px]">
        <section className="min-w-0 space-y-4">
          {showGoal ? <div className="rounded-[8px] border border-[#eee6df] bg-[#fcfaf8] px-4 py-3 text-[#6f6964] opacity-80 transition-opacity duration-200 hover:opacity-100 md:px-5">
            <GoalHeading className="text-sm font-normal leading-7 md:text-base">
              <span className="mr-2 inline-flex items-center gap-1.5 rounded-[6px] bg-[#f4ebe3] px-2.5 py-1 align-middle text-[11px] font-bold text-[var(--plum)]">
                <Sparkles className="size-3.5" />
                목표
              </span>
              {" "}
              <span>{goalMessages[goalMessageIndex]}</span>
            </GoalHeading>
          </div> : null}

          <div className="flex overflow-hidden rounded-[8px] border border-[#eee6df] bg-[#fcfaf8] opacity-80 transition-opacity duration-200 hover:opacity-100 focus-within:opacity-100">
            <nav className="flex min-w-0 flex-1 gap-1 overflow-x-auto p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {categories.map((category) => {
                const active = activeCategory === category.key;

                return (
                  <button
                    key={category.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => selectCategory(category.key)}
                    className={cn(
                      "h-10 shrink-0 rounded-[6px] px-3 text-sm font-bold transition sm:px-4",
                      active
                        ? "bg-[var(--plum)] text-white"
                        : "text-[var(--ink-soft)] hover:bg-[#f7eee7] hover:text-[var(--foreground)]",
                    )}
                  >
                    {category.label}
                  </button>
                );
              })}
            </nav>
            <div className="shrink-0 border-l border-[#eee6df] p-1">
              <button
                type="button"
                aria-expanded={composerOpen}
                aria-controls="community-composer"
                onClick={() => {
                  if (!session?.user?.id) {
                    router.push(`/login?callbackUrl=${encodeURIComponent(`${window.location.pathname}${window.location.search}`)}`);
                    return;
                  }
                  setComposerOpen((value) => !value);
                }}
                className={cn(
                  "inline-flex h-10 items-center justify-center gap-1.5 rounded-[6px] px-3 text-xs font-bold transition sm:px-4 sm:text-sm",
                  composerOpen
                    ? "bg-[#f4ebe3] text-[var(--plum)]"
                    : "bg-[var(--coral)] text-white hover:bg-[#ef665a]",
                )}
              >
                <Plus className="size-4" aria-hidden="true" />
                글쓰기
              </button>
            </div>
          </div>

          {composerOpen ? (
            <form
              id="community-composer"
              onSubmit={submitPost}
              className="rounded-[8px] border border-[var(--line)] bg-white p-4 shadow-[0_14px_40px_rgba(75,54,38,0.08)]"
            >
              <div className="grid gap-3 md:grid-cols-[180px_1fr]">
                <select
                  value={newPost.category}
                  onChange={(event) =>
                    setNewPost((current) => ({
                      ...current,
                      category: event.target.value as Exclude<CategoryKey, "all">,
                    }))
                  }
                  className="h-11 rounded-[8px] border border-[var(--line)] bg-white px-3 text-sm outline-none focus:border-[var(--plum)]"
                >
                  {categories
                    .filter((category) => category.key !== "all")
                    .map((category) => (
                      <option key={category.key} value={category.key}>
                        {category.label}
                      </option>
                    ))}
                </select>
                <input
                  value={newPost.title}
                  onChange={(event) =>
                    setNewPost((current) => ({
                      ...current,
                      title: event.target.value,
                    }))
                  }
                  className="h-11 rounded-[8px] border border-[var(--line)] px-3 text-sm outline-none focus:border-[var(--plum)]"
                  placeholder="무슨 이야기를 나눌까요?"
                />
              </div>
              <textarea
                value={newPost.body}
                onChange={(event) =>
                  setNewPost((current) => ({ ...current, body: event.target.value }))
                }
                className="mt-3 min-h-32 w-full resize-y rounded-[8px] border border-[var(--line)] p-3 text-sm leading-6 outline-none focus:border-[var(--plum)]"
                placeholder="상황, 마음, 원하는 피드백을 적어주세요."
              />
              <div className="mt-2 border-t border-[var(--line)] pt-2 opacity-60 transition-opacity duration-150 hover:opacity-85 focus-within:opacity-100">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold text-[var(--ink-soft)]">
                      글쓴이
                    </span>
                    <div className="flex rounded-[7px] border border-[var(--line)] bg-[#faf7f4] p-0.5">
                      <button
                        type="button"
                        aria-pressed={!postAsMe || !session?.user}
                        onClick={() => setPostAsMe(false)}
                        className={cn(
                          "h-7 rounded-[5px] px-2.5 text-[11px]",
                          !postAsMe || !session?.user
                            ? "bg-white font-bold text-[var(--plum)] shadow-sm"
                            : "text-[var(--ink-soft)]",
                        )}
                      >
                        익명
                      </button>
                      <button
                        type="button"
                        aria-pressed={Boolean(session?.user && postAsMe)}
                        disabled={sessionStatus === "loading"}
                        title={
                          session?.user
                            ? undefined
                            : "로그인 후 내 이름으로 올릴 수 있습니다."
                        }
                        onClick={() => {
                          if (session?.user) {
                            setPostAsMe(true);
                            return;
                          }

                          const callbackUrl = `${window.location.pathname}${window.location.search}`;
                          router.push(
                            `/login?callbackUrl=${encodeURIComponent(callbackUrl)}`,
                          );
                        }}
                        className={cn(
                          "h-7 rounded-[5px] px-2.5 text-[11px] disabled:cursor-wait",
                          session?.user && postAsMe
                            ? "bg-white font-bold text-[var(--plum)] shadow-sm"
                            : "text-[var(--ink-soft)]",
                        )}
                      >
                        내 이름
                      </button>
                    </div>
                  </div>
                </div>
                {session?.user ? (
                  <AuthorPersonaPicker
                    personas={profilePersonas ?? []}
                    selectedIds={newPost.authorPersonaIds}
                    loading={profilePersonas === null}
                    onChange={(authorPersonaIds) =>
                      setNewPost((current) => ({
                        ...current,
                        authorPersonaIds,
                      }))
                    }
                    onPersonaCreated={(persona) =>
                      setProfilePersonas((current) => [
                        ...(current ?? []),
                        persona,
                      ])
                    }
                  />
                ) : null}
                <CommentPersonaRequestEditor
                  value={newPost.commentPersonaRequests}
                  onChange={(commentPersonaRequests) =>
                    setNewPost((current) => ({
                      ...current,
                      commentPersonaRequests,
                    }))
                  }
                />
              </div>
              <div className="mt-3 flex justify-end">
                <button className="inline-flex h-10 items-center gap-2 rounded-[8px] bg-[var(--plum)] px-4 text-sm font-bold text-white">
                  <Send className="size-4" />
                  올리기
                </button>
              </div>
              {postSubmitError ? (
                <p role="status" className="mt-3 text-sm font-bold text-[var(--coral)]">
                  {postSubmitError}
                </p>
              ) : null}
            </form>
          ) : null}

          <div className="grid gap-4 xl:grid-cols-[320px_minmax(0,1fr)]">
            <div className="overflow-hidden rounded-[8px] border border-[#ebe3dc] bg-[#fffdfa]">
              {postTotalPages > 1 ? (
                <nav
                  className="flex items-center justify-center gap-1 border-b border-[#eee7e1] px-3 py-3"
                  aria-label="게시글 목록 페이지"
                >
                  <Link
                    href={postPage > 1 ? listPageHref(postPage - 1) : "#"}
                    aria-label="이전 글 목록"
                    aria-disabled={postPage <= 1}
                    tabIndex={postPage <= 1 ? -1 : undefined}
                    title="이전 글 목록"
                    className={cn(
                      "grid size-8 place-items-center rounded-[6px] border border-[var(--line)] bg-white text-[var(--ink-soft)] transition hover:bg-[#faf6f2] hover:text-[var(--foreground)]",
                      postPage <= 1 && "pointer-events-none opacity-35",
                    )}
                  >
                    <ChevronLeft className="size-4" aria-hidden="true" />
                  </Link>
                  {Array.from({ length: pageLinkCount }, (_, index) => {
                    const page = firstPageLink + index;
                    const isCurrentPage = page === postPage;

                    return (
                      <Link
                        key={page}
                        href={listPageHref(page)}
                        aria-label={`${page}페이지`}
                        aria-current={isCurrentPage ? "page" : undefined}
                        className={cn(
                          "grid size-8 place-items-center rounded-[6px] border text-sm font-bold transition",
                          isCurrentPage
                            ? "border-[var(--plum)] bg-[var(--plum)] text-white"
                            : "border-[var(--line)] bg-white text-[var(--ink-soft)] hover:bg-[#faf6f2] hover:text-[var(--foreground)]",
                        )}
                      >
                        {page}
                      </Link>
                    );
                  })}
                  <Link
                    href={
                      postPage < postTotalPages
                        ? listPageHref(postPage + 1)
                        : "#"
                    }
                    aria-label="다음 글 목록"
                    aria-disabled={postPage >= postTotalPages}
                    tabIndex={postPage >= postTotalPages ? -1 : undefined}
                    title="다음 글 목록"
                    className={cn(
                      "grid size-8 place-items-center rounded-[6px] border border-[var(--line)] bg-white text-[var(--ink-soft)] transition hover:bg-[#faf6f2] hover:text-[var(--foreground)]",
                      postPage >= postTotalPages && "pointer-events-none opacity-35",
                    )}
                  >
                    <ChevronRight className="size-4" aria-hidden="true" />
                  </Link>
                </nav>
              ) : null}
              {postListUnavailable ? (
                <div className="px-4 py-6 text-center">
                  <p role="status" className="text-sm text-[var(--ink-soft)]">
                    잠시 글 목록을 불러오지 못했습니다.
                  </p>
                  <button
                    type="button"
                    onClick={() => setPostListAttempt((attempt) => attempt + 1)}
                    className="mt-3 text-sm font-bold text-[var(--plum)] hover:underline"
                  >
                    다시 불러오기
                  </button>
                </div>
              ) : filteredPosts.length === 0 ? (
                <div className="px-4 py-10 text-center">
                  <p className="text-sm text-[var(--ink-soft)]">
                    {query.trim()
                      ? `"${query.trim()}"에 맞는 글을 찾지 못했습니다.`
                      : "이 게시판에는 아직 글이 없습니다."}
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      query.trim() ? setQuery("") : session?.user?.id
                        ? setComposerOpen(true)
                        : router.push(`/login?callbackUrl=${encodeURIComponent(`${window.location.pathname}${window.location.search}`)}`)
                    }
                    className="mt-3 text-sm font-bold text-[var(--plum)] hover:underline"
                  >
                    {query.trim() ? "검색어 지우기" : "첫 글 쓰기"}
                  </button>
                </div>
              ) : null}
              {filteredPosts.map((post) => {
                const selected = selectedPost?.id === post.id;

                return (
                  <Link
                    key={post.id}
                    href={postHref(post.publicId)}
                    onClick={() => selectPost(post)}
                    className={cn(
                      "block border-b border-[#eee7e1] px-3 py-2.5 transition last:border-b-0 hover:bg-[#faf6f2]",
                      selected ? "bg-[#faf6f2]" : "bg-[#fffdfa]",
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-[6px] bg-[#f4ebe3] px-2 py-1 text-[11px] font-medium text-[var(--plum)] opacity-75">
                          {categoryLabels[post.category]}
                        </span>
                        <span className="text-[11px] text-[var(--ink-soft)]">
                          {post.createdAt}
                        </span>
                        {post.pinned ? (
                          <span className="rounded-[6px] bg-[#fff4bf] px-2 py-1 text-[11px] font-bold text-[#7a5b00]">
                            주목
                          </span>
                        ) : null}
                      </div>
                      <div className="flex items-center gap-2 text-[11px] font-bold">
                        <span className="inline-flex items-center gap-1 text-[var(--coral)]">
                          <Heart className="size-3.5" />
                          {post.reactions.empathy}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[var(--leaf)]">
                          <MessageCircle className="size-3.5" />
                          {post.comments.filter((comment) => comment.isPublished !== false).length}
                        </span>
                      </div>
                    </div>
                    <h3
                      className={cn(
                        "mt-2 text-[15px] leading-snug md:text-[17px]",
                        selected
                          ? "font-extrabold text-[var(--foreground)]"
                          : "font-normal text-[#3f3a36]",
                      )}
                    >
                      {post.title}
                    </h3>
                    {canReadViews && adminViewCounts[post.publicId] !== undefined ? (
                      <span className="mt-1 block text-[11px] text-[var(--ink-soft)]">(관.조회수 {adminViewCounts[post.publicId]})</span>
                    ) : null}
                  </Link>
                );
              })}
            </div>

            {selectedPost ? (
              <article className="hidden rounded-[8px] border border-[#ddd2c9] bg-white p-6 shadow-[0_20px_56px_rgba(55,42,32,0.12)] xl:block xl:self-start">
                <div className="flex flex-wrap items-center gap-3 opacity-60">
                  <span className="rounded-[6px] bg-[#f4ebe3] px-2 py-1 text-xs font-bold text-[var(--plum)]">
                    {categoryLabels[selectedPost.category]}
                  </span>
                </div>
                <PostHeading className="mt-4 font-serif text-[42px] font-bold leading-[1.24] text-[var(--foreground)]">
                  {selectedPost.title}
                </PostHeading>
                <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 opacity-65">
                  <VerifiedName
                    name={selectedPost.author}
                    verifiedCount={selectedPost.authorVerifiedPersonaCount ?? 0}
                    compact
                  />
                  <PostAuthorPersonaBadges post={selectedPost} />
                  <span className="text-xs text-[var(--ink-soft)]">
                    · {selectedPost.createdAt}
                  </span>
                </div>
                {canReadViews && adminViewCounts[selectedPost.publicId] !== undefined ? (
                  <AdminPostMetrics views={adminViewCounts[selectedPost.publicId]} engagement={adminEngagement[selectedPost.publicId]} />
                ) : null}
                <p data-reading-post={selectedPost.publicId} className="mt-6 whitespace-pre-line text-[17px] leading-9 text-[#312d2a]">
                  {selectedPost.body}
                </p>

                <div className="mt-5 flex flex-wrap gap-1.5 opacity-55 transition-opacity duration-200 hover:opacity-90">
                  {selectedPost.tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-[6px] border border-[var(--line)] px-1.5 py-0.5 text-[11px] font-bold text-[var(--ink-soft)]"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>

                {canReadViews ? (
                  <PostModerationControls postId={selectedPost.id} postTitle={selectedPost.title} canSuspend={selectedPost.adminHasMemberAuthor === true} onModerated={() => onPostModerated(selectedPost.id)} />
                ) : null}
                <div className="opacity-60 transition-opacity duration-200 hover:opacity-90 focus-within:opacity-100">
                  <PostActions
                    post={selectedPost}
                    onReact={(type) => reactToPost(selectedPost.id, type)}
                  />
                </div>

                {selectedPost.category === "verdict" ? (
                  <div className="opacity-75 transition-opacity duration-200 hover:opacity-100 focus-within:opacity-100">
                    <VerdictPanel
                      post={selectedPost}
                      canVote={Boolean(session?.user)}
                      onVerdict={(choice) => voteVerdict(selectedPost.id, choice)}
                    />
                  </div>
                ) : null}

                <div className="mt-6 border-t border-[var(--line)] pt-5 opacity-65 transition-opacity duration-200 hover:opacity-90 focus-within:opacity-100">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="text-sm font-extrabold">
                      댓글 {selectedPost.comments.filter((comment) => comment.isPublished !== false).length}
                    </h4>
                    <CommentPersonaRequestSummary post={selectedPost} />
                  </div>
                  <div className="mt-3 space-y-3">
                    {selectedPost.comments.length > 0 ? (
                      selectedPost.comments.map((comment) => (
                        <CommentCard
                          key={comment.id}
                          comment={comment}
                          requests={personaRequestsForPost(selectedPost)}
                          signedIn={Boolean(session?.user)}
                          showPersonaPrompt={personaPromptIds.includes(comment.id)}
                          onOpenPersonaPrompt={() => setPersonaPromptIds((current) => current.includes(comment.id) ? current : [...current, comment.id])}
                          onDismissPersonaPrompt={() => dismissPersonaPrompt(comment.id)}
                          onSavePersonas={(disclosures) => updateCommentPersonas(selectedPost.id, comment.id, disclosures)}
                          onUpdate={(body) =>
                            updateComment(selectedPost.id, comment.id, body)
                          }
                          onDelete={() =>
                            deleteComment(selectedPost.id, comment.id)
                          }
                          onReact={(type) =>
                            reactToComment(selectedPost.id, comment.id, type)
                          }
                        />
                      ))
                    ) : (
                      <p className="rounded-[8px] bg-[#fbf6f0] px-3 py-5 text-center text-sm text-[var(--ink-soft)]">
                        아직 댓글이 없습니다. 첫 댓글을 남겨보세요.
                      </p>
                    )}
                  </div>
                  <form
                    onSubmit={(event) => submitComment(selectedPost.id, event)}
                    className="mt-3"
                  >
                    {session?.user ? (
                      <CommentIdentityControl
                        asMe={commentAsMe}
                        onChange={setCommentAsMe}
                      />
                    ) : null}
                    <div className="mt-2 flex gap-2">
                      <textarea
                        value={commentDrafts[selectedPost.id] ?? ""}
                        onChange={(event) =>
                          setCommentDrafts((current) => ({
                            ...current,
                            [selectedPost.id]: event.target.value,
                          }))
                        }
                        rows={2}
                        maxLength={1200}
                        className="min-h-10 min-w-0 flex-1 resize-y rounded-[8px] border border-[var(--line)] px-3 py-2 text-sm leading-5 outline-none focus:border-[var(--plum)]"
                        placeholder="댓글을 적어주세요."
                      />
                      <button
                        aria-label="댓글 등록"
                        disabled={commentCoolingDown || commentPending}
                        className="grid size-10 shrink-0 place-items-center rounded-[8px] bg-[var(--plum)] text-white disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Send className="size-4" />
                      </button>
                    </div>
                    {commentSubmitErrors[selectedPost.id] ? (
                      <p role="alert" className="mt-2 text-xs text-[var(--coral)]">
                        {commentSubmitErrors[selectedPost.id]}
                      </p>
                    ) : null}
                    {commentCoolingDown &&
                    !commentSubmitErrors[selectedPost.id] ? (
                      <p className="mt-2 text-xs text-[var(--ink-soft)]">
                        댓글은 10초에 한 번 작성할 수 있습니다.
                      </p>
                    ) : null}
                  </form>
                </div>
              </article>
            ) : null}
          </div>
        </section>

        <aside className="space-y-4 opacity-[0.78] transition-opacity duration-200 hover:opacity-90 focus-within:opacity-100 lg:sticky lg:top-4 lg:self-start">
          {todayHavruta !== undefined ? (
            <TodayHavruta key={todayHavruta?.imageUrl ?? "instagram-profile"} preview={todayHavruta} />
          ) : (
            <section className="rounded-[8px] border border-[#ebe3dc] bg-[#fcfaf8] p-4 text-[#716b66]">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-sm font-extrabold">오늘의 부부 미션</h2>
                <Flame className="size-4 text-[var(--coral)]" />
              </div>
              <button
                type="button"
                aria-label={`오늘의 미션 보기: ${todayMission.title}`}
                onClick={() => setMissionOpen(true)}
                className="w-full rounded-[8px] border border-[#ece4dd] bg-white/80 p-3 text-left transition hover:border-[#aebfaf] hover:bg-white"
              >
                <strong className="text-sm">{todayMission.title}</strong>
                <p className="mt-2 text-sm leading-6 text-[var(--ink-soft)]">
                  {todayMission.prompt}
                </p>
                <p className="mt-2 text-xs font-bold text-[var(--plum)]">
                  {todayMission.difficulty} · {todayMission.completions}명 참여
                </p>
              </button>
              <div className="mt-2 text-right">
                <Link href="/missions" className="text-xs text-[var(--ink-soft)] hover:text-[var(--plum)] hover:underline">과거 미션 보기</Link>
              </div>
            </section>
          )}

          <section className="rounded-[8px] border border-[#eee5cc] bg-[#fffaf0] p-4">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-extrabold">익명 편지함</h2>
              <Lock className="size-4 text-[#9b8140]" />
            </div>
            <p className="mb-3 text-xs leading-5 text-[#7b6c45]">
              작성한 편지는 이름 없이 공개됩니다.
            </p>
            <div className="space-y-3">
              {communityLetters.length === 0 ? (
                <p className="rounded-[8px] bg-white/72 px-3 py-6 text-center text-sm text-[#725d23]">
                  아직 공개된 편지가 없습니다.
                </p>
              ) : null}
              {communityLetters.map((letter) => (
                <button
                  key={letter.id}
                  type="button"
                  aria-label={`익명 편지 읽기: ${letter.body.slice(0, 30)}`}
                  onClick={() => setSelectedLetterId(letter.id)}
                  className="block w-full rounded-[8px] bg-white/65 p-3 text-left transition hover:bg-white focus:outline-none focus:ring-2 focus:ring-[#c8a84e]"
                >
                  <p
                    className={cn(
                      "line-clamp-4 whitespace-pre-line font-normal leading-6 text-[var(--ink-soft)]",
                      letterTextSize(letter, "list"),
                    )}
                  >
                    {letter.body}
                  </p>
                </button>
              ))}
            </div>
            <textarea
              value={letterDraft}
              onChange={(event) => setLetterDraft(event.target.value)}
              className="mt-3 min-h-20 w-full resize-none rounded-[8px] border border-[#e8dcb9] bg-white/80 p-3 text-sm outline-none focus:border-[#a38a4c]"
              placeholder="이름 없이 나누고 싶은 말을 적어주세요"
            />
            <button
              onClick={submitLetter}
              disabled={!letterDraft.trim()}
              className="mt-2 h-10 w-full rounded-[8px] bg-[#806a32] text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-45"
            >
              편지 쓰기
            </button>
          </section>
        </aside>
      </section>

      {missionOpen ? (
        <div
          className="fixed inset-0 z-[70] grid place-items-center bg-[rgba(44,41,38,0.5)] p-4 backdrop-blur-sm"
          onClick={(event) => {
            if (event.currentTarget === event.target) setMissionOpen(false);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="mission-dialog-title"
            className="flex max-h-[min(86vh,720px)] w-full max-w-xl flex-col overflow-hidden rounded-[8px] border border-[var(--line)] bg-white shadow-[0_28px_80px_rgba(44,41,38,0.24)]"
          >
            <header className="flex h-14 shrink-0 items-center justify-between border-b border-[var(--line)] px-4">
              <h2 id="mission-dialog-title" className="text-sm font-bold">
                오늘의 부부 미션
              </h2>
              <button
                type="button"
                aria-label="미션 닫기"
                onClick={() => setMissionOpen(false)}
                className="grid size-9 place-items-center rounded-[6px] text-[var(--ink-soft)] hover:bg-[#f4ebe3]"
              >
                <X className="size-5" />
              </button>
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto">
              <div className="bg-[#fff9f3] px-5 py-6 md:px-7">
                <p className="text-xs font-bold text-[var(--plum)]">
                  AI가 고른 오늘의 미션
                </p>
                <h3 className="mt-2 font-serif text-2xl font-bold">
                  {todayMission.title}
                </h3>
                <p className="mt-3 text-sm leading-7 text-[var(--ink-soft)]">
                  {todayMission.prompt}
                </p>
                <div className="mt-5 flex items-center justify-between gap-3">
                  <span className="text-xs font-bold text-[var(--ink-soft)]">
                    {todayMission.difficulty} · {todayMission.completions}명 참여
                  </span>
                  <button
                    type="button"
                    onClick={participateInMission}
                    disabled={
                      pendingMissionAction ||
                      todayMission.participated ||
                      sessionStatus === "loading"
                    }
                    className="h-10 rounded-[8px] bg-[var(--plum)] px-4 text-sm font-bold text-white disabled:cursor-default disabled:opacity-55"
                  >
                    {todayMission.participated ? "참여했어요" : "나도 참여"}
                  </button>
                </div>
              </div>

              <section className="px-5 py-5 md:px-7">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-bold">소감 나누기</h3>
                  <span className="text-xs text-[var(--ink-soft)]">
                    {todayMission.reflections.length}개
                  </span>
                </div>

                <div className="mt-3 divide-y divide-[var(--line)] border-y border-[var(--line)]">
                  {todayMission.reflections.length > 0 ? (
                    todayMission.reflections.map((reflection) => (
                      <div key={reflection.id} className="py-3">
                        <div className="flex items-center justify-between gap-3">
                          <strong className="text-xs">{reflection.author}</strong>
                          <span className="text-[11px] text-[var(--ink-soft)]">
                            {reflection.createdAt}
                          </span>
                        </div>
                        <p className="mt-2 text-sm leading-6 text-[var(--ink-soft)]">
                          {reflection.body}
                        </p>
                      </div>
                    ))
                  ) : (
                    <p className="py-6 text-center text-sm text-[var(--ink-soft)]">
                      아직 나눈 소감이 없습니다.
                    </p>
                  )}
                </div>

                <form onSubmit={submitMissionReflection} className="mt-4">
                  <textarea
                    value={missionReflectionDraft}
                    onChange={(event) =>
                      setMissionReflectionDraft(event.target.value)
                    }
                    className="min-h-24 w-full resize-y rounded-[8px] border border-[var(--line)] p-3 text-sm leading-6 outline-none focus:border-[var(--plum)]"
                    placeholder="미션을 해본 소감을 적어주세요"
                  />
                  <div className="mt-2 flex justify-end">
                    <button
                      type="submit"
                      disabled={
                        !missionReflectionDraft.trim() || pendingMissionAction
                      }
                      className="h-10 rounded-[8px] bg-[var(--coral)] px-4 text-sm font-bold text-white disabled:opacity-45"
                    >
                      소감 나누기
                    </button>
                  </div>
                </form>
              </section>
            </div>
          </section>
        </div>
      ) : null}

      {selectedPost && mobileDetailOpen ? (
        <section className="fixed inset-0 z-50 flex flex-col bg-[var(--background)] xl:hidden">
          <header className="flex h-14 shrink-0 items-center justify-between border-b border-[var(--line)] bg-[rgba(255,250,246,0.94)] px-3 backdrop-blur">
            <button
              aria-label="글 닫기"
              onClick={() => router.push(homeHref(activeCategory))}
              className="grid size-10 place-items-center rounded-[8px] border border-[var(--line)] bg-white text-[var(--foreground)]"
            >
              <X className="size-5" />
            </button>
            <p className="text-sm font-extrabold">글 보기</p>
            <div className="flex items-center gap-1">
              <button
                aria-label="이전 글"
                disabled={!canGoPrevious}
                onClick={() => moveSelectedPost(-1)}
                className="grid size-10 place-items-center rounded-[8px] border border-[var(--line)] bg-white text-[var(--foreground)] disabled:opacity-32"
              >
                <ChevronLeft className="size-5" />
              </button>
              <button
                aria-label="다음 글"
                disabled={!canGoNext}
                onClick={() => moveSelectedPost(1)}
                className="grid size-10 place-items-center rounded-[8px] border border-[var(--line)] bg-white text-[var(--foreground)] disabled:opacity-32"
              >
                <ChevronRight className="size-5" />
              </button>
            </div>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
            <MobilePostDetail
              post={selectedPost}
              canModerate={canReadViews}
              onModerated={() => onPostModerated(selectedPost.id)}
              adminViewCount={canReadViews ? adminViewCounts[selectedPost.publicId] : undefined}
              adminEngagement={canReadViews ? adminEngagement[selectedPost.publicId] : undefined}
              commentDraft={commentDrafts[selectedPost.id] ?? ""}
              commentError={commentSubmitErrors[selectedPost.id] ?? ""}
              commentCoolingDown={commentCoolingDown}
              commentPending={commentPending}
              personaPromptIds={personaPromptIds}
              onOpenPersonaPrompt={(commentId) => setPersonaPromptIds((current) => current.includes(commentId) ? current : [...current, commentId])}
              onDismissPersonaPrompt={dismissPersonaPrompt}
              onSavePersonas={(commentId, disclosures) => updateCommentPersonas(selectedPost.id, commentId, disclosures)}
              onCommentDraftChange={(value) =>
                setCommentDrafts((current) => ({
                  ...current,
                  [selectedPost.id]: value,
                }))
              }
              canUseName={Boolean(session?.user)}
              commentAsMe={commentAsMe}
              onCommentIdentityChange={setCommentAsMe}
              onSubmitComment={(event) => submitComment(selectedPost.id, event)}
              onUpdateComment={(commentId, body) =>
                updateComment(selectedPost.id, commentId, body)
              }
              onDeleteComment={(commentId) =>
                deleteComment(selectedPost.id, commentId)
              }
              onReactToComment={(commentId, type) =>
                reactToComment(selectedPost.id, commentId, type)
              }
              onReact={(type) => reactToPost(selectedPost.id, type)}
              onVerdict={(choice) => voteVerdict(selectedPost.id, choice)}
            />
          </div>
        </section>
      ) : null}

      {selectedLetter ? (
        <div
          className="fixed inset-0 z-[70] grid place-items-center bg-[rgba(44,41,38,0.5)] p-4 backdrop-blur-sm"
          onClick={(event) => {
            if (event.currentTarget === event.target) setSelectedLetterId(null);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="letter-dialog-title"
            className="flex max-h-[min(78vh,640px)] w-full max-w-xl flex-col overflow-hidden rounded-[8px] border border-[#ead18a] bg-[#fffdf5] shadow-[0_28px_80px_rgba(44,41,38,0.24)]"
          >
            <header className="flex h-14 shrink-0 items-center justify-between border-b border-[#ead18a] px-4">
              <h2 id="letter-dialog-title" className="text-sm font-bold text-[#5f4b16]">
                익명 편지
              </h2>
              <button
                type="button"
                aria-label="편지 닫기"
                onClick={() => setSelectedLetterId(null)}
                className="grid size-9 place-items-center rounded-[6px] text-[var(--ink-soft)] hover:bg-[#fff0b5]"
              >
                <X className="size-5" />
              </button>
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-6 md:px-7">
              <p
                className={cn(
                  "whitespace-pre-line font-normal leading-8 text-[var(--ink-soft)]",
                  letterTextSize(selectedLetter, "detail"),
                )}
              >
                {selectedLetter.body}
              </p>
            </div>

            <footer className="flex shrink-0 justify-center gap-2 border-t border-[#ead18a] bg-white/60 px-4 py-4">
              <LetterReactionButton
                label="공감"
                icon={ThumbsUp}
                value={selectedLetter.upvotes}
                selected={selectedLetter.myReaction === "up"}
                disabled={pendingLetterReaction}
                onClick={() => reactToLetter(selectedLetter.id, "up")}
              />
              <LetterReactionButton
                label="비공감"
                icon={ThumbsDown}
                value={selectedLetter.downvotes}
                selected={selectedLetter.myReaction === "down"}
                disabled={pendingLetterReaction}
                onClick={() => reactToLetter(selectedLetter.id, "down")}
              />
            </footer>
          </section>
        </div>
      ) : null}

      <SiteFooter />
    </main>
  );
}

function LetterReactionButton({
  icon: Icon,
  label,
  value,
  selected,
  disabled,
  onClick,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: number;
  selected: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={`${label} ${value}`}
      aria-pressed={selected}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "inline-flex h-10 min-w-24 items-center justify-center gap-2 rounded-[8px] border px-4 text-sm font-bold transition disabled:opacity-50",
        selected
          ? "border-[#7a5b00] bg-[#7a5b00] text-white"
          : "border-[#dac993] bg-white text-[#6d5a25] hover:border-[#9b8139]",
      )}
    >
      <Icon className="size-4" />
      <span>{value}</span>
    </button>
  );
}

function letterTextSize(letter: Letter, context: "list" | "detail") {
  if (letter.upvotes > letter.downvotes) {
    return context === "list" ? "text-base" : "text-lg";
  }
  if (letter.downvotes > letter.upvotes) {
    return context === "list" ? "text-xs" : "text-sm";
  }
  return context === "list" ? "text-sm" : "text-base";
}

function VerdictPanel({
  post,
  canVote,
  onVerdict,
}: {
  post: CommunityPost;
  canVote: boolean;
  onVerdict: (choice: keyof VerdictState) => void;
}) {
  const verdicts = post.verdicts ?? emptyVerdicts;
  const total = Object.values(verdicts).reduce(
    (sum, count) => sum + count,
    0,
  );

  return (
    <section className="mt-5 rounded-[8px] border border-[var(--line)] bg-[#fbf6f0] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-extrabold">
          어느 쪽 의견에 더 공감하나요?
        </h4>
        <span className="text-xs font-bold text-[var(--ink-soft)]">
          계정당 한 표 · 총 {total}표
        </span>
      </div>
      {!canVote ? (
        <p className="mt-2 text-xs text-[var(--ink-soft)]">
          투표하려면 로그인이 필요합니다.
        </p>
      ) : null}
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {verdictOptions.map((option) => {
          const selected = post.myVerdict === option.key;

          return (
            <button
              key={option.key}
              type="button"
              aria-pressed={selected}
              onClick={() => onVerdict(option.key)}
              className={cn(
                "rounded-[8px] border bg-white p-3 text-left transition hover:border-[var(--plum)]",
                selected
                  ? "border-[var(--plum)] ring-2 ring-[rgba(111,61,91,0.12)]"
                  : "border-[var(--line)]",
              )}
            >
              <span className="flex items-center justify-between gap-3">
                <strong className="text-sm">{option.label}</strong>
                <span className="font-serif text-xl font-bold">
                  {verdicts[option.key] ?? 0}
                </span>
              </span>
              <span className="mt-1 block text-xs leading-5 text-[var(--ink-soft)]">
                {option.description}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function visibleCategoryForPost(
  category: Exclude<CategoryKey, "all">,
): Exclude<CategoryKey, "all"> {
  if (category === "verdict") return "verdict";
  if (category === "tips" || category === "together") return "tips";
  return "talk";
}

function CommentCard({
  comment,
  requests,
  signedIn,
  showPersonaPrompt,
  onOpenPersonaPrompt,
  onDismissPersonaPrompt,
  onSavePersonas,
  onUpdate,
  onDelete,
  onReact,
}: {
  comment: CommentItem;
  requests: CommentPersonaRequest[];
  signedIn: boolean;
  showPersonaPrompt: boolean;
  onOpenPersonaPrompt: () => void;
  onDismissPersonaPrompt: () => void;
  onSavePersonas: (disclosures: CommentPersonaDisclosure[]) => Promise<void>;
  onUpdate: (body: string) => Promise<boolean>;
  onDelete: () => Promise<boolean>;
  onReact: (type: "up" | "down") => Promise<boolean>;
}) {
  const [editing, setEditing] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [draft, setDraft] = useState(comment.body);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function saveEdit() {
    const body = draft.trim();
    if (body.length < 2 || pending) return;
    setPending(true);
    setError("");
    const updated = await onUpdate(body);
    setPending(false);
    if (updated) {
      setEditing(false);
    } else {
      setError("댓글을 수정하지 못했습니다. 다시 시도해 주세요.");
    }
  }

  async function removeComment() {
    if (pending) return;
    setPending(true);
    setError("");
    const deleted = await onDelete();
    setPending(false);
    if (!deleted) {
      setError("댓글을 삭제하지 못했습니다. 다시 시도해 주세요.");
      setDeleteConfirmOpen(false);
    }
  }

  async function react(type: "up" | "down") {
    if (pending) return;
    setPending(true);
    setError("");
    const reacted = await onReact(type);
    setPending(false);
    if (!reacted) {
      setError("반응을 저장하지 못했습니다. 다시 시도해 주세요.");
    }
  }

  const pendingRequests: CommentPersonaRequest[] = (comment.pendingPersonaTypes ?? [])
    .map((type) => ({ type, level: "REQUIRED" }));
  const optionalRequests = showPersonaPrompt ? requests.filter(
    (request) => request.level === "REQUESTED" && !comment.personas?.some((persona) => persona.type === request.type),
  ) : [];
  const layerRequests = pendingRequests.length > 0 ? pendingRequests : optionalRequests;
  const hasUndisclosedPersona = requests.some(
    (request) => !comment.personas?.some((persona) => persona.type === request.type),
  );

  return (
    <div className="relative">
    <div
      id={`comment-${comment.id}`}
      className={cn("rounded-[8px] p-3", comment.isPublished === false ? "bg-[#f1f1f1] text-[#777]" : "bg-[#fbf6f0]")}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            title={
              comment.isAnonymous
                ? "이 글에서만 쓰는 랜덤 익명 이름입니다."
                : undefined
            }
          >
            <VerifiedName
              name={comment.author}
              verifiedCount={comment.authorVerifiedPersonaCount ?? 0}
              compact
            />
          </span>
          <CommentPersonaBadges comment={comment} />
          {comment.isGuest && comment.adminAuthorKind !== "visitor" ? (
            <span className="text-[11px] font-medium text-[#5f5853]">(비회원)</span>
          ) : null}
          {comment.adminAuthorKind ? (
            <span className="text-[10px] text-[var(--ink-soft)]">
              (관.{adminCommentAuthorLabels[comment.adminAuthorKind]})
            </span>
          ) : null}
          {comment.isPublished === false ? (
            <span className="inline-flex items-center gap-1 rounded-[4px] bg-[#e5e5e5] px-1.5 py-0.5 text-[10px] text-[#666]">
              <Lock className="size-3" aria-hidden="true" />
              공개되지 않음
            </span>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <span className="text-xs text-[var(--ink-soft)]">
            {comment.createdAt}
          </span>
          {comment.canManage ? (
            <>
              <button
                type="button"
                title="댓글 수정"
                aria-label="댓글 수정"
                onClick={() => {
                  setEditing(true);
                  if (hasUndisclosedPersona) onOpenPersonaPrompt();
                  setDeleteConfirmOpen(false);
                  setError("");
                }}
                className="grid size-7 place-items-center rounded-[6px] text-[var(--ink-soft)] hover:bg-white hover:text-[var(--foreground)]"
              >
                <Pencil className="size-3.5" aria-hidden="true" />
              </button>
              {hasUndisclosedPersona ? (
                <button
                  type="button"
                  title="내 정보 공개"
                  aria-label="내 정보 공개"
                  onClick={onOpenPersonaPrompt}
                  className="grid size-7 place-items-center rounded-[6px] text-[var(--ink-soft)] hover:bg-white hover:text-[var(--plum)]"
                >
                  <Sparkles className="size-3.5" aria-hidden="true" />
                </button>
              ) : null}
              <button
                type="button"
                title="댓글 삭제"
                aria-label="댓글 삭제"
                onClick={() => {
                  setDeleteConfirmOpen(true);
                  setEditing(false);
                  setError("");
                }}
                className="grid size-7 place-items-center rounded-[6px] text-[var(--ink-soft)] hover:bg-white hover:text-[var(--coral)]"
              >
                <Trash2 className="size-3.5" aria-hidden="true" />
              </button>
            </>
          ) : null}
        </div>
      </div>

      {editing ? (
        <div className="mt-3">
          <textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={1200}
            rows={3}
            className="w-full resize-y rounded-[8px] border border-[var(--line)] bg-white px-3 py-2 text-sm leading-6 outline-none focus:border-[var(--plum)]"
          />
          <div className="mt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setDraft(comment.body);
                setEditing(false);
                setError("");
              }}
              className="inline-flex h-8 items-center gap-1 rounded-[6px] border border-[var(--line)] bg-white px-3 text-xs font-bold"
            >
              <X className="size-3.5" aria-hidden="true" />
              취소
            </button>
            <button
              type="button"
              disabled={draft.trim().length < 2 || pending}
              onClick={saveEdit}
              className="inline-flex h-8 items-center gap-1 rounded-[6px] bg-[var(--plum)] px-3 text-xs font-bold text-white disabled:opacity-40"
            >
              <Check className="size-3.5" aria-hidden="true" />
              저장
            </button>
          </div>
        </div>
      ) : (
        <p className="mt-2 whitespace-pre-line text-sm leading-6 text-[var(--ink-soft)]">
          {comment.body}
        </p>
      )}

      {deleteConfirmOpen ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-[#ecd4cf] bg-white px-3 py-2">
          <span className="text-xs font-bold">이 댓글을 삭제할까요?</span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setDeleteConfirmOpen(false)}
              className="h-7 rounded-[6px] border border-[var(--line)] px-2.5 text-xs font-bold"
            >
              취소
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={removeComment}
              className="h-7 rounded-[6px] bg-[var(--coral)] px-2.5 text-xs font-bold text-white disabled:opacity-40"
            >
              삭제
            </button>
          </div>
        </div>
      ) : null}

      {comment.isPublished !== false ? (
        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            title={comment.canManage ? "내 댓글에는 추천할 수 없습니다" : "댓글 추천"}
            aria-label="댓글 추천"
            aria-pressed={comment.myReaction === "up"}
            disabled={pending || comment.canManage}
            onClick={() => react("up")}
            className={cn(
              "inline-flex h-8 items-center gap-1 rounded-[6px] border px-2.5 text-xs font-bold transition disabled:opacity-40",
              comment.myReaction === "up"
                ? "border-[#9db5a4] bg-[#edf4ef] text-[#46634f]"
                : "border-[var(--line)] bg-white text-[var(--ink-soft)]",
            )}
          >
            <ThumbsUp className="size-3.5" aria-hidden="true" />
            {comment.upvotes ?? 0}
          </button>
          <button
            type="button"
            title={comment.canManage ? "내 댓글에는 비추천할 수 없습니다" : "댓글 비추천"}
            aria-label="댓글 비추천"
            aria-pressed={comment.myReaction === "down"}
            disabled={pending || comment.canManage}
            onClick={() => react("down")}
            className={cn(
              "inline-flex h-8 items-center gap-1 rounded-[6px] border px-2.5 text-xs font-bold transition disabled:opacity-40",
              comment.myReaction === "down"
                ? "border-[#e5b0a8] bg-[#fff0ed] text-[#8a453d]"
                : "border-[var(--line)] bg-white text-[var(--ink-soft)]",
            )}
          >
            <ThumbsDown className="size-3.5" aria-hidden="true" />
            {comment.downvotes ?? 0}
          </button>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="mt-2 text-xs text-[var(--coral)]">
          {error}
        </p>
      ) : null}
    </div>
    {comment.canManage && layerRequests.length > 0 ? (
      <div className={pendingRequests.length === 0 ? "absolute right-0 top-full z-30 w-[min(24rem,calc(100vw-2rem))]" : ""}>
        <CommentPersonaLayer
          key={layerRequests.map((request) => request.type + request.level).join("-")}
          requests={layerRequests}
          signedIn={signedIn}
          onSave={onSavePersonas}
          onDismiss={onDismissPersonaPrompt}
        />
      </div>
    ) : null}
    </div>
  );
}

function AdminPostMetrics({ views, engagement }: { views: number; engagement?: PostEngagement }) {
  return (
    <div className="mt-2 space-y-1 text-xs leading-5 text-[var(--ink-soft)]">
      <p>(관.조회수 {views})</p>
      {engagement && engagement.views > 0 ? (
        <p>첫 7일 수집분 · 조회 {engagement.views}회 · 평균 {engagement.averageSeconds}초 · {engagement.score.toFixed(1)}/10점 (조회 {engagement.clickScore}/5 · 읽기 {engagement.readingScore}/5)</p>
      ) : <p>읽기 시간 집계 전</p>}
    </div>
  );
}

function MobilePostDetail({
  adminViewCount,
  adminEngagement,
  canModerate,
  onModerated,
  post,
  commentPending,
  personaPromptIds,
  onOpenPersonaPrompt,
  onDismissPersonaPrompt,
  onSavePersonas,
  commentDraft,
  commentError,
  commentCoolingDown,
  onCommentDraftChange,
  canUseName,
  commentAsMe,
  onCommentIdentityChange,
  onSubmitComment,
  onUpdateComment,
  onDeleteComment,
  onReactToComment,
  onReact,
  onVerdict,
}: {
  post: CommunityPost;
  adminViewCount?: number;
  adminEngagement?: PostEngagement;
  canModerate: boolean;
  onModerated: () => void;
  commentPending: boolean;
  personaPromptIds: string[];
  onOpenPersonaPrompt: (commentId: string) => void;
  onDismissPersonaPrompt: (commentId: string) => void;
  onSavePersonas: (commentId: string, disclosures: CommentPersonaDisclosure[]) => Promise<void>;
  commentDraft: string;
  commentError: string;
  commentCoolingDown: boolean;
  onCommentDraftChange: (value: string) => void;
  canUseName: boolean;
  commentAsMe: boolean;
  onCommentIdentityChange: (value: boolean) => void;
  onSubmitComment: (event: FormEvent<HTMLFormElement>) => void;
  onUpdateComment: (commentId: string, body: string) => Promise<boolean>;
  onDeleteComment: (commentId: string) => Promise<boolean>;
  onReactToComment: (
    commentId: string,
    type: "up" | "down",
  ) => Promise<boolean>;
  onReact: (type: keyof CommunityPost["reactions"]) => void;
  onVerdict: (choice: keyof VerdictState) => void;
}) {
  return (
    <article className="rounded-[8px] border border-[#ddd2c9] bg-white p-5 shadow-[0_20px_56px_rgba(55,42,32,0.12)]">
      <div className="flex flex-wrap items-center gap-3 opacity-60">
        <span className="rounded-[6px] bg-[#f4ebe3] px-2 py-1 text-xs font-bold text-[var(--plum)]">
          {categoryLabels[post.category]}
        </span>
      </div>
      <h2 className="mt-4 font-serif text-[34px] font-bold leading-[1.26] text-[var(--foreground)]">
        {post.title}
      </h2>
      <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 opacity-65">
        <VerifiedName
          name={post.author}
          verifiedCount={post.authorVerifiedPersonaCount ?? 0}
          compact
        />
        <PostAuthorPersonaBadges post={post} />
        <span className="text-xs text-[var(--ink-soft)]">· {post.createdAt}</span>
      </div>
      {adminViewCount !== undefined ? (
        <AdminPostMetrics views={adminViewCount} engagement={adminEngagement} />
      ) : null}
      <p data-reading-post={post.publicId} className="mt-6 whitespace-pre-line text-base leading-8 text-[#312d2a]">
        {post.body}
      </p>

      <div className="mt-5 flex flex-wrap gap-1.5 opacity-55">
        {post.tags.map((tag) => (
          <span
            key={tag}
            className="rounded-[6px] border border-[var(--line)] px-1.5 py-0.5 text-[11px] font-bold text-[var(--ink-soft)]"
          >
            #{tag}
          </span>
        ))}
      </div>

      {canModerate ? (
        <PostModerationControls postId={post.id} postTitle={post.title} canSuspend={post.adminHasMemberAuthor === true} onModerated={onModerated} />
      ) : null}
      <div className="opacity-60 transition-opacity duration-200 focus-within:opacity-100">
        <PostActions post={post} onReact={onReact} />
      </div>

      {post.category === "verdict" ? (
        <div className="opacity-75 transition-opacity duration-200 focus-within:opacity-100">
          <VerdictPanel
            post={post}
            canVote={canUseName}
            onVerdict={onVerdict}
          />
        </div>
      ) : null}

      <div className="mt-6 border-t border-[var(--line)] pt-5 opacity-65 transition-opacity duration-200 focus-within:opacity-100">
        <div className="flex flex-wrap items-center gap-2">
          <h4 className="text-sm font-extrabold">댓글 {post.comments.filter((comment) => comment.isPublished !== false).length}</h4>
          <CommentPersonaRequestSummary post={post} />
        </div>
        <div className="mt-3 space-y-3">
          {post.comments.length > 0 ? (
            post.comments.map((comment) => (
              <CommentCard
                key={comment.id}
                comment={comment}
                onUpdate={(body) => onUpdateComment(comment.id, body)}
                requests={personaRequestsForPost(post)}
                signedIn={canUseName}
                showPersonaPrompt={personaPromptIds.includes(comment.id)}
                onOpenPersonaPrompt={() => onOpenPersonaPrompt(comment.id)}
                onDismissPersonaPrompt={() => onDismissPersonaPrompt(comment.id)}
                onSavePersonas={(disclosures) => onSavePersonas(comment.id, disclosures)}
                onDelete={() => onDeleteComment(comment.id)}
                onReact={(type) => onReactToComment(comment.id, type)}
              />
            ))
          ) : (
            <p className="rounded-[8px] bg-[#fbf6f0] px-3 py-5 text-center text-sm text-[var(--ink-soft)]">
              아직 댓글이 없습니다. 첫 댓글을 남겨보세요.
            </p>
          )}
        </div>
        <form onSubmit={onSubmitComment} className="mt-3">
          {canUseName ? (
            <CommentIdentityControl
              asMe={commentAsMe}
              onChange={onCommentIdentityChange}
            />
          ) : null}
          <div className="mt-2 flex gap-2">
            <textarea
              value={commentDraft}
              onChange={(event) => onCommentDraftChange(event.target.value)}
              rows={2}
              maxLength={1200}
              className="min-h-10 min-w-0 flex-1 resize-y rounded-[8px] border border-[var(--line)] px-3 py-2 text-sm leading-5 outline-none focus:border-[var(--plum)]"
              placeholder="댓글을 적어주세요."
            />
            <button
              aria-label="댓글 등록"
              disabled={commentCoolingDown || commentPending}
              className="grid size-10 shrink-0 place-items-center rounded-[8px] bg-[var(--plum)] text-white disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Send className="size-4" />
            </button>
          </div>
          {commentError ? (
            <p role="alert" className="mt-2 text-xs text-[var(--coral)]">
              {commentError}
            </p>
          ) : null}
          {commentCoolingDown && !commentError ? (
            <p className="mt-2 text-xs text-[var(--ink-soft)]">
              댓글은 10초에 한 번 작성할 수 있습니다.
            </p>
          ) : null}
        </form>
      </div>
    </article>
  );
}

function CommentIdentityControl({
  asMe,
  onChange,
}: {
  asMe: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-xs font-bold text-[var(--ink-soft)]">댓글 이름</span>
      <div className="flex rounded-[8px] border border-[var(--line)] bg-[#faf7f4] p-0.5">
        <button
          type="button"
          onClick={() => onChange(false)}
          className={cn(
            "h-7 rounded-[6px] px-2.5 text-[11px]",
            !asMe
              ? "bg-white font-bold text-[var(--plum)] shadow-sm"
              : "text-[var(--ink-soft)]",
          )}
        >
          익명
        </button>
        <button
          type="button"
          onClick={() => onChange(true)}
          className={cn(
            "h-7 rounded-[6px] px-2.5 text-[11px]",
            asMe
              ? "bg-white font-bold text-[var(--plum)] shadow-sm"
              : "text-[var(--ink-soft)]",
          )}
        >
          내 이름
        </button>
      </div>
    </div>
  );
}

function PostAuthorPersonaBadges({ post }: { post: CommunityPost }) {
  const personas = post.authorPersonas?.length
    ? post.authorPersonas
    : post.authorGender
      ? [
          {
            type: "GENDER" as const,
            label: "성별",
            value: post.authorGender,
            verified: false,
          },
        ]
      : [];

  return personas.map((persona) => (
    <span
      key={persona.type}
      title={`${persona.label}${persona.verified ? " · 인증됨" : ""}`}
      className="inline-flex items-center gap-0.5 whitespace-nowrap rounded-[4px] border border-[#ded4cc] bg-white px-1.5 py-0.5 text-[10px] font-bold leading-none text-[#756c66]"
    >
      {persona.verified ? <Check className="size-2.5" aria-hidden="true" /> : null}
      {persona.value}
    </span>
  ));
}

function personaRequestsForPost(post: CommunityPost) {
  if (post.commentPersonaRequests?.length) return post.commentPersonaRequests;
  return post.showCommenterGender
    ? ([{ type: "GENDER", level: "REQUESTED" }] satisfies CommentPersonaRequest[])
    : [];
}

function CommentPersonaRequestSummary({ post }: { post: CommunityPost }) {
  const requests = personaRequestsForPost(post);
  if (requests.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-1">
      {requests.map((request) => (
        <span
          key={request.type}
          className="rounded-[4px] bg-[#f3f0ed] px-1.5 py-0.5 text-[10px] font-bold text-[var(--ink-soft)]"
        >
          {commentPersonaLabels[request.type]} {request.level === "REQUIRED" ? "필수" : "선택"}
        </span>
      ))}
    </div>
  );
}

function CommentPersonaBadges({ comment }: { comment: CommentItem }) {
  const personas =
    comment.personas?.length
      ? comment.personas
      : comment.authorGender
        ? [
            {
              type: "GENDER" as const,
              label: "성별",
              value: comment.authorGender,
              verified: false,
            },
          ]
        : [];
  if (personas.length === 0) return null;

  return personas.map((persona) => (
    <span
      key={persona.type}
      title={`${persona.label}${persona.verified ? " · 인증됨" : ""}`}
      className="inline-flex items-center gap-0.5 whitespace-nowrap rounded-[4px] border border-[#ded4cc] bg-white px-1.5 py-0.5 text-[10px] font-bold leading-none text-[#756c66]"
    >
      {persona.verified ? <Check className="size-2.5" aria-hidden="true" /> : null}
      {persona.value}
    </span>
  ));
}

function PostActions({
  post,
  onReact,
}: {
  post: CommunityPost;
  onReact: (type: keyof CommunityPost["reactions"]) => void;
}) {
  const bookmarked = post.myReactions?.saved ?? false;

  return (
    <div className="mt-4 flex items-stretch gap-1.5">
      <ReactionButton
        label="공감해요"
        value={post.reactions.empathy}
        selected={post.myReactions?.empathy ?? false}
        onClick={() => onReact("empathy")}
      />
      <button
        type="button"
        aria-pressed={bookmarked}
        title={bookmarked ? "스크랩에서 삭제" : "내 스크랩에 저장"}
        onClick={() => onReact("saved")}
        className={cn(
          "flex w-16 shrink-0 flex-col items-center justify-center gap-0.5 rounded-[8px] border text-[10px] font-bold transition",
          bookmarked
            ? "border-[var(--plum)] bg-[#f4ebe3] text-[var(--plum)]"
            : "border-[var(--line)] bg-white text-[var(--ink-soft)] hover:border-[var(--plum)]",
        )}
      >
        <Bookmark className={cn("size-3.5", bookmarked ? "fill-current" : "")} />
        저장
      </button>
    </div>
  );
}

function ReactionButton({
  label,
  value,
  selected,
  onClick,
}: {
  label: string;
  value: number;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={value > 0 ? `${label} ${value}` : label}
      onClick={onClick}
      className={cn(
        "inline-flex min-h-12 min-w-0 flex-1 items-center justify-center gap-2 rounded-[8px] border px-4 text-sm font-bold transition",
        selected
          ? "border-[var(--coral)] bg-[#fff0eb] text-[var(--coral)]"
          : "border-[var(--line)] bg-white text-[var(--ink-soft)] hover:border-[var(--coral)] hover:bg-[#fff6f2] hover:text-[var(--foreground)]",
      )}
    >
      <Heart
        className={cn(
          "size-4 shrink-0 text-[var(--coral)]",
          selected ? "fill-current" : "",
        )}
        aria-hidden="true"
      />
      <span className="whitespace-nowrap">{label}</span>
      {value > 0 ? <span className="text-xs font-normal">{value}</span> : null}
    </button>
  );
}
