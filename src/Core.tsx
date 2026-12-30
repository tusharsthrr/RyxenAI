export function Mark() {
  return <img className="mark" src="/ryxen.svg" alt="" />
}
export function Core({ state }: { state: string }) {
  return (
    <span className={'core ' + state} aria-hidden="true">
      {['listening', 'replying', 'processing'].includes(state) ? (
        <>
          <i />
          <i />
          <i />
          <i />
          <i />
        </>
      ) : (
        <Mark />
      )}
    </span>
  )
}
