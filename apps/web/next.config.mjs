import { fileURLToPath } from 'node:url';

process.env.NEXT_PUBLIC_SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBsYWNlaG9sZGVyIiwicm9sZSI6ImFub24iLCJpYXQiOjE2MDAwMDAwMDAsImV4cCI6MTkwMDAwMDAwMH0.placeholder';
process.env.SUPABASE_SERVICE_ROLE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

const authHelpersStubPath = fileURLToPath(
  new URL('./stubs/auth-helpers-react.mjs', import.meta.url)
);

/** @type {import('next').NextConfig} */
const nextConfig = {
  env: {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  },
  transpilePackages: [
    '@whats-for-dinner/ui',
    '@whats-for-dinner/theme',
    '@whats-for-dinner/config',
  ],

  serverExternalPackages: [
    '@supabase/supabase-js',
    'archiver',
    '@sendgrid/mail',
    '@whats-for-dinner/utils',
  ],

  experimental: {
    optimizePackageImports: [
      '@whats-for-dinner/ui',
      'lucide-react',
      'recharts',
      'framer-motion',
      '@radix-ui/react-alert-dialog',
      '@radix-ui/react-avatar',
      '@radix-ui/react-checkbox',
      '@radix-ui/react-dialog',
      '@radix-ui/react-label',
      '@radix-ui/react-progress',
      '@radix-ui/react-radio-group',
      '@radix-ui/react-separator',
      '@radix-ui/react-slider',
      '@radix-ui/react-slot',
      '@radix-ui/react-switch',
      '@radix-ui/react-tabs',
      '@radix-ui/react-toast',
    ],
  },

  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'images.unsplash.com' },
      { protocol: 'https', hostname: 'cdn.shopify.com' },
      { protocol: 'https', hostname: '**' },
    ],
    deviceSizes: [640, 750, 828, 1080, 1200, 1920, 2048, 3840],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
    formats: ['image/avif', 'image/webp'],
    minimumCacheTTL: 31536000,
  },

  trailingSlash: true,
  // Standard .next output for native Vercel & Turborepo incremental caching;
  // set CAPACITOR_BUILD=true only when exporting for legacy Capacitor bundling.
  distDir: process.env.CAPACITOR_BUILD === 'true' ? 'dist' : '.next',

  compress: true,
  poweredByHeader: false,
  reactStrictMode: true,
  generateEtags: true,

  webpack: (config, { isServer }) => {
    // Externalize optional server deps that aren't installed
    config.externals = config.externals || [];
    if (isServer) {
      config.externals.push(({ request }, callback) => {
        const optional = [
          'mixpanel-browser',
          '@amplitude/analytics-browser',
          'redis',
          '@sentry/nextjs',
          '@opentelemetry/winston-transport',
          'dtrace-provider',
        ];
        if (optional.includes(request)) {
          return callback(null, 'commonjs ' + request);
        }
        callback();
      });
    }

    if (!isServer) {
      config.resolve = config.resolve || {};
      config.resolve.fallback = {
        ...config.resolve.fallback,
        fs: false,
        path: false,
        os: false,
        crypto: false,
        stream: false,
        http: false,
        https: false,
        zlib: false,
        net: false,
        tls: false,
        child_process: false,
      };
    }

    // Cross-platform alias for legacy auth helpers stub during build
    config.resolve.alias = {
      ...config.resolve.alias,
      '@supabase/auth-helpers-react': authHelpersStubPath,
    };
    return config;
  },

  async headers() {
    return [
      {
        source: '/static/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      {
        // Health probes must always describe the current process state.
        source: '/api/health/:path*',
        headers: [{ key: 'Cache-Control', value: 'no-store, max-age=0' }],
      },
      {
        source: '/:path*',
        headers: [
          { key: 'X-DNS-Prefetch-Control', value: 'on' },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          {
            key: 'Permissions-Policy',
            value: 'camera=(self), microphone=(), geolocation=()',
          },
          {
            key: 'Content-Security-Policy',
            value:
              "default-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; object-src 'none'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https:; style-src 'self' 'unsafe-inline' https:; img-src 'self' data: blob: https:; font-src 'self' data: https:; connect-src 'self' https: wss:",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
