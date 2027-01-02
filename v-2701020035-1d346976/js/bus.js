// Winziger Ereignis-Verteiler. Daten sind immer reines JSON, damit sie auch übers Netz gehen.
export function createBus() {
  const map = new Map();
  return {
    on(type, fn) { if (!map.has(type)) map.set(type, new Set()); map.get(type).add(fn); return () => map.get(type).delete(fn); },
    emit(type, data) {
      for (const key of [type, '*']) for (const fn of map.get(key) ?? []) {
        try { fn(data, type); } catch (e) { console.error(`Fehler bei ${type}:`, e); }
      }
    },
  };
}
