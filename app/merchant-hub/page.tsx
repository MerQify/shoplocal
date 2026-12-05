import { notFound } from "next/navigation";
import { demoStores } from "@/lib/merchant-hub";
import { isMerchantHubRequest } from "@/lib/merchant-hub-host";
import { PageContainer } from "@/components/layout/PageContainer";
import { submitMerchantApplication } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "ShopLocal by MerQify" };

const fields = [
  {
    name: "businessName",
    label: "Business name",
    type: "text",
    maxLength: 160,
    minLength: 2,
    autoComplete: "organization",
    required: true,
  },
  {
    name: "applicant",
    label: "Your name",
    type: "text",
    maxLength: 120,
    minLength: 2,
    autoComplete: "name",
    required: true,
  },
  {
    name: "email",
    label: "Contact email",
    type: "email",
    maxLength: 254,
    autoComplete: "email",
    required: true,
  },
  {
    name: "phone",
    label: "Contact number (optional)",
    type: "tel",
    maxLength: 30,
    autoComplete: "tel",
  },
  {
    name: "category",
    label: "Business type",
    type: "text",
    maxLength: 100,
    minLength: 2,
    required: true,
  },
  {
    name: "website",
    label: "Website (optional)",
    type: "url",
    maxLength: 300,
    autoComplete: "url",
  },
];

const messages: Record<string, string> = {
  received: "Thanks. We have received your application for review.",
  invalid: "Check your details and try again. Include https:// for your website if you enter one.",
  limited: "Too many submissions. Please try again in 15 minutes.",
  unavailable: "We could not save your application. Please try again shortly.",
};

export default async function MerchantHubPage({
  searchParams,
}: {
  searchParams: Promise<{ result?: string }>;
}) {
  if (!(await isMerchantHubRequest())) notFound();
  const { result } = await searchParams;
  const message =
    typeof result === "string" && Object.hasOwn(messages, result) ? messages[result] : null;
  return (
    <PageContainer width="wide">
      <header className="rounded-3xl bg-slate-900 p-8 text-white sm:p-14">
        <p className="font-semibold text-emerald-300">ShopLocal by MerQify</p>
        <h1 className="mt-3 text-4xl font-bold sm:text-5xl">Get online. Grow with confidence.</h1>
        <p className="mt-4 max-w-2xl text-lg text-slate-200">
          Set up an online shop under your own name. Manage your products and orders, and offer
          delivery or collection in the way that suits your business.
        </p>
        <a
          href="#apply"
          className="mt-6 inline-block rounded-lg bg-emerald-300 px-5 py-3 font-semibold text-slate-900"
        >
          Apply for a store
        </a>
      </header>
      <section aria-labelledby="demo-title" className="my-10">
        <h2 id="demo-title" className="mb-4 text-2xl font-bold">
          Explore demo stores
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {demoStores.map((demo) => (
            <article key={demo.name} className="rounded-xl border border-slate-200 p-6">
              <p className="text-sm font-semibold text-emerald-800">Demo Store</p>
              <h3 className="mt-2 text-xl font-bold">{demo.name}</h3>
              <p className="mt-2 text-slate-700">{demo.description}</p>
            </article>
          ))}
        </div>
      </section>
      <section id="apply" aria-labelledby="apply-title" className="mb-10 max-w-2xl">
        <h2 id="apply-title" className="text-2xl font-bold">
          Apply for a store
        </h2>
        <p className="my-3 text-slate-700">
          Tell us about your business. A MerQify administrator will review your application.
        </p>
        {message && (
          <p
            role={result === "received" ? "status" : "alert"}
            className="my-4 rounded-lg border border-slate-200 p-3"
          >
            {message}
          </p>
        )}
        <form action={submitMerchantApplication} className="grid gap-4 sm:grid-cols-2">
          {fields.map(({ label, ...field }) => (
            <label key={field.name} className="grid gap-1 text-sm font-semibold">
              {label}
              <input {...field} className="rounded-lg border border-slate-400 p-2 font-normal" />
            </label>
          ))}
          <label className="grid gap-1 text-sm font-semibold sm:col-span-2">
            Tell us about your business
            <textarea
              name="description"
              required
              minLength={10}
              maxLength={2000}
              rows={4}
              className="rounded-lg border border-slate-400 p-2 font-normal"
            />
          </label>
          <p className="text-sm text-slate-700 sm:col-span-2">
            MerQify uses these details to review and respond to your application. Please leave out
            sensitive information.
          </p>
          <button
            className="w-fit rounded-lg bg-slate-900 px-5 py-3 font-semibold text-white"
            type="submit"
          >
            Submit application
          </button>
        </form>
      </section>
      <footer className="border-t border-slate-200 py-6 font-semibold">Level Up Together.</footer>
    </PageContainer>
  );
}
