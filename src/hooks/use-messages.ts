/*
  The household group chat.
  Loads the latest 100 messages (newest first, which is what the upside-down
  chat list wants), and lets you send (optionally as a reply), edit or
  unsend your own messages, report someone else's, and block a roommate
  (their messages get hidden for you). It also handles emoji reactions and
  "seen" (when each roommate last opened the chat), and the one pinned
  message per house (pinned for 24 hours, 7 days or 30 days). Messages
  can be a photo or a video (with or without text), a voice message, or a
  round video note. You can search the whole chat history. Everything is
  live, so new, edited and unsent messages, reactions, "seen" and the pin
  update right away.
*/
import { useCallback, useEffect, useId, useState } from 'react';

import { useHousehold } from '@/hooks/use-household';
import { useSession } from '@/hooks/use-session';
import type { Note } from '@/components/chat/video-note-camera';
import type { Voice } from '@/hooks/use-voice-recorder';
import { deletePhoto, MAX_BYTES, type Media, uploadFile, videoThumb } from '@/lib/photos';
import { supabase } from '@/lib/supabase';

export type Message = {
  id: string;
  user_id: string;
  body: string;
  created_at: string;
  reply_to: string | null; // the message this one answers
  edited_at: string | null; // set by the database when the text changes
  image_path: string | null; // a photo, if there is one (see lib/photos.ts)
  image_width: number | null;
  image_height: number | null;
  media_path: string | null; // a video / voice message / video note file
  media_kind: 'video' | 'voice' | 'video_note' | null;
  duration_ms: number | null;
  waveform: number[] | null; // voice messages: 48 bars, 0-100
  event: 'renamed' | 'removed' | null; // a line from the app itself, like "Meow renamed the house"
};

// something to send that isn't just text
export type Outgoing = Media | ({ kind: 'voice' } & Voice) | ({ kind: 'note' } & Note);

// short text for a message, for quotes, the pin bar and search
export function previewText(m: Pick<Message, 'body' | 'image_path' | 'media_kind'>) {
  if (m.body) return m.body;
  if (m.media_kind === 'voice') return '🎤 Voice message';
  if (m.media_kind === 'video_note') return '⏺ Video message';
  if (m.media_kind === 'video') return '📹 Video';
  return m.image_path ? '📷 Photo' : '';
}

export type ReportReason = 'spam' | 'harassment' | 'other';
export type Reaction = { message_id: string; user_id: string; emoji: string };
export type ChatRead = { user_id: string; last_read_at: string };
export type Pin = {
  message_id: string;
  pinned_by: string;
  expires_at: string;
  body: string; // the pinned message's text and who wrote it
  user_id: string;
};

const COLUMNS =
  'id, user_id, body, created_at, reply_to, edited_at, image_path, image_width, image_height, media_path, media_kind, duration_ms, waveform, event';

