import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PageContainer } from "@/components/layout/PageContainer";
import { PanelRefusal } from "@/components/staff/PanelRefusal";
import { requirePlatformAdmin } from "@/lib/auth-rbac";
import { decisionSchema } from "@/lib/merchant-hub";
import { merchantHubHost } from "@/lib/merchant-hub-host";
import { getMerchantApplicationPage } from "@/lib/merchant-applications-service";
import { reviewMerchantApplication } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Merchant applications" };
const results: Record<string, string> = {
  saved: "Decision recorded.",
  unchanged: "The application is no longer pending.",
  invalid: "The decision could not be accepted.",
  unavailable: "The decision could not be saved. Please try again.",
};
const statuses = { PENDING: "Pending", APPROVED: "Approved", REJECTED: "Rejected" } as const;
const date = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

export default async function MerchantApplicationsPage({
  searchParams,
}: {
  searchParams: Promise<{ before?: string; result?: string }>;
}) {
  if (!merchantHubHost()) notFound();
  const auth = await requirePlatformAdmin();
  if (!auth.ok) {
    if (auth.status === 401) redirect("/login?next=/staff/platform/merchant-applications");
    return (
      <PanelRefusal
        title="Platform admin only"
        message="This page is restricted to MerQify platform administrators."
      />
    );
  }
  const { before, result } = await searchParams;
  const cursor = decisionSchema.shape.applicationId.safeParse(before);
  const rows = await getMerchantApplicationPage(cursor.success ? cursor.data : undefined);
  const applications = rows.slice(0, 25);
  return (
    <PageContainer width="standard">
      <h1 className="text-2xl font-bold">Merchant applications</h1>
      {typeof result === "string" && Object.hasOwn(results, result) && (
        <p role="status" className="mt-4">
          {results[result]}
        </p>
      )}
      {applications.length === 0 && <p className="mt-4">No applications to show.</p>}
      <div className="my-6 grid gap-3">
        {applications.map(
          ({
            id,
            businessName,
            applicant,
            email,
            phone,
            category,
            description,
            website,
            status,
            submittedAt,
            decision,
          }) => (
            <details key={id} className="rounded-xl border border-slate-200 bg-white p-4">
              <summary className="cursor-pointer font-semibold">
                {businessName} · {statuses[status]}
              </summary>
              <dl className="mt-4 grid gap-2 break-words text-sm">
                <div>
                  <dt className="font-semibold">Submitted (UTC)</dt>
                  <dd>{date.format(submittedAt)}</dd>
                </div>
                <div>
                  <dt className="font-semibold">Applicant</dt>
                  <dd>{applicant}</dd>
                </div>
                <div>
                  <dt className="font-semibold">Email</dt>
                  <dd>{email}</dd>
                </div>
                {phone && (
                  <div>
                    <dt className="font-semibold">Phone</dt>
                    <dd>{phone}</dd>
                  </div>
                )}
                <div>
                  <dt className="font-semibold">Business type</dt>
                  <dd>{category}</dd>
                </div>
                {website && (
                  <div>
                    <dt className="font-semibold">Website</dt>
                    <dd>{website}</dd>
                  </div>
                )}
                <div>
                  <dt className="font-semibold">Description</dt>
                  <dd className="whitespace-pre-wrap">{description}</dd>
                </div>
                {decision && (
                  <div>
                    <dt className="font-semibold">Decision history</dt>
                    <dd>
                      {statuses[decision.status]} by {decision.reviewerName} ({decision.reviewerId})
                      on {date.format(decision.decidedAt)} UTC
                    </dd>
                  </div>
                )}
              </dl>
              {status === "PENDING" && (
                <form action={reviewMerchantApplication} className="mt-4 flex gap-3">
                  <input type="hidden" name="applicationId" value={id} />
                  <button
                    name="status"
                    value="APPROVED"
                    className="rounded-lg bg-slate-900 px-4 py-2 text-white"
                  >
                    Approve
                  </button>
                  <button name="status" value="REJECTED" className="rounded-lg border px-4 py-2">
                    Reject
                  </button>
                </form>
              )}
            </details>
          ),
        )}
      </div>
      {rows.length > 25 && (
        <Link className="underline" href={"?before=" + rows[24].id}>
          Older applications
        </Link>
      )}
    </PageContainer>
  );
}
