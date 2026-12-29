'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import type { AuthUser, LoginInput, LoginResponse } from '@wms/shared';
import { apiClient, clearAuthToken, getAuthToken, setAuthToken } from '@/lib/api-client';
import { shouldDefaultToHandheld } from '@/lib/route-permissions';

export const AUTH_QUERY_KEY = ['auth', 'me'] as const;

export function useAuth() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [hasToken, setHasToken] = useState(false);
  const [isHydrated, setIsHydrated] = useState(false);

  useEffect(() => {
    setHasToken(Boolean(getAuthToken()));
    setIsHydrated(true);
  }, []);

  const meQuery = useQuery<AuthUser | null>({
    queryKey: AUTH_QUERY_KEY,
    queryFn: async () => {
      if (!getAuthToken()) return null;
      return apiClient.get<AuthUser>('/auth/me');
    },
    enabled: isHydrated && hasToken,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  const loginMutation = useMutation({
    mutationFn: async (input: LoginInput) => {
      return apiClient.post<LoginResponse>('/auth/login', input, {
        skipAuthRedirect: true,
      });
    },
    onSuccess: (data) => {
      setAuthToken(data.token);
      setHasToken(true);
      queryClient.setQueryData(AUTH_QUERY_KEY, data.user);
      router.replace(shouldDefaultToHandheld(data.user.role?.code) ? '/handheld' : '/');
    },
  });

  const logout = useCallback(() => {
    clearAuthToken();
    setHasToken(false);
    queryClient.setQueryData(AUTH_QUERY_KEY, null);
    queryClient.clear();
    router.replace('/login');
  }, [queryClient, router]);

  const user = meQuery.data ?? null;

  const hasPermission = useCallback(
    (code: string): boolean => {
      if (!user) return false;
      if (user.role?.code === 'SUPER_ADMIN') return true;
      return user.permissions.includes(code);
    },
    [user],
  );

  const hasAnyPermission = useCallback(
    (codes: string[]): boolean => {
      if (codes.length === 0) return true;
      return codes.some((code) => hasPermission(code));
    },
    [hasPermission],
  );

  return useMemo(
    () => ({
      user,
      isHydrated,
      isLoading: !isHydrated || (hasToken && meQuery.isLoading),
      isAuthenticated: Boolean(user),
      login: loginMutation.mutateAsync,
      isLoggingIn: loginMutation.isPending,
      loginError: loginMutation.error,
      logout,
      hasPermission,
      hasAnyPermission,
      refetchUser: meQuery.refetch,
    }),
    [
      user,
      isHydrated,
      hasToken,
      meQuery.isLoading,
      meQuery.refetch,
      loginMutation.mutateAsync,
      loginMutation.isPending,
      loginMutation.error,
      logout,
      hasPermission,
      hasAnyPermission,
    ],
  );
}
