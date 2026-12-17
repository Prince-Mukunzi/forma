type Listener = (event: { type: string; timestamp: string }) => void;

const globalForEvents = globalThis as unknown as {
  __ffListeners?: Set<Listener>;
};

function getListeners(): Set<Listener> {
  if (!globalForEvents.__ffListeners) {
    globalForEvents.__ffListeners = new Set();
  }
  return globalForEvents.__ffListeners;
}

export function subscribeAdminEvents(listener: Listener): () => void {
  const listeners = getListeners();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function broadcastAdminUpdate(type: string) {
  const payload = { type, timestamp: new Date().toISOString() };
  for (const listener of getListeners()) {
    try {
      listener(payload);
    } catch {
      // Ignore closed stream listeners
    }
  }
}
