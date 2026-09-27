import * as React from "react"

const MOBILE_BREAKPOINT = 768

export function useIsMobile() {
  const [isMobile, setIsMobile] = React.useState<boolean | undefined>(() =>
    typeof window !== "undefined" && window.innerWidth < MOBILE_BREAKPOINT
  )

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
