import { z } from "zod";

const optional = (schema: z.ZodType<string>) =>
  z.union([z.literal("").transform(() => null), schema]);

export const applicationSchema = z.object({
  businessName: z.string().trim().min(2).max(160),
  applicant: z.string().trim().min(2).max(120),
  email: z
    .string()
    .trim()
    .max(254)
    .email()
    .transform((value) => value.toLowerCase()),
  phone: optional(z.string().regex(/^\+?[0-9 ()-]{7,30}$/)),
  category: z.string().trim().min(2).max(100),
  description: z.string().trim().min(10).max(2000),
  website: optional(
    z
      .string()
      .max(300)
      .url()
      .refine((value) => /^https?:\/\//i.test(value)),
  ),
});

export const decisionSchema = z.object({
  applicationId: z.string().uuid(),
  status: z.enum(["APPROVED", "REJECTED"]),
});

export const demoStores = [
  {
    name: "FoodsLocal",
    description: "Grocery, fresh produce and speciality food.",
    url: "https://aheed.merqify.com/",
    storefrontName: "Aheed Food Centre",
  },
  {
    name: "MartLocal",
    description: "Supermarket and general merchandise.",
    url: "https://srimart.merqify.com/",
    storefrontName: "SriMart",
  },
] as const;

export function merchantApplicationInput(form: FormData) {
  return applicationSchema.safeParse(
    Object.fromEntries(
      Object.keys(applicationSchema.shape).map((key) => {
        const value = form.get(key);
        return [key, typeof value === "string" ? value.trim() : (value ?? "")];
      }),
    ),
  );
}
