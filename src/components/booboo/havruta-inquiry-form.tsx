"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { X } from "lucide-react";

export function HavrutaInquiryForm() {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [notificationSent, setNotificationSent] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  function close() {
    if (busy) return;
    setOpen(false);
    setError("");
    setSaved(false);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/havruta-inquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: form.get("message"),
          phone: form.get("phone"),
          email: form.get("email"),
          consent: form.get("consent") === "on",
          website: form.get("website"),
        }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) {
        setError(result?.error ?? "신청을 접수하지 못했습니다. 잠시 후 다시 시도해 주세요.");
        return;
      }
      setSaved(true);
      setNotificationSent(result?.notificationSent === true);
    } catch {
      setError("신청을 접수하지 못했습니다. 인터넷 연결을 확인해 주세요.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-2 rounded-md border border-white/70 px-4 py-2.5 text-sm font-bold hover:bg-white/15">
        강의 문의
      </button>
      <dialog
        ref={dialogRef}
        aria-labelledby="havruta-inquiry-title"
        onCancel={(event) => { event.preventDefault(); close(); }}
        onClick={(event) => { if (event.target === event.currentTarget) close(); }}
        className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-xl bg-white p-0 text-[#24352d] shadow-2xl backdrop:bg-black/55"
      >
        <div className="flex items-start justify-between border-b border-[#e5e9e5] px-5 py-4 sm:px-6">
          <div>
            <h2 id="havruta-inquiry-title" className="text-xl font-bold">부부하브루타 강의 문의</h2>
            <p className="mt-1 text-sm text-[#627168]">연락받으실 정보와 문의 내용을 남겨주세요.</p>
          </div>
          <button type="button" onClick={close} aria-label="문의창 닫기" className="rounded-full p-2 text-[#627168] hover:bg-[#f2f5f2]">
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>

        {saved ? (
          <div className="px-5 py-8 sm:px-6" role="status">
            <p className="font-semibold">문의가 접수되었습니다. 확인 후 연락드리겠습니다.</p>
            {!notificationSent && <p className="mt-2 text-sm text-[#627168]">신청 내용은 저장됐습니다. 알림 메일 전송이 지연되고 있어 중복 신청은 하지 않으셔도 됩니다.</p>}
            <button type="button" onClick={close} className="mt-6 rounded-md bg-[#345b48] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#294b3b]">닫기</button>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4 px-5 py-5 sm:px-6">
            <label className="block text-sm font-semibold">
              문의 내용
              <textarea name="message" required minLength={2} maxLength={2000} rows={5} className="mt-1.5 block w-full rounded-md border border-[#ccd6cf] px-3 py-2.5 font-normal outline-none focus:border-[#345b48] focus:ring-2 focus:ring-[#345b48]/15" placeholder="궁금한 점이나 문의 내용을 적어주세요." />
            </label>
            <label className="block text-sm font-semibold">
              전화번호
              <input name="phone" type="tel" required maxLength={30} autoComplete="tel" className="mt-1.5 block w-full rounded-md border border-[#ccd6cf] px-3 py-2.5 font-normal outline-none focus:border-[#345b48] focus:ring-2 focus:ring-[#345b48]/15" placeholder="010-0000-0000" />
            </label>
            <label className="block text-sm font-semibold">
              이메일
              <input name="email" type="email" required maxLength={254} autoComplete="email" className="mt-1.5 block w-full rounded-md border border-[#ccd6cf] px-3 py-2.5 font-normal outline-none focus:border-[#345b48] focus:ring-2 focus:ring-[#345b48]/15" placeholder="name@example.com" />
            </label>
            <label className="absolute left-[-10000px] top-auto h-px w-px overflow-hidden" aria-hidden="true">
              웹사이트<input name="website" tabIndex={-1} autoComplete="off" />
            </label>
            <label className="flex items-start gap-2 text-sm leading-6 text-[#526158]">
              <input name="consent" type="checkbox" required className="mt-1 size-4 accent-[#345b48]" />
              <span>전화번호, 이메일, 문의 내용을 강의 문의 답변에 이용하는 데 동의합니다. 문의 처리가 끝난 뒤 3년간 보관합니다. <a href="/company/privacy" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">개인정보처리방침</a></span>
            </label>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <button type="submit" disabled={busy} className="w-full rounded-md bg-[#345b48] px-4 py-3 text-sm font-bold text-white hover:bg-[#294b3b] disabled:cursor-wait disabled:opacity-60">
              {busy ? "접수 중…" : "강의 문의 신청"}
            </button>
          </form>
        )}
      </dialog>
    </>
  );
}
