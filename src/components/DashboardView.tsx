import { useTranslation } from 'react-i18next';
import {
  Mic,
  HeartPulse,
  Hospital,
  FileText,
  PhoneCall,
  AlertTriangle,
  ArrowRight,
  Stethoscope,
  Users,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import type {
  NavSection,
  PatientProfile,
  HealthCheckIn,
  HealthRecord,
  EmergencyContact,
  SavedHospital,
  SosAlert,
} from '../types';

interface DashboardViewProps {
  profile: PatientProfile;
  checkIns: HealthCheckIn[];
  records: HealthRecord[];
  contacts: EmergencyContact[];
  hospitals: SavedHospital[];
  sosAlerts: SosAlert[];
  onNavigate: (section: NavSection) => void;
  onOpenSos: (mode: 'live' | 'test') => void;
}

const HOSPITAL_IMAGE = '/src/assets/images/hospital_campus_1797781086087.jpg';

export function DashboardView({
  profile,
  checkIns,
  records,
  contacts,
  hospitals,
  sosAlerts,
  onNavigate,
  onOpenSos,
}: DashboardViewProps) {
  const { t } = useTranslation();
  const treatmentHospital = hospitals.find((h) => h.isTreatmentHospital) ?? null;
  const latestCheckIn = checkIns[0] ?? null;

  const chartData = [...checkIns]
    .slice(0, 10)
    .reverse()
    .map((c) => ({
      date: c.checkInDate.slice(5),
      energy: c.energyLevel,
      heartRate: c.heartRate ?? null,
    }));

  const riskLabel = (risk?: string) => {
    if (risk === 'high') return { text: t('dashboard.riskHigh'), cls: 'text-red-700' };
    if (risk === 'moderate') return { text: t('dashboard.riskModerate'), cls: 'text-amber-700' };
    if (risk === 'low') return { text: t('dashboard.riskLow'), cls: 'text-emerald-700' };
    return { text: t('dashboard.noCheckIns'), cls: 'text-slate-500' };
  };

  const latestRisk = riskLabel(latestCheckIn?.riskLevel);

  return (
    <div className="space-y-6">
      {/* Welcome heading row */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500 mb-1">
            {t('settings.patientId')}:{' '}
            <span className="font-mono tabular-nums text-slate-700">{profile.patientCode}</span>
            {profile.bloodGroup ? ` · ${profile.bloodGroup}` : ''}
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            {t('dashboard.welcome')}, {profile.displayName}
          </h1>
          <p className="text-sm text-slate-600 mt-1">{t('dashboard.subtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onOpenSos('test')}
            className="px-4 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            {t('dashboard.testSos')}
          </button>
          <button
            type="button"
            onClick={() => onOpenSos('live')}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <AlertTriangle className="w-4 h-4" />
            {t('dashboard.triggerSos')}
          </button>
        </div>
      </div>

      {/* Emergency direct calling bar */}
      <div className="bg-red-50 border border-red-200 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <PhoneCall className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-semibold text-red-950">{t('dashboard.sosBannerTitle')}</p>
            <p className="text-xs text-red-800 mt-0.5 leading-relaxed">
              {t('dashboard.sosBannerDesc')}
            </p>
          </div>
        </div>
        <a
          href="tel:112"
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-red-600 text-white text-xs font-semibold rounded-lg hover:bg-red-700 transition-colors whitespace-nowrap shrink-0"
        >
          <PhoneCall className="w-3.5 h-3.5" />
          {t('common.call112')}
        </a>
      </div>

      {/* 4-column summary strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500 mb-2">{t('dashboard.latestRisk')}</p>
          <p className={`text-base font-semibold ${latestRisk.cls}`}>{latestRisk.text}</p>
          {latestCheckIn && (
            <p className="text-xs text-slate-500 mt-1 tabular-nums">{latestCheckIn.checkInDate}</p>
          )}
        </div>

        <button
          type="button"
          onClick={() => onNavigate('records')}
          className="bg-white border border-slate-200 rounded-xl p-5 text-left hover:border-slate-300 transition-colors cursor-pointer"
        >
          <p className="text-xs text-slate-500 mb-2">{t('dashboard.recordsStored')}</p>
          <p className="text-2xl font-bold text-slate-900 tabular-nums">{records.length}</p>
          <p className="text-xs text-[#0F766E] mt-1 font-medium">{t('common.view')}</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('contacts')}
          className="bg-white border border-slate-200 rounded-xl p-5 text-left hover:border-slate-300 transition-colors cursor-pointer"
        >
          <p className="text-xs text-slate-500 mb-2">{t('dashboard.contactsReady')}</p>
          <p className="text-2xl font-bold text-slate-900 tabular-nums">{contacts.length}</p>
          <p className="text-xs text-[#0F766E] mt-1 font-medium">{t('nav.contacts')}</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('sos')}
          className="bg-white border border-slate-200 rounded-xl p-5 text-left hover:border-slate-300 transition-colors cursor-pointer"
        >
          <p className="text-xs text-slate-500 mb-2">{t('dashboard.sosCount')}</p>
          <p className="text-2xl font-bold text-slate-900 tabular-nums">{sosAlerts.length}</p>
          <p className="text-xs text-slate-500 mt-1">{t('nav.sos')}</p>
        </button>
      </div>

      {/* Main 2-column content: Quick Actions + Trend & My Treatment Hospital */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-6">
          {/* Quick Actions */}
          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="text-sm font-semibold text-slate-900 mb-4">
              {t('dashboard.quickActions')}
            </h2>
            <div className="grid sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onNavigate('assistant')}
                className="flex items-center justify-between gap-3 p-4 rounded-xl border border-slate-200 hover:border-[#0F766E] hover:bg-teal-50/40 transition-colors text-left cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-lg bg-teal-50 text-[#0F766E] flex items-center justify-center shrink-0">
                    <Mic className="w-4.5 h-4.5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {t('dashboard.openAssistant')}
                    </p>
                    <p className="text-xs text-slate-500 truncate">{t('assistant.title')}</p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('checkin')}
                className="flex items-center justify-between gap-3 p-4 rounded-xl border border-slate-200 hover:border-[#0F766E] hover:bg-teal-50/40 transition-colors text-left cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-lg bg-teal-50 text-[#0F766E] flex items-center justify-center shrink-0">
                    <HeartPulse className="w-4.5 h-4.5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {t('dashboard.startCheckIn')}
                    </p>
                    <p className="text-xs text-slate-500 truncate">{t('nav.checkin')}</p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('hospitals')}
                className="flex items-center justify-between gap-3 p-4 rounded-xl border border-slate-200 hover:border-[#0F766E] hover:bg-teal-50/40 transition-colors text-left cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-lg bg-teal-50 text-[#0F766E] flex items-center justify-center shrink-0">
                    <Hospital className="w-4.5 h-4.5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {t('dashboard.findHospitals')}
                    </p>
                    <p className="text-xs text-slate-500 truncate">{t('nav.hospitals')}</p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('records')}
                className="flex items-center justify-between gap-3 p-4 rounded-xl border border-slate-200 hover:border-[#0F766E] hover:bg-teal-50/40 transition-colors text-left cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-lg bg-teal-50 text-[#0F766E] flex items-center justify-center shrink-0">
                    <FileText className="w-4.5 h-4.5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {t('dashboard.uploadRecord')}
                    </p>
                    <p className="text-xs text-slate-500 truncate">{t('nav.records')}</p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>
            </div>
          </section>

          {/* Check-in Trend Chart */}
          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-semibold text-slate-900">
                {t('dashboard.trendHeading')}
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('checkin')}
                className="text-xs font-medium text-[#0F766E] hover:underline cursor-pointer"
              >
                {t('dashboard.startCheckIn')}
              </button>
            </div>

            {chartData.length >= 2 ? (
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} />
                    <YAxis domain={[0, 10]} tick={{ fontSize: 11, fill: '#64748B' }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#fff',
                        border: '1px solid #E2E8F0',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="energy"
                      name="Energy (1–10)"
                      stroke="#0F766E"
                      fill="#CCFBF1"
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="py-10 text-center border border-dashed border-slate-200 rounded-lg">
                <HeartPulse className="w-6 h-6 text-slate-400 mx-auto mb-2" />
                <p className="text-xs text-slate-500">
                  Log at least two daily check-ins to visualize your energy trend.
                </p>
              </div>
            )}
          </section>
        </div>

        {/* Right column: My Treatment Hospital + Recent Activity */}
        <div className="lg:col-span-5 space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="h-36 w-full bg-slate-100 relative overflow-hidden">
              <img
                src={HOSPITAL_IMAGE}
                alt="Hospital facility"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-900/70 to-transparent flex items-end p-4">
                <p className="text-xs font-semibold text-white">
                  {t('dashboard.treatmentCardTitle')}
                </p>
              </div>
            </div>

            <div className="p-5">
              {treatmentHospital ? (
                <div className="space-y-3">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">
                      {treatmentHospital.name}
                    </h3>
                    <p className="text-xs text-slate-600 mt-1">{treatmentHospital.address}</p>
                    <p className="text-xs text-slate-500 mt-1.5">
                      {treatmentHospital.sourceType === 'verified_google'
                        ? t('hospitals.verifiedSource')
                        : t('hospitals.patientSource')}{' '}
                      ·{' '}
                      <span className="text-amber-700 font-medium">
                        {t('common.notIntegrated')}
                      </span>
                    </p>
                  </div>

                  {treatmentHospital.treatingDoctorName && (
                    <div className="pt-3 border-t border-slate-100 flex items-center gap-2.5 text-xs text-slate-700">
                      <Stethoscope className="w-4 h-4 text-[#0F766E] shrink-0" />
                      <span>
                        {treatmentHospital.treatingDoctorName}
                        {treatmentHospital.treatingDoctorSpecialty
                          ? ` · ${treatmentHospital.treatingDoctorSpecialty}`
                          : ''}
                      </span>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2 pt-2">
                    {treatmentHospital.phone && (
                      <a
                        href={`tel:${treatmentHospital.phone}`}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#0F766E] text-white rounded-lg hover:bg-[#115E59] transition-colors"
                      >
                        <PhoneCall className="w-3.5 h-3.5" />
                        {t('common.callNow')}
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => onNavigate('hospitals')}
                      className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      {t('common.edit')}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-sm font-semibold text-slate-900">
                    {t('dashboard.noTreatmentTitle')}
                  </p>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {t('dashboard.noTreatmentDesc')}
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigate('hospitals')}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] rounded-lg hover:bg-[#115E59] transition-colors cursor-pointer"
                  >
                    <Hospital className="w-3.5 h-3.5" />
                    {t('dashboard.selectHospital')}
                  </button>
                </div>
              )}
            </div>
          </section>

          {/* Recent Activity */}
          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="text-sm font-semibold text-slate-900 mb-4">
              {t('dashboard.activityHeading')}
            </h2>

            {checkIns.length === 0 && records.length === 0 && sosAlerts.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">{t('common.noData')}</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {sosAlerts.slice(0, 2).map((alert) => (
                  <li key={alert.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        {alert.mode === 'test' ? 'Test SOS Alert' : 'SOS Alert'} · {alert.status}
                      </p>
                      <p className="text-xs text-slate-500 truncate mt-0.5">
                        {alert.hospitalName || 'No hospital selected'}
                      </p>
                    </div>
                    <AlertTriangle className="w-4 h-4 text-red-500 shrink-0" />
                  </li>
                ))}
                {checkIns.slice(0, 3).map((ci) => (
                  <li key={ci.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        {t('nav.checkin')} · {ci.mood}
                      </p>
                      <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                        {ci.checkInDate} · Energy {ci.energyLevel}/10
                      </p>
                    </div>
                    <HeartPulse className="w-4 h-4 text-[#0F766E] shrink-0" />
                  </li>
                ))}
                {records.slice(0, 2).map((rec) => (
                  <li key={rec.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">{rec.title}</p>
                      <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                        {rec.recordDate}
                      </p>
                    </div>
                    <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                  </li>
                ))}
              </ul>
            )}

            {contacts.length === 0 && (
              <div className="mt-4 pt-4 border-t border-slate-100 flex items-center justify-between gap-2">
                <span className="text-xs text-slate-600 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-slate-400" />
                  {t('contacts.empty')}
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('contacts')}
                  className="text-xs font-semibold text-[#0F766E] hover:underline shrink-0 cursor-pointer"
                >
                  {t('common.add')}
                </button>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
