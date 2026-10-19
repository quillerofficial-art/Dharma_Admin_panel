# Dharma Admin Panel

Administration panel for Dharma Hindu learning application.

## Development

```bash
# Install dependencies using npm
npm install

# Start local development server (port 3000)
npm run dev

# Run TypeScript check
npm run lint

# Production build
npm run build
```

## Cloudflare Pages Deployment Configuration

When configuring the project in Cloudflare Pages:

- **Build command**: `npm run build`
- **Build output directory**: `dist`
- **Root directory**: `/`
- **Package manager**: `npm` (uses `package-lock.json`)
- **Node.js version**: 20 (set environment variable `NODE_VERSION=20`)

SPA routing redirects are managed via `public/_redirects` to ensure clean client-side routing on Cloudflare Pages.

## Cloudflare Pages Variables and Secrets

In your Cloudflare Pages project dashboard:
1. Go to **Settings** > **Environment variables** (or **Variables and Secrets**).
2. For **Production** and **Preview**, add:

| Variable Name | Type | Value | Description |
| :--- | :--- | :--- | :--- |
| `VITE_SUPABASE_URL` | Plaintext Variable | `https://upgwyrxkptcztetzfzlz.supabase.co` | Your Supabase Project URL (also supports `SUPABASE_URL`) |
| `VITE_SUPABASE_ANON_KEY` | Encrypted Secret | `eyJhbGci...` | Your Supabase Anonymous Public Key (also supports `SUPABASE_ANON_KEY`) |
| `NODE_VERSION` | Plaintext Variable | `20` | Ensures Node 20 is used during build |

The build system automatically detects both prefixed (`VITE_SUPABASE_*`) and standard (`SUPABASE_*`) names and embeds them during `npm run build`.
