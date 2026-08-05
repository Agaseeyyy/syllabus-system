import { cache } from 'react';
import { redirect } from 'next/navigation';

import type { AuthSession } from "./auth-client";
import { headers } from 'next/headers';
import { authClient } from './auth-client';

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
