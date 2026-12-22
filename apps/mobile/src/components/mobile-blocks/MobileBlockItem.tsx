import type { StoryBlock } from '@ai-news/schemas';
import {
  HeadingBlockItem,
  ParagraphBlockItem,
  SummaryBlockItem,
  QuoteBlockItem,
  CalloutBlockItem,
} from './MobileTextBlocks';
import { VideoBlockItem, AudioBlockItem } from './MobileMediaBlocks';
import {
  ChartBlockItem,
  TimelineBlockItem,
  MapBlockItem,
  Map3DBlockItem,
  GeoStoryBlockItem,
  CustomBlockItem,
  StatisticBlockItem,
  TableBlockItem,
  UncertaintyBlockItem,
  SensitivityBlockItem,
  PredictionLeaderboardBlockItem,
  WhatIfBlockItem,
  CorrelationBlockItem,
  QuizBlockItem,
} from './MobileDataBlocks';
import {
  SourceBlockItem,
  EntityBlockItem,
  WhatChangedBlockItem,
  KnowledgeGraphBlockItem,
} from './MobileEntityBlocks';
import {
  EvidenceBlockItem,
  PerspectiveBlockItem,
  InterviewBlockItem,
  LiveDataBlockItem,
  FactCheckBlockItem,
  DataExplorerBlockItem,
  RankingBlockItem,
  CalculatorBlockItem,
  FinancialBlockItem,
  ElectionBlockItem,
  DisasterBlockItem,
  ScienceBlockItem,
  AnnotatedImageBlockItem,
  VideoGalleryBlockItem,
  PodcastBlockItem,
  WaveformBlockItem,
  TranscriptBlockItem,
  DatasetBlockItem,
} from './MobileIntelligenceBlocks';
import {
  ImageBlockItem,
  GalleryBlockItem,
  ImageDiffBlockItem,
  SlideDeckBlockItem,
  EmbedBlockItem,
  DiagramBlockItem,
  FlowBlockItem,
  AnimatedMapBlockItem,
} from './MobileVisualBlocks';
import {
  CitationBlockItem,
  RelatedStoriesBlockItem,
  ComparisonBlockItem,
  PollBlockItem,
  LiveTickerBlockItem,
  DocumentViewerBlockItem,
  LiveCommentsBlockItem,
} from './MobileContextBlocks';
import {
  AnimatedComparisonBlockItem,
  AnimatedProcessBlockItem,
  AnomalyBlockItem,
  BarChartRaceBlockItem,
  CardFlipDeckBlockItem,
  CountdownMilestoneBlockItem,
  KineticMetricsBlockItem,
  KineticTypographyBlockItem,
  LivePulseFeedBlockItem,
  MotionChartBlockItem,
  NetworkGraphBlockItem,
  OrbitalConstellationBlockItem,
  RegressionBlockItem,
  SandboxBlockItem,
  SankeyBlockItem,
  Scene3DBlockItem,
  ScrollyBlockItem,
  SurveyResultsBlockItem,
  TreemapBlockItem,
} from './MobileAdvancedBlocks';
import {
  AudiogramCardBlockItem,
  BentoShowcaseBlockItem,
  BrandMoodboardBlockItem,
  CodeCinemaBlockItem,
  DeviceMockupBlockItem,
  HotspotTourBlockItem,
  Product360BlockItem,
  SocialPostCardBlockItem,
  StoryboardComicBlockItem,
  VectorSceneBlockItem,
  VideoAbSyncBlockItem,
  VoiceDispatchBlockItem,
  XrayRevealBlockItem,
} from './MobileRichMediaBlocks';

export interface MobileBlockItemProps {
  block: StoryBlock;
  /** Parent story id — required by blocks that talk to the server. */
  storyId?: string;
}

