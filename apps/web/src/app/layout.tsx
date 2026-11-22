import type { ReactNode } from "react";

/**
 * Pass-through root layout: `app/[locale]/layout.tsx` renders `<html lang dir>` per locale.
 * It exists because `app/not-found.tsx` and `app/global-error.tsx` need a parent layout.
 */
export default function RootLayout({ children }: { children: ReactNode }) {
  return children;
}
