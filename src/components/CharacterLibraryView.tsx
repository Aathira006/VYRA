import React, { useState } from 'react';
import { Loader2, Plus, Trash2, Upload, User, Volume2 } from 'lucide-react';
import { BUILTIN_VOICES, SUPPORTED_LANGUAGES } from '../shared/catalog';
import { apiFetch, uploadFilesToServer, type MediaFileMeta } from '../lib/api';
import {
  deleteCharacter,
  saveCharacter,
  type CharacterRecord,
} from '../lib/firestoreStore';
import { AuthAudio, AuthImage } from './AuthMedia';

export const CharacterLibraryView: React.FC<{
  uid: string;
  characters: CharacterRecord[];
  onRefresh: () => Promise<void>;
}> = ({ uid, characters, onRefresh }) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [appearance, setAppearance] = useState('');
  const [personality, setPersonality] = useState('');
  const [defaultVoiceId, setDefaultVoiceId] = useState(BUILTIN_VOICES[0].id);
  const [language, setLanguage] = useState('en-US');
  const [referenceMediaId, setReferenceMediaId] = useState<string | undefined>(undefined);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [previewAudioId, setPreviewAudioId] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setRole('');
    setAppearance('');
    setPersonality('');
    setDefaultVoiceId(BUILTIN_VOICES[0].id);
    setLanguage('en-US');
    setReferenceMediaId(undefined);
    setPreviewAudioId(null);
    setError(null);
    setShowForm(false);
  };

  const openEdit = (c: CharacterRecord) => {
    setEditingId(c.id);
    setName(c.name);
    setRole(c.role);
    setAppearance(c.appearance);
    setPersonality(c.personality);
    setDefaultVoiceId(c.defaultVoiceId);
    setLanguage(c.language);
    setReferenceMediaId(c.referenceMediaId);
    setError(null);
    setShowForm(true);
  };

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const uploaded = await uploadFilesToServer([file]);
      if (uploaded[0]) setReferenceMediaId(uploaded[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handlePreviewVoice = async () => {
    setPreviewLoading(true);
    setError(null);
    try {
      const sample =
        SUPPORTED_LANGUAGES.find((l) => l.code === language)?.sampleLine ||
        'Hello, I am ready for my scene.';
      const res = await apiFetch<{ media: MediaFileMeta }>('/api/ai/tts', {
        method: 'POST',
        body: JSON.stringify({
          text: name ? `${name}: ${sample}` : sample,
          voiceId: defaultVoiceId,
          language,
          label: `${name || 'character'}-voice`,
        }),
      });
      setPreviewAudioId(res.media.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Voice preview failed.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Character name is required.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await saveCharacter({
        id: editingId || undefined,
        ownerId: uid,
        name: name.trim(),
        role: role.trim() || 'Supporting role',
        appearance: appearance.trim(),
        personality: personality.trim(),
        defaultVoiceId,
        language,
        referenceMediaId,
      });
      await onRefresh();
      resetForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save character.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteCharacter(id);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete character.');
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-white">
            Character Library
          </h1>
          <p className="text-sm text-[#9B9BB0] mt-1">
            Save reusable faces, outfits, personalities, and voices to maintain consistency across videos.
          </p>
        </div>
        <button
          onClick={() => {
            resetForm();
            setShowForm(true);
          }}
          className="px-4 py-2 text-sm font-medium bg-[#7C3AED] hover:bg-[#6D28D9] text-white rounded-lg transition-colors cursor-pointer flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>New character</span>
        </button>
      </div>

      {error && (
        <p className="text-xs text-[#F87171] bg-[#2B151A] border border-[#5B222C] rounded-lg px-3 py-2">
          {error}
        </p>
      )}

      {showForm && (
        <form
          onSubmit={handleSave}
          className="bg-[#12121A] border border-[#2A2A3D] rounded-xl p-6 space-y-5"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-medium text-white">
              {editingId ? 'Edit character' : 'Create character'}
            </h2>
            <button
              type="button"
              onClick={resetForm}
              className="text-xs text-[#9B9BB0] hover:text-white cursor-pointer"
            >
              Cancel
            </button>
          </div>

          <div className="grid md:grid-cols-12 gap-6">
            <div className="md:col-span-3 space-y-3">
              <div className="aspect-square rounded-xl overflow-hidden border border-[#29293B] bg-[#0C0C12]">
                {referenceMediaId ? (
                  <AuthImage mediaId={referenceMediaId} alt={name || 'Character portrait'} />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center text-[#6E6E85] gap-2 p-4">
                    <User className="w-8 h-8" />
                    <span className="text-xs text-center">Upload reference portrait</span>
                  </div>
                )}
              </div>
              <label className="w-full h-9 px-3 text-xs font-medium bg-[#1E1E2C] hover:bg-[#2A2A3D] text-white border border-[#303046] rounded-lg flex items-center justify-center gap-2 cursor-pointer transition-colors">
                {uploading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#A78BFA]" />
                ) : (
                  <Upload className="w-3.5 h-3.5 text-[#A78BFA]" />
                )}
                <span>{uploading ? 'Uploading' : 'Upload photo'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={handleUploadImage}
                />
              </label>
            </div>

            <div className="md:col-span-9 space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <label className="block space-y-1.5">
                  <span className="text-xs text-[#9B9BB0]">Name</span>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Meera"
                    className="w-full h-10 bg-[#0C0C12] border border-[#29293B] rounded-lg px-3 text-sm text-white placeholder-[#595970] focus:outline-none focus:border-[#7C3AED]"
                  />
                </label>
                <label className="block space-y-1.5">
                  <span className="text-xs text-[#9B9BB0]">Role</span>
                  <input
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                    placeholder="e.g. Village storyteller, Protagonist"
                    className="w-full h-10 bg-[#0C0C12] border border-[#29293B] rounded-lg px-3 text-sm text-white placeholder-[#595970] focus:outline-none focus:border-[#7C3AED]"
                  />
                </label>
              </div>

              <label className="block space-y-1.5">
                <span className="text-xs text-[#9B9BB0]">Appearance (face, hair, age, clothing)</span>
                <textarea
                  rows={2}
                  value={appearance}
                  onChange={(e) => setAppearance(e.target.value)}
                  placeholder="Warm brown eyes, silver braided hair, cream cotton saree with thin violet border, brass bangles."
                  className="w-full bg-[#0C0C12] border border-[#29293B] rounded-lg p-3 text-sm text-white placeholder-[#595970] focus:outline-none focus:border-[#7C3AED]"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs text-[#9B9BB0]">Personality & mannerisms</span>
                <textarea
                  rows={2}
                  value={personality}
                  onChange={(e) => setPersonality(e.target.value)}
                  placeholder="Gentle, observant, tells mysteries with quiet humor and pauses."
                  className="w-full bg-[#0C0C12] border border-[#29293B] rounded-lg p-3 text-sm text-white placeholder-[#595970] focus:outline-none focus:border-[#7C3AED]"
                />
              </label>

              <div className="grid sm:grid-cols-2 gap-4">
                <label className="block space-y-1.5">
                  <span className="text-xs text-[#9B9BB0]">Assigned AI voice</span>
                  <select
                    value={defaultVoiceId}
                    onChange={(e) => setDefaultVoiceId(e.target.value)}
                    className="w-full h-10 bg-[#0C0C12] border border-[#29293B] rounded-lg px-3 text-sm text-white focus:outline-none focus:border-[#7C3AED]"
                  >
                    {BUILTIN_VOICES.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name} — {v.category}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1.5">
                  <span className="text-xs text-[#9B9BB0]">Primary language</span>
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
              </div>

              {previewAudioId && <AuthAudio mediaId={previewAudioId} autoPlay />}

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-sm font-medium bg-[#7C3AED] hover:bg-[#6D28D9] text-white rounded-lg transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-2"
                >
                  {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{editingId ? 'Save changes' : 'Add to library'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handlePreviewVoice()}
                  disabled={previewLoading}
                  className="px-4 py-2 text-sm font-medium bg-[#1E1E2C] hover:bg-[#2A2A3D] text-white border border-[#303046] rounded-lg transition-colors cursor-pointer flex items-center gap-2"
                >
                  {previewLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#A78BFA]" />
                  ) : (
                    <Volume2 className="w-4 h-4 text-[#A78BFA]" />
                  )}
                  <span>Test voice</span>
                </button>
              </div>
            </div>
          </div>
        </form>
      )}

      {characters.length === 0 && !showForm ? (
        <div className="bg-[#12121A] border border-[#232333] rounded-xl p-10 text-center space-y-4">
          <div className="w-20 h-20 rounded-xl overflow-hidden mx-auto border border-[#2A2A3D]">
            <img
              src="/src/assets/images/sample_char_reference_1798697053936.jpg"
              alt="Character portrait example"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div>
            <h3 className="font-display text-lg font-medium text-white">No saved characters yet</h3>
            <p className="text-sm text-[#9B9BB0] mt-1 max-w-md mx-auto">
              Add a character with a reference portrait, description, and voice to keep them consistent across every story you create.
            </p>
          </div>
          <button
            onClick={() => setShowForm(true)}
            className="px-4 py-2 text-sm font-medium bg-[#7C3AED] hover:bg-[#6D28D9] text-white rounded-lg cursor-pointer"
          >
            Create your first character
          </button>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {characters.map((char) => {
            const voice = BUILTIN_VOICES.find((v) => v.id === char.defaultVoiceId);
            const lang = SUPPORTED_LANGUAGES.find((l) => l.code === char.language);
            return (
              <div
                key={char.id}
                className="bg-[#12121A] border border-[#232333] rounded-xl overflow-hidden flex flex-col"
              >
                <div className="aspect-[4/3] bg-[#0C0C12] border-b border-[#232333]">
                  <AuthImage
                    mediaId={char.referenceMediaId}
                    alt={char.name}
                    fallbackLabel={char.name}
                  />
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                  <div>
                    <h3 className="text-[15px] font-semibold text-white">{char.name}</h3>
                    <p className="text-xs text-[#9B9BB0] mt-0.5">
                      {char.role}
                      <span aria-hidden="true"> · </span>
                      {lang?.label || char.language}
                    </p>
                    {char.appearance && (
                      <p className="text-xs text-[#B4B4C8] mt-2 line-clamp-2">{char.appearance}</p>
                    )}
                    <p className="text-xs text-[#7D7D96] mt-2">
                      Voice: <span className="text-[#D4D4E2]">{voice?.name || char.defaultVoiceId}</span>
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => openEdit(char)}
                      className="flex-1 h-8 text-xs font-medium bg-[#1E1E2C] hover:bg-[#2A2A3D] text-white border border-[#303046] rounded-lg cursor-pointer"
                    >
                      Edit
                    </button>
                    <button
                      onClick={() => void handleDelete(char.id)}
                      aria-label={`Delete ${char.name}`}
                      className="h-8 w-8 flex items-center justify-center text-[#9B9BB0] hover:text-[#F87171] border border-[#2A2A3D] rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