export function MobileBlockItem({ block, storyId }: MobileBlockItemProps) {
  switch (block.blockType) {
    case 'heading':
      return <HeadingBlockItem block={block} />;
    case 'paragraph':
      return <ParagraphBlockItem block={block} />;
    case 'summary':
      return <SummaryBlockItem block={block} />;
    case 'quote':
      return <QuoteBlockItem block={block} />;
    case 'callout':
      return <CalloutBlockItem block={block} />;
    case 'video':
      return <VideoBlockItem block={block} />;
    case 'audio':
      return <AudioBlockItem block={block} />;
    case 'chart':
      return <ChartBlockItem block={block} />;
    case 'timeline':
      return <TimelineBlockItem block={block} />;
    case 'map':
      return <MapBlockItem block={block} />;
    case 'map_3d':
      return <Map3DBlockItem block={block} />;
    case 'geo_story':
      return <GeoStoryBlockItem block={block} />;
    case 'statistic':
      return <StatisticBlockItem block={block} />;
    case 'table':
      return <TableBlockItem block={block} />;
    case 'source':
      return <SourceBlockItem block={block} />;
    case 'entity':
      return <EntityBlockItem block={block} />;
    case 'what_changed':
      return <WhatChangedBlockItem block={block} />;
    case 'evidence':
      return <EvidenceBlockItem block={block} />;
    case 'perspective':
      return <PerspectiveBlockItem block={block} />;
    case 'interview':
      return <InterviewBlockItem block={block} />;
    case 'live_data':
      return <LiveDataBlockItem block={block} />;
    case 'fact_check':
      return <FactCheckBlockItem block={block} />;
    case 'data_explorer':
      return <DataExplorerBlockItem block={block} />;
    case 'ranking':
      return <RankingBlockItem block={block} />;
    case 'uncertainty':
      return <UncertaintyBlockItem block={block} />;
    case 'sensitivity':
      return <SensitivityBlockItem block={block} />;
    case 'prediction_leaderboard':
      return <PredictionLeaderboardBlockItem block={block} />;
    case 'what_if':
      return <WhatIfBlockItem block={block} />;
    case 'correlation':
      return <CorrelationBlockItem block={block} />;
    case 'quiz':
      return <QuizBlockItem block={block} />;
    case 'knowledge_graph':
      return <KnowledgeGraphBlockItem block={block} />;
    case 'calculator':
      return <CalculatorBlockItem block={block} />;
    case 'financial':
      return <FinancialBlockItem block={block} />;
    case 'election':
      return <ElectionBlockItem block={block} />;
    case 'disaster':
      return <DisasterBlockItem block={block} />;
    case 'science':
      return <ScienceBlockItem block={block} />;
    case 'annotated_image':
      return <AnnotatedImageBlockItem block={block} />;
    case 'video_gallery':
      return <VideoGalleryBlockItem block={block} />;
    case 'podcast':
      return <PodcastBlockItem block={block} />;
    case 'waveform':
      return <WaveformBlockItem block={block} />;
    case 'transcript':
      return <TranscriptBlockItem block={block} />;
    case 'dataset':
      return <DatasetBlockItem block={block} />;
    case 'image':
      return <ImageBlockItem block={block} />;
    case 'gallery':
      return <GalleryBlockItem block={block} />;
    case 'image_diff':
      return <ImageDiffBlockItem block={block} />;
    case 'slide_deck':
      return <SlideDeckBlockItem block={block} />;
    case 'embed':
      return <EmbedBlockItem block={block} />;
    case 'diagram':
      return <DiagramBlockItem block={block} />;
    case 'flow':
      return <FlowBlockItem block={block} />;
    case 'animated_map':
      return <AnimatedMapBlockItem block={block} />;
    case 'citation':
      return <CitationBlockItem block={block} />;
    case 'related_stories':
      return <RelatedStoriesBlockItem block={block} />;
    case 'comparison':
      return <ComparisonBlockItem block={block} />;
    case 'poll':
      return <PollBlockItem block={block} storyId={storyId} />;
    case 'live_ticker':
      return <LiveTickerBlockItem block={block} />;
    case 'document_viewer':
      return <DocumentViewerBlockItem block={block} />;
    case 'live_comments':
      return <LiveCommentsBlockItem block={block} storyId={storyId} />;
    case 'sankey':
      return <SankeyBlockItem block={block} />;
    case 'treemap':
      return <TreemapBlockItem block={block} />;
    case 'network_graph':
      return <NetworkGraphBlockItem block={block} />;
    case 'regression':
      return <RegressionBlockItem block={block} />;
    case 'anomaly':
      return <AnomalyBlockItem block={block} />;
    case 'survey_results':
      return <SurveyResultsBlockItem block={block} />;
    case 'scrolly':
      return <ScrollyBlockItem block={block} />;
    case 'motion_chart':
      return <MotionChartBlockItem block={block} />;
    case 'bar_chart_race':
      return <BarChartRaceBlockItem block={block} />;
    case 'kinetic_metrics':
      return <KineticMetricsBlockItem block={block} />;
    case 'kinetic_typography':
      return <KineticTypographyBlockItem block={block} />;
    case 'animated_process':
      return <AnimatedProcessBlockItem block={block} />;
    case 'animated_comparison':
      return <AnimatedComparisonBlockItem block={block} />;
    case 'live_pulse_feed':
      return <LivePulseFeedBlockItem block={block} />;
    case 'countdown_milestone':
      return <CountdownMilestoneBlockItem block={block} />;
    case 'card_flip_deck':
      return <CardFlipDeckBlockItem block={block} />;
    case 'orbital_constellation':
      return <OrbitalConstellationBlockItem block={block} />;
    case 'bento_showcase':
      return <BentoShowcaseBlockItem block={block} />;
    case 'hotspot_tour':
      return <HotspotTourBlockItem block={block} />;
    case 'product_360':
      return <Product360BlockItem block={block} />;
    case 'xray_reveal':
      return <XrayRevealBlockItem block={block} />;
    case 'audiogram_card':
      return <AudiogramCardBlockItem block={block} />;
    case 'video_ab_sync':
      return <VideoAbSyncBlockItem block={block} />;
    case 'voice_dispatch':
      return <VoiceDispatchBlockItem block={block} />;
    case 'code_cinema':
      return <CodeCinemaBlockItem block={block} />;
    case 'device_mockup':
      return <DeviceMockupBlockItem block={block} />;
    case 'social_post_card':
      return <SocialPostCardBlockItem block={block} />;
    case 'storyboard_comic':
      return <StoryboardComicBlockItem block={block} />;
    case 'brand_moodboard':
      return <BrandMoodboardBlockItem block={block} />;
    case 'vector_scene':
      return <VectorSceneBlockItem block={block} />;
    case 'sandbox':
      return <SandboxBlockItem block={block} />;
    case 'custom_block':
      return <CustomBlockItem block={block} />;
    case 'scene_3d':
      return <Scene3DBlockItem block={block} />;
    default:
      return null;
  }
}
