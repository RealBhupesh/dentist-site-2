import { defineConfig } from 'astro/config';
import node from '@astrojs/node';
import sitemap from '@astrojs/sitemap';
import practice from './src/data/practice.json' with { type: 'json' };

const { hostname } = new URL(practice.siteUrl);
export default defineConfig({
  site: practice.siteUrl,
  trailingSlash: 'ignore',
  adapter: node({ mode: 'standalone' }),
  integrations: [sitemap({ filter: (p) => !/\/(desk|booking)\b/.test(p) })],
  // Behind an HTTPS proxy, trust forwarded headers only for this practice's own domain and the address Railway gives it.
  // Forms are still refused unless they come from the same address they are sent to.
  security: { checkOrigin: true, allowedDomains: [{ hostname, protocol: 'https' }, { hostname: '*.up.railway.app', protocol: 'https' }] },
  vite: { build: { assetsInlineLimit: 0 } },
});
