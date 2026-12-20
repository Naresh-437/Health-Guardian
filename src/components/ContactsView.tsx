import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Users, Plus, Trash2, PhoneCall, Loader2 } from 'lucide-react';
import {
  addEmergencyContact,
  updateEmergencyContact,
  deleteEmergencyContact,
} from '../lib/patientService';
import type { EmergencyContact } from '../types';

interface ContactsViewProps {
  uid: string;
  contacts: EmergencyContact[];
  onRefresh: () => Promise<void>;
}

export function ContactsView({ uid, contacts, onRefresh }: ContactsViewProps) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [relationship, setRelationship] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [notifyOnSos, setNotifyOnSos] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !relationship.trim() || !phone.trim()) return;
    setError(null);
    setSaving(true);
    try {
      await addEmergencyContact(uid, {
        name,
        relationship,
        phone,
        email,
        notifyOnSos,
      });
      setName('');
      setRelationship('');
      setPhone('');
      setEmail('');
      setNotifyOnSos(true);
      await onRefresh();
    } catch {
      setError('Unable to save emergency contact. Please verify the phone number and fields.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleNotify = async (contact: EmergencyContact) => {
    try {
      await updateEmergencyContact(uid, contact.id, {
        notifyOnSos: !contact.notifyOnSos,
      });
      await onRefresh();
    } catch {
      setError('Could not update notification preference.');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteEmergencyContact(uid, id);
      await onRefresh();
    } catch {
      setError('Could not delete contact.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">{t('contacts.title')}</h1>
        <p className="text-sm text-slate-600 mt-1">{t('contacts.subtitle')}</p>
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleAdd}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <h2 className="text-sm font-semibold text-slate-900">{t('contacts.addContact')}</h2>

          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {t('contacts.name')}
            </label>
            <input
              type="text"
              required
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {t('contacts.relationship')}
            </label>
            <input
              type="text"
              required
              maxLength={60}
              placeholder="Spouse, Parent, Sibling, Friend"
              value={relationship}
              onChange={(e) => setRelationship(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {t('contacts.phone')}
            </label>
            <input
              type="tel"
              required
              maxLength={40}
              placeholder="+91 98765 43210"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {t('contacts.email')}
            </label>
            <input
              type="email"
              maxLength={180}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={notifyOnSos}
              onChange={(e) => setNotifyOnSos(e.target.checked)}
              className="w-4 h-4 accent-[#0F766E] rounded"
            />
            {t('contacts.notifyOnSos')}
          </label>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            {t('common.add')}
          </button>
        </form>

        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="text-sm font-semibold text-slate-900 mb-4">
            {t('nav.contacts')} ({contacts.length})
          </h2>

          {contacts.length === 0 ? (
            <div className="py-12 text-center border border-dashed border-slate-200 rounded-lg">
              <Users className="w-6 h-6 text-slate-400 mx-auto mb-2" />
              <p className="text-xs text-slate-500 max-w-xs mx-auto">{t('contacts.empty')}</p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {contacts.map((c) => (
                <li key={c.id} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">
                      {c.name}{' '}
                      <span className="text-xs font-normal text-slate-500">
                        · {c.relationship}
                      </span>
                    </p>
                    <p className="text-xs text-slate-600 font-mono tabular-nums mt-0.5">
                      {c.phone}
                      {c.email ? ` · ${c.email}` : ''}
                    </p>
                    <label className="inline-flex items-center gap-2 text-xs text-slate-600 mt-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={c.notifyOnSos}
                        onChange={() => handleToggleNotify(c)}
                        className="w-3.5 h-3.5 accent-[#0F766E]"
                      />
                      {t('contacts.notifyOnSos')}
                    </label>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <a
                      href={`tel:${c.phone}`}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0F766E] border border-teal-200 bg-teal-50 rounded-lg hover:bg-teal-100 transition-colors"
                    >
                      <PhoneCall className="w-3.5 h-3.5" />
                      {t('common.callNow')}
                    </a>
                    <button
                      type="button"
                      onClick={() => handleDelete(c.id)}
                      aria-label={t('common.delete')}
                      className="p-2 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
