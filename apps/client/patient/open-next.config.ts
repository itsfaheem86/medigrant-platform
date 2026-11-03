import { defineCloudflareConfig } from '@opennextjs/cloudflare';

// Defaults: the app is server-rendered and talks to the API over HTTP, so no cache or queue bindings are needed.
export default defineCloudflareConfig({});
