import { createServerClient } from '@supabase/ssr';
import { NextResponse } from 'next/server';

export async function updateSession(request) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  const isConfigured = Boolean(
    url &&
    anonKey &&
    !url.includes('your-project-id') &&
    !anonKey.includes('your-anon-key')
  );

  const demoCookie = request.cookies.get('prepsmart_demo_session');
  const demoAllowed =
    process.env.NODE_ENV === 'development' ||
    process.env.NEXT_PUBLIC_ENABLE_DEMO_MODE === 'true';
  const isDemoActive = demoAllowed && demoCookie?.value === 'true';

  // If Supabase is unconfigured, protect routes based on explicit demo session
  if (!isConfigured) {
    const isAuthenticated = Boolean(isDemoActive);
    const pathname = request.nextUrl.pathname;
    const isProtectedRoute =
      pathname.startsWith('/dashboard') ||
      pathname.startsWith('/forum');

    const isAuthRoute =
      pathname.startsWith('/sign-in') ||
      pathname.startsWith('/sign-up') ||
      pathname.startsWith('/forgot-password');

    if (isAuthRoute && isAuthenticated) {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = '/dashboard';
      redirectUrl.searchParams.delete('redirectedFrom');
      return NextResponse.redirect(redirectUrl);
    }

    if (isProtectedRoute && !isAuthenticated) {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = '/sign-in';
      const safeTarget = pathname.startsWith('/') && !pathname.startsWith('//') ? pathname : '/dashboard';
      redirectUrl.searchParams.set('redirectedFrom', safeTarget);
      return NextResponse.redirect(redirectUrl);
    }

    return supabaseResponse;
  }

  let user = null;
  try {
    const supabase = createServerClient(
      url,
      anonKey,
      {
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
            supabaseResponse = NextResponse.next({
              request,
            });
            cookiesToSet.forEach(({ name, value, options }) =>
              supabaseResponse.cookies.set(name, value, options)
            );
          },
        },
      }
    );

    const { data } = await supabase.auth.getUser();
    user = data?.user || null;
  } catch (err) {
    // ignore
  }

  // An entity is only authenticated if Supabase verified the user or demo session is explicitly active
  const isAuthenticated = Boolean(user || isDemoActive);

  const pathname = request.nextUrl.pathname;
  const isProtectedRoute =
    pathname.startsWith('/dashboard') ||
    pathname.startsWith('/forum');

  const isAuthRoute =
    pathname.startsWith('/sign-in') ||
    pathname.startsWith('/sign-up') ||
    pathname.startsWith('/forgot-password');

  // If already authenticated and visiting auth entry pages, redirect immediately to dashboard
  if (isAuthRoute && isAuthenticated) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = '/dashboard';
    redirectUrl.searchParams.delete('redirectedFrom');
    return NextResponse.redirect(redirectUrl);
  }

  // If unauthenticated trying to access protected route, redirect to sign-in safely
  if (isProtectedRoute && !isAuthenticated) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = '/sign-in';
    // Protect against open redirect: ensure path is safe
    const safeTarget = pathname.startsWith('/') && !pathname.startsWith('//') ? pathname : '/dashboard';
    redirectUrl.searchParams.set('redirectedFrom', safeTarget);
    return NextResponse.redirect(redirectUrl);
  }

  return supabaseResponse;
}
