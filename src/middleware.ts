import { defineMiddleware } from 'astro:middleware';
import { createHash, timingSafeEqual } from 'node:crypto';

const same = (a: string, b: string) => timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());

export const onRequest = defineMiddleware(async ({ url, request, isPrerendered }, next) => {
  if (isPrerendered) return next();
  if (/^\/desk(\/|$)/.test(url.pathname)) {
    const { DESK_USER = 'desk', DESK_PASSWORD } = process.env;
    if (!DESK_PASSWORD) return new Response('The front desk page is off. Set DESK_PASSWORD to turn it on.', { status: 503 });
    const given = Buffer.from(request.headers.get('authorization')?.replace(/^Basic /i, '') ?? '', 'base64').toString();
    if (!same(given, `${DESK_USER}:${DESK_PASSWORD}`)) return new Response('Sign in to see the front desk.', { status: 401, headers: { 'WWW-Authenticate': 'Basic realm="Front desk", charset="UTF-8"' } });
  }
  const res = await next();
  res.headers.set('X-Content-Type-Options', 'nosniff');
  res.headers.set('X-Frame-Options', 'DENY');
  // Booking links are private: keep them out of caches, search engines and other sites' logs.
  res.headers.set('Cache-Control', 'private, no-store');
  res.headers.set('Referrer-Policy', 'same-origin');
  if (/^\/(desk|booking)(\/|$)/.test(url.pathname)) res.headers.set('X-Robots-Tag', 'noindex, nofollow');
  return res;
});
