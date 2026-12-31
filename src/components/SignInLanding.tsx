import React, { useState } from 'react';
import { ArrowRight, Check, Copy, Loader2 } from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase';
import firebaseConfig from '../../firebase-applet-config.json';

const SHOWCASE_FRAMES = [
  {
    src: '/src/assets/images/sample_folklore_scene_1798697052526.jpg',
    title: 'Folklore & Grandma Stories',
    meta: 'Tamil · Warm Storybook · 16:9',
  },
  {
    src: '/src/assets/images/sample_anime_scene_1798697053616.jpg',
    title: 'Anime & Coastal Drama',
    meta: 'Japanese · Theatrical Anime · 16:9',
  },
  {
    src: '/src/assets/images/sample_documentary_scene_1798697053846.jpg',
    title: 'Mountain Documentary',
    meta: 'English · 35mm Editorial · 16:9',
  },
];

export const SignInLanding: React.FC = () => {
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [copiedDomain, setCopiedDomain] = useState(false);

  const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';
  const authSettingsUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/settings`;

  const handleCopyHost = async () => {
    try {
      await navigator.clipboard.writeText(currentHost);
      setCopiedDomain(true);
      setTimeout(() => setCopiedDomain(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleSignIn = async () => {
    setSigningIn(true);
    setError(null);
    setErrorCode(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      setErrorCode(code);
      if (code === 'auth/unauthorized-domain') {
        setError('This preview domain needs to be allowlisted in Firebase Authentication.');
      } else if (code === 'auth/popup-blocked') {
        setError('Your browser blocked the Google sign-in popup. Please allow popups for this site and try again.');
      } else if (code === 'auth/popup-closed-by-user') {
        setError('Sign-in popup was closed before completing.');
      } else {
        setError(err instanceof Error ? err.message : 'Sign-in was cancelled or failed.');
      }
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#09090D] text-[#E4E4EE] flex flex-col">
      {/* Clean 3-zone top bar */}
      <header className="w-full max-w-[1280px] mx-auto px-6 md:px-10 h-16 flex items-center justify-between gap-8 border-b border-[#1D1D29]">
        <a
          href="#top"
          className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
        >
          VYRA AI Studio
        </a>
        <nav className="hidden md:flex items-center gap-7 text-sm text-[#9B9BB0]">
          <a href="#workflow" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
            Workflow
          </a>
          <a href="#themes" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
            Themes
          </a>
          <a href="#engines" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
            Engines
          </a>
        </nav>
        <button
          onClick={handleSignIn}
          disabled={signingIn}
          className="px-4 py-2 text-xs font-medium bg-[#7C3AED] hover:bg-[#6D28D9] text-white rounded-lg transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0 flex items-center gap-2"
        >
          {signingIn ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
          <span>Sign in with Google</span>
        </button>
      </header>

      <main id="top" className="flex-1 w-full max-w-[1280px] mx-auto px-6 md:px-10">
        {/* Split Hero */}
        <section className="py-14 md:py-20 grid lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          <div className="lg:col-span-5 flex flex-col justify-center">
            <p className="text-xs text-[#A78BFA] mb-3 tracking-wide">
              Story-to-film workspace
            </p>
            <h1 className="font-display text-4xl sm:text-5xl font-semibold text-white leading-[1.08] tracking-tight [text-wrap:balance] mb-5">
              Turn any story into a voiced, multi-scene film
            </h1>
            <p className="text-[15px] text-[#9B9BB0] leading-relaxed mb-8 max-w-[46ch]">
              Write a prompt or upload your script, PDF, and character photos. VYRA plans every scene,
              generates multilingual voices in Tamil, Malayalam, English, and Hindi, renders clips,
              and stitches your final MP4 privately under your account.
            </p>
            <div className="flex flex-wrap items-center gap-4">
              <button
                onClick={handleSignIn}
                disabled={signingIn}
                className="px-5 py-2.5 text-sm font-medium bg-[#7C3AED] hover:bg-[#6D28D9] text-white rounded-lg transition-colors cursor-pointer disabled:opacity-60 flex items-center gap-2"
              >
                {signingIn ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ArrowRight className="w-4 h-4" />
                )}
                <span>Open Studio</span>
              </button>
              <a
                href="#themes"
                className="px-4 py-2.5 text-sm font-medium text-[#D4D4E2] hover:text-white border border-[#2C2C3F] rounded-lg transition-colors"
              >
                Explore themes
              </a>
            </div>
            {error && (
              <div className="mt-4 bg-[#241319] border border-[#5B2533] rounded-xl p-4 space-y-2.5 text-xs">
                <p className="text-[#FCA5A5] font-medium">{error}</p>
                {errorCode === 'auth/unauthorized-domain' && currentHost && (
                  <div className="space-y-2 text-[#D4D4E2]">
                    <p className="text-[#B4B4C8]">
                      Open Firebase Console → Authentication → Settings → Authorized domains, and add:
                    </p>
                    <div className="flex items-center gap-2 bg-[#0F0F16] border border-[#2C2C3F] rounded-lg px-3 py-2">
                      <span className="font-mono text-[11px] text-white truncate flex-1">
                        {currentHost}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopyHost()}
                        className="text-[#A78BFA] hover:text-white cursor-pointer flex items-center gap-1 shrink-0"
                      >
                        {copiedDomain ? (
                          <Check className="w-3.5 h-3.5 text-[#34D399]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedDomain ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                    <a
                      href={authSettingsUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-block text-[#A78BFA] hover:text-white underline underline-offset-4"
                    >
                      Open Firebase Authentication settings
                    </a>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="lg:col-span-7 relative rounded-xl overflow-hidden border border-[#242434] bg-[#12121A] min-h-[300px] lg:min-h-[420px]">
            <img
              src="/src/assets/images/studio_hero_stage_1798697053060.jpg"
              alt="VYRA AI Studio dark cinema production stage"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#09090D]/80 via-[#09090D]/20 to-transparent" />
            <div className="absolute bottom-5 left-5 right-5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#D4D4E2]">
              <span>40 sec to 20 min scene pipelines</span>
              <span className="font-mono tabular-nums text-[#B4B4C8]">16:9 · 9:16 · 1:1</span>
            </div>
          </div>
        </section>

        {/* Full-width Studio Specs Row */}
        <section
          id="workflow"
          className="border-t border-b border-[#1D1D29] py-8 grid grid-cols-2 lg:grid-cols-4 gap-8"
        >
          <div>
            <p className="text-xs text-[#7D7D96] mb-1">01. Story & Uploads</p>
            <p className="text-sm font-medium text-white">Prompts, PDFs, scripts, and images</p>
          </div>
          <div>
            <p className="text-xs text-[#7D7D96] mb-1">02. Reusable Cast</p>
            <p className="text-sm font-medium text-white">Consistent characters & references</p>
          </div>
          <div>
            <p className="text-xs text-[#7D7D96] mb-1">03. Multilingual Voices</p>
            <p className="text-sm font-medium text-white">12 built-in AI voice personas</p>
          </div>
          <div>
            <p className="text-xs text-[#7D7D96] mb-1">04. Real Assembly</p>
            <p className="text-sm font-medium text-white">Scene-by-scene MP4 export</p>
          </div>
        </section>

        {/* Showcase frames */}
        <section id="themes" className="py-16">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-8">
            <div>
              <h2 className="font-display text-2xl font-semibold text-white">
                Built for any genre or custom theme
              </h2>
              <p className="text-sm text-[#9B9BB0] mt-1">
                From village folklore and anime to documentaries, ads, horror, and custom worlds.
              </p>
            </div>
          </div>
          <div className="grid md:grid-cols-3 gap-6">
            {SHOWCASE_FRAMES.map((frame) => (
              <figure key={frame.title} className="group">
                <div className="aspect-video rounded-xl overflow-hidden border border-[#242434] bg-[#12121A] mb-3">
                  <img
                    src={frame.src}
                    alt={frame.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                </div>
                <figcaption>
                  <p className="text-sm font-medium text-white">{frame.title}</p>
                  <p className="text-xs text-[#7D7D96] mt-0.5">{frame.meta}</p>
                </figcaption>
              </figure>
            ))}
          </div>
        </section>

        {/* Modular Engines Honesty Row */}
        <section id="engines" className="pb-20 border-t border-[#1D1D29] pt-12 grid md:grid-cols-2 gap-8">
          <div>
            <h3 className="font-display text-lg font-medium text-white mb-2">
              Studio Cinema Reel (Built-in FFmpeg)
            </h3>
            <p className="text-sm text-[#9B9BB0] leading-relaxed">
              Ready out of the box with no paid video key required. Combines Gemini story planning,
              real Gemini AI voice narration, your uploaded images or character references, smooth
              camera motion, and real H.264 MP4 rendering and export.
            </p>
          </div>
          <div>
            <h3 className="font-display text-lg font-medium text-white mb-2">
              Gemini Omni Flash (Generative AI Video)
            </h3>
            <p className="text-sm text-[#9B9BB0] leading-relaxed">
              Modular integration ready for text-to-video, image-to-video, and multi-turn scene
              extension. Requires attaching a billing-enabled Gemini API key in Settings &gt; Secrets.
            </p>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#1D1D29] py-6 px-6 md:px-10">
        <div className="max-w-[1280px] mx-auto flex flex-wrap items-center justify-between gap-4 text-xs text-[#6E6E85]">
          <span>VYRA AI Studio</span>
          <span>Private account storage · Shareable link ready</span>
        </div>
      </footer>
    </div>
  );
};
