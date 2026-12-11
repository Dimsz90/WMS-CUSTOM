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
    <div className="grid min-h-screen lg:grid-cols-12">
      {/* Left Dribbble SaaS Showcase Panel */}
      <div className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-slate-900 via-blue-950 to-indigo-950 p-10 text-slate-100 lg:col-span-5 lg:flex">
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-blue-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-24 h-72 w-72 rounded-full bg-indigo-500/20 blur-3xl" />

        <div className="relative flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-indigo-500 text-xs font-extrabold tracking-tight text-white shadow-lg shadow-blue-500/30">
            MTI
          </div>
          <div>
            <p className="text-sm font-bold tracking-tight text-white">WMS Enterprise</p>
            <p className="text-xs text-slate-300">Warehouse, Customs &amp; Workshop System</p>
          </div>
        </div>

        <div className="relative space-y-6">
          <div>
            <span className="inline-flex items-center rounded-full bg-blue-500/15 px-3 py-1 text-[11px] font-semibold text-blue-300 ring-1 ring-inset ring-blue-400/25">
              Sistem Operasional Terintegrasi
            </span>
            <h1 className="mt-4 text-3xl font-bold leading-tight tracking-tight text-white">
              Kontrol Stok Real-Time, Bea Cukai Impor, &amp; Bengkel Terpadu
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">
              Platform operasional untuk pelacakan SKU, Batch, dan Nomor Rangka (VIN) dengan
              penguncian transaksi atomik dan jejak audit penuh.
            </p>
          </div>

          <div className="divide-y divide-white/10 overflow-hidden rounded-2xl border border-white/10 bg-white/[0.06] text-xs backdrop-blur-sm">
            <div className="flex items-center justify-between px-4 py-3">
              <span className="font-medium text-slate-100">Purchasing &amp; Import Clearance</span>
              <span className="rounded-full bg-white/10 px-2.5 py-0.5 font-mono text-[11px] text-blue-200">
                PIB / SPPB
              </span>
            </div>
            <div className="flex items-center justify-between px-4 py-3">
              <span className="font-medium text-slate-100">Receiving QC &amp; Bin Putaway</span>
              <span className="rounded-full bg-white/10 px-2.5 py-0.5 font-mono text-[11px] text-blue-200">
                GRN / LPB
              </span>
            </div>
            <div className="flex items-center justify-between px-4 py-3">
              <span className="font-medium text-slate-100">Outbound &amp; Workshop Service</span>
              <span className="rounded-full bg-white/10 px-2.5 py-0.5 font-mono text-[11px] text-blue-200">
                SO / DO / WO
              </span>
            </div>
            <div className="flex items-center justify-between px-4 py-3">
              <span className="font-medium text-slate-100">Three-Way Invoice Matching</span>
              <span className="rounded-full bg-white/10 px-2.5 py-0.5 font-mono text-[11px] text-blue-200">
                PO · GRN · INV
              </span>
            </div>
          </div>
        </div>

        <p className="relative text-xs text-slate-400">
          WMS MTI © 2026 — Akses dibatasi berdasarkan Role &amp; Matriks Persetujuan.
        </p>
      </div>

      {/* Right Sign-in Panel */}
      <div className="flex items-center justify-center bg-[#f6f8fb] p-6 lg:col-span-7">
        <div className="w-full max-w-md rounded-2xl border border-slate-200/80 bg-white p-8 shadow-[0_10px_40px_-10px_rgba(15,23,42,0.08)]">
          <div className="mb-6 flex items-center gap-3 lg:hidden">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-xs font-extrabold text-white shadow-sm">
              MTI
            </div>
            <span className="text-sm font-bold text-slate-900">WMS MTI</span>
          </div>

          <div className="mb-6">
            <h2 className="text-xl font-bold tracking-tight text-slate-900">Masuk ke Workspace</h2>
            <p className="mt-1.5 text-sm text-slate-500">
              Gunakan akun operator Anda untuk mengakses modul gudang.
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
      </div>
    </div>
  );
}
