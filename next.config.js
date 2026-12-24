/** @type {import('next').NextConfig} */
// build marker: 2026-07-17c — redeploy for ANTHROPIC key
module.exports = {
  images: { remotePatterns: [{ protocol: 'https', hostname: '**.supabase.co' }] },
  // SALONICUP ARCADE: στατικό παιχνίδι στο public/arcade
  // Κεφαλίδες ασφαλείας μόνο για το παιχνίδι: φορτώνει μόνο δικά του αρχεία (+ Google Fonts),
  // δεν μιλάει με κανέναν server και δεν μπαίνει σε iframe άλλου site.
  async headers() {
    const csp = [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data: blob:",
      "connect-src 'self' https://ulnllizqtgenkdgzdnus.supabase.co wss://ulnllizqtgenkdgzdnus.supabase.co",
      "media-src 'self' data: blob:",
      "worker-src 'none'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'none'",
      "frame-ancestors 'self'",
    ].join('; ')
    const sec = [
      { key: 'Content-Security-Policy', value: csp },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()' },
      { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
    ]
    return [
      { source: '/arcade', headers: sec },
      { source: '/arcade/:path*', headers: sec },
      // caching: η βιβλιοθήκη 3D δεν αλλάζει ποτέ, τα 3D μοντέλα/κινήσεις σπάνια (ανανέωση στο παρασκήνιο)
      { source: '/arcade/js/three.min.js', headers: [{ key: 'Cache-Control', value: 'public, max-age=2592000' }] },
      { source: '/arcade/models/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=3600, stale-while-revalidate=604800' }] },
    ]
  },
  async rewrites() {
    return [{ source: '/arcade', destination: '/arcade/index.html' }]
  },
}
