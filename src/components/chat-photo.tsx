/*
  A photo inside a chat bubble. It has the right shape right away (we saved
  its size with the message) and fills in once the photo loads. Photos are
  private, so it first asks for a short-lived link (see lib/photos.ts).
  Can also show a photo that's still on this phone (while it's sending).
  PhotoThumb is the little square version for the house info photo grid.
*/
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { useTheme } from '@/hooks/use-theme';
import { photoLink } from '@/lib/photos';

const MAX_W = 240;
const MAX_H = 320;
const MIN_H = 120;

type Props = {
  path?: string | null; // stored photo
  localUri?: string; // or a photo still on this phone
  width: number | null;
  height: number | null;
  sending?: boolean;
};

// 1. the bubble's size: 240 wide, tall or short like the photo (within limits)
export function photoSize(width: number | null, height: number | null) {
  const ratio = width && height ? height / width : 0.75;
  return { width: MAX_W, height: Math.min(MAX_H, Math.max(MIN_H, MAX_W * ratio)) };
}

// 2. get a link for a stored photo
export function usePhotoLink(path: string | null | undefined, localUri?: string) {
  const [url, setUrl] = useState<string | null>(localUri ?? null);
  useEffect(() => {
    if (!path) return;
    let alive = true;
    photoLink(path).then((link) => alive && setUrl(link));
    return () => {
      alive = false;
    };
  }, [path]);
  return url;
}

export function ChatPhoto({ path, localUri, width, height, sending }: Props) {
  const theme = useTheme();
  const url = usePhotoLink(path, localUri);

  const size = photoSize(width, height);
  return (
    <View style={[styles.box, size, { backgroundColor: theme.backgroundElement }]}>
      {url && (
        <Image
          source={{ uri: url, cacheKey: path ?? undefined }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={150}
          cachePolicy="memory-disk"
        />
      )}
      {/* 3. a spinner on top while it's still sending */}
      {sending && (
        <View style={[StyleSheet.absoluteFill, styles.sending]}>
          <ActivityIndicator color="#fff" />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: 14, overflow: 'hidden' },
  sending: { backgroundColor: 'rgba(0,0,0,0.3)', alignItems: 'center', justifyContent: 'center' },
});

// 4. a square thumbnail (house info photo grid)
export function PhotoThumb({ path, size }: { path: string; size: number }) {
  const theme = useTheme();
  const url = usePhotoLink(path);
  return (
    <View style={{ width: size, height: size, backgroundColor: theme.backgroundElement }}>
      {url && (
        <Image
          source={{ uri: url, cacheKey: path }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={150}
          cachePolicy="memory-disk"
        />
      )}
    </View>
  );
}
