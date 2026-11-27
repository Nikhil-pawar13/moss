import { NextResponse } from 'next/server';

let cached: { data: { temp: string; condition: string }; ts: number } | null = null;

export async function GET() {
  // Return cache if fresh (10 min)
  if (cached && Date.now() - cached.ts < 600_000) {
    return NextResponse.json(cached.data);
  }

  const apiKey = process.env.WEATHER_API_KEY;
  if (apiKey) {
    try {
      const res = await fetch(
        `https://api.openweathermap.org/data/2.5/weather?q=Mumbai,IN&units=metric&appid=${apiKey}`,
        { next: { revalidate: 600 } }
      );
      const json = await res.json();
      const data = {
        temp: `${Math.round(json.main.temp)}°C`,
        condition: json.weather?.[0]?.main || 'Clear',
      };
      cached = { data, ts: Date.now() };
      return NextResponse.json(data);
    } catch {
      // fall through to default
    }
  }

  const fallback = { temp: '24°C', condition: 'Haze' };
  return NextResponse.json(fallback);
}
