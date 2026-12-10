// Stand-in for the `cloudflare:sockets` built-in inside the Next bundle (aliased in next.config.ts for the
// Cloudflare build). Next's bundler turns pg-cloudflare's `import('cloudflare:sockets')` into a require that
// fails on Workers, so db/index.ts loads the real module with a native import and parks it on globalThis.
type Sockets = { connect: (...a: unknown[]) => unknown };
export const connect = (...a: unknown[]) => {
  const m = (globalThis as { __cfSockets?: Sockets }).__cfSockets;
  if (!m) throw new Error('cloudflare:sockets was not loaded (db/index.ts loads it before the first query).');
  return m.connect(...a);
};
