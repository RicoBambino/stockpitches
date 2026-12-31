'use client';

import { usePathname, useSearchParams } from 'next/navigation';

/**
 * The address bar as the only copy of a page's filters, so every view can be shared, saved and
 * reopened. Changing it does not load the page again.
 */
export function useAddress(): [URLSearchParams, (next: string) => void] {
  const params = useSearchParams();
  const pathname = usePathname();
  return [
    new URLSearchParams(params.toString()),
    (next) => window.history.replaceState(null, '', next ? `${pathname}?${next}` : pathname),
  ];
}

export function saveFile(name: string, type: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
