import { NextRequest, NextResponse } from 'next/server';

function resolveAllowedHost(rawHost: string | null): string {
  const clean = (rawHost || '').toLowerCase().trim();
  if (
    clean === 'localhost:3000' ||
    clean === 'localhost:3001' ||
    clean === '127.0.0.1:3000' ||
    clean === '127.0.0.1:3001' ||
    clean === 'tims-platform-tau.vercel.app' ||
    (process.env.VERCEL_URL && clean === process.env.VERCEL_URL.toLowerCase()) ||
    /^[a-z0-9-]+\.vercel\.app$/.test(clean)
  ) {
    return clean;
  }
  return 'tims-platform-tau.vercel.app';
}

export async function GET(request: NextRequest) {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) {
    return NextResponse.json(
      { error: 'GOOGLE_CLIENT_ID no está configurado en las variables de entorno de Vercel.' },
      { status: 500 }
    );
  }

  // Derive redirect URI safely from allowlisted host
  const host = resolveAllowedHost(request.headers.get('x-forwarded-host') || request.headers.get('host'));
  const protocol = host.startsWith('localhost') || host.startsWith('127.0.0.1') ? 'http' : 'https';
  const redirectUri = `${protocol}://${host}/api/auth/callback/google`;

  const state = crypto.randomUUID();
  const scope = encodeURIComponent('openid email profile');
  const googleAuthUrl = `https://accounts.google.com/o/oauth2/v2/auth?response_type=code&client_id=${clientId}&redirect_uri=${encodeURIComponent(
    redirectUri
  )}&scope=${scope}&state=${encodeURIComponent(state)}&access_type=offline&prompt=consent`;

  const response = NextResponse.redirect(googleAuthUrl);
  response.cookies.set('tims_oauth_state', state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 15 // 15 minutos
  });

  return response;
}

