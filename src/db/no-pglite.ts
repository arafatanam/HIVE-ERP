// Stand-in for @electric-sql/pglite in the Cloudflare build (see next.config.ts): the Worker always uses PostgreSQL.
export class PGlite {
  constructor() { throw new Error('PGlite is not available on Cloudflare. Bind Hyperdrive or set DATABASE_URL.'); }
}
