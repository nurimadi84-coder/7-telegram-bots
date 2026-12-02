import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "HookFactory — ИИ-сценарист для Reels и Shorts",
  description:
    "Конфигуратор сценариев: хуки, раскадровка и посты для Reels, Shorts и Telegram",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ru">
      <head>
        {/*
          Sync script in the SSR HTML so Telegram WebView has
          window.Telegram.WebApp before React hydrates the client hook.
        */}
        {/* eslint-disable-next-line @next/next/no-sync-scripts */}
        <script src="https://telegram.org/js/telegram-web-app.js" />
      </head>
      <body className="antialiased">{children}</body>
    </html>
  );
}
