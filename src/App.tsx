import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { useTranslation } from 'react-i18next';
import {
  ShieldCheck,
  LayoutDashboard,
  Mic,
  HeartPulse,
  Hospital,
  FileText,
  Users,
  AlertTriangle,
  Settings,
  LogOut,
  Menu,
  X,
  PhoneCall,
  Loader2,
} from 'lucide-react';
import { auth, googleProvider } from './firebase';
import {
  loadOrCreatePatientProfile,
  listCheckIns,
  listHealthRecords,
  listEmergencyContacts,
  listSavedHospitals,
  listSosAlerts,
  listAssistantMessages,
} from './lib/patientService';
import { getLanguageOption } from './lib/languages';
import type {
  NavSection,
  PatientProfile,
  HealthCheckIn,
  HealthRecord,
  EmergencyContact,
  SavedHospital,
  SosAlert,
  AssistantMessage,
} from './types';
import { AuthLanding } from './components/AuthLanding';
import { DashboardView } from './components/DashboardView';
import { AssistantView } from './components/AssistantView';
import { CheckInView } from './components/CheckInView';
import { HospitalsView } from './components/HospitalsView';
import { RecordsView } from './components/RecordsView';
import { ContactsView } from './components/ContactsView';
import { SosView } from './components/SosView';
import { SettingsView } from './components/SettingsView';
import { SosConfirmModal } from './components/SosConfirmModal';

