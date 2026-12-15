'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, FileText, Loader2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import type { DocumentCategoryValue, DocumentReferenceTypeValue } from '@wms/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { apiClient, ApiError, getAuthToken } from '@/lib/api-client';
import { formatDateTimeID } from '@/lib/utils';

const DEFAULT_API_URL =
  process.env.NODE_ENV === 'production' ? '/api' : 'http://localhost:4000/api';
const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL || DEFAULT_API_URL).replace(/\/+$/, '');

interface DocumentRow {
  id: string;
  docCategory: DocumentCategoryValue;
  originalName: string;
  mimeType: string;
  fileSize: number;
  createdAt: string;
  uploader: { fullName: string };
}

async function compressImageIfNeeded(file: File): Promise<File> {
  if (!file.type.startsWith('image/')) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const maxW = 1280;
    const scale = bitmap.width > maxW ? maxW / bitmap.width : 1;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.75),
    );
    if (!blob) return file;
    const baseName = file.name.replace(/\.[^.]+$/, '');
    return new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' });
  } catch {
    return file;
  }
}

export interface DocumentAttachmentsPanelProps {
  referenceType: DocumentReferenceTypeValue;
  referenceId: string;
  categories: DocumentCategoryValue[];
  canUpload?: boolean;
  title?: string;
}

export function DocumentAttachmentsPanel({
  referenceType,
  referenceId,
  categories,
  canUpload = true,
  title = 'Lampiran Dokumen & Foto',
}: DocumentAttachmentsPanelProps) {
  const queryClient = useQueryClient();
  const [selectedCategory, setSelectedCategory] = React.useState<DocumentCategoryValue>(categories[0]);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const docsQuery = useQuery({
    queryKey: ['documents', referenceType, referenceId],
    queryFn: () =>
      apiClient.get<DocumentRow[]>('/files', {
        referenceType,
        referenceId,
      }),
    enabled: Boolean(referenceId),
  });

  const uploadMutation = useMutation({
    mutationFn: async (rawFile: File) => {
      const processed = await compressImageIfNeeded(rawFile);
      const formData = new FormData();
      formData.append('file', processed);
      formData.append('referenceType', referenceType);
      formData.append('referenceId', referenceId);
      formData.append('docCategory', selectedCategory);
      return apiClient.post<DocumentRow>('/files/upload', formData);
    },
    onSuccess: () => {
      toast.success('Dokumen berhasil diunggah.');
      queryClient.invalidateQueries({ queryKey: ['documents', referenceType, referenceId] });
      if (fileInputRef.current) fileInputRef.current.value = '';
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal mengunggah dokumen.'),
  });

  const handleOpenFile = async (doc: DocumentRow) => {
    try {
      const token = getAuthToken();
      const res = await fetch(`${API_BASE_URL}/files/${doc.id}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        toast.error('Gagal mengunduh file (file tidak ditemukan atau akses ditolak).');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch {
      toast.error('Gagal membuka file.');
    }
  };

  return (
    <div className="space-y-2.5 rounded-md border border-zinc-200 bg-zinc-50 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-bold uppercase tracking-wider text-zinc-700">{title}</p>
        {canUpload ? (
          <div className="flex items-center gap-1.5">
            {categories.length > 1 ? (
              <Select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value as DocumentCategoryValue)}
                className="h-8 w-32 text-xs"
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </Select>
            ) : null}
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.webp,.csv,.xls,.xlsx"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) uploadMutation.mutate(file);
              }}
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={uploadMutation.isPending}
              onClick={() => fileInputRef.current?.click()}
            >
              {uploadMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Upload className="h-3.5 w-3.5" />
              )}
              Unggah File
            </Button>
          </div>
        ) : null}
      </div>

      {docsQuery.isLoading ? (
        <p className="text-xs text-zinc-500">Memuat lampiran...</p>
      ) : (docsQuery.data ?? []).length === 0 ? (
        <p className="text-xs text-zinc-500">Belum ada file terlampir.</p>
      ) : (
        <div className="divide-y divide-zinc-200 rounded border border-zinc-200 bg-white">
          {(docsQuery.data ?? []).map((doc) => (
            <div key={doc.id} className="flex items-center justify-between gap-2 px-2.5 py-2 text-xs">
              <div className="flex min-w-0 items-center gap-2">
                <FileText className="h-4 w-4 shrink-0 text-orange-600" />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <Badge variant="secondary">{doc.docCategory}</Badge>
                    <span className="truncate font-medium text-zinc-950">{doc.originalName}</span>
                  </div>
                  <p className="text-[11px] text-zinc-500">
                    {(doc.fileSize / 1024).toFixed(1)} KB · {doc.uploader.fullName} ·{' '}
                    {formatDateTimeID(doc.createdAt)}
                  </p>
                </div>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={() => void handleOpenFile(doc)}>
                <Download className="h-3.5 w-3.5" />
                Buka
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