export function useMessages() {
  const { household } = useHousehold();
  const householdId = household?.id;
  const { session } = useSession();
  const myId = session?.user.id;
  const [messages, setMessages] = useState<Message[]>([]);
  const [blocked, setBlocked] = useState<string[]>([]); // user ids I blocked
  const [reactions, setReactions] = useState<Reaction[]>([]);
  const [reads, setReads] = useState<ChatRead[]>([]);
  const [pin, setPin] = useState<Pin | null>(null);
  const [loading, setLoading] = useState(true);
  const instance = useId(); // unique per copy of the hook, see use-chores

  // put a message in the list (or replace it if we have it), newest first
  const upsertInList = (m: Message) =>
    setMessages((list) =>
      [m, ...list.filter((x) => x.id !== m.id)].sort((a, b) =>
        a.created_at < b.created_at ? 1 : -1,
      ),
    );

  // 1. load the latest 100 messages + who I've blocked
  const reload = useCallback(async () => {
    if (!householdId) return;
    const [messagesRes, blocksRes] = await Promise.all([
      supabase
        .from('messages')
        .select(COLUMNS)
        .eq('household_id', householdId)
        .order('created_at', { ascending: false })
        .limit(100),
      supabase.from('blocks').select('blocked'),
    ]);
    setMessages(messagesRes.data ?? []);
    setBlocked((blocksRes.data ?? []).map((b) => b.blocked));
    setLoading(false);
    await Promise.all([loadReactions(), loadReads(), loadPin()]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [householdId]);

  // 1c. reactions for the messages we have, and everyone's "last read" time
  async function loadReactions() {
    if (!householdId) return;
    const { data } = await supabase
      .from('message_reactions')
      .select('message_id, user_id, emoji, messages!inner(household_id)')
      .eq('messages.household_id', householdId);
    setReactions(
      (data ?? []).map(({ message_id, user_id, emoji }) => ({ message_id, user_id, emoji })),
    );
  }
  async function loadReads() {
    if (!householdId) return;
    const { data } = await supabase
      .from('chat_reads')
      .select('user_id, last_read_at')
      .eq('household_id', householdId);
    setReads(data ?? []);
  }

  // 1d. the pin (with the message's text, in case it's older than the 100 we load)
  async function loadPin() {
    if (!householdId) return;
    const { data } = await supabase
      .from('chat_pins')
      .select('message_id, pinned_by, expires_at, messages(body, user_id, image_path, media_kind)')
      .eq('household_id', householdId)
      .gt('expires_at', new Date().toISOString())
      .maybeSingle();
    const msg = data?.messages as unknown as
      | (Pick<Message, 'body' | 'image_path' | 'media_kind'> & { user_id: string })
      | null;
    const body = msg ? previewText(msg) : '';
    setPin(data && msg ? { ...data, body, user_id: msg.user_id } : null);
  }

  useEffect(() => {
    reload();
  }, [reload]);

  // 1b. live: new or edited message -> put it in; unsent -> take it out
  useEffect(() => {
    if (!householdId) return;
    const mine = { schema: 'public', table: 'messages', filter: `household_id=eq.${householdId}` };
    const channel = supabase
      .channel(`messages-${householdId}-${instance}`)
      .on('postgres_changes', { event: 'INSERT', ...mine }, (p) => upsertInList(p.new as Message))
      .on('postgres_changes', { event: 'UPDATE', ...mine }, (p) => upsertInList(p.new as Message))
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'messages' }, (p) =>
        setMessages((list) => list.filter((m) => m.id !== (p.old as { id: string }).id)),
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'message_reactions' }, () =>
        loadReactions(),
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'chat_reads',
          filter: `household_id=eq.${householdId}`,
        },
        () => loadReads(),
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'chat_pins',
          filter: `household_id=eq.${householdId}`,
        },
        () => loadPin(),
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'chat_pins',
          filter: `household_id=eq.${householdId}`,
        },
        () => loadPin(),
      )
      // deletes can't be filtered, so just check again
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'chat_pins' }, () =>
        loadPin(),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [householdId, instance]);

  // 2. send (as a reply if replyTo is given); shows up right away
  async function send(body: string, replyTo: string | null = null) {
    const { data, error } = await supabase
      .from('messages')
      .insert({ body: body.trim(), household_id: householdId, reply_to: replyTo })
      .select(COLUMNS)
      .single();
    if (data) upsertInList(data);
    return error;
  }

  // 3. edit one of mine (the database adds the "edited" time)
  async function edit(id: string, body: string) {
    const { data, error } = await supabase
      .from('messages')
      .update({ body: body.trim() })
      .eq('id', id)
      .select(COLUMNS)
      .single();
    if (data) upsertInList(data);
    return error;
  }

  // 2b. send a photo, video, voice message or video note (text optional):
  //     upload the file(s) first, then the message
  async function sendMedia(out: Outgoing, caption: string, replyTo: string | null = null) {
    if (!householdId) return 'no house';
    if (out.kind === 'video' && out.size && out.size > MAX_BYTES) return 'too big';
    const row: Record<string, unknown> = {
      body: caption.trim(),
      household_id: householdId,
      reply_to: replyTo,
    };
    let files: (string | null)[] = [];
    if (out.kind === 'photo') {
      files = [await uploadFile(householdId, out.uri)];
      Object.assign(row, {
        image_path: files[0],
        image_width: out.width,
        image_height: out.height,
      });
    } else if (out.kind === 'voice') {
      files = [await uploadFile(householdId, out.uri)];
      Object.assign(row, {
        media_path: files[0],
        media_kind: 'voice',
        duration_ms: Math.round(out.durationMs),
        waveform: out.waveform,
      });
    } else {
      // videos + video notes: a preview picture and the video itself
      const thumb = await videoThumb(out.uri);
      files = await Promise.all([
        uploadFile(householdId, thumb.uri),
        uploadFile(householdId, out.uri),
      ]);
      Object.assign(row, {
        image_path: files[0],
        image_width: thumb.width,
        image_height: thumb.height,
        media_path: files[1],
        media_kind: out.kind === 'note' ? 'video_note' : 'video',
        duration_ms: Math.round(out.durationMs),
      });
    }
    if (files.some((f) => !f)) {
      await deletePhoto(...files);
      return 'upload failed';
    }
    const { data, error } = await supabase.from('messages').insert(row).select(COLUMNS).single();
    if (data) upsertInList(data);
    if (error) await deletePhoto(...files); // don't leave lonely files behind
    return error ? error.message : null;
  }

  // 4. unsend one of mine (and delete its files)
  async function unsend(id: string) {
    const m = messages.find((x) => x.id === id);
    setMessages((list) => list.filter((x) => x.id !== id));
    await supabase.from('messages').delete().eq('id', id);
    if (m) await deletePhoto(m.image_path, m.media_path);
  }

  // 4b. search the whole chat (not just the 100 loaded), newest first
  async function search(text: string) {
    const q = text.trim().replace(/[\\%_]/g, (c) => `\\${c}`);
    if (!householdId || q.length < 2) return [];
    const { data } = await supabase
      .from('messages')
      .select(COLUMNS)
      .eq('household_id', householdId)
      .ilike('body', `%${q}%`)
      .order('created_at', { ascending: false })
      .limit(50);
    return (data ?? []).filter((m) => !blocked.includes(m.user_id));
  }

  // 5. report someone's message (we keep a copy of the text in case it's unsent)
  async function report(m: Message, reason: ReportReason) {
    const { error } = await supabase.from('reports').insert({
      message_id: m.id,
      reported_user: m.user_id,
      message_body: m.body,
      reason,
    });
    return error;
  }

  // 6. block a roommate: their messages disappear for me
  async function block(userId: string) {
    setBlocked((list) => [...list, userId]);
    const { error } = await supabase.from('blocks').insert({ blocked: userId });
    return error;
  }

  // 7. react to a message (null = take my reaction off). One per person.
  async function react(messageId: string, emoji: string | null) {
    if (!myId) return;
    // show it right away
    setReactions((list) => [
      ...list.filter((r) => !(r.message_id === messageId && r.user_id === myId)),
      ...(emoji ? [{ message_id: messageId, user_id: myId, emoji }] : []),
    ]);
    if (emoji) {
      await supabase
        .from('message_reactions')
        .upsert({ message_id: messageId, user_id: myId, emoji });
    } else {
      await supabase
        .from('message_reactions')
        .delete()
        .eq('message_id', messageId)
        .eq('user_id', myId);
    }
  }

  // 8. "I've seen everything up to now"
  async function markRead() {
    if (!householdId) return;
    await supabase
      .from('chat_reads')
      .upsert({ household_id: householdId, user_id: myId, last_read_at: new Date().toISOString() });
  }

  // 9. pin a message for the house (replaces the old pin), or unpin
  async function pinMessage(messageId: string, days: number) {
    if (!householdId || !myId) return;
    const now = new Date();
    const { error } = await supabase.from('chat_pins').upsert(
      {
        household_id: householdId,
        message_id: messageId,
        pinned_by: myId,
        pinned_at: now.toISOString(),
        expires_at: new Date(+now + days * 24 * 60 * 60 * 1000).toISOString(),
      },
      { onConflict: 'household_id' },
    );
    await loadPin();
    return error;
  }
  async function unpin() {
    if (!householdId) return;
    setPin(null);
    await supabase.from('chat_pins').delete().eq('household_id', householdId);
  }

  return {
    pin,
    pinMessage,
    unpin,
    messages: messages.filter((m) => !blocked.includes(m.user_id)),
    reactions,
    reads,
    react,
    markRead,
    allMessages: messages, // including blocked people's, to show what a reply points at
    loading,
    reload,
    send,
    sendMedia,
    search,
    edit,
    unsend,
    report,
    block,
  };
}
