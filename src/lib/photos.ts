/*
  Chat media: photos, videos, voice messages and video notes. Pick or
  capture them, get them ready, upload them, and get a link to show them.
  - Photos get shrunk to max 1600px JPEG (small + fast, still sharp).
  - Videos get a little preview picture (their first frame), so the bubble
    shows something before the video loads. Max 50 MB.
  - Everything goes in the private "chat-photos" bucket, in the house's
    folder. Only roommates can open it, through short-lived links (1 hour).
  - The recent photos/videos row (in + and the camera) comes from the
    phone's library, if you allow it.
*/
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Directory, File, Paths } from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library/legacy';
import { getThumbnailAsync } from 'expo-video-thumbnails';

import { supabase } from '@/lib/supabase';

const BUCKET = 'chat-photos';
const MAX_SIDE = 1600;
const LINK_LASTS = 60 * 60; // seconds
export const MAX_BYTES = 50 * 1024 * 1024;

export type Photo = { uri: string; width: number; height: number };
export type Media =
  | ({ kind: 'photo' } & Photo)
  | ({ kind: 'video'; durationMs: number; size?: number } & Photo);

// 1. pick up to 30 photos/videos from the library, in the order you tapped
//    them (empty = they cancelled)
export async function pickFromLibrary(): Promise<Media[]> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images', 'videos'],
    quality: 1,
    videoMaxDuration: 180,
    allowsMultipleSelection: true,
    selectionLimit: 30,
    orderedSelection: true,
  });
  if (result.canceled) return [];
  return result.assets.map((a) =>
    a.type === 'video'
      ? {
          kind: 'video',
          uri: a.uri,
          width: a.width,
          height: a.height,
          durationMs: a.duration ?? 0,
          size: a.fileSize,
        }
      : { kind: 'photo', uri: a.uri, width: a.width, height: a.height },
  );
}

//    photos get shrunk before they're shown/sent; videos stay as they are
export async function ready(m: Media): Promise<Media> {
  return m.kind === 'photo' ? { kind: 'photo', ...(await shrink(m)) } : m;
}

// 1b. the newest photos/videos on the phone (for the recent row)
export type Recent = { id: string; uri: string; video: boolean; durationMs: number };

export async function recentMedia(count = 30): Promise<Recent[] | 'denied'> {
  const perm = await MediaLibrary.requestPermissionsAsync(false, ['photo', 'video']);
  if (!perm.granted) return 'denied';
  const page = await MediaLibrary.getAssetsAsync({
    first: count,
    mediaType: [MediaLibrary.MediaType.photo, MediaLibrary.MediaType.video],
    sortBy: [[MediaLibrary.SortBy.creationTime, false]],
  });
  return page.assets.map((a) => ({
    id: a.id,
    uri: a.uri,
    video: a.mediaType === 'video',
    durationMs: Math.round(a.duration * 1000),
  }));
}

//     a recent one -> a real file we can send
export async function openRecent(r: Recent): Promise<Media | null> {
  const info = await MediaLibrary.getAssetInfoAsync(r.id);
  const uri = info.localUri ?? info.uri;
  if (!uri) return null;
  return r.video
    ? { kind: 'video', uri, width: info.width, height: info.height, durationMs: r.durationMs }
    : { kind: 'photo', uri, width: info.width, height: info.height };
}

// 2. shrink to max 1600px on the long side, as a JPEG
export async function shrink(photo: Photo, maxSide = MAX_SIDE): Promise<Photo> {
  const longSide = Math.max(photo.width, photo.height);
  const context = ImageManipulator.manipulate(photo.uri);
  if (longSide > maxSide) {
    context.resize(photo.width >= photo.height ? { width: maxSide } : { height: maxSide });
  }
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ compress: 0.8, format: SaveFormat.JPEG });
  return { uri: saved.uri, width: saved.width, height: saved.height };
}

// 2b. a video's first frame, as a small JPEG (the bubble shows it)
export async function videoThumb(uri: string): Promise<Photo> {
  const frame = await getThumbnailAsync(uri, { time: 0, quality: 0.8 });
  return shrink({ uri: frame.uri, width: frame.width, height: frame.height }, 800);
}

// 3. upload a file into the house's folder; gives back where it's stored
const TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  mov: 'video/quicktime',
  mp4: 'video/mp4',
  m4a: 'audio/mp4',
};

export async function uploadFile(householdId: string, uri: string) {
  const found = uri.split('?')[0].split('.').pop()?.toLowerCase() ?? '';
  const ext = TYPES[found] ? found : 'jpg';
  const path = `${householdId}/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`;
  const data = await (await fetch(uri)).arrayBuffer();
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, data, { contentType: TYPES[ext] });
  return error ? null : path;
}

export const uploadPhoto = (householdId: string, photo: Photo) =>
  uploadFile(householdId, photo.uri);

// 4. a link to show/play a file. Links are remembered until they're close
//    to running out, so scrolling the chat doesn't ask for new ones every time.
const links = new Map<string, { url: string; until: number }>();

export async function photoLink(path: string) {
  const saved = links.get(path);
  if (saved && saved.until > Date.now() + 5 * 60 * 1000) return saved.url;
  const { data } = await supabase.storage.from(BUCKET).createSignedUrl(path, LINK_LASTS);
  if (!data) return null;
  links.set(path, { url: data.signedUrl, until: Date.now() + LINK_LASTS * 1000 });
  return data.signedUrl;
}
export const mediaLink = photoLink;

// 5. delete my files (when I unsend the message)
export async function deletePhoto(...paths: (string | null | undefined)[]) {
  const real = paths.filter((p): p is string => !!p);
  if (!real.length) return;
  real.forEach((p) => links.delete(p));
  await supabase.storage.from(BUCKET).remove(real);
}

// 5b. save a photo/video from the chat to my phone's Photos
export async function saveToPhotos(path: string): Promise<'saved' | 'denied' | 'failed'> {
  const perm = await MediaLibrary.requestPermissionsAsync(true); // "add only"
  if (!perm.granted) return 'denied';
  try {
    const url = await photoLink(path);
    if (!url) return 'failed';
    const folder = new Directory(Paths.cache, 'saving');
    if (!folder.exists) folder.create();
    const file = new File(folder, path.split('/').pop()!);
    if (file.exists) file.delete();
    await File.downloadFileAsync(url, file);
    await MediaLibrary.saveToLibraryAsync(file.uri);
    file.delete();
    return 'saved';
  } catch {
    return 'failed';
  }
}

// 6. "0:07", "1:23"
export function clock(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
