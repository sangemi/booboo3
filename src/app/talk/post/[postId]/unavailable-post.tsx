import Link from "next/link";

export default function UnavailablePost() {
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-2xl flex-col items-center justify-center gap-6 px-6 text-center">
      <h1 className="text-xl font-semibold">삭제되었거나 존재하지 않는 글입니다</h1>
      <Link href="/" className="text-sm underline underline-offset-4">게시판으로 돌아가기</Link>
    </main>
  );
}
