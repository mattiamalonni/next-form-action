import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: "next-form-action example" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
