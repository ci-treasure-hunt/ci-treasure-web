"use client";

import { useState } from "react";

import { compressImageForUpload } from "@/lib/client-image-compress";
import { PHOTO_ACCEPT } from "@/lib/community-photo-options";

/** Uploads one photo and hands back its URL. The form it sits in saves it. */
export function PhotoUpload({ endpoint, onUploaded }: { endpoint: string; onUploaded: (url: string) => void }) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(file: File) {
    setUploading(true);
    setError(null);
    try {
      const body = new FormData();
      body.append("file", await compressImageForUpload(file));
      const response = await fetch(endpoint, { method: "POST", body });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Failed to upload image.");
      onUploaded(result.url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to upload image.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="space-y-2">
      <input
        type="file"
        accept={PHOTO_ACCEPT}
        aria-label="Upload a photo"
        disabled={uploading}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void upload(file);
        }}
        className="block w-full text-sm text-slate-700 file:mr-3 file:rounded-full file:border-0 file:bg-slate-100 file:px-4 file:py-2 file:text-sm file:font-medium"
      />
      {uploading ? <p className="text-xs text-slate-500">Uploading...</p> : null}
      {error ? <p className="text-sm text-rose-700">{error}</p> : null}
      <p className="text-xs text-slate-500">Goes live when you save.</p>
    </div>
  );
}
