// OpenNext adapter for Cloudflare Workers. Every page is dynamic (signed-in users), so no incremental cache is set up.
import { defineCloudflareConfig } from '@opennextjs/cloudflare';

// Read by next.config.ts: the `next build` that OpenNext starts inherits this, and bundles every package.
process.env.CF_BUILD = '1';

export default defineCloudflareConfig({});
