import type { Metadata } from 'next';
import MossApp from './MossApp';

const ROOM_CODE_REGEX = /^QZ-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ room?: string | string[] }>;
}): Promise<Metadata> {
  const params = await searchParams;
  const raw = Array.isArray(params.room) ? params.room[0] : params.room;
  const code = typeof raw === 'string' ? raw.trim().toUpperCase() : '';

  if (ROOM_CODE_REGEX.test(code)) {
    const ogImage = `/api/og?room=${encodeURIComponent(code)}`;
    const title = `MOSS // ROOM ${code}`;
    const description =
      "You've been invited to a shared listening room. Open the link to lock signal.";

    return {
      title,
      description,
      openGraph: {
        type: 'website',
        title,
        description,
        images: [
          {
            url: ogImage,
            width: 1200,
            height: 630,
            alt: `MOSS Shared Listening Room ${code}`,
          },
        ],
      },
      twitter: {
        card: 'summary_large_image',
        title,
        description,
        images: [ogImage],
      },
      robots: { index: false, follow: false },
    };
  }

  return {
    title: 'Moss - A Post-Apocalyptic Listening Room',
    description:
      "It's 2004 and you're calling it a night. A post-apocalyptic music player in a broken auditorium overgrown with moss.",
    openGraph: {
      type: 'website',
      title: 'Moss - A Post-Apocalyptic Listening Room',
      description:
        "It's 2004 and you're calling it a night. A post-apocalyptic music player in a broken auditorium overgrown with moss.",
      images: [
        {
          url: '/api/og',
          width: 1200,
          height: 630,
          alt: 'MOSS // QZ-07 Shared Listening Room',
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: 'Moss - A Post-Apocalyptic Listening Room',
      description:
        "It's 2004 and you're calling it a night. A post-apocalyptic music player in a broken auditorium overgrown with moss.",
      images: ['/api/og'],
    },
  };
}

export default function Page() {
  return <MossApp />;
}
