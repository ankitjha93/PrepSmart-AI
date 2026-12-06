import { cookies } from 'next/headers';
import { createClient } from './server';

/**
 * Verifies the caller's session for API route handlers.
 * Demo mode is only honored in development or when NEXT_PUBLIC_ENABLE_DEMO_MODE is 'true'.
 */
export async function getApiAuthSession() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const isSupabaseConfigured = Boolean(
    url &&
    anonKey &&
    !url.includes('your-project-id') &&
    !anonKey.includes('your-anon-key')
  );

  if (isSupabaseConfigured) {
    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.getUser();
      if (!error && data?.user) {
        return {
          authenticated: true,
          user: data.user,
          email: data.user.email || null,
          isDemo: false,
        };
      }
    } catch {
      // Fall through to demo check or unauthenticated
    }
  }

  const demoAllowed =
    process.env.NODE_ENV === 'development' ||
    process.env.NEXT_PUBLIC_ENABLE_DEMO_MODE === 'true';

  if (demoAllowed) {
    const cookieStore = cookies();
    const demoCookie = cookieStore.get('prepsmart_demo_session');
    if (demoCookie?.value === 'true') {
      return {
        authenticated: true,
        user: null,
        email: null,
        isDemo: true,
      };
    }
  }

  return {
    authenticated: false,
    user: null,
    email: null,
    isDemo: false,
  };
}
