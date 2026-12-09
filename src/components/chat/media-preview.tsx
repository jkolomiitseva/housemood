/*
  Before photos or videos are sent: see them big, add a caption, send.
  Like WhatsApp.
  - Picked several (up to 30)? A row of little previews at the bottom: tap
    one to look at it, 🗑 at the top takes the one you're looking at out.
  - Videos play on a loop.
  - Pull down (or ✕) to change your mind.
  - The caption goes with the first one.
  PreviewView is the screen itself, so the camera can show it in place
  right after you take something.
*/
import { Image } from 'expo-image';
import { SymbolView } from 'expo-symbols';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SwipeToClose } from '@/components/ui/swipe-to-close';
import { ThemedText } from '@/components/ui/themed-text';
import { Fonts, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { clock, type Media } from '@/lib/photos';

type Props = {
  items: Media[] | null; // null = closed
  startCaption: string; // whatever was already typed in the chat box
  onCancel: () => void;
  onSend: (items: Media[], caption: string) => void;
};

export function MediaPreview({ items, ...rest }: Props) {
  return (
    <Modal
      visible={items !== null}
      transparent
      animationType="slide"
      onRequestClose={rest.onCancel}>
      {items && <PreviewView items={items} {...rest} />}
    </Modal>
  );
}

export function PreviewView({ items, startCaption, onCancel, onSend }: Props & { items: Media[] }) {
  const theme = useTheme();
  const [caption, setCaption] = useState(startCaption);
  const [list, setList] = useState(items);
  const [index, setIndex] = useState(0);
  const current = list[Math.min(index, list.length - 1)];

  // 1. take the one you're looking at out (the last one out = never mind)
  function remove() {
    if (list.length === 1) return onCancel();
    setList((l) => l.filter((_, i) => i !== index));
    setIndex((i) => Math.max(0, i - 1));
  }

  return (
    <SwipeToClose onClose={onCancel}>
      <View style={styles.screen}>
        <SafeAreaView style={styles.flex} edges={['top', 'bottom']}>
          {/* 2. ✕, how long the video is, 🗑 */}
          <View style={styles.top}>
            <Pressable onPress={onCancel} hitSlop={12} style={styles.round}>
              <SymbolView name="xmark" size={17} tintColor="#fff" />
            </Pressable>
            <ThemedText type="smallBold" style={styles.topText}>
              {list.length > 1
                ? `${index + 1} of ${list.length}`
                : current.kind === 'video' && current.durationMs > 0
                  ? clock(current.durationMs)
                  : ''}
            </ThemedText>
            {list.length > 1 ? (
              <Pressable onPress={remove} hitSlop={12} style={styles.round}>
                <SymbolView name="trash" size={16} tintColor="#fff" />
              </Pressable>
            ) : (
              <View style={styles.round} />
            )}
          </View>

          {/* 3. the photo or the video, big */}
          {current.kind === 'photo' ? (
            <Image source={{ uri: current.uri }} style={styles.flex} contentFit="contain" />
          ) : (
            <LoopingVideo key={current.uri} uri={current.uri} />
          )}

          {/* 4. all of them, small (only when there's more than one) */}
          {list.length > 1 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.strip}>
              {list.map((m, i) => (
                <Pressable key={m.uri} onPress={() => setIndex(i)}>
                  <Image
                    source={{ uri: m.uri }}
                    style={[styles.thumb, i === index && { borderColor: theme.accent }]}
                    contentFit="cover"
                  />
                  {m.kind === 'video' && (
                    <SymbolView
                      name="video.fill"
                      size={10}
                      tintColor="#fff"
                      style={styles.thumbIcon}
                    />
                  )}
                </Pressable>
              ))}
            </ScrollView>
          )}

          {/* 5. caption + send, above the keyboard */}
          <KeyboardAvoidingView behavior="padding">
            <View style={styles.bar}>
              <TextInput
                value={caption}
                onChangeText={setCaption}
                placeholder="Add a caption…"
                placeholderTextColor="rgba(255,255,255,0.5)"
                style={styles.input}
                multiline
                maxLength={1000}
              />
              <Pressable onPress={() => onSend(list, caption.trim())} hitSlop={8}>
                <View style={[styles.send, { backgroundColor: theme.accent }]}>
                  <SymbolView name="arrow.up" size={18} weight="bold" tintColor="#fff" />
                  {list.length > 1 && (
                    <View style={styles.count}>
                      <ThemedText style={[styles.countText, { color: theme.accent }]}>
                        {list.length}
                      </ThemedText>
                    </View>
                  )}
                </View>
              </Pressable>
            </View>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </View>
    </SwipeToClose>
  );
}

function LoopingVideo({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.play();
  });
  return <VideoView player={player} style={styles.flex} contentFit="contain" nativeControls />;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000' },
  flex: { flex: 1 },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.three,
    marginBottom: Spacing.two,
  },
  topText: { color: '#fff', fontFamily: Fonts.rounded },
  round: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.15)',
  },
  strip: { gap: 6, paddingHorizontal: Spacing.three, paddingTop: Spacing.three },
  thumb: { width: 52, height: 52, borderRadius: 10, borderWidth: 2, borderColor: 'transparent' },
  thumbIcon: { position: 'absolute', left: 6, bottom: 6, width: 12, height: 12 },
  bar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: Spacing.two,
    margin: Spacing.three,
    paddingLeft: Spacing.three,
    paddingRight: 4,
    paddingVertical: 4,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  input: { flex: 1, color: '#fff', fontSize: 16, maxHeight: 100, paddingVertical: 8 },
  send: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  count: {
    position: 'absolute',
    top: -6,
    right: -6,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  countText: { fontSize: 11, lineHeight: 14, fontWeight: '700', fontFamily: Fonts.rounded },
});
