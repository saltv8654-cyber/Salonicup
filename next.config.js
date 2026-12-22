/** @type {import('next').NextConfig} */
// build marker: 2026-07-17c — redeploy for ANTHROPIC key
module.exports = {
  images: { remotePatterns: [{ protocol: 'https', hostname: '**.supabase.co' }] },
  // SALONICUP ARCADE: στατικό παιχνίδι στο public/arcade
  async rewrites() {
    return [{ source: '/arcade', destination: '/arcade/index.html' }]
  },
}
