/*
  UNDO DELETE: deleting waits a few seconds so you can take it back.
  The row hides right away (feels instant), a pill says "Deleted Dishes · Undo",
  and only when the pill goes away does it really get deleted for everyone.
  Leaving the screen before then deletes it straight away.
*/
import { useEffect, useRef, useState } from 'react';

export const UNDO_MS = 4000; // how long the Undo pill stays

export function useUndoDelete(reallyDelete: (id: string) => void) {
  // 1. ids that are hidden but not deleted yet, plus their timers
  const [hidden, setHidden] = useState<string[]>([]);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const deleteRef = useRef(reallyDelete);
  deleteRef.current = reallyDelete;

  // 2. hide it now, delete it for real when the time is up
  function remove(id: string) {
    setHidden((h) => [...h, id]);
    const timer = setTimeout(() => {
      timers.current.delete(id);
      deleteRef.current(id);
      setHidden((h) => h.filter((x) => x !== id));
    }, UNDO_MS);
    timers.current.set(id, timer);
  }

  // 3. Undo: stop the timer and show it again
  function undo(id: string) {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setHidden((h) => h.filter((x) => x !== id));
  }

  // 4. leaving the screen: finish any deletes still waiting
  useEffect(() => {
    const waiting = timers.current;
    return () => {
      waiting.forEach((timer, id) => {
        clearTimeout(timer);
        deleteRef.current(id);
      });
      waiting.clear();
    };
  }, []);

  return { hidden, remove, undo };
}
