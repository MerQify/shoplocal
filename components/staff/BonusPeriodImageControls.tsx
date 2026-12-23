"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  approveLoyaltyBonusImage,
  removeLoyaltyBonusImage,
  requestBonusImageUpload,
  setLoyaltyBonusImage,
} from "@/features/admin/loyalty-bonus";
import { IMAGE_CONTENT_TYPE, STORAGE_CACHE_CONTROL_IMMUTABLE } from "@/lib/product-image";
import { convertToWebp } from "@/lib/webp-convert";
import { Icon } from "@/components/icons/Icon";
import { IconMedallion } from "@/components/icons/IconMedallion";
import { ImageWithFallback } from "@/components/ui/ImageWithFallback";

/** Uploads a WebP blob under this store's bonus-picture prefix and returns its key. */
async function uploadWebp(blob: Blob): Promise<string> {
  const ticket = await requestBonusImageUpload(blob.size);
  if (!ticket.ok) throw new Error(ticket.error);
  const put = await fetch(ticket.value.url, {
    method: "PUT",
    headers: {
      "content-type": IMAGE_CONTENT_TYPE,
      "cache-control": STORAGE_CACHE_CONTROL_IMMUTABLE,
    },
    body: blob,
  });
  if (!put.ok) throw new Error(`Upload failed with status ${put.status}`);
  return ticket.value.key;
}

/**
 * #1913 R5 — one bonus period's picture on `/staff/loyalty`, the way Promotions banners work: Upload
 * (converted to WebP in the browser, presigned PUT) or Generate with AI (flagged until approved,
 * #1535), then Approve or Remove. Each change is saved straight away; the page re-reads afterwards.
 * The flag is for staff: shoppers see the picture as soon as it is saved.
 */
export function BonusPeriodImageControls({
  periodId,
  periodName,
  imageUrl,
  imageNeedsReview,
}: {
  periodId: string;
  periodName: string;
  imageUrl: string | null;
  imageNeedsReview: boolean;
}) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<null | "upload" | "generate" | "approve" | "remove">(null);
  const [error, setError] = useState<string | null>(null);

  async function run(kind: NonNullable<typeof busy>, work: () => Promise<void>) {
    setBusy(kind);
    setError(null);
    try {
      await work();
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  const save = async (key: string, source: "upload" | "ai") => {
    const res = await setLoyaltyBonusImage(periodId, key, source);
    if (!res.ok) throw new Error(res.error);
  };

  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    void run("upload", async () => save(await uploadWebp(await convertToWebp(file)), "upload"));
  };

  const onGenerate = () =>
    run("generate", async () => {
      const res = await fetch("/api/admin/loyalty/bonus-image-generate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ periodId }),
      });
      const data = (await res.json()) as {
        imageKey?: string;
        imageUrl?: string | null;
        error?: string;
      };
      if (!res.ok || !data.imageKey)
        throw new Error(data.error || `Generation failed (${res.status})`);
      // #1630, as banners — store WebP when the browser can convert the PNG; else keep the PNG.
      let key = data.imageKey;
      if (data.imageUrl) {
        try {
          const png = await (await fetch(data.imageUrl)).blob();
          key = await uploadWebp(await convertToWebp(png));
        } catch {
          key = data.imageKey;
        }
      }
      await save(key, "ai");
    });

  const onApprove = () =>
    run("approve", async () => {
      const res = await approveLoyaltyBonusImage(periodId);
      if (!res.ok) throw new Error(res.error);
    });

  const onRemove = () =>
    run("remove", async () => {
      const res = await removeLoyaltyBonusImage(periodId);
      if (!res.ok) throw new Error(res.error);
    });

  const smallButton =
    "inline-flex min-h-tap items-center gap-1 rounded-lg border border-black/10 bg-white px-3 text-sm font-semibold text-primary hover:bg-surface-muted disabled:opacity-60 lg:min-h-0 lg:py-1.5";

  return (
    <div className="flex w-full flex-wrap items-start gap-3" data-bonus-image={periodId}>
      <div className="flex h-20 w-28 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-black/10 bg-white">
        {imageUrl ? (
          <ImageWithFallback
            src={imageUrl}
            alt=""
            className="h-full w-full object-contain"
            fallback={<IconMedallion icon3d="rewards-coin" size={40} decorative />}
          />
        ) : (
          <span className="px-2 text-center text-xs text-primary-muted">No picture</span>
        )}
      </div>
      <div className="min-w-0 flex-1 space-y-2">
        {imageUrl && imageNeedsReview && (
          <p className="flex items-center gap-1.5 rounded-lg border border-accent/30 bg-accent-tint px-2 py-1 text-xs font-medium text-accent">
            <Icon name="sparkles" className="h-3.5 w-3.5" />
            AI picture, shoppers can already see it. Check it, then approve, replace or remove it.
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={onFile}
          />
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => fileRef.current?.click()}
            aria-label={`${imageUrl ? "Replace" : "Upload"} picture for ${periodName}`}
            className={smallButton}
          >
            <Icon name="upload" className="h-3.5 w-3.5" />
            {busy === "upload" ? "Uploading…" : imageUrl ? "Replace picture" : "Upload picture"}
          </button>
          <button
            type="button"
            disabled={busy !== null}
            onClick={onGenerate}
            aria-label={`Generate a picture with AI for ${periodName}`}
            className={smallButton}
          >
            <Icon name="sparkles" className="h-3.5 w-3.5" />
            {busy === "generate" ? "Generating…" : "Generate with AI"}
          </button>
          {imageUrl && imageNeedsReview && (
            <button
              type="button"
              disabled={busy !== null}
              onClick={onApprove}
              aria-label={`Approve picture for ${periodName}`}
              className={smallButton}
            >
              <Icon name="check" className="h-3.5 w-3.5" />
              {busy === "approve" ? "Approving…" : "Approve picture"}
            </button>
          )}
          {imageUrl && (
            <button
              type="button"
              disabled={busy !== null}
              onClick={onRemove}
              aria-label={`Remove picture for ${periodName}`}
              className={`${smallButton} text-danger`}
            >
              <Icon name="trash" className="h-3.5 w-3.5" />
              {busy === "remove" ? "Removing…" : "Remove picture"}
            </button>
          )}
        </div>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
