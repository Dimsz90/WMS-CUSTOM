'use client';

import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { LoginSchema, type LoginInput } from '@wms/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/hooks/use-auth';
import { ApiError } from '@/lib/api-client';

export default function LoginPage() {
  const { login, isLoggingIn } = useAuth();

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginInput>({
    resolver: zodResolver(LoginSchema),
    defaultValues: {
      username: '',
      password: '',
    },
  });

  const onSubmit = async (values: LoginInput) => {
    try {
      await login(values);
    } catch (error) {
      const message =
        error instanceof ApiError ? error.message : 'Gagal masuk. Periksa username atau kata sandi.';
      toast.error(message);
    }
  };

  return (
    <div className="flex min-h-screen flex-col justify-center bg-slate-50 px-4 py-10">
      <div className="mx-auto w-full max-w-sm">
        <div className="mb-5 flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded bg-blue-600 text-xs font-semibold text-white">
            MTI
          </div>
          <span className="text-sm font-semibold tracking-tight text-slate-900">WMS MTI</span>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-6">
          <h1 className="mb-4 text-base font-semibold text-slate-900">Masuk</h1>

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-3.5">
            <div>
              <Label htmlFor="username">Username / Email</Label>
              <Input
                id="username"
                autoComplete="username"
                autoFocus
                {...register('username')}
              />
              {errors.username ? (
                <p className="mt-1 text-xs text-rose-600">{errors.username.message}</p>
              ) : null}
            </div>

            <div>
              <Label htmlFor="password">Kata Sandi</Label>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                {...register('password')}
              />
              {errors.password ? (
                <p className="mt-1 text-xs text-rose-600">{errors.password.message}</p>
              ) : null}
            </div>

            <Button type="submit" className="mt-1 w-full" disabled={isLoggingIn}>
              {isLoggingIn ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {isLoggingIn ? 'Masuk...' : 'Masuk'}
            </Button>
          </form>
        </div>

        <p className="mt-5 text-center text-xs text-slate-400">WMS MTI © 2026</p>
      </div>
    </div>
  );
}
