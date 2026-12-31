import React, { useMemo, useState } from 'react';
import { Loader2, Play, Volume2 } from 'lucide-react';
import {
  BUILTIN_VOICES,
  EMOTION_OPTIONS,
  SUPPORTED_LANGUAGES,
  type VoicePreset,
} from '../shared/catalog';
import { apiFetch, type MediaFileMeta } from '../lib/api';
import { AuthAudio } from './AuthMedia';

const CATEGORIES = [
  'All',
  'Narrator',
  'Deep Cinematic',
  'Male',
  'Female',
  'Soft Emotional',
  'Energetic',
  'Villain',
  'Conversational',
] as const;

export const VoiceLibraryView: React.FC<{
  defaultLanguage: string;
  onSelectVoiceForCharacter?: (voiceId: string) => void;
}> = ({ defaultLanguage, onSelectVoiceForCharacter }) => {
  const [category, setCategory] = useState<string>('All');
  const [language, setLanguage] = useState<string>(defaultLanguage || 'en-US');
  const [emotion, setEmotion] = useState<string>('Natural');
  const [speed, setSpeed] = useState<number>(1.0);
  const [customText, setCustomText] = useState<string>('');
  const [loadingVoiceId, setLoadingVoiceId] = useState<string | null>(null);
  const [activeAudio, setActiveAudio] = useState<{ voiceId: string; mediaId: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    if (category === 'All') return BUILTIN_VOICES;
    return BUILTIN_VOICES.filter((v) => v.category === category);
  }, [category]);

  const selectedLang =
    SUPPORTED_LANGUAGES.find((l) => l.code === language) ?? SUPPORTED_LANGUAGES[0];

  const handlePreview = async (voice: VoicePreset) => {
    setError(null);
    setLoadingVoiceId(voice.id);
    try {
      const textToSpeak = customText.trim() || selectedLang.sampleLine;
      const res = await apiFetch<{ media: MediaFileMeta }>('/api/ai/tts', {
        method: 'POST',
        body: JSON.stringify({
          text: textToSpeak,
          voiceId: voice.id,
          language,
          emotion,
          speed,
          label: `${voice.name}-preview`,
        }),
      });
      setActiveAudio({ voiceId: voice.id, mediaId: res.media.id });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Voice preview failed.');
    } finally {
      setLoadingVoiceId(null);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-white">
            Voice Library
          </h1>
          <p className="text-sm text-[#9B9BB0] mt-1">
            Preview ready-to-use AI voices powered by Gemini TTS across Tamil, Malayalam, English, Hindi, and more.
          </p>
        </div>
      </div>

      {/* Preview Controls */}
      <div className="bg-[#12121A] border border-[#232333] rounded-xl p-5 space-y-4">
        <div className="grid sm:grid-cols-3 gap-4">
          <label className="block space-y-1.5">
            <span className="text-xs text-[#9B9BB0]">Language & accent</span>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="w-full h-10 bg-[#0C0C12] border border-[#29293B] rounded-lg px-3 text-sm text-white focus:outline-none focus:border-[#7C3AED]"
            >
              {SUPPORTED_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs text-[#9B9BB0]">Emotional delivery</span>
            <select
              value={emotion}
              onChange={(e) => setEmotion(e.target.value)}
              className="w-full h-10 bg-[#0C0C12] border border-[#29293B] rounded-lg px-3 text-sm text-white focus:outline-none focus:border-[#7C3AED]"
            >
              {EMOTION_OPTIONS.map((em) => (
                <option key={em} value={em}>
                  {em}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs text-[#9B9BB0] flex items-center justify-between">
              <span>Speaking speed</span>
              <span className="font-mono tabular-nums text-[#D4D4E2]">{speed.toFixed(2)}×</span>
            </span>
            <input
              type="range"
              min={0.7}
              max={1.4}
              step={0.05}
              value={speed}
              onChange={(e) => setSpeed(parseFloat(e.target.value))}
              className="w-full accent-[#7C3AED] mt-2"
            />
          </label>
        </div>
        <label className="block space-y-1.5">
          <span className="text-xs text-[#9B9BB0]">
            Custom test line (leave blank to use default {selectedLang.label} sentence)
          </span>
          <input
            type="text"
            value={customText}
            onChange={(e) => setCustomText(e.target.value)}
            placeholder={selectedLang.sampleLine}
            className="w-full h-10 bg-[#0C0C12] border border-[#29293B] rounded-lg px-3 text-sm text-white placeholder-[#595970] focus:outline-none focus:border-[#7C3AED]"
          />
        </label>
        {error && (
          <p className="text-xs text-[#F87171] bg-[#2B151A] border border-[#5B222C] rounded-lg px-3 py-2">
            {error}
          </p>
        )}
      </div>

      {/* Category Filter Tabs */}
      <div className="flex flex-wrap gap-1.5">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            onClick={() => setCategory(cat)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              category === cat
                ? 'bg-[#7C3AED] text-white'
                : 'bg-[#14141D] text-[#9B9BB0] border border-[#242434] hover:text-white'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Voices Grid */}
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filtered.map((voice) => {
          const isLoading = loadingVoiceId === voice.id;
          const isPlayingThis = activeAudio?.voiceId === voice.id;
          return (
            <div
              key={voice.id}
              className="bg-[#12121A] border border-[#232333] rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-[15px] font-semibold text-white">{voice.name}</h3>
                    <p className="text-xs text-[#9B9BB0] mt-0.5">
                      {voice.category}
                      <span aria-hidden="true"> · </span>
                      {voice.modelTier === 'expressive' ? 'Expressive' : 'Standard'}
                    </p>
                  </div>
                  <Volume2 className="w-4 h-4 text-[#6E6E85] shrink-0 mt-0.5" />
                </div>
                <p className="text-xs text-[#B4B4C8] leading-relaxed mt-3">{voice.description}</p>
              </div>

              <div className="space-y-3">
                {isPlayingThis && activeAudio && (
                  <AuthAudio mediaId={activeAudio.mediaId} autoPlay />
                )}
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => void handlePreview(voice)}
                    disabled={Boolean(loadingVoiceId)}
                    className="flex-1 h-9 px-3 text-xs font-medium bg-[#1E1E2C] hover:bg-[#2A2A3D] text-white border border-[#303046] rounded-lg transition-colors cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5"
                  >
                    {isLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#A78BFA]" />
                    ) : (
                      <Play className="w-3.5 h-3.5 text-[#A78BFA]" />
                    )}
                    <span>{isLoading ? 'Generating' : 'Preview voice'}</span>
                  </button>
                  {onSelectVoiceForCharacter && (
                    <button
                      onClick={() => onSelectVoiceForCharacter(voice.id)}
                      className="h-9 px-3 text-xs font-medium text-[#A78BFA] hover:text-white border border-[#303046] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Use
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
