/*
  The shared shopping list for my household.
  Loads the list from Supabase (still-needed items first, newest on top,
  bought ones at the bottom) and gives the screen functions to add an item,
  tick it off as bought (or untick it), remove it, and clear everything
  that's been bought. It listens for live changes too, so when a roommate
  adds "milk" it pops up on your phone right away.
*/
import { useCallback, useEffect, useState } from 'react';
 
import { useHousehold } from '@/hooks/use-household';
import { useSession } from '@/hooks/use-session';
import { supabase } from '@/lib/supabase';
 
export type ShoppingItem = {
  id: string;
  name: string;
  bought_at: string | null;
  bought_by: string | null;
  created_at: string;
};
 
function sortItems(list: ShoppingItem[]) {
  return [...list].sort((a, b) => {
    // 1. still-needed before bought
    if (!a.bought_at !== !b.bought_at) return a.bought_at ? 1 : -1;
    // 2. newest first
    return a.created_at < b.created_at ? 1 : -1;
  });
}
 
export function useShopping() {
  const { household } = useHousehold();
  const { session } = useSession();
  const householdId = household?.id;
  const [items, setItems] = useState<ShoppingItem[]>([]);
  const [loading, setLoading] = useState(true);
 
  // 1. load the list
  const reload = useCallback(async () => {
    if (!householdId) return;
    const { data } = await supabase
      .from('shopping_items')
      .select('id, name, bought_at, bought_by, created_at')
      .eq('household_id', householdId);
    setItems(sortItems(data ?? []));
    setLoading(false);
  }, [householdId]);
 
  useEffect(() => {
    reload();
  }, [reload]);
 
  // 1b. live updates: reload whenever anyone changes the list
  useEffect(() => {
    if (!householdId) return;
    const channel = supabase
      .channel(`shopping-${householdId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'shopping_items' }, () =>
        reload(),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [householdId, reload]);
 
  // 2. add an item
  async function addItem(name: string) {
    const { error } = await supabase
      .from('shopping_items')
      .insert({ name: name.trim(), household_id: householdId });
    if (!error) await reload();
    return error;
  }
 
  // 3. tap the circle: bought <-> still need it
  async function toggleBought(item: ShoppingItem) {
    const changes = item.bought_at
      ? { bought_at: null, bought_by: null }
      : {
          bought_at: new Date().toISOString(),
          bought_by: session?.user.id ?? null,
        };
    // update the screen right away so it feels instant, then save
    setItems((list) => sortItems(list.map((i) => (i.id === item.id ? { ...i, ...changes } : i))));
    await supabase.from('shopping_items').update(changes).eq('id', item.id);
  }
 
  // 4. remove one item
  async function removeItem(id: string) {
    setItems((list) => list.filter((i) => i.id !== id));
    await supabase.from('shopping_items').delete().eq('id', id);
  }
 
  // 5. clear everything that's been bought
  async function clearBought() {
    setItems((list) => list.filter((i) => !i.bought_at));
    await supabase
      .from('shopping_items')
      .delete()
      .eq('household_id', householdId)
      .not('bought_at', 'is', null);
  }
 
  return {
    items,
    loading,
    reload,
    addItem,
    toggleBought,
    removeItem,
    clearBought,
  };
}
 