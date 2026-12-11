
import GoogleTranslate from './GoogleTranslate'
import WhatsAppButton from './components/WhatsAppButton'
import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "TravelGo",
  description: "Website Travel & Driver Booking",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html
      lang="id"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">

        {/* Google Translate */}
        <GoogleTranslate />

        {/* Konten halaman */}
        <main className="flex-1">
          {children}
        </main>

        {/* Footer Copyright */}
        <footer className="w-full border-t border-gray-200 bg-white py-5 text-center">
          <p className="text-sm text-gray-500">
            © 2026 <span className="font-semibold text-gray-700">TravelGo</span>.
            All Rights Reserved.
          </p>

          <p className="mt-1 text-xs text-gray-400">
            Website Travel & Driver Booking
          </p>
        </footer>

        {/* Tombol WhatsApp Admin */}
        <WhatsAppButton />

      </body>
    </html>
  );
}
