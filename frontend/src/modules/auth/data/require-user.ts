import { cache } from 'react';
import { redirect } from 'next/navigation';

import type { AuthSession } from '@/modules/auth/types';
import { headers } from 'next/headers';
import { authClient } from '../lib/auth-client';

export const requireUser = cache(async (): Promise<AuthSession> => {
  const { data: session } = await authClient.getSession({
    fetchOptions: {
      headers: await headers(),
    },
  });

  if (!session) {
    redirect('/login');
  }

  return session;
});
