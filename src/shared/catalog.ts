export interface VoicePreset {
  id: string;
  name: string;
  geminiVoice: 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr' | 'Aoede' | 'Leda' | 'Orus';
  category:
    | 'Male'
    | 'Female'
    | 'Narrator'
    | 'Deep Cinematic'
    | 'Soft Emotional'
    | 'Energetic'
    | 'Villain'
    | 'Conversational';
  defaultStyle: string;
  description: string;
  modelTier: 'standard' | 'expressive';
}

export interface VideoEngineSpec {
  id: 'gemini-omni-1.2-flash' | 'ffmpeg-cinema-reel';
  name: string;
  shortLabel: string;
  description: string;
  requiresPaidKey: boolean;
  pricingNote: string;
  supportsTextToVideo: boolean;
  supportsImageToVideo: boolean;
  supportsExtension: boolean;
  maxSceneSec: number;
  defaultSceneSec: number;
  availableResolutions: Array<'360p' | '720p' | '1080p'>;
}

export interface LanguageOption {
  code: string;
  label: string;
  sampleLine: string;
}

export const BUILTIN_VOICES: VoicePreset[] = [
  {
    id: 'vyra-narrator-warm',
    name: 'Arjun (Storyteller)',
    geminiVoice: 'Charon',
    category: 'Narrator',
    defaultStyle: 'Warm, grounded documentary narrator with measured pacing and gentle wonder',
    description: 'Ideal for folklore, grandma stories, mythology, and documentaries.',
    modelTier: 'standard',
  },
  {
    id: 'vyra-narrator-deep',
    name: 'Marcus (Deep Cinema)',
    geminiVoice: 'Fenrir',
    category: 'Deep Cinematic',
    defaultStyle: 'Deep, resonant cinematic movie trailer narrator with commanding gravity',
    description: 'Rich low-register narration for epics, horror, and action trailers.',
    modelTier: 'standard',
  },
  {
    id: 'vyra-female-soft',
    name: 'Meera (Soft Emotional)',
    geminiVoice: 'Aoede',
    category: 'Soft Emotional',
    defaultStyle: 'Tender, intimate, emotionally expressive voice with natural warmth',
    description: 'Suited for romance, heartfelt dramas, and reflective monologues.',
    modelTier: 'expressive',
  },
  {
    id: 'vyra-female-lead',
    name: 'Kira (Clear Lead)',
    geminiVoice: 'Kore',
    category: 'Female',
    defaultStyle: 'Clear, poised, expressive leading actress voice',
    description: 'Versatile heroine, explainer host, and modern dialogue voice.',
    modelTier: 'standard',
  },
  {
    id: 'vyra-male-lead',
    name: 'Dev (Natural Male)',
    geminiVoice: 'Orus',
    category: 'Male',
    defaultStyle: 'Calm, confident, natural male voice with crisp articulation',
    description: 'Strong everyday male lead for dramas, documentaries, and ads.',
    modelTier: 'standard',
  },
  {
    id: 'vyra-energetic-youth',
    name: 'Zayn (Energetic)',
    geminiVoice: 'Puck',
    category: 'Energetic',
    defaultStyle: 'Bright, upbeat, fast-moving energetic voice full of enthusiasm',
    description: 'Great for anime heroes, commercials, shorts, and educational videos.',
    modelTier: 'standard',
  },
  {
    id: 'vyra-female-conversational',
    name: 'Tara (Conversational)',
    geminiVoice: 'Zephyr',
    category: 'Conversational',
    defaultStyle: 'Relaxed, friendly, everyday conversational speaking tone',
    description: 'Natural voice for podcasts, social stories, and casual dialogue.',
    modelTier: 'standard',
  },
  {
    id: 'vyra-female-gentle',
    name: 'Nila (Gentle Tale)',
    geminiVoice: 'Leda',
    category: 'Soft Emotional',
    defaultStyle: 'Soft, soothing storybook voice like a comforting evening tale',
    description: 'Wonderful for bedtime folklore, illustrated tales, and calm narration.',
    modelTier: 'standard',
  },
  {
    id: 'vyra-villain-dark',
    name: 'Vektor (Villain)',
    geminiVoice: 'Fenrir',
    category: 'Villain',
    defaultStyle: 'Cold, slow, menacing whispered-authority antagonist tone with subtle tension',
    description: 'Dark antagonist delivery for horror, fantasy battles, and thrillers.',
    modelTier: 'expressive',
  },
  {
    id: 'vyra-elder-wise',
    name: 'Paati / Elder (Wisdom)',
    geminiVoice: 'Aoede',
    category: 'Narrator',
    defaultStyle: 'Warm, patient elder storyteller speaking with affectionate wisdom and soft pauses',
    description: 'Classic grandmother and folklore elder storytelling cadence.',
    modelTier: 'expressive',
  },
  {
    id: 'vyra-male-conversational',
    name: 'Rohan (Friendly)',
    geminiVoice: 'Puck',
    category: 'Conversational',
    defaultStyle: 'Easygoing, relatable, friendly conversational storyteller',
    description: 'Natural dialogue voice for slice-of-life, ads, and vlogs.',
    modelTier: 'standard',
  },
  {
    id: 'vyra-heroine-fierce',
    name: 'Veda (Dramatic Lead)',
    geminiVoice: 'Kore',
    category: 'Deep Cinematic',
    defaultStyle: 'Determined, poised, dramatic cinema voice with crisp emotional weight',
    description: 'Powerful voice for fantasy queens, action leads, and mysteries.',
    modelTier: 'expressive',
  },
];

