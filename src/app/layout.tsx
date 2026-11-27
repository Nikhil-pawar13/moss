import type { Metadata, Viewport } from "next";
import { Oswald, IBM_Plex_Mono, Inter } from "next/font/google";
import { PlayerProvider } from "@/context/PlayerContext";
import { EnvironmentProvider } from "@/context/EnvironmentContext";
import { RoomProvider } from "@/context/RoomContext";
import "./globals.css";

const oswald = Oswald({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-display",
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-body",
});

export const viewport: Viewport = {
  themeColor: "#0b0d0b",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

function resolveMetadataBase(): URL {
  try {
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
    if (siteUrl) {
      return new URL(siteUrl.startsWith('http') ? siteUrl : `https://${siteUrl}`);
    }
    const prodUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
    if (prodUrl) {
      return new URL(`https://${prodUrl}`);
    }
    const vercelUrl = process.env.VERCEL_URL?.trim();
    if (vercelUrl) {
      return new URL(`https://${vercelUrl}`);
    }
  } catch {
    // fallback safely below
  }
  return new URL('http://localhost:3000');
}

export const metadata: Metadata = {
  metadataBase: resolveMetadataBase(),
  title: "Moss - A Post-Apocalyptic Listening Room",
  description: "It's 2004 and you're calling it a night. A post-apocalyptic music player in a broken auditorium overgrown with moss.",
  keywords: ["moss", "music player", "post-apocalyptic", "ambient", "playlist"],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${oswald.variable} ${ibmPlexMono.variable} ${inter.variable}`}
    >
      <body className="bg-qz-bg text-bone overflow-hidden antialiased">
        <EnvironmentProvider>
          <PlayerProvider>
            <RoomProvider>{children}</RoomProvider>
          </PlayerProvider>
        </EnvironmentProvider>
      </body>
    </html>
  );
}
