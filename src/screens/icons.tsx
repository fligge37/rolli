const paths = {
  arrow: 'M5 12h14m-6-6 6 6-6 6',
  back: 'M19 12H5m6-6-6 6 6 6',
  chevron: 'm9 6 6 6-6 6',
  bike: 'M5 20a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm14 0a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM5 16l4-7h6l4 7m-8 0 4-7-1-3h3m-9 3H6',
  heart: 'M20.8 8.6c0 3.2-3.1 5.8-8.8 10.4-5.7-4.6-8.8-7.2-8.8-10.4A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 8.8 1.6Z',
  bolt: 'm13 2-8 12h6l-1 8 9-12h-6l1-8Z',
  play: 'M6 3l15 9-15 9Z',
  pause: 'M4 3h5v18H4zM15 3h5v18h-5z',
  skip: 'M3 3l14 9L3 21ZM18 3h4v18h-4z',
  stop: 'M6 4h12q2 0 2 2v12q0 2-2 2H6q-2 0-2-2V6q0-2 2-2Z',
  minus: 'M5 12h14',
  plus: 'M5 12h14m-7-7v14',
} as const

export function Icon({ name, size = 20 }: { name: keyof typeof paths; size?: number }) {
  const solid = ['play', 'pause', 'stop', 'skip'].includes(name)
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill={solid ? 'currentColor' : 'none'}
      stroke="currentColor" strokeWidth={solid ? 0 : 1.7} strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name]} />
    </svg>
  )
}
