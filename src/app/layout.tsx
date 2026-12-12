import type { ReactNode } from "react";

// The visible site is the static frontend in /public (served at "/").
// Next.js only needs this file to exist so the app builds.
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
