import next from "./.open-next/worker.js";

const encoder = new TextEncoder();

export default {
  async fetch(request, env, context) {
    const supplied = request.headers.get("authorization");
    const password = env.MERCHANT_HUB_PREVIEW_PASSWORD;
    const expected = password && `Basic ${btoa(`preview:${password}`)}`;
    if (supplied && expected && supplied.length === expected.length) {
      const [expectedDigest, suppliedDigest] = await Promise.all([
        crypto.subtle.digest("SHA-256", encoder.encode(expected)),
        crypto.subtle.digest("SHA-256", encoder.encode(supplied)),
      ]);
      if (crypto.subtle.timingSafeEqual(expectedDigest, suppliedDigest)) {
        const headers = new Headers(request.headers);
        headers.delete("authorization");
        const allowedRequest = new Request(request, { headers });
        if (new URL(request.url).pathname.startsWith("/_next/static/")) {
          return env.ASSETS.fetch(allowedRequest);
        }
        return next.fetch(allowedRequest, env, context);
      }
    }
    return new Response("Preview sign-in required.", {
      status: 401,
      headers: {
        "WWW-Authenticate": 'Basic realm="MerQify merchant hub preview", charset="UTF-8"',
        "Cache-Control": "no-store",
        "X-Robots-Tag": "noindex",
      },
    });
  },
};
