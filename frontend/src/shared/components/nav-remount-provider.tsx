"use client";

import { createContext, useContext, useState } from "react";
import { usePathname } from "next/navigation";

// Next 16's component cache (cacheComponents) preserves hidden route segments
// inside an <Activity> boundary. When a segment is hidden again, React
// disconnects its effects; on reveal it reconnects them in the same commit.
// Libraries that destroy resources on hide (react-pdf destroys its pdf.js
// document) then crash on reveal, because their effects reconnect against the
// destroyed resources before any parent-side state update can remount them.
//
// The only ordering that beats that is a key change during the reveal render
// itself. This provider lives in the root layout (never hidden) and counts
// every pathname change, so consumers can key their subtree off that count and
// remount fresh in the exact commit that reveals it.
const NavRemountContext = createContext(0);

export function NavRemountProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [state, setState] = useState({ pathname, count: 0 });

  if (state.pathname !== pathname) {
    setState({ pathname, count: state.count + 1 });
  }

  return (
    <NavRemountContext.Provider value={state.count}>
      {children}
    </NavRemountContext.Provider>
  );
}

export function useNavRemountKey() {
  return useContext(NavRemountContext);
}
