"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { approveProductImage } from "@/features/admin/product-image";
import { approveLibraryAction, generateAiImageAction } from "@/features/admin/image-library";
import { buildProductStudioPrompt } from "@/lib/ai-image-prompts";
import type { HubAsset } from "@/lib/image-hub/client";
import { ProductLibraryPicker } from "@/components/staff/ProductLibraryPicker";
import { useBodyScrollLock } from "@/components/staff/use-body-scroll-lock";
import { assignLibraryAsset, libraryContentUrl } from "@/components/staff/library-assign";

/**
 * #1786 R1–R7 — the thumbnail on a /staff/products row, and the quick view it opens: the image
 * enlarged, Approve (clears "Needs review"), Choose from gallery (the product page's own picker),
 * and Generate with AI. Every write goes through an existing server action, each of which checks
 * the vendor role itself. Only an ADMIN can approve a gallery asset, so only an ADMIN gets "Use
 * this image" for a generated one; a STAFF user's image waits in the gallery for an admin.
 */
export function ProductImageQuickView({
  productId,
  productName,
  categoryName,
  imageUrl,
  sourceLabel,
  needsReview,
  isStoreAdmin,
}: {
  productId: string;
  productName: string;
  categoryName: string;
  /** null when the product has no image. */
  imageUrl: string | null;
  sourceLabel: string | null;
  needsReview: boolean;
  isStoreAdmin: boolean;
}) {
  const router = useRouter();
  const titleId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  useBodyScrollLock(open);
  const [reviewed, setReviewed] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [generated, setGenerated] = useState<HubAsset | null>(null);
  const [changed, setChanged] = useState(false);
  const [working, startWork] = useTransition();

  const flagged = needsReview && !reviewed && imageUrl !== null;

  function close() {
    setOpen(false);
    setMessage(null);
    setGenerated(null);
    triggerRef.current?.focus();
    // The gallery picker and the AI path write server side; pull the new row in.
    if (changed) router.refresh();
    setChanged(false);
  }

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // close() reads only refs and setters plus `changed`, which the refresh below tolerates.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, changed]);

  function approve() {
    setMessage(null);
    startWork(async () => {
      const result = await approveProductImage(productId);
      if (!result.ok) return setMessage({ tone: "error", text: result.error });
      setReviewed(true);
      setMessage({ tone: "ok", text: "Image approved." });
      router.refresh();
    });
  }

  function generate() {
    setMessage(null);
    setGenerated(null);
    startWork(async () => {
      const result = await generateAiImageAction({
        prompt: buildProductStudioPrompt(productName, categoryName),
        productId,
        title: productName,
      });
      if (!result.ok) return setMessage({ tone: "error", text: result.message });
      setGenerated(result.value);
      if (!isStoreAdmin) {
        setMessage({ tone: "ok", text: "Saved to the gallery for an admin to approve." });
      }
    });
  }

  function applyGenerated() {
    if (!generated) return;
    setMessage(null);
    startWork(async () => {
      const approved = await approveLibraryAction(generated.id);
      if (!approved.ok) return setMessage({ tone: "error", text: approved.message });
      const assigned = await assignLibraryAsset(
        generated.id,
        { kind: "product", id: productId, name: productName },
        "primary",
      );
      if (!assigned.ok) return setMessage({ tone: "error", text: assigned.error });
      setGenerated(null);
      setChanged(true);
      setMessage({ tone: "ok", text: assigned.warning ?? "New image is now the main photo." });
    });
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Quick view image for ${productName}`}
        className="relative block h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-black/10 bg-surface-muted focus:outline-none focus:ring-2 focus:ring-action"
      >
        {imageUrl ? (
          <img
            src={imageUrl}
            alt={productName}
            width={48}
            height={48}
            className="h-12 w-12 object-cover"
          />
        ) : (
          <span className="flex h-full w-full items-center justify-center text-center text-[9px] font-semibold leading-tight text-primary-muted">
            No photo
          </span>
        )}
        {flagged && (
          <span className="absolute inset-x-0 bottom-0 bg-orange-500/90 text-[8px] font-bold uppercase leading-3 text-white">
            Needs review
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center sm:p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            className="w-full max-w-xl max-h-[90dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-white p-5 text-primary shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 id={titleId} className="text-lg font-bold leading-tight">
                  {productName}
                </h3>
                <p className="text-xs text-primary-muted">
                  {categoryName}
                  {sourceLabel ? ` · ${sourceLabel}` : ""}
                  {flagged ? " · Needs review" : ""}
                </p>
              </div>
              <button
                ref={closeRef}
                type="button"
                onClick={close}
                className="rounded-xl border border-black/10 px-3 py-1.5 text-xs font-semibold hover:bg-surface-muted"
              >
                Close
              </button>
            </div>

            <div className="flex justify-center rounded-xl bg-surface-muted p-2">
              {imageUrl ? (
                <img
                  src={imageUrl}
                  alt={productName}
                  className="max-h-[512px] w-auto max-w-full rounded-lg object-contain"
                />
              ) : (
                <p className="py-16 text-sm text-primary-muted">This product has no photo yet.</p>
              )}
            </div>

            {message && (
              <p
                role={message.tone === "error" ? "alert" : "status"}
                className={`rounded-xl px-3 py-2 text-sm font-semibold ${
                  message.tone === "error"
                    ? "bg-danger-tint text-danger"
                    : "bg-emerald-50 text-emerald-700"
                }`}
              >
                {message.text}
              </p>
            )}

            <div className="flex flex-wrap gap-2">
              {flagged && (
                <button
                  type="button"
                  onClick={approve}
                  disabled={working}
                  className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-500 disabled:opacity-50"
                >
                  Approve image
                </button>
              )}
              <button
                type="button"
                onClick={generate}
                disabled={working}
                className="rounded-xl border border-black/10 px-4 py-2 text-sm font-semibold hover:bg-surface-muted disabled:opacity-50"
              >
                {working && !generated ? "Working…" : "Generate with AI"}
              </button>
            </div>

            {generated && (
              <div className="space-y-2 rounded-xl border border-black/10 p-3">
                <p className="text-xs font-semibold text-primary-muted">AI preview</p>
                <img
                  src={libraryContentUrl(generated.id)}
                  alt={`AI-generated ${productName}`}
                  className="max-h-80 w-auto max-w-full rounded-lg object-contain"
                />
                {isStoreAdmin ? (
                  <button
                    type="button"
                    onClick={applyGenerated}
                    disabled={working}
                    className="rounded-xl bg-action px-4 py-2 text-sm font-bold text-white hover:bg-action/90 disabled:opacity-50"
                  >
                    {working ? "Saving…" : "Use this image"}
                  </button>
                ) : null}
              </div>
            )}

            <div onClickCapture={() => setChanged(true)}>
              <ProductLibraryPicker
                productId={productId}
                productName={productName}
                contextQuery={productName}
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
