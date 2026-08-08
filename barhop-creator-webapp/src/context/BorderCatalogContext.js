import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { CARD_BORDERS, DEFAULT_BORDER_KEY } from '../data/cardBorders';
import { listenToBorderCatalog } from '../firebase/borderCatalogService';

// Live border catalog for the dashboard.
//
// The DEFAULT context value is the built-in registry, so every consumer works
// unwrapped — components render real borders in tests and in any subtree that
// was never given a provider, instead of needing one mocked in. The provider
// only ever upgrades that list with what an admin has published.

const BorderCatalogContext = createContext({
  borders: CARD_BORDERS,
  loaded: false,
});

export function BorderCatalogProvider({ children }) {
  const [borders, setBorders] = useState(CARD_BORDERS);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const unsubscribe = listenToBorderCatalog((next) => {
      setBorders(next);
      setLoaded(true);
    });
    return unsubscribe;
  }, []);

  const value = useMemo(() => ({ borders, loaded }), [borders, loaded]);
  return (
    <BorderCatalogContext.Provider value={value}>
      {children}
    </BorderCatalogContext.Provider>
  );
}

/**
 * `{ borders, loaded, resolve }`. `resolve(key)` always returns a renderable
 * border — unknown keys fall back to the default, which is what a venue
 * configured against a newer catalog looks like mid-load.
 */
export function useBorderCatalog() {
  const { borders, loaded } = useContext(BorderCatalogContext);

  return useMemo(() => {
    const byKey = new Map(borders.map((b) => [b.key, b]));
    const fallback =
      byKey.get(DEFAULT_BORDER_KEY) ??
      CARD_BORDERS.find((b) => b.key === DEFAULT_BORDER_KEY);
    return {
      borders,
      loaded,
      resolve: (key) => byKey.get(key) ?? fallback,
    };
  }, [borders, loaded]);
}
