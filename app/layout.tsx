import type { ReactNode } from "react";
import { DM_Sans, Inter, Playfair_Display, Plus_Jakarta_Sans, Poppins } from "next/font/google";
import { getCurrentVendorProfile } from "@/lib/vendor-service";
import { getEnv } from "@/lib/config";
import { buildVendorIconMetadata } from "@/lib/vendor-icons";
import "./globals.css";

const poppins = Poppins({
  subsets: ["latin"],
  weight: ["400", "600"],
  variable: "--font-poppins",
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "600", "700"],
  variable: "--font-plus-jakarta",
  // #1925 — only the default face is preloaded; a store on this preset fetches it on first use.
  preload: false,
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "600", "700"],
  variable: "--font-inter",
  // #1925 — only the default face is preloaded; a store on this preset fetches it on first use.
  preload: false,
});

const dmSans = DM_Sans({
  subsets: ["latin"],
  weight: ["400", "600", "700"],
  variable: "--font-dm-sans",
  // #1925 — only the default face is preloaded; a store on this preset fetches it on first use.
  preload: false,
});

const playfairDisplay = Playfair_Display({
  subsets: ["latin"],
  weight: ["400", "600", "700"],
  variable: "--font-playfair-display",
  // #1925 — only the default face is preloaded; a store on this preset fetches it on first use.
  preload: false,
});

const FONT_VARIABLES = [
  poppins.variable,
  plusJakartaSans.variable,
  inter.variable,
  dmSans.variable,
  playfairDisplay.variable,
].join(" ");

// Vendor-aware metadata (ADR-004 slice 4). This layout also wraps /coming-soon,
// where no vendor resolves — fall back to a neutral platform default. Guarded so
// a DB hiccup degrades the title rather than breaking every page's <head>.
export async function generateMetadata() {
  try {
    const profile = await getCurrentVendorProfile();
    if (profile) {
      const description = profile.tagline ?? `Local delivery across ${profile.localityName}.`;
      const canonicalHost = profile.canonicalHost || "www.aheedfoodcentre.co.uk";
      return {
        metadataBase: new URL(`https://${canonicalHost}`),
        alternates: {
          canonical: "/",
        },
        title: profile.tagline ? `${profile.name} — ${profile.tagline}` : profile.name,
        description,
        // #1069 — favicon, apple-touch icon and Open Graph image from the vendor's square mark.
        // Spreads nothing at all for a vendor without one, so its head is unchanged.
        ...buildVendorIconMetadata(profile.name, profile.markStorageKey, getEnv().CDN_BASE_URL),
      };
    }
  } catch {
    /* fall through to the platform default */
  }
  return {
    metadataBase: new URL("https://www.aheedfoodcentre.co.uk"),
    alternates: {
      canonical: "/",
    },
    title: "Aheed Online Store",
    description: "A multi-vendor online store with local delivery.",
  };
}

export default function RootLayout({ children }: { children: ReactNode }) {
  // No width/padding constraint here — the storefront layout owns the header and
  // each page owns its own width container. (This body used to force max-w-2xl,
  // which silently constrained every page since P2a.)
  return (
    <html lang="en" className={FONT_VARIABLES} suppressHydrationWarning>
      <body className="leading-relaxed" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
