import { Image, Text, View } from 'react-native';
import type {
  AudiogramCardBlock,
  BentoShowcaseBlock,
  BrandMoodboardBlock,
  CodeCinemaBlock,
  DeviceMockupBlock,
  HotspotTourBlock,
  Product360Block,
  SocialPostCardBlock,
  StoryboardComicBlock,
  VectorSceneBlock,
  VideoAbSyncBlock,
  VoiceDispatchBlock,
  XrayRevealBlock,
} from '@ai-news/schemas';
import { styles } from './styles';

const MEDIA_IMAGE_STYLE = { width: '100%', height: 180, borderRadius: 8 } as const;

/**
 * Mobile native renderers for the 13 rich multimedia blocks.
 */

export function BentoShowcaseBlockItem({ block }: { block: BentoShowcaseBlock }) {
  const data = block.data;
  return (
    <View style={styles.intelCard}>
      {data.title ? <Text style={styles.intelTitle}>{data.title}</Text> : null}
      {data.subtitle ? <Text style={styles.intelText}>{data.subtitle}</Text> : null}
      {(data.tiles ?? []).map((tile) => (
        <View key={tile.id} style={styles.intelListItem}>
          <Text style={styles.intelMeta}>
            {tile.badge ? `[${tile.badge}] ` : ''}
            {tile.title}
            {tile.statValue ? ` — ${tile.statValue}` : ''}
          </Text>
          {tile.mediaUrl && tile.mediaKind === 'image' ? (
            <Image
              source={{ uri: tile.mediaUrl }}
              style={MEDIA_IMAGE_STYLE}
              resizeMode="cover"
              alt={tile.altText ?? tile.title}
            />
          ) : null}
          {tile.caption ? <Text style={styles.intelText}>{tile.caption}</Text> : null}
        </View>
      ))}
      {data.sourceAttribution ? (
        <Text style={styles.sourceFootnote}>Source: {data.sourceAttribution}</Text>
      ) : null}
    </View>
  );
}

export function HotspotTourBlockItem({ block }: { block: HotspotTourBlock }) {
  const data = block.data;
  return (
    <View style={styles.intelCard}>
      {data.title ? <Text style={styles.intelTitle}>{data.title}</Text> : null}
      <Image
        source={{ uri: data.imageUrl }}
        style={MEDIA_IMAGE_STYLE}
        resizeMode="cover"
        alt={data.altText}
      />
      {(data.stops ?? []).map((stop, idx) => (
        <View key={stop.id} style={styles.intelListItem}>
          <Text style={styles.intelMeta}>
            {idx + 1}. {stop.label}
          </Text>
          <Text style={styles.intelText}>{stop.summary}</Text>
        </View>
      ))}
      {data.sourceAttribution ? (
        <Text style={styles.sourceFootnote}>Source: {data.sourceAttribution}</Text>
      ) : null}
    </View>
  );
}

export function Product360BlockItem({ block }: { block: Product360Block }) {
  const data = block.data;
  const hero = data.frames?.[0];
  return (
    <View style={styles.intelCard}>
      {data.title ? <Text style={styles.intelTitle}>{data.title}</Text> : null}
      {hero ? (
        <Image
          source={{ uri: hero.imageUrl }}
          style={MEDIA_IMAGE_STYLE}
          resizeMode="cover"
          alt={hero.angleLabel ?? `${hero.angleDeg} degree view`}
        />
      ) : null}
      {(data.frames ?? []).map((frame) => (
        <View key={frame.id} style={styles.intelListItem}>
          <Text style={styles.intelMeta}>
            {frame.angleDeg}° {frame.angleLabel ?? ''}
          </Text>
          {frame.hotspotTitle ? (
            <Text style={styles.intelText}>
              {frame.hotspotTitle}: {frame.hotspotNote ?? ''}
            </Text>
          ) : null}
        </View>
      ))}
      {data.sourceAttribution ? (
        <Text style={styles.sourceFootnote}>Source: {data.sourceAttribution}</Text>
      ) : null}
    </View>
  );
}

