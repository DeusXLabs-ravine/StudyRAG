/** The Sage / Study Buddy mark: three voice bars and a spark. */
export default function SageMark({ size = 14, className = '' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className={`block flex-none ${className}`}>
      <g fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
        <path d="M6 10.5v4" />
        <path d="M10 7v11" />
        <path d="M14 9.5v6" />
      </g>
      <path
        d="M18.5 2.5c.35 1.75.9 2.3 2.65 2.65-1.75.35-2.3.9-2.65 2.65-.35-1.75-.9-2.3-2.65-2.65 1.75-.35 2.3-.9 2.65-2.65z"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="0.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}
