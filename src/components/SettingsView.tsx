import React, { useState } from 'react';
import { CheckCircle2, Info, Loader2, LogOut, Save } from 'lucide-react';
import { SUPPORTED_LANGUAGES, VIDEO_ENGINES } from '../shared/catalog';
import type { StudioCapabilities } from '../lib/api';
import { updateUserPreferences, type UserProfileRecord } from '../lib/firestoreStore';
import { signOutUser } from '../lib/firebase';

export const SettingsView: React.FC<{
  profile: UserProfileRecord | null;
  capabilities: StudioCapabilities | null;
  onProfileUpdated: () => Promise<void>;
}> = ({ profile, capabilities, onProfileUpdated }) => {
  const [defaultEngine, setDefaultEngine] = useState<'ffmpeg-cinema-reel' | 'gemini-omni-1.2-flash'>(
    profile?.defaultEngine || 'ffmpeg-cinema-reel'
  );
  const [defaultLanguage, setDefaultLanguage] = useState(profile?.defaultLanguage || 'en-US');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNotice(false);
    setError(null);
    try {
      await updateUserPreferences({ defaultEngine, defaultLanguage });
      await onProfileUpdated();
      setSavedNotice(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save preferences.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-8 max-w-4xl">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold text-white">Settings</h1>
        <p className="text-sm text-[#9B9BB0] mt-1">
          Manage your studio defaults, account, and connected AI service readiness.
        </p>
      </div>

      {/* Account */}
      <section className="bg-[#12121A] border border-[#232333] rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-medium text-white">Account</h2>
          <p className="text-sm text-[#D4D4E2] mt-1">{profile?.displayName || 'Creator'}</p>
          <p className="text-xs text-[#7D7D96] mt-0.5">{profile?.email || ''}</p>
        </div>
        <button
          onClick={() => void signOutUser()}
          className="px-4 py-2 text-xs font-medium bg-[#1E1E2C] hover:bg-[#2A2A3D] text-white border border-[#303046] rounded-lg cursor-pointer flex items-center gap-2 self-start sm:self-center"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign out</span>
        </button>
      </section>

      {/* Connected Services & Cost Transparency */}
      <section className="bg-[#12121A] border border-[#232333] rounded-xl p-6 space-y-5">
        <div>
          <h2 className="font-display text-lg font-medium text-white">Connected AI & Media Engines</h2>
          <p className="text-xs text-[#9B9BB0] mt-1">
            All API keys are securely handled on the server via Settings &gt; Secrets. No keys are ever exposed in the browser.
          </p>
        </div>

        <div className="divide-y divide-[#1E1E2C]">
          {capabilities &&
            Object.entries(capabilities.services).map(([key, svc]) => (
              <div key={key} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-medium text-white">{svc.name}</p>
                  <p className="text-xs text-[#7D7D96] mt-0.5">{svc.tier}</p>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  {svc.configured && !svc.requiresPaidKey ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-[#34D399]" />
                      <span className="text-[#34D399]">Ready</span>
                    </>
                  ) : svc.requiresPaidKey ? (
                    <>
                      <Info className="w-4 h-4 text-[#A78BFA]" />
                      <span className="text-[#D4D4E2]">
                        {svc.configured ? 'Paid key required for video' : 'Key not set'}
                      </span>
                    </>
                  ) : (
                    <>
                      <Info className="w-4 h-4 text-[#FBBF24]" />
                      <span className="text-[#FBBF24]">Needs setup</span>
                    </>
                  )}
                </div>
              </div>
            ))}
        </div>
      </section>

      {/* Default Preferences */}
      <form onSubmit={handleSave} className="bg-[#12121A] border border-[#232333] rounded-xl p-6 space-y-5">
        <h2 className="font-display text-lg font-medium text-white">Studio Defaults</h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <label className="block space-y-1.5">
            <span className="text-xs text-[#9B9BB0]">Default video engine</span>
            <select
              value={defaultEngine}
              onChange={(e) =>
                setDefaultEngine(e.target.value as 'ffmpeg-cinema-reel' | 'gemini-omni-1.2-flash')
              }
              className="w-full h-10 bg-[#0C0C12] border border-[#29293B] rounded-lg px-3 text-sm text-white focus:outline-none focus:border-[#7C3AED]"
            >
              {VIDEO_ENGINES.map((engine) => (
                <option key={engine.id} value={engine.id}>
                  {engine.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs text-[#9B9BB0]">Default voice & story language</span>
            <select
              value={defaultLanguage}
              onChange={(e) => setDefaultLanguage(e.target.value)}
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

        {error && <p className="text-xs text-[#F87171]">{error}</p>}
        {savedNotice && <p className="text-xs text-[#34D399]">Preferences saved.</p>}

        <button
          type="submit"
          disabled={saving}
          className="px-4 py-2 text-sm font-medium bg-[#7C3AED] hover:bg-[#6D28D9] text-white rounded-lg cursor-pointer disabled:opacity-50 flex items-center gap-2"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          <span>Save defaults</span>
        </button>
      </form>
    </div>
  );
};