export function XrayRevealBlockItem({ block }: { block: XrayRevealBlock }) {
  const data = block.data;
  return (
    <View style={styles.intelCard}>
      {data.title ? <Text style={styles.intelTitle}>{data.title}</Text> : null}
      {(data.layers ?? []).map((layer, idx) => (
        <View key={layer.id} style={styles.intelListItem}>
          <Text style={styles.intelMeta}>
            Layer {idx + 1}: {layer.label}
          </Text>
          <Image
            source={{ uri: layer.imageUrl }}
            style={MEDIA_IMAGE_STYLE}
            resizeMode="cover"
            alt={layer.altText}
          />
          {layer.description ? <Text style={styles.intelText}>{layer.description}</Text> : null}
        </View>
      ))}
      {data.sourceAttribution ? (
        <Text style={styles.sourceFootnote}>Source: {data.sourceAttribution}</Text>
      ) : null}
    </View>
  );
}

export function AudiogramCardBlockItem({ block }: { block: AudiogramCardBlock }) {
  const data = block.data;
  return (
    <View style={styles.intelCard}>
      <Text style={styles.intelTitle}>{data.title}</Text>
      <Text style={styles.intelMeta}>
        {data.speaker}
        {data.speakerRole ? ` · ${data.speakerRole}` : ''}
      </Text>
      {(data.captions ?? []).map((cap, idx) => (
        <View key={idx} style={styles.intelListItem}>
          <Text style={styles.intelText}>“{cap.text}”</Text>
        </View>
      ))}
      {data.sourceAttribution ? (
        <Text style={styles.sourceFootnote}>Source: {data.sourceAttribution}</Text>
      ) : null}
    </View>
  );
}

export function VideoAbSyncBlockItem({ block }: { block: VideoAbSyncBlock }) {
  const data = block.data;
  return (
    <View style={styles.intelCard}>
      {data.title ? <Text style={styles.intelTitle}>{data.title}</Text> : null}
      {(data.clips ?? []).map((clip) => (
        <View key={clip.id} style={styles.intelListItem}>
          <Text style={styles.intelMeta}>
            {clip.label} {clip.badge ? `(${clip.badge})` : ''}
          </Text>
          {clip.posterUrl ? (
            <Image
              source={{ uri: clip.posterUrl }}
              style={MEDIA_IMAGE_STYLE}
              resizeMode="cover"
              alt={clip.label}
            />
          ) : null}
          {clip.metricNote ? <Text style={styles.intelText}>{clip.metricNote}</Text> : null}
        </View>
      ))}
      {data.sourceAttribution ? (
        <Text style={styles.sourceFootnote}>Source: {data.sourceAttribution}</Text>
      ) : null}
    </View>
  );
}

export function VoiceDispatchBlockItem({ block }: { block: VoiceDispatchBlock }) {
  const data = block.data;
  return (
    <View style={styles.intelCard}>
      {data.title ? <Text style={styles.intelTitle}>{data.title}</Text> : null}
      {(data.notes ?? []).map((note) => (
        <View key={note.id} style={styles.intelListItem}>
          <Text style={styles.intelMeta}>
            {note.speaker} ({note.durationLabel})
          </Text>
          <Text style={styles.intelText}>“{note.quote}”</Text>
          {note.summary ? <Text style={styles.intelText}>{note.summary}</Text> : null}
        </View>
      ))}
      {data.sourceAttribution ? (
        <Text style={styles.sourceFootnote}>Source: {data.sourceAttribution}</Text>
      ) : null}
    </View>
  );
}

export function CodeCinemaBlockItem({ block }: { block: CodeCinemaBlock }) {
  const data = block.data;
  return (
    <View style={styles.intelCard}>
      {data.title ? <Text style={styles.intelTitle}>{data.title}</Text> : null}
      <Text style={styles.intelMeta}>{data.filename ?? `snippet.${data.language}`}</Text>
      {(data.scenes ?? []).map((scene, idx) => (
        <View key={scene.id} style={styles.intelListItem}>
          <Text style={styles.intelMeta}>
            {idx + 1}. {scene.label}
          </Text>
          <Text style={styles.intelText}>{scene.narration}</Text>
          <Text style={styles.intelText}>{scene.code}</Text>
        </View>
      ))}
      {data.sourceAttribution ? (
        <Text style={styles.sourceFootnote}>Source: {data.sourceAttribution}</Text>
      ) : null}
    </View>
  );
}

