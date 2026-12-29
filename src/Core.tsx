import { memo, useId } from 'react'

export function Mark() {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className="mark">
      <path fill="currentColor" d="M3 8h12l6 33 11 7 11-7 6-33h12l-8 40-21 13L11 48Z" />
      <path fill="var(--signal,#f03848)" d="M23 7h18l-4 28-5 4-5-4Z" />
    </svg>
  )
}

export const Core = memo(function Core({ state }: { state: string }) {
  const id = useId()
  const paint = (name: string) => 'url(#' + id + name + ')'
  return (
    <div aria-hidden="true" className={'core ' + state}>
      <svg viewBox="-160 -160 320 320">
        <defs>
          <linearGradient id={id + 'rim'} x2=".43" y2="1">
            {['#141821', '#a0a6ae', '#323844', '#101116', '#555965', '#14161d', '#8e959e', '#232632'].map(
              (color, i) => (
                <stop key={i} offset={i / 7} stopColor={color} />
              ),
            )}
          </linearGradient>
          <radialGradient id={id + 'glass'} cx=".46" cy=".12" r=".9">
            <stop stopColor="#353944" />
            <stop offset=".42" stopColor="#14151b" />
            <stop offset=".85" stopColor="#050609" />
            <stop offset="1" stopColor="#25242a" />
          </radialGradient>
        </defs>
        <g fill="none" strokeWidth=".6" stroke="#656973">
          <circle r="144" opacity=".28" />
          <circle r="129" strokeDasharray="60 8 4 8 6 49.1" />
          {Array.from({ length: 120 }, (_, i) => (
            <path
              key={i}
              transform={'rotate(' + i * 3 + ')'}
              d={'M0 -135v' + (i % 10 ? 3 : 10)}
              stroke={i % 10 ? '#535660' : 'var(--signal)'}
            />
          ))}
          <circle r="117" stroke={paint('rim')} strokeWidth="6" />
          <circle r="110" stroke="#030408" strokeWidth="10" />
          <circle r="108" stroke={paint('rim')} strokeWidth="9" strokeDasharray="53 3.55" />
          <circle r="103" stroke="#000" strokeWidth="3" />
          <circle r="96" stroke="#090a10" strokeWidth="13" />
          <g className="segments" stroke="var(--signal)" strokeWidth="5">
            <circle r="97" strokeDasharray="46 4.79" />
            <circle r="90" strokeWidth="1" strokeDasharray="3 2.65" />
          </g>
          <circle r="83" strokeWidth="8" stroke={paint('rim')} strokeDasharray="80 6.92" />
          <circle r="76" strokeWidth="6" stroke="#030407" />
          <circle r="72" fill={paint('glass')} stroke={paint('rim')} strokeWidth="2" />
          <circle r="67" stroke="var(--signal)" opacity=".35" />
          {Array.from({ length: 12 }, (_, i) => (
            <g key={i} transform={'rotate(' + i * 30 + ')'}>
              <circle cy="-108" r="2" fill="#050609" />
              <path d="M-8 -115h16" stroke="#cdd1d8" opacity=".5" />
            </g>
          ))}
        </g>
      </svg>
      <Mark />
    </div>
  )
})

export const Field = memo(function Field() {
  return (
    <svg aria-hidden="true" className="field" viewBox="0 0 1200 300" preserveAspectRatio="none">
      {Array.from({ length: 34 }, (_, i) => (
        <path
          key={i}
          d={`M-5 ${48 + i * 5} C180 ${260 - i * 6} 285 ${55 + i * 6} 600 158 S970 ${-55 + i * 11} 1210 ${125 + i * 2}`}
          fill="none"
          stroke="currentColor"
          strokeWidth={i % 6 ? '.55' : '.95'}
        />
      ))}
    </svg>
  )
})
