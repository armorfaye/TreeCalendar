/**
 * What a student follows: resources/sites from the Stanford index (by node id) and free-text topics.
 * Kept on the device (AsyncStorage), shared across tabs through a tiny subscribe store.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useSyncExternalStore } from "react";

const KEY = "tc.follows.v1";

type State = { nodes: string[]; topics: string[] };

let state: State = { nodes: [], topics: [] };
let loaded = false;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

async function load() {
  if (loaded) return;
  loaded = true;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<State>;
      state = { nodes: parsed.nodes ?? [], topics: parsed.topics ?? [] };
      emit();
    }
  } catch {
    /* start empty */
  }
}

function save(next: State) {
  state = next;
  emit();
  AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useFollows() {
  useEffect(() => {
    load();
  }, []);
  const s = useSyncExternalStore(subscribe, () => state, () => state);
  return {
    nodes: s.nodes,
    topics: s.topics,
    isFollowing: (id: string) => s.nodes.includes(id),
    isFollowingTopic: (t: string) => s.topics.includes(t.toLowerCase()),
    toggle: (id: string) => save({ ...state, nodes: state.nodes.includes(id) ? state.nodes.filter((n) => n !== id) : [id, ...state.nodes] }),
    toggleTopic: (t: string) => {
      const k = t.toLowerCase();
      save({ ...state, topics: state.topics.includes(k) ? state.topics.filter((x) => x !== k) : [k, ...state.topics] });
    },
  };
}
