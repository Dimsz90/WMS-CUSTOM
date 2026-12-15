'use client';

import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2, Lock, User } from 'lucide-react';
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
      toast.success('Login berhasil.');
    } catch (error) {
      const message =
        error instanceof ApiError
          ? error.message
          : 'Gagal masuk ke sistem. Periksa koneksi atau kredensial Anda.';
      toast.error(message);
    }
  };

  return (
    <div className="flex min-h-screen flex-col justify-between bg-[#f8f9fa] px-4 py-10">
      <div className="mx-auto flex w-full max-w-[400px] flex-1 flex-col justify-center">
        {/* Clean Minimal Brand Header */}
        <div className="mb-7 flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-red-600 text-[11px] font-extrabold tracking-wider text-white shadow-sm shadow-orange-500/25">
            MTI
          </div>
          <div className="leading-tight">
            <p className="text-[15px] font-extrabold tracking-tight text-slate-900">WMS MTI</p>
            <p className="text-xs text-slate-500">Sistem Manajemen Gudang &amp; Bengkel</p>
          </div>
        </div>

        {/* Clean Corporate Sign-in Card */}
        <div className="rounded-2xl border border-slate-100 bg-white p-7 shadow-[0_4px_20px_rgba(15,23,42,0.05)]">
          <div className="mb-6">
            <h1 className="text-lg font-semibold tracking-tight text-slate-900">Masuk ke Akun</h1>
            <p className="mt-1 text-xs text-slate-500">
              Masukkan username atau email operator Anda untuk melanjutkan.
            </p>
          </div>

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div>
              <Label htmlFor="username">Username atau Email</Label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  id="username"
                  autoComplete="username"
                  placeholder="contoh: admin atau wh.staff"
                  className="pl-9"
                  {...register('username')}
                />
              </div>
              {errors.username ? (
                <p className="mt-1 text-xs font-medium text-rose-600">{errors.username.message}</p>
              ) : null}
            </div>

            <div>
              <Label htmlFor="password">Kata Sandi</Label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  placeholder="Masukkan kata sandi"
                  className="pl-9"
                  {...register('password')}
                />
              </div>
              {errors.password ? (
                <p className="mt-1 text-xs font-medium text-rose-600">{errors.password.message}</p>
              ) : null}
            </div>

            <Button type="submit" className="mt-2 w-full" size="md" disabled={isLoggingIn}>
              {isLoggingIn ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {isLoggingIn ? 'Memverifikasi...' : 'Masuk'}
            </Button>
          </form>
        </div>

        <p className="mt-6 text-center text-[11px] text-slate-400">
          WMS MTI © 2026 · Akses dibatasi sesuai peran &amp; wewenang.
        </p>
      </div>
    </div>
  );
}
