import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ShieldCheck,
  Mic,
  Hospital,
  FileText,
  PhoneCall,
  Globe2,
  ArrowRight,
  Loader2,
} from 'lucide-react';
import { SUPPORTED_LANGUAGES } from '../lib/languages';

interface AuthLandingProps {
  onSignIn: () => Promise<void>;
  onLanguagePreview: (langCode: string) => void;
  currentLang: string;
  authError: string | null;
}

const HERO_IMAGE = '/src/assets/images/hero_care_banner_1797781084499.jpg';

export function AuthLanding({
  onSignIn,
  onLanguagePreview,
  currentLang,
  authError,
}: AuthLandingProps) {
  const { t } = useTranslation();
  const [signingIn, setSigningIn] = useState(false);

  const handleSignIn = async () => {
    setSigningIn(true);
    try {
      await onSignIn();
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F7FA] flex flex-col">
      {/* Clean 3-zone header */}
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <div className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-[#0F766E] text-white flex items-center justify-center">
              <ShieldCheck className="w-4.5 h-4.5" />
            </span>
            {t('brand')}
          </div>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a href="#capabilities" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              {t('nav.assistant')}
            </a>
            <a href="#capabilities" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              {t('nav.hospitals')}
            </a>
            <a href="#capabilities" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              {t('nav.records')}
            </a>
            <a href="#safety" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              {t('nav.sos')}
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <a
              href="tel:112"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 transition-colors whitespace-nowrap shrink-0"
            >
              <PhoneCall className="w-3.5 h-3.5" />
              {t('common.call112')}
            </a>
          </div>
        </div>
      </header>

      {/* Main split hero */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-10 lg:py-14 flex flex-col justify-center">
        <div className="grid lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          {/* Left column: Value prop + Sign in */}
          <div className="lg:col-span-6 flex flex-col justify-between bg-white border border-slate-200 rounded-2xl p-8 lg:p-10">
            <div>
              <div className="flex items-center gap-2 text-xs font-medium text-slate-500 mb-5">
                <span>{t('tagline')}</span>
                <span aria-hidden="true">·</span>
                <span>11+ Languages</span>
              </div>

              <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 leading-tight mb-5">
                {t('auth.welcomeTitle')}
              </h1>

              <p className="text-[15px] leading-relaxed text-slate-600 mb-8 max-w-xl">
                {t('auth.welcomeSubtitle')}
              </p>

              {/* Language preview switcher */}
              <div className="mb-8">
                <label
                  htmlFor="landing-lang-select"
                  className="flex items-center gap-1.5 text-xs font-medium text-slate-600 mb-2"
                >
                  <Globe2 className="w-3.5 h-3.5 text-[#0F766E]" />
                  {t('settings.languageHeading')}
                </label>
                <select
                  id="landing-lang-select"
                  value={currentLang}
                  onChange={(e) => onLanguagePreview(e.target.value)}
                  className="w-full sm:w-72 px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 hover:border-slate-300 transition-colors"
                >
                  {SUPPORTED_LANGUAGES.filter((l) => l.uiTranslated).map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.nativeName} — {lang.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              {authError && (
                <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                  {authError}
                </div>
              )}

              <button
                type="button"
                onClick={handleSignIn}
                disabled={signingIn}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-6 py-3.5 bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer"
              >
                {signingIn ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ArrowRight className="w-4 h-4" />
                )}
                {t('common.signInGoogle')}
              </button>

              <p id="safety" className="mt-5 text-xs text-slate-500 leading-relaxed">
                {t('auth.disclaimer')}
              </p>
            </div>
          </div>

          {/* Right column: Full-height calm healthcare photo */}
          <div className="lg:col-span-6 relative rounded-2xl overflow-hidden border border-slate-200 bg-slate-100 min-h-[300px]">
            <img
              src={HERO_IMAGE}
              alt="Calm modern healthcare wellness center interior"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/20 to-transparent flex items-end p-8">
              <div className="text-white max-w-md">
                <p className="text-xs font-medium text-teal-200 mb-1.5">
                  {t('brand')} · {t('tagline')}
                </p>
                <p className="text-base font-medium leading-snug">
                  Accessible voice guidance, verified hospitals, private medical records, and honest emergency readiness.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* 4-column capabilities strip */}
        <section id="capabilities" className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5 mt-8">
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <Mic className="w-5 h-5 text-[#0F766E] mb-3" />
            <h2 className="text-sm font-semibold text-slate-900 mb-1.5">
              {t('auth.feature1Title')}
            </h2>
            <p className="text-xs leading-relaxed text-slate-600">
              {t('auth.feature1Desc')}
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <Hospital className="w-5 h-5 text-[#0F766E] mb-3" />
            <h2 className="text-sm font-semibold text-slate-900 mb-1.5">
              {t('auth.feature2Title')}
            </h2>
            <p className="text-xs leading-relaxed text-slate-600">
              {t('auth.feature2Desc')}
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <FileText className="w-5 h-5 text-[#0F766E] mb-3" />
            <h2 className="text-sm font-semibold text-slate-900 mb-1.5">
              {t('auth.feature3Title')}
            </h2>
            <p className="text-xs leading-relaxed text-slate-600">
              {t('auth.feature3Desc')}
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <PhoneCall className="w-5 h-5 text-red-600 mb-3" />
            <h2 className="text-sm font-semibold text-slate-900 mb-1.5">
              {t('auth.feature4Title')}
            </h2>
            <p className="text-xs leading-relaxed text-slate-600">
              {t('auth.feature4Desc')}
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
