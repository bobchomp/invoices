import type { Metadata } from "next";
import { Poppins } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/lib/auth";
import { ConfirmHost, ToastHost } from "@/components/ui";
import { UpdateBanner } from "@/components/UpdateBanner";

const poppins = Poppins({
  variable: "--font-poppins",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "Invoices",
  description: "Create, send and track invoices",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB" className={`${poppins.variable} h-full antialiased`}>
      <body className="min-h-full font-sans">
        <UpdateBanner />
        <AuthProvider>
          {children}
          <ConfirmHost />
          <ToastHost />
        </AuthProvider>
      </body>
    </html>
  );
}