export const EMOTION_OPTIONS = [
  'Natural',
  'Warm & Nostalgic',
  'Joyful & Excited',
  'Soft & Emotional',
  'Suspenseful & Eerie',
  'Dramatic & Intense',
  'Calm & Educational',
  'Whispered',
  'Angry & Fierce',
  'Hopeful & Inspiring',
] as const;

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  {
    code: 'en-US',
    label: 'English',
    sampleLine: 'Under the lantern light, a quiet story began to unfold.',
  },
  {
    code: 'ta-IN',
    label: 'Tamil (தமிழ்)',
    sampleLine: 'விளக்கு வெளிச்சத்தில், அந்தப் பழைய கிராமத்துக் கதை தொடங்கியது.',
  },
  {
    code: 'ml-IN',
    label: 'Malayalam (മലയാളം)',
    sampleLine: 'വിളക്കുകളുടെ വെളിച്ചത്തിൽ ആ പഴയ കഥ വീണ്ടും ഉണർന്നു.',
  },
  {
    code: 'hi-IN',
    label: 'Hindi (हिन्दी)',
    sampleLine: 'लालटेन की धीमी रोशनी में एक पुरानी कहानी फिर से जाग उठी।',
  },
  {
    code: 'te-IN',
    label: 'Telugu (తెలుగు)',
    sampleLine: 'దీపపు వెలుగులో ఆ పాత గ్రామీణ కథ మొదలైంది.',
  },
  {
    code: 'kn-IN',
    label: 'Kannada (ಕನ್ನಡ)',
    sampleLine: 'ದೀಪದ ಬೆಳಕಿನಲ್ಲಿ ಆ ಹಳೆಯ ಕಥೆ ಮತ್ತೆ ಶುರುವಾಯಿತು.',
  },
  {
    code: 'es-ES',
    label: 'Spanish (Español)',
    sampleLine: 'Bajo la luz de las linternas, una historia silenciosa cobró vida.',
  },
  {
    code: 'fr-FR',
    label: 'French (Français)',
    sampleLine: 'Sous la lueur des lanternes, une ancienne histoire commença.',
  },
  {
    code: 'ja-JP',
    label: 'Japanese (日本語)',
    sampleLine: '灯りの下で、静かな物語がゆっくりと始まりました。',
  },
  {
    code: 'ko-KR',
    label: 'Korean (한국어)',
    sampleLine: '등불 아래에서 조용한 이야기가 시작되었습니다.',
  },
];

export const BUILTIN_THEMES = [
  'Folklore & Grandma Stories',
  'Romance & Emotional Drama',
  'Horror & Supernatural',
  'Fantasy & Mythology',
  'Anime & Manga',
  'Cinematic Realistic',
  'Cartoon & Illustrated',
  'Educational',
  'Advertisement',
  'Documentary',
  'Action & Adventure',
  'Custom Theme',
] as const;

export const VISUAL_STYLES = [
  'Cinematic Film (35mm)',
  'Warm Storybook Illustration',
  'Theatrical Anime',
  'Dark Atmospheric Horror',
  'Golden Hour Realism',
  'Painted Mythology',
  '2D Cartoon Animation',
  'Clean Editorial Documentary',
  'Sleek Commercial Product',
  'Moody Noir Monochrome',
] as const;

export const VIDEO_ENGINES: VideoEngineSpec[] = [
  {
    id: 'gemini-omni-1.2-flash',
    name: 'Gemini Omni Flash (Veo AI Video)',
    shortLabel: 'AI Motion Video',
    description:
      'True generative text-to-video, image-to-video, and multi-turn scene extension powered by Gemini Omni 1.2 Flash.',
    requiresPaidKey: true,
    pricingNote:
      'Requires a billing-enabled Gemini API key in Settings > Secrets. Billed per generated second of video by Google AI.',
    supportsTextToVideo: true,
    supportsImageToVideo: true,
    supportsExtension: true,
    maxSceneSec: 15,
    defaultSceneSec: 10,
    availableResolutions: ['360p', '720p', '1080p'],
  },
  {
    id: 'ffmpeg-cinema-reel',
    name: 'Studio Cinema Reel (Local FFmpeg)',
    shortLabel: 'Motion Reel (Free)',
    description:
      'Renders real downloadable H.264 MP4 scenes from your uploaded images, character references, and frames with smooth Ken Burns camera motion plus real Gemini AI voice narration mixed in.',
    requiresPaidKey: false,
    pricingNote:
      'Uses free-tier server FFmpeg rendering paired with Gemini Story Planning and Gemini AI TTS voices.',
    supportsTextToVideo: true,
    supportsImageToVideo: true,
    supportsExtension: false,
    maxSceneSec: 20,
    defaultSceneSec: 10,
    availableResolutions: ['360p', '720p', '1080p'],
  },
];

export const ASPECT_RATIOS = [
  { id: '16:9' as const, label: '16:9', hint: 'YouTube & Cinema', width: 1280, height: 720 },
  { id: '9:16' as const, label: '9:16', hint: 'Reels & Shorts', width: 720, height: 1280 },
  { id: '1:1' as const, label: '1:1', hint: 'Square Social', width: 720, height: 720 },
];

export function formatDuration(totalSec: number): string {
  const safe = Math.max(0, Math.round(totalSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (mins === 0) return `${secs}s`;
  return `${mins}m ${secs.toString().padStart(2, '0')}s`;
}

export function estimateSceneCount(totalSec: number, engineId: VideoEngineSpec['id']): number {
  const spec = VIDEO_ENGINES.find((e) => e.id === engineId) ?? VIDEO_ENGINES[0];
  return Math.max(4, Math.ceil(totalSec / spec.defaultSceneSec));
}
