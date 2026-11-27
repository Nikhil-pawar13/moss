import { ImageResponse } from 'next/og';

export const size = {
  width: 180,
  height: 180,
};

export const contentType = 'image/png';

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '180px',
          height: '180px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#140f16',
          backgroundImage:
            'radial-gradient(circle at 50% 30%, rgba(232, 208, 230, 0.28) 0%, rgba(183, 132, 167, 0.14) 48%, #0b090c 100%)',
          border: '6px solid #B784A7',
          borderRadius: '38px',
        }}
      >
        <svg width="136" height="136" viewBox="0 0 64 64" fill="none">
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
    ),
    {
      ...size,
    }
  );
}
