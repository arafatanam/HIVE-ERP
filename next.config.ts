import type { NextConfig } from 'next';

const config: NextConfig = {
  // PGlite ships WASM and exceljs/jspdf are Node libraries: load them from node_modules, not the bundle.
  serverExternalPackages: ['@electric-sql/pglite', 'pg', 'exceljs', 'jspdf', 'jspdf-autotable'],
  experimental: { serverActions: { bodySizeLimit: '20mb' } },
};
export default config;
