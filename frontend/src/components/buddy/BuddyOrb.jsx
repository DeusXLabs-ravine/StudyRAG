import useBuddyStore from '../../store/buddyStore';

/**
 * BuddyOrb
 * Ink core with three bars and a spark. Rings travel outward while the call
 * is live, the bars pulse while the buddy talks. Pure CSS, transform/opacity
 * only. Reads status from the buddy store.
 */
export default function BuddyOrb({ size = 200, className = '', status: statusProp }) {
  const storeStatus = useBuddyStore(s => s.live.status);
  const status = statusProp ?? storeStatus;
  const speaking = status === 'speaking';
  const active = speaking || status === 'listening';
  const connecting = status === 'connecting';

  const barW = Math.round(size * 0.07);
  const heights = [0.2, 0.42, 0.28];
  const spark = Math.round(size * 0.16);

  return (
    <div
      className={`relative flex-none ${className}`}
      style={{ width: size, height: size }}
      role="img"
      aria-label={`Buddy, ${status}`}
    >
      {active && [0, 1.2].map(delay => (
        <span
          key={delay}
          className="orb-ring absolute inset-0 rounded-full border-[1.5px] border-sky-500"
          style={{ animation: `ring-out 2.4s ease-out ${delay}s infinite` }}
        />
      ))}
      <div
        className="absolute inset-0 flex items-center justify-center rounded-full bg-[#111A2B]"
        style={{
          gap: barW,
          animation: `breathe ${connecting ? 2 : 4}s ease-in-out infinite`,
          boxShadow: speaking
            ? 'inset 0 0 60px rgba(14,165,233,0.35), 0 0 0 1px rgba(255,255,255,0.1), 0 20px 60px rgba(14,165,233,0.25)'
            : 'inset 0 0 40px rgba(14,165,233,0.12), 0 0 0 1px rgba(255,255,255,0.08)',
          transition: 'box-shadow 500ms ease',
        }}
      >
        {heights.map((f, i) => (
          <span
            key={i}
            className="block rounded-full"
            style={{
              width: barW,
              height: Math.round(size * f),
              background: speaking ? '#FFFFFF' : '#7DD3FC',
              transform: speaking ? undefined : 'scaleY(0.75)',
              animation: speaking ? `bar-pulse ${0.7 + i * 0.15}s ease-in-out ${i * 0.12}s infinite` : 'none',
              transition: 'background-color 300ms ease',
            }}
          />
        ))}
        <svg
          width={spark}
          height={spark}
          viewBox="0 0 24 24"
          className="absolute left-1/2 top-1/2"
          style={{ marginLeft: Math.round(size * 0.13), marginTop: -Math.round(size * 0.27) }}
          aria-hidden="true"
        >
          <path d="M12 1.5c.9 4.6 2.6 6.3 7.2 7.2-4.6.9-6.3 2.6-7.2 7.2-.9-4.6-2.6-6.3-7.2-7.2 4.6-.9 6.3-2.6 7.2-7.2z" fill="#FFFFFF" />
        </svg>
      </div>
    </div>
  );
}
