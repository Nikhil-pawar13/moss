import { ImageResponse } from 'next/og';

export const runtime = 'edge';

const ROOM_CODE_REGEX = /^QZ-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const rawRoom = (searchParams.get('room') ?? '').trim().toUpperCase();
  const roomCode = ROOM_CODE_REGEX.test(rawRoom) ? rawRoom : null;

  return new ImageResponse(
    (
      <div
        style={{
          width: '1200px',
          height: '630px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '56px 68px',
          backgroundColor: '#0b0d0b',
          backgroundImage:
            'radial-gradient(circle at 12% 14%, rgba(201, 123, 43, 0.36) 0%, rgba(143, 174, 121, 0.14) 38%, rgba(11, 13, 11, 0.98) 76%)',
          color: '#d6d2c4',
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
          position: 'relative',
        }}
      >
        {/* Outer monitor frame */}
        <div
          style={{
            position: 'absolute',
            top: '24px',
            left: '24px',
            right: '24px',
            bottom: '24px',
            border: '1px solid rgba(77, 94, 69, 0.55)',
            display: 'flex',
          }}
        />

        {/* Top-left header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
          }}
        >
          <div
            style={{
              width: '12px',
              height: '12px',
              borderRadius: '9999px',
              backgroundColor: '#b4d49c',
              display: 'flex',
            }}
          />
          <div
            style={{
              fontSize: '20px',
              letterSpacing: '0.18em',
              color: '#b4d49c',
              fontWeight: 700,
              display: 'flex',
            }}
          >
            QZ-07 // LIVE
          </div>
        </div>

        {/* Center hero */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-start',
            gap: '18px',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '24px',
            }}
          >
            <div
              style={{
                width: '92px',
                height: '92px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: '#17111a',
                border: '3px solid #B784A7',
                borderRadius: '20px',
              }}
            >
              <svg width="72" height="72" viewBox="0 0 64 64" fill="none">
                <path
                  d="M12 17V12H17M47 12H52V17M12 47V52H17M47 52H52V47"
                  stroke="#8B5E83"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M16.5 46V21.5L32 35.5L47.5 21.5V46"
                  stroke="#DFBFE0"
                  strokeWidth="5.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <circle cx="32" cy="18.5" r="4.2" fill="#F0DCF0" />
                <circle cx="32" cy="18.5" r="7.2" stroke="#C8A2C8" strokeWidth="1.6" />
              </svg>
            </div>
            <div
              style={{
                fontSize: '112px',
                fontWeight: 700,
                lineHeight: 1,
                letterSpacing: '0.08em',
                color: '#d6d2c4',
                fontFamily: 'sans-serif',
                display: 'flex',
              }}
            >
              MOSS
            </div>
          </div>

          <div
            style={{
              fontSize: '22px',
              letterSpacing: '0.24em',
              color: '#8fae79',
              display: 'flex',
            }}
          >
            INCOMING FREQUENCY DETECTED
          </div>

          {roomCode && (
            <div
              style={{
                marginTop: '8px',
                padding: '16px 34px',
                border: '2px solid rgba(143, 174, 121, 0.72)',
                backgroundColor: 'rgba(18, 22, 18, 0.92)',
                fontSize: '42px',
                fontWeight: 700,
                letterSpacing: '0.18em',
                color: '#b4d49c',
                display: 'flex',
              }}
            >
              {roomCode}
            </div>
          )}
        </div>

        {/* Bottom instruction */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderTop: '1px solid rgba(77, 94, 69, 0.45)',
            paddingTop: '20px',
          }}
        >
          <div
            style={{
              fontSize: '18px',
              letterSpacing: '0.18em',
              color: 'rgba(214, 210, 196, 0.82)',
              display: 'flex',
            }}
          >
            SHARED LISTENING ROOM // OPEN THE LINK TO LOCK SIGNAL
          </div>
        </div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
      headers: {
        'Cache-Control': 'public, max-age=86400, s-maxage=86400',
      },
    }
  );
}
