"use client";

import Image from "next/image";
import Link from "next/link";
import { Camera } from "lucide-react";
import { useState } from "react";
import { HAVRUTA_INSTAGRAM_URL, type HavrutaPreview } from "@/lib/daily-feature";

export function TodayHavruta({ preview }: { preview: HavrutaPreview | null }) {
  const [failed, setFailed] = useState(false);
  const showImage = preview && !failed;

  return (
    <section className="rounded-[8px] border border-[#ebe3dc] bg-[#fcfaf8] p-4 text-[#716b66]">
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 className="text-sm font-extrabold">오늘의 하브루타</h2>
        <a href={HAVRUTA_INSTAGRAM_URL} target="_blank" rel="noopener noreferrer" aria-label="부부라이프 인스타그램" title="부부라이프 인스타그램" className="text-[var(--plum)] hover:opacity-75">
          <Camera className="size-4" aria-hidden="true" />
        </a>
      </div>
      <a
        href={showImage ? preview.permalink : HAVRUTA_INSTAGRAM_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="block overflow-hidden rounded-[6px] border border-[var(--line)] bg-white text-[var(--plum)] hover:border-[var(--plum)]"
      >
        {showImage ? (
          <Image
            src={preview.imageUrl}
            alt={preview.alt}
            width={1080}
            height={1080}
            unoptimized
            className="aspect-square w-full object-contain"
            onError={() => setFailed(true)}
          />
        ) : null}
        <span className="block px-3 py-2.5 text-sm font-bold">
          {showImage ? "게시물 보기" : "인스타그램에서 보기"}
        </span>
      </a>
      <div className="mt-2 flex flex-wrap justify-end gap-x-3 gap-y-1 text-xs text-[var(--ink-soft)]">
        <Link href="/havruta" className="hover:text-[var(--plum)] hover:underline">부부하브루타</Link>
        <Link href="/missions" className="hover:text-[var(--plum)] hover:underline">과거 미션 보기</Link>
      </div>
    </section>
  );
}