export default function App() {
  const { t, i18n } = useTranslation();
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [dataLoading, setDataLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [section, setSection] = useState<NavSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sosModalMode, setSosModalMode] = useState<'live' | 'test' | null>(null);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  const [profile, setProfile] = useState<PatientProfile | null>(null);
  const [checkIns, setCheckIns] = useState<HealthCheckIn[]>([]);
  const [records, setRecords] = useState<HealthRecord[]>([]);
  const [contacts, setContacts] = useState<EmergencyContact[]>([]);
  const [hospitals, setHospitals] = useState<SavedHospital[]>([]);
  const [sosAlerts, setSosAlerts] = useState<SosAlert[]>([]);
  const [messages, setMessages] = useState<AssistantMessage[]>([]);

  const applyLanguage = useCallback(
    (code: string) => {
      const opt = getLanguageOption(code);
      void i18n.changeLanguage(opt.uiTranslated ? opt.code : 'en');
      document.documentElement.lang = opt.code;
      document.documentElement.dir = opt.rtl ? 'rtl' : 'ltr';
    },
    [i18n]
  );

  // Listen for Google Maps Demo Key quota errors (Section 8 Case A)
  useEffect(() => {
    const handler = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  const refreshPatientData = useCallback(
    async (activeUser?: User | null) => {
      const u = activeUser ?? user;
      if (!u) return;
      setLoadError(null);
      try {
        const [prof, ci, rec, cont, hosp, alerts, msgs] = await Promise.all([
          loadOrCreatePatientProfile(u.uid, u.displayName || '', u.email || ''),
          listCheckIns(u.uid),
          listHealthRecords(u.uid),
          listEmergencyContacts(u.uid),
          listSavedHospitals(u.uid),
          listSosAlerts(u.uid),
          listAssistantMessages(u.uid),
        ]);
        setProfile(prof);
        setCheckIns(ci);
        setRecords(rec);
        setContacts(cont);
        setHospitals(hosp);
        setSosAlerts(alerts);
        setMessages(msgs);
        applyLanguage(prof.preferredLanguage || 'en');
      } catch (err) {
        console.error('Failed to load patient data:', err);
        setLoadError('Unable to load your health data. Please refresh and try again.');
      }
    },
    [user, applyLanguage]
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        setDataLoading(true);
        await refreshPatientData(nextUser);
        setDataLoading(false);
      } else {
        setProfile(null);
        setCheckIns([]);
        setRecords([]);
        setContacts([]);
        setHospitals([]);
        setSosAlerts([]);
        setMessages([]);
      }
    });
    return unsubscribe;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : 'Sign-in was canceled or blocked. Please try again.'
      );
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setSection('dashboard');
  };

  const navItems: { id: NavSection; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'dashboard', label: t('nav.dashboard'), icon: LayoutDashboard },
    { id: 'assistant', label: t('nav.assistant'), icon: Mic },
    { id: 'checkin', label: t('nav.checkin'), icon: HeartPulse },
    { id: 'hospitals', label: t('nav.hospitals'), icon: Hospital },
    { id: 'records', label: t('nav.records'), icon: FileText },
    { id: 'contacts', label: t('nav.contacts'), icon: Users },
    { id: 'sos', label: t('nav.sos'), icon: AlertTriangle },
    { id: 'settings', label: t('nav.settings'), icon: Settings },
  ];

  const quotaBanner = mapsQuotaExceeded ? (
    <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
      <span>
        Google Maps Platform quota reached. If you are the app owner, visit{' '}
        <a
          href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
          target="_blank"
          rel="noopener noreferrer"
          className="underline font-semibold text-amber-950 hover:text-amber-800"
        >
          maps developer site
        </a>{' '}
        for instructions to update your account.
      </span>
    </div>
  ) : null;

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F5F7FA] flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-[#0F766E]" />
      </div>
    );
  }

  if (!user) {
    return (
      <>
        {quotaBanner}
        <AuthLanding
          onSignIn={handleSignIn}
          onLanguagePreview={applyLanguage}
          currentLang={i18n.language}
          authError={authError}
        />
      </>
    );
  }

  const treatmentHospital = hospitals.find((h) => h.isTreatmentHospital) ?? null;

  return (
    <div className="min-h-screen bg-[#F5F7FA] flex flex-col">
      {quotaBanner}

      <div className="flex-1 flex">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex lg:flex-col w-64 bg-white border-r border-slate-200 shrink-0 sticky top-0 h-screen">
          <div className="h-16 px-5 border-b border-slate-200 flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-[#0F766E] text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4.5 h-4.5" />
            </span>
            <span className="text-base font-bold tracking-tight text-slate-900 truncate">
              {t('brand')}
            </span>
          </div>

          <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-teal-50 text-[#0F766E]'
                      : item.id === 'sos'
                      ? 'text-red-700 hover:bg-red-50'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-4.5 h-4.5 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="p-3 border-t border-slate-200 space-y-2">
            <button
              type="button"
              onClick={() => setSosModalMode('live')}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-red-600 hover:bg-red-700 text-white text-xs font-bold rounded-lg transition-colors cursor-pointer"
            >
              <AlertTriangle className="w-4 h-4" />
              {t('dashboard.triggerSos')}
            </button>

            <button
              type="button"
              onClick={handleSignOut}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              {t('common.signOut')}
            </button>
          </div>
        </aside>

        {/* Main Workspace */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Mobile / Tablet Top Bar */}
          <header className="lg:hidden bg-white border-b border-slate-200 sticky top-0 z-30 h-14 px-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation"
                className="p-1.5 text-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <Menu className="w-5 h-5" />
              </button>
              <span className="text-sm font-bold text-slate-900 truncate">{t('brand')}</span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <a
                href="tel:112"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg"
              >
                <PhoneCall className="w-3.5 h-3.5" />
                112
              </a>
              <button
                type="button"
                onClick={() => setSosModalMode('live')}
                className="px-3 py-1.5 text-xs font-bold bg-red-600 text-white rounded-lg cursor-pointer"
              >
                SOS
              </button>
            </div>
          </header>

          {/* Main Content Viewport */}
          <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8 pb-24 lg:pb-10">
            {loadError && (
              <div className="mb-5 p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800">
                {loadError}
              </div>
            )}

            {dataLoading || !profile ? (
              <div className="py-20 flex items-center justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-[#0F766E]" />
              </div>
            ) : (
              <>
                {section === 'dashboard' && (
                  <DashboardView
                    profile={profile}
                    checkIns={checkIns}
                    records={records}
                    contacts={contacts}
                    hospitals={hospitals}
                    sosAlerts={sosAlerts}
                    onNavigate={setSection}
                    onOpenSos={(m) => setSosModalMode(m)}
                  />
                )}
                {section === 'assistant' && (
                  <AssistantView
                    uid={user.uid}
                    profile={profile}
                    messages={messages}
                    checkIns={checkIns}
                    records={records}
                    hospitals={hospitals}
                    onRefresh={() => refreshPatientData()}
                  />
                )}
                {section === 'checkin' && (
                  <CheckInView
                    uid={user.uid}
                    checkIns={checkIns}
                    onRefresh={() => refreshPatientData()}
                  />
                )}
                {section === 'hospitals' && (
                  <HospitalsView
                    uid={user.uid}
                    languageCode={profile.preferredLanguage || 'en'}
                    savedHospitals={hospitals}
                    onRefresh={() => refreshPatientData()}
                  />
                )}
                {section === 'records' && (
                  <RecordsView
                    uid={user.uid}
                    profile={profile}
                    records={records}
                    onRefresh={() => refreshPatientData()}
                  />
                )}
                {section === 'contacts' && (
                  <ContactsView
                    uid={user.uid}
                    contacts={contacts}
                    onRefresh={() => refreshPatientData()}
                  />
                )}
                {section === 'sos' && (
                  <SosView
                    uid={user.uid}
                    sosAlerts={sosAlerts}
                    treatmentHospital={treatmentHospital}
                    onOpenSos={(m) => setSosModalMode(m)}
                    onRefresh={() => refreshPatientData()}
                  />
                )}
                {section === 'settings' && (
                  <SettingsView
                    uid={user.uid}
                    profile={profile}
                    onLanguageChange={applyLanguage}
                    onRefresh={() => refreshPatientData()}
                  />
                )}
              </>
            )}
          </main>
        </div>
      </div>

      {/* Mobile Drawer Navigation */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 max-w-[82vw] bg-white h-full flex flex-col border-r border-slate-200 z-10">
            <div className="h-14 px-4 border-b border-slate-200 flex items-center justify-between">
              <span className="text-sm font-bold text-slate-900">{t('brand')}</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSection(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium cursor-pointer ${
                      active
                        ? 'bg-teal-50 text-[#0F766E]'
                        : item.id === 'sos'
                        ? 'text-red-700'
                        : 'text-slate-700'
                    }`}
                  >
                    <Icon className="w-4.5 h-4.5" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
            <div className="p-3 border-t border-slate-200">
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full flex items-center justify-center gap-2 py-2.5 text-xs font-medium text-slate-600 border border-slate-200 rounded-lg cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                {t('common.signOut')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SOS Confirmation Modal */}
      {sosModalMode && profile && (
        <SosConfirmModal
          uid={user.uid}
          mode={sosModalMode}
          profile={profile}
          treatmentHospital={treatmentHospital}
          contacts={contacts}
          records={records}
          onClose={() => setSosModalMode(null)}
          onDispatched={() => refreshPatientData()}
        />
      )}
    </div>
  );
}
