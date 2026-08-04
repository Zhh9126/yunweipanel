import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import axios from 'axios';

const API_URL = '/api';

const ServerContext = createContext(null);

let globalServersCache = null;
let globalServersTimestamp = 0;
const CACHE_TTL = 30000;

export function ServerProvider({ children, enabled = true }) {
  const [servers, setServers] = useState(() => globalServersCache || []);
  const [loading, setLoading] = useState(false);

  const fetchServers = useCallback(async (force = false) => {
    if (!enabled) return [];
    const now = Date.now();
    if (!force && globalServersCache && now - globalServersTimestamp < CACHE_TTL) {
      setServers(globalServersCache);
      return globalServersCache;
    }
    setLoading(true);
    try {
      const res = await axios.get(`${API_URL}/servers`);
      globalServersCache = res.data;
      globalServersTimestamp = Date.now();
      setServers(res.data);
      return res.data;
    } catch (e) {
      return globalServersCache || [];
    } finally {
      setLoading(false);
    }
  }, [enabled]);

  const invalidate = useCallback(() => {
    globalServersCache = null;
    globalServersTimestamp = 0;
    if (enabled) fetchServers(true);
  }, [fetchServers, enabled]);

  useEffect(() => { if (enabled) fetchServers(); }, [fetchServers, enabled]);

  return (
    <ServerContext.Provider value={{ servers, loading, fetchServers, invalidate }}>
      {children}
    </ServerContext.Provider>
  );
}

export function useServers() {
  const ctx = useContext(ServerContext);
  if (!ctx) return { servers: [], loading: false, fetchServers: async () => [], invalidate: () => {} };
  return ctx;
}
