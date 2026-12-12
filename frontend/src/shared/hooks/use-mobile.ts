import * as React from "react"

const MOBILE_BREAKPOINT = 768

export function useIsMobile() {
  // Initial state must match the server render: reading window.innerWidth
  // here makes the first client render disagree with the SSR HTML at
  // mobile widths (sidebar Sheet vs desktop div) and hydration fails.
  // The effect below syncs the real value right after mount.
  const [isMobile, setIsMobile] = React.useState<boolean | undefined>(undefined)

  React.useEffect(() => {
    const mql = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`)
    const onChange = () => {
      setIsMobile(window.innerWidth < MOBILE_BREAKPOINT)
    }
    mql.addEventListener("change", onChange)
    // Re-sync on every effect run: with Next's Activity boundaries a cached
    // tree's effects disconnect while hidden and re-run when shown again, and
    // no "change" event reaches a disconnected listener. Without this, a
    // re-mounted provider keeps a stale isMobile and the trigger toggles the
    // wrong state (mobile Sheet instead of the desktop sidebar).
    onChange()
    return () => mql.removeEventListener("change", onChange)
  }, [])

  return !!isMobile
}
