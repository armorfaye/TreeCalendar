import { useMutation } from "convex/react";

import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

/**
 * Save/unsave that flips the checkmark immediately everywhere the event is on screen
 * (calendar grid, event popup), then lets the server confirm.
 */
export function useToggleSave() {
  return useMutation(api.saves.toggle).withOptimisticUpdate((store, { eventId }) => {
    for (const { args, value } of store.getAllQueries(api.events.range)) {
      if (value) store.setQuery(api.events.range, args, value.map((e) => (e._id === eventId ? { ...e, saved: !e.saved } : e)));
    }
    for (const { args, value } of store.getAllQueries(api.events.feed)) {
      if (value) store.setQuery(api.events.feed, args, value.map((e) => (e._id === eventId ? { ...e, saved: !e.saved } : e)));
    }
    for (const { args, value } of store.getAllQueries(api.events.get)) {
      if (value && value._id === eventId) store.setQuery(api.events.get, args, { ...value, saved: !value.saved });
    }
  });
}

/** Records events as sent to the student's calendar, saving them too, with the checkmark shown at once. */
export function useMarkAdded() {
  return useMutation(api.saves.markAdded).withOptimisticUpdate((store, { eventIds }) => {
    const ids = new Set<Id<"events">>(eventIds);
    for (const { args, value } of store.getAllQueries(api.events.range)) {
      if (value) store.setQuery(api.events.range, args, value.map((e) => (ids.has(e._id) ? { ...e, saved: true } : e)));
    }
    for (const { args, value } of store.getAllQueries(api.events.get)) {
      if (value && ids.has(value._id)) store.setQuery(api.events.get, args, { ...value, saved: true });
    }
  });
}