export function DeviceMockupBlockItem({ block }: { block: DeviceMockupBlock }) {
  const data = block.data;
  return (
    <View style={styles.intelCard}>
      {data.title ? <Text style={styles.intelTitle}>{data.title}</Text> : null}
      <Image
        source={{ uri: data.screenImageUrl }}
        style={MEDIA_IMAGE_STYLE}
        resizeMode="cover"
        alt={data.altText}
      />
      {(data.hotspots ?? []).map((spot) => (
        <View key={spot.step} style={styles.intelListItem}>
          <Text style={styles.intelMeta}>
            {spot.step}. {spot.label}
          </Text>
          <Text style={styles.intelText}>{spot.detail}</Text>
        </View>
      ))}
      {data.sourceAttribution ? (
        <Text style={styles.sourceFootnote}>Source: {data.sourceAttribution}</Text>
      ) : null}
    </View>
  );
}

export function SocialPostCardBlockItem({ block }: { block: SocialPostCardBlock }) {
  const data = block.data;
  return (
    <View style={styles.intelCard}>
      {data.title ? <Text style={styles.intelTitle}>{data.title}</Text> : null}
      {(data.posts ?? []).map((post) => (
        <View key={post.id} style={styles.intelListItem}>
          <Text style={styles.intelMeta}>
            {post.authorName} ({post.handle}) · {post.postedAt}
          </Text>
          <Text style={styles.intelText}>{post.body}</Text>
        </View>
      ))}
      {data.sourceAttribution ? (
        <Text style={styles.sourceFootnote}>Source: {data.sourceAttribution}</Text>
      ) : null}
    </View>
  );
}

export function StoryboardComicBlockItem({ block }: { block: StoryboardComicBlock }) {
  const data = block.data;
  return (
    <View style={styles.intelCard}>
      {data.title ? <Text style={styles.intelTitle}>{data.title}</Text> : null}
      {(data.panels ?? []).map((panel) => (
        <View key={panel.id} style={styles.intelListItem}>
          <Text style={styles.intelMeta}>Panel {panel.panelNumber}</Text>
          <Image
            source={{ uri: panel.imageUrl }}
            style={MEDIA_IMAGE_STYLE}
            resizeMode="cover"
            alt={panel.altText}
          />
          <Text style={styles.intelText}>{panel.narratorBox}</Text>
        </View>
      ))}
      {data.sourceAttribution ? (
        <Text style={styles.sourceFootnote}>Source: {data.sourceAttribution}</Text>
      ) : null}
    </View>
  );
}

export function BrandMoodboardBlockItem({ block }: { block: BrandMoodboardBlock }) {
  const data = block.data;
  return (
    <View style={styles.intelCard}>
      <Text style={styles.intelTitle}>{data.brandName}</Text>
      {data.tagline ? <Text style={styles.intelText}>{data.tagline}</Text> : null}
      {(data.swatches ?? []).map((sw, idx) => (
        <View key={`${sw.name}-${idx}`} style={styles.intelListItem}>
          <Text style={styles.intelMeta}>
            {sw.name}: {sw.hex}
          </Text>
          <Text style={styles.intelText}>{sw.role}</Text>
        </View>
      ))}
      {data.sourceAttribution ? (
        <Text style={styles.sourceFootnote}>Source: {data.sourceAttribution}</Text>
      ) : null}
    </View>
  );
}

export function VectorSceneBlockItem({ block }: { block: VectorSceneBlock }) {
  const data = block.data;
  return (
    <View style={styles.intelCard}>
      {data.title ? <Text style={styles.intelTitle}>{data.title}</Text> : null}
      {(data.layers ?? []).map((layer) => (
        <View key={layer.id} style={styles.intelListItem}>
          <Text style={styles.intelMeta}>
            {layer.label} ({layer.shape})
          </Text>
          {layer.metric ? <Text style={styles.intelText}>{layer.metric}</Text> : null}
        </View>
      ))}
      {data.sourceAttribution ? (
        <Text style={styles.sourceFootnote}>Source: {data.sourceAttribution}</Text>
      ) : null}
    </View>
  );
}
