import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Globe2, Search, Check, ShieldCheck, Loader2 } from 'lucide-react';
import { SUPPORTED_LANGUAGES } from '../lib/languages';
import { updatePatientProfile } from '../lib/patientService';
import type { PatientProfile } from '../types';

interface SettingsViewProps {
  uid: string;
  profile: PatientProfile;
  onLanguageChange: (langCode: string) => void;
  onRefresh: () => Promise<void>;
}

export function SettingsView({
  uid,
  profile,
  onLanguageChange,
  onRefresh,
}: SettingsViewProps) {
  const { t } = useTranslation();
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedLang, setSelectedLang] = useState(profile.preferredLanguage || 'en');
  const [autoDetect, setAutoDetect] = useState(profile.autoDetectLanguage);
  const [consentMedical, setConsentMedical] = useState(profile.consentShareMedicalInSos);
  const [consentContacts, setConsentContacts] = useState(profile.consentNotifyContactsInSos);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const filteredLanguages = SUPPORTED_LANGUAGES.filter((l) => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return true;
    return (
      l.name.toLowerCase().includes(q) ||
      l.nativeName.toLowerCase().includes(q) ||
      l.region.toLowerCase().includes(q) ||
      l.code.toLowerCase().includes(q)
    );
  });

  const handleSaveSettings = async (
    nextLang = selectedLang,
    nextAuto = autoDetect,
    nextMed = consentMedical,
    nextCont = consentContacts
  ) => {
    setSaving(true);
    setSavedNotice(false);
    try {
      await updatePatientProfile(uid, {
        preferredLanguage: nextLang,
        autoDetectLanguage: nextAuto,
        consentShareMedicalInSos: nextMed,
        consentNotifyContactsInSos: nextCont,
      });
      onLanguageChange(nextLang);
      await onRefresh();
      setSavedNotice(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">{t('settings.title')}</h1>
        <p className="text-sm text-slate-600 mt-1">{t('settings.subtitle')}</p>
      </div>

      {/* Language Settings */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Globe2 className="w-5 h-5 text-[#0F766E]" />
            <h2 className="text-base font-semibold text-slate-900">
              {t('settings.languageHeading')}
            </h2>
          </div>
          {savedNotice && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
              <Check className="w-4 h-4" />
              {t('settings.savedNotice')}
            </span>
          )}
        </div>

        {/* Searchable language dropdown list */}
        <div className="space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={t('settings.searchLanguage')}
              className="w-full pl-9 pr-4 py-2.5 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-72 overflow-y-auto pr-1">
            {filteredLanguages.map((lang) => {
              const active = selectedLang === lang.code;
              return (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => {
                    setSelectedLang(lang.code);
                    onLanguageChange(lang.code);
                    void handleSaveSettings(lang.code, autoDetect, consentMedical, consentContacts);
                  }}
                  className={`flex items-center justify-between gap-2 p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                    active
                      ? 'border-[#0F766E] bg-teal-50/70'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {lang.nativeName}
                    </p>
                    <p className="text-xs text-slate-500 truncate">
                      {lang.name}
                      {!lang.uiTranslated ? ' · Voice' : ''}
                    </p>
                  </div>
                  {active && <Check className="w-4 h-4 text-[#0F766E] shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Auto-detect toggle */}
        <div className="pt-4 border-t border-slate-100">
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={autoDetect}
              onChange={(e) => {
                const next = e.target.checked;
                setAutoDetect(next);
                void handleSaveSettings(selectedLang, next, consentMedical, consentContacts);
              }}
              className="w-4 h-4 accent-[#0F766E] mt-1 shrink-0"
            />
            <div>
              <p className="text-sm font-semibold text-slate-900">
                {t('settings.autoDetectLabel')}
              </p>
              <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                {t('settings.autoDetectDesc')}
              </p>
            </div>
          </label>
        </div>
      </section>

      {/* Account & Privacy Consent */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-5 h-5 text-[#0F766E]" />
          <h2 className="text-base font-semibold text-slate-900">
            {t('settings.privacyHeading')}
          </h2>
        </div>

        <div className="grid sm:grid-cols-2 gap-4 text-xs text-slate-600 py-2 border-b border-slate-100">
          <div>
            <span className="text-slate-400">{t('settings.patientId')}</span>
            <p className="font-mono font-semibold text-slate-900 mt-0.5">{profile.patientCode}</p>
          </div>
          <div>
            <span className="text-slate-400">Account Email</span>
            <p className="font-medium text-slate-900 mt-0.5">{profile.email || '—'}</p>
          </div>
        </div>

        <label className="flex items-start gap-3 cursor-pointer text-sm text-slate-800">
          <input
            type="checkbox"
            checked={consentMedical}
            onChange={(e) => setConsentMedical(e.target.checked)}
            className="w-4 h-4 accent-[#0F766E] mt-0.5 shrink-0"
          />
          <span>{t('settings.consentSosMedical')}</span>
        </label>

        <label className="flex items-start gap-3 cursor-pointer text-sm text-slate-800">
          <input
            type="checkbox"
            checked={consentContacts}
            onChange={(e) => setConsentContacts(e.target.checked)}
            className="w-4 h-4 accent-[#0F766E] mt-0.5 shrink-0"
          />
          <span>{t('settings.consentSosContacts')}</span>
        </label>

        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSaveSettings()}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-sm font-semibold rounded-lg cursor-pointer"
        >
          {saving && <Loader2 className="w-4 h-4 animate-spin" />}
          {saving ? t('common.saving') : t('common.save')}
        </button>
      </section>
    </div>
  );
}
