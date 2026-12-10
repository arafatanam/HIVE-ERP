import type { NextConfig } from 'next';

// On Node (`next dev`, `next start`), PGlite (WASM) and the PDF/Excel libraries load from node_modules.
// The Cloudflare build (CF_BUILD=1, set in open-next.config.ts) bundles everything instead: a Worker has no
// node_modules, and on Windows external packages make OpenNext create symlinks, which needs admin rights.
const external = ['@electric-sql/pglite', 'pg', 'exceljs', 'jspdf', 'jspdf-autotable'];

const cf = !!process.env.CF_BUILD;

const config: NextConfig = {
  serverExternalPackages: cf ? [] : external,
  transpilePackages: cf ? ['pg', 'pg-pool', 'pg-protocol', 'pg-cloudflare', 'rimraf'] : [], // Next keeps pg external by default
  // The Worker always talks to PostgreSQL: a stub keeps PGlite's WASM out, and pg gets its Workers socket
  // (pg-cloudflare only exports it under the 'workerd' condition, which Next's bundler doesn't use).
  turbopack: cf ? { resolveAlias: { '@electric-sql/pglite': './src/db/no-pglite.ts', 'pg-cloudflare': './node_modules/pg-cloudflare/dist/index.js', 'cloudflare:sockets': './src/db/cf-sockets.ts' } } : undefined,
  experimental: { serverActions: { bodySizeLimit: '20mb' } },
};
export default config;
