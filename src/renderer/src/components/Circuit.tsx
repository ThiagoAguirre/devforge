/** Ilustração vetorial do painel, sem dependências externas. */
export function Circuit(): React.JSX.Element {
  return (
    <svg className="circuit" aria-hidden="true" viewBox="0 0 460 200" fill="none">
      <defs>
        <pattern id="mesh" width="52" height="26" patternUnits="userSpaceOnUse">
          <path d="M0 13L26 0l26 13-26 13Z" stroke="#e68887" strokeOpacity=".12" strokeWidth=".8" />
        </pattern>
        <linearGradient id="plate">
          <stop stopColor="#58222e" />
          <stop offset=".5" stopColor="#b32a42" />
          <stop offset="1" stopColor="#300e19" />
        </linearGradient>
        <linearGradient id="lid" x2=".7" y2="1">
          <stop stopColor="#ff8379" />
          <stop offset=".5" stopColor="#e72344" />
          <stop offset="1" stopColor="#841227" />
        </linearGradient>
        <radialGradient id="glow">
          <stop stopColor="#ef2347" stopOpacity=".45" />
          <stop offset="1" stopColor="#b81b3e" stopOpacity="0" />
        </radialGradient>
      </defs>
      <path fill="url(#mesh)" d="M0 0h460v200H0z" />
      <ellipse cx="264" cy="115" rx="190" ry="112" fill="url(#glow)" />
      <g stroke="#ed5a70" strokeWidth="1.2">
        <path d="M0 65l92 46h60l112 56 104-52h56l36-18M76 197l76-38v-20l108-54 108 54v18l86 43M126 20l138 69 93-46h57l46-23" />
        {[
          [92, 111],
          [152, 159],
          [368, 115],
          [368, 157],
          [126, 20],
          [414, 43]
        ].map(([cx, cy]) => (
          <circle key={cx + '-' + cy} cx={cx} cy={cy} r="3" fill="#ffbbb0" />
        ))}
      </g>
      <g transform="translate(264,60)" strokeLinejoin="round">
        {[60, 30, 0].map((y) => (
          <g key={y} transform={'translate(0 ' + y + ')'}>
            <path d="M-80 0L0-40 80 0v15L0 55l-80-40Z" fill="url(#plate)" stroke="#ff6473" />
            <path
              d="M-80 0L0-40 80 0 0 40Z"
              fill={y === 0 ? 'url(#lid)' : '#451523'}
              stroke="#ffa49e"
            />
            <path d="M-68 13l12 6m6 3 5 2.5M60 18l9-4.5" stroke="#ffe2d6" strokeWidth="2.4" />
          </g>
        ))}
        <path
          d="M-17-7l-16 6 13 9M17-8l16 7-13 8M-3 12L5-12"
          stroke="#fff5e8"
          strokeWidth="4"
          strokeLinecap="round"
        />
      </g>
    </svg>
  )
}
