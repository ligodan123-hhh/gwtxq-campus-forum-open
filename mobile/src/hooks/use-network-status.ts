import { useEffect, useState } from "react";
import NetInfo from "@react-native-community/netinfo";

/**
 * Tracks connectivity so screens can tell "the server refused" apart from
 * "your phone is offline" — the two need different copy and different retry
 * affordances.
 */
export function useNetworkStatus() {
  const [online, setOnline] = useState(true);

  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      setOnline(state.isConnected !== false && state.isInternetReachable !== false);
    });
    return () => unsubscribe();
  }, []);

  return online;
}
