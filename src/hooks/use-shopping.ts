/*
  The shared shopping list for my household.
  Loads what the house needs right now, plus things bought in the last
  7 days (for the "Recently bought" section), plus 60 days of purchase
  history (for "whose turn is it?" and the usuals). Gives the screen
  functions to add an item (no doubles), tick it off as bought (only the
  buyer can untick it) and remove it. It listens for live changes too, so
  when a roommate adds "milk" it pops up on your phone right away.
*/
import { useCallback, useEffect, useId, useState } from 'react';
import { Alert } from 'react-native';

import { useHousehold } from '@/hooks/use-household';
import { useSession } from '@/hooks/use-session';
import type { Purchase } from '@/lib/shopping-turns';
import { supabase } from '@/lib/supabase';

export type ShoppingItem = {
  id: string;
  name: string;
  bought_at: string | null;
  bought_by: string | null;
  created_at: string;
  note: string; // "2x", "oat" (empty = none)
};

const DAY = 24 * 60 * 60 * 1000; // one day in milliseconds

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
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [loading, setLoading] = useState(true);
  const instance = useId(); // unique per copy of the hook, see use-chores

  // 1. load the list + recent purchase history
  const reload = useCallback(async () => {
    if (!householdId) return;
    const [itemsRes, purchasesRes] = await Promise.all([
      supabase
        .from('shopping_items')
        .select('id, name, bought_at, bought_by, created_at, note')
        .eq('household_id', householdId)
        // still needed, or bought in the last 7 days (for "Recently bought")
        .or(`bought_at.is.null,bought_at.gt.${new Date(Date.now() - 7 * DAY).toISOString()}`),
      supabase
        .from('purchases')
        .select('item_name, bought_by, bought_at')
        .eq('household_id', householdId)
        .gt('bought_at', new Date(Date.now() - 60 * DAY).toISOString()),
    ]);
    setItems(sortItems(itemsRes.data ?? []));
    setPurchases(purchasesRes.data ?? []);
    setLoading(false);
  }, [householdId]);

  useEffect(() => {
    reload();
  }, [reload]);

  // 1b. live updates: reload whenever anyone changes the list
  useEffect(() => {
    if (!householdId) return;
    const channel = supabase
      .channel(`shopping-${householdId}-${instance}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'shopping_items' }, () =>
        reload(),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [householdId, reload, instance]);

  // 2. add an item
  //    returns null if it worked, or a message to show
  async function addItem(name: string) {
    const { error } = await supabase
      .from('shopping_items')
      .insert({ name: name.trim(), household_id: householdId });
    if (!error) {
      await reload();
      return null;
    }
    // 23505 = "already exists": the database's no-doubles rule
    return error.code === '23505'
      ? `${name.trim()} is already on the list.`
      : "Couldn't add that. Try again?";
  }

  // 3. tap the circle: bought <-> still need it
  async function toggleBought(item: ShoppingItem) {
    // only the buyer can untick it (the database checks this too)
    if (item.bought_at && item.bought_by && item.bought_by !== session?.user.id) {
      return Alert.alert('Already bought', 'Only the person who bought this can untick it.');
    }
    const changes = item.bought_at
      ? { bought_at: null, bought_by: null }
      : {
          bought_at: new Date().toISOString(),
          bought_by: session?.user.id ?? null,
        };
    // update the screen right away so it feels instant, then save
    setItems((list) => sortItems(list.map((i) => (i.id === item.id ? { ...i, ...changes } : i))));
    const { error } = await supabase.from('shopping_items').update(changes).eq('id', item.id);
    if (error) reload(); // didn't save, so put the screen back how it really is
  }

  // 3b. a short note under the item ("2x", "oat")
  async function setNote(item: ShoppingItem, note: string) {
    setItems((list) => list.map((i) => (i.id === item.id ? { ...i, note } : i)));
    const { error } = await supabase.from('shopping_items').update({ note }).eq('id', item.id);
    if (error) reload();
  }

  // 4. remove one item
  async function removeItem(id: string) {
    setItems((list) => list.filter((i) => i.id !== id));
    await supabase.from('shopping_items').delete().eq('id', id);
  }

  return {
    items,
    purchases,
    loading,
    reload,
    addItem,
    toggleBought,
    setNote,
    removeItem,
  };
}
