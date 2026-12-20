import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  APIProvider,
  Map as GoogleMap,
  AdvancedMarker,
  Pin,
  InfoWindow,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Hospital,
  MapPin,
  Search,
  PhoneCall,
  Heart,
  Navigation,
  Plus,
  Trash2,
  ShieldAlert,
  Loader2,
  Stethoscope,
  CheckCircle2,
  ExternalLink,
} from 'lucide-react';
import {
  saveHospital,
  updateSavedHospital,
  deleteSavedHospital,
} from '../lib/patientService';
import type { NearbyHospitalResult, SavedHospital } from '../types';

interface HospitalsViewProps {
  uid: string;
  languageCode: string;
  savedHospitals: SavedHospital[];
  onRefresh: () => Promise<void>;
}

const DEFAULT_CENTER = { lat: 13.0827, lng: 80.2707 }; // Chennai default view before user grants location

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function isQuotaError(err: unknown): boolean {
  const msg = String(err || '');
  return (
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('QuotaExceeded') ||
    msg.includes('429')
  );
}

interface HospitalMapContentProps {
  userLocation: { lat: number; lng: number } | null;
  results: NearbyHospitalResult[];
  selected: NearbyHospitalResult | null;
  onSelect: (h: NearbyHospitalResult | null) => void;
  routeTarget: { lat: number; lng: number } | null;
  onSearchResults: (places: NearbyHospitalResult[]) => void;
  searchTriggerKey: string;
  searchQuery: string;
  onLoadingChange: (loading: boolean) => void;
  onError: (msg: string | null) => void;
}

function HospitalMapContent({
  userLocation,
  results,
  selected,
  onSelect,
  routeTarget,
  onSearchResults,
  searchTriggerKey,
  searchQuery,
  onLoadingChange,
  onError,
}: HospitalMapContentProps) {
  const map = useMap();
  const placesLib = useMapsLibrary('places') as Record<string, any> | null;
  const routesLib = useMapsLibrary('routes') as Record<string, any> | null;

  const polylinesRef = useRef<any[]>([]);
  const lastSearchKeyRef = useRef<string>('');
  const onSearchResultsRef = useRef(onSearchResults);
  const onLoadingRef = useRef(onLoadingChange);
  const onErrorRef = useRef(onError);
  onSearchResultsRef.current = onSearchResults;
  onLoadingRef.current = onLoadingChange;
  onErrorRef.current = onError;

  const originLat = userLocation?.lat ?? null;
  const originLng = userLocation?.lng ?? null;

  // Trigger Places API (New) search only on explicit primitive key changes
  useEffect(() => {
    if (!placesLib || !searchTriggerKey || lastSearchKeyRef.current === searchTriggerKey) return;

    let cancelled = false;
    lastSearchKeyRef.current = searchTriggerKey;
    onLoadingRef.current(true);
    onErrorRef.current(null);

    const runSearch = async () => {
      try {
        const PlaceClass = placesLib.Place;
        if (!PlaceClass) throw new Error('Places library unavailable.');

        let places: any[] = [];
        if (searchTriggerKey.startsWith('nearby:') && originLat !== null && originLng !== null) {
          const resp = await PlaceClass.searchNearby({
            fields: [
              'id',
              'displayName',
              'formattedAddress',
              'location',
              'nationalPhoneNumber',
              'internationalPhoneNumber',
              'rating',
              'googleMapsURI',
              'types',
              'regularOpeningHours',
            ],
            locationRestriction: {
              center: { lat: originLat, lng: originLng },
              radius: 10000,
            },
            includedPrimaryTypes: ['hospital'],
            maxResultCount: 12,
          });
          places = resp?.places ?? [];
        } else if (searchTriggerKey.startsWith('text:') && searchQuery.trim()) {
          const resp = await PlaceClass.searchByText({
            textQuery: `${searchQuery.trim()} hospital`,
            fields: [
              'id',
              'displayName',
              'formattedAddress',
              'location',
              'nationalPhoneNumber',
              'internationalPhoneNumber',
              'rating',
              'googleMapsURI',
              'types',
            ],
            maxResultCount: 12,
          });
          places = resp?.places ?? [];
        }

        if (cancelled) return;

        const mapped: NearbyHospitalResult[] = places
          .filter((p) => p?.location)
          .map((p) => {
            const lat = typeof p.location.lat === 'function' ? p.location.lat() : Number(p.location.lat);
            const lng = typeof p.location.lng === 'function' ? p.location.lng() : Number(p.location.lng);
            return {
              placeId: String(p.id || `${lat},${lng}`),
              name: String(p.displayName || 'Hospital'),
              address: String(p.formattedAddress || 'Address unavailable'),
              phone: p.nationalPhoneNumber || p.internationalPhoneNumber || undefined,
              lat,
              lng,
              distanceKm:
                originLat !== null && originLng !== null
                  ? haversineKm(originLat, originLng, lat, lng)
                  : undefined,
              rating: typeof p.rating === 'number' ? p.rating : undefined,
              types: Array.isArray(p.types) ? p.types.map(String) : [],
              googleMapsUri: p.googleMapsURI ? String(p.googleMapsURI) : undefined,
            };
          })
          .sort((a, b) => (a.distanceKm ?? 999) - (b.distanceKm ?? 999));

        onSearchResultsRef.current(mapped);

        if (mapped.length > 0 && map) {
          map.panTo({ lat: mapped[0].lat, lng: mapped[0].lng });
          map.setZoom(13);
        }
      } catch (err) {
        if (cancelled) return;
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          onErrorRef.current('Google Maps quota reached. You can still manage saved hospitals manually.');
        } else {
          onErrorRef.current('Unable to fetch nearby hospitals right now. Please try searching by name or add your hospital manually.');
        }
      } finally {
        if (!cancelled) onLoadingRef.current(false);
      }
    };

    void runSearch();
    return () => {
      cancelled = true;
    };
  }, [placesLib, searchTriggerKey, searchQuery, originLat, originLng, map]);

  // Routes API (modern Route.computeRoutes + createPolylines)
  const routeLat = routeTarget?.lat ?? null;
  const routeLng = routeTarget?.lng ?? null;

  useEffect(() => {
    // Clear existing polylines
    polylinesRef.current.forEach((poly) => poly?.setMap?.(null));
    polylinesRef.current = [];

    if (!map || !routesLib?.Route || originLat === null || originLng === null || routeLat === null || routeLng === null) {
      return;
    }

    let cancelled = false;
    const drawRoute = async () => {
      try {
        const res = await routesLib.Route.computeRoutes({
          origin: { lat: originLat, lng: originLng },
          destination: { lat: routeLat, lng: routeLng },
          travelMode: 'DRIVING',
          fields: ['path', 'distanceMeters', 'durationMillis'],
        });
        if (cancelled) return;
        const route = res?.routes?.[0];
        if (!route || typeof route.createPolylines !== 'function') return;
        const created = route.createPolylines({
          map,
          polylineOptions: { strokeColor: '#0F766E', strokeWeight: 5, strokeOpacity: 0.85 },
        });
        polylinesRef.current = Array.isArray(created) ? created : [created];
      } catch (err) {
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        // Fallback external directions link remains available
      }
    };
    void drawRoute();
    return () => {
      cancelled = true;
      polylinesRef.current.forEach((poly) => poly?.setMap?.(null));
      polylinesRef.current = [];
    };
  }, [map, routesLib, originLat, originLng, routeLat, routeLng]);

  return (
    <>
      {userLocation && (
        <AdvancedMarker position={userLocation} title="Your location">
          <Pin background="#0F766E" glyphColor="#FFFFFF" borderColor="#115E59" />
        </AdvancedMarker>
      )}

      {results.map((h) => (
        <AdvancedMarker
          key={h.placeId}
          position={{ lat: h.lat, lng: h.lng }}
          title={h.name}
          onClick={() => onSelect(h)}
        >
          <Pin
            background={selected?.placeId === h.placeId ? '#DC2626' : '#0284C7'}
            glyphColor="#FFFFFF"
            borderColor="#FFFFFF"
          />
        </AdvancedMarker>
      ))}

      {selected && (
        <InfoWindow
          position={{ lat: selected.lat, lng: selected.lng }}
          onCloseClick={() => onSelect(null)}
        >
          <div className="p-1 max-w-[220px] text-slate-900">
            <p className="text-xs font-bold leading-snug">{selected.name}</p>
            <p className="text-[11px] text-slate-600 mt-1">{selected.address}</p>
            {selected.distanceKm !== undefined && (
              <p className="text-[11px] font-mono text-[#0F766E] mt-1">
                {selected.distanceKm.toFixed(1)} km away
              </p>
            )}
          </div>
        </InfoWindow>
      )}
    </>
  );
}

export function HospitalsView({
  uid,
  languageCode,
  savedHospitals,
  onRefresh,
}: HospitalsViewProps) {
  const { t } = useTranslation();
  const mapsApiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string) || '';

  const [tab, setTab] = useState<'nearby' | 'treatment' | 'favorites'>('nearby');
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [results, setResults] = useState<NearbyHospitalResult[]>([]);
  const [selected, setSelected] = useState<NearbyHospitalResult | null>(null);
  const [routeTarget, setRouteTarget] = useState<{ lat: number; lng: number } | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const [submittedSearch, setSubmittedSearch] = useState('');
  const [searchTriggerKey, setSearchTriggerKey] = useState('');
  const [loading, setLoading] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  // Manual entry form state
  const [showManualForm, setShowManualForm] = useState(false);
  const [manualName, setManualName] = useState('');
  const [manualAddress, setManualAddress] = useState('');
  const [manualPhone, setManualPhone] = useState('');
  const [manualServices, setManualServices] = useState('');
  const [manualDoctor, setManualDoctor] = useState('');
  const [manualSpecialty, setManualSpecialty] = useState('');
  const [manualDoctorPhone, setManualDoctorPhone] = useState('');
  const [saving, setSaving] = useState(false);

  // Edit doctor details for treatment hospital
  const treatmentHospital = savedHospitals.find((h) => h.isTreatmentHospital) ?? null;
  const [docName, setDocName] = useState(treatmentHospital?.treatingDoctorName || '');
  const [docSpecialty, setDocSpecialty] = useState(treatmentHospital?.treatingDoctorSpecialty || '');
  const [docPhone, setDocPhone] = useState(treatmentHospital?.treatingDoctorPhone || '');
  const [hospitalPhoneEdit, setHospitalPhoneEdit] = useState(treatmentHospital?.phone || '');
  const [patientNotes, setPatientNotes] = useState(treatmentHospital?.patientNotes || '');

  useEffect(() => {
    setDocName(treatmentHospital?.treatingDoctorName || '');
    setDocSpecialty(treatmentHospital?.treatingDoctorSpecialty || '');
    setDocPhone(treatmentHospital?.treatingDoctorPhone || '');
    setHospitalPhoneEdit(treatmentHospital?.phone || '');
    setPatientNotes(treatmentHospital?.patientNotes || '');
  }, [treatmentHospital?.id]);

  const handleRequestLocation = useCallback(() => {
    setMapError(null);
    if (!navigator.geolocation) {
      setMapError('Geolocation is not supported in this browser. Search by hospital name or city instead.');
      return;
    }
    setLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const loc = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setUserLocation(loc);
        setSearchTriggerKey(`nearby:${loc.lat.toFixed(4)},${loc.lng.toFixed(4)}:${Date.now()}`);
      },
      () => {
        setLoading(false);
        setMapError('Location permission was denied. You can search by city or hospital name above.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }, []);

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!searchInput.trim()) return;
    setSubmittedSearch(searchInput.trim());
    setSearchTriggerKey(`text:${searchInput.trim()}:${Date.now()}`);
  };

  const handleSaveFromVerified = async (h: NearbyHospitalResult, asTreatment: boolean) => {
    setActionNotice(null);
    try {
      const existing = savedHospitals.find((s) => s.placeId && s.placeId === h.placeId);
      if (existing) {
        await updateSavedHospital(
          uid,
          existing.id,
          {
            isFavorite: asTreatment ? existing.isFavorite : true,
            isTreatmentHospital: asTreatment ? true : existing.isTreatmentHospital,
          },
          savedHospitals
        );
      } else {
        await saveHospital(
          uid,
          {
            placeId: h.placeId,
            name: h.name,
            address: h.address,
            phone: h.phone || '',
            lat: h.lat,
            lng: h.lng,
            services: h.types.slice(0, 4).join(', '),
            emergencyDept: h.types.includes('hospital') ? 'Verified hospital listing' : '',
            sourceType: 'verified_google',
            isTreatmentHospital: asTreatment,
            isFavorite: true,
            googleMapsUri: h.googleMapsUri || '',
          },
          savedHospitals
        );
      }
      await onRefresh();
      setActionNotice(
        asTreatment
          ? `${h.name} saved as My Treatment Hospital.`
          : `${h.name} added to Favourites.`
      );
    } catch {
      setMapError('Unable to save hospital to your account.');
    }
  };

  const handleAddManual = async (e: FormEvent) => {
    e.preventDefault();
    if (!manualName.trim() || !manualAddress.trim()) return;
    setSaving(true);
    try {
      await saveHospital(
        uid,
        {
          name: manualName,
          address: manualAddress,
          phone: manualPhone,
          services: manualServices,
          sourceType: 'patient_entered',
          isTreatmentHospital: true,
          isFavorite: true,
          treatingDoctorName: manualDoctor,
          treatingDoctorSpecialty: manualSpecialty,
          treatingDoctorPhone: manualDoctorPhone,
        },
        savedHospitals
      );
      setShowManualForm(false);
      setManualName('');
      setManualAddress('');
      setManualPhone('');
      setManualServices('');
      setManualDoctor('');
      setManualSpecialty('');
      setManualDoctorPhone('');
      setTab('treatment');
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleSaveDoctorDetails = async (e: FormEvent) => {
    e.preventDefault();
    if (!treatmentHospital) return;
    setSaving(true);
    try {
      await updateSavedHospital(uid, treatmentHospital.id, {
        phone: hospitalPhoneEdit.trim(),
        treatingDoctorName: docName.trim(),
        treatingDoctorSpecialty: docSpecialty.trim(),
        treatingDoctorPhone: docPhone.trim(),
        patientNotes: patientNotes.trim(),
      });
      await onRefresh();
      setActionNotice('Treatment hospital & doctor details updated.');
    } finally {
      setSaving(false);
    }
  };

  const directionsLink = (h: { lat?: number; lng?: number; name: string; address: string }) => {
    const dest =
      typeof h.lat === 'number' && typeof h.lng === 'number'
        ? `${h.lat},${h.lng}`
        : encodeURIComponent(`${h.name}, ${h.address}`);
    return `https://www.google.com/maps/dir/?api=1&destination=${dest}`;
  };

  const favorites = savedHospitals.filter((h) => h.isFavorite);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {t('hospitals.title')}
          </h1>
          <p className="text-sm text-slate-600 mt-1">{t('hospitals.subtitle')}</p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
          {(
            [
              ['nearby', t('hospitals.nearbyTab')],
              ['treatment', t('hospitals.myTreatmentTab')],
              ['favorites', t('hospitals.favoritesTab')],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                tab === id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {actionNotice && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          {actionNotice}
        </div>
      )}

      {tab === 'nearby' && (
        <div className="space-y-4">
          {/* Controls */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center gap-3">
            <button
              type="button"
              onClick={handleRequestLocation}
              disabled={loading}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-xs font-semibold rounded-lg cursor-pointer shrink-0 whitespace-nowrap"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <MapPin className="w-4 h-4" />}
              {t('hospitals.requestLocation')}
            </button>

            <form onSubmit={handleSearchSubmit} className="flex-1 flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder={t('hospitals.searchPlaceholder')}
                  className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <button
                type="submit"
                disabled={loading || !searchInput.trim()}
                className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
              >
                {t('hospitals.searchBtn')}
              </button>
            </form>

            <button
              type="button"
              onClick={() => setShowManualForm(!showManualForm)}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer shrink-0 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              {t('hospitals.addManual')}
            </button>
          </div>

          <p className="text-[11px] text-slate-500">
            {t('hospitals.locationNotice')} {t('hospitals.mapTermsNote')}
          </p>

          {mapError && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
              {mapError}
            </div>
          )}

          {/* Manual entry drawer */}
          {showManualForm && (
            <form
              onSubmit={handleAddManual}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
            >
              <h2 className="text-sm font-semibold text-slate-900">
                {t('hospitals.addManual')} ({t('hospitals.patientSource')})
              </h2>
              <div className="grid sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Hospital name *"
                  value={manualName}
                  onChange={(e) => setManualName(e.target.value)}
                  className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
                <input
                  type="tel"
                  placeholder="Hospital phone"
                  value={manualPhone}
                  onChange={(e) => setManualPhone(e.target.value)}
                  className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
                <input
                  type="text"
                  required
                  placeholder="Address *"
                  value={manualAddress}
                  onChange={(e) => setManualAddress(e.target.value)}
                  className="px-3 py-2 text-sm border border-slate-200 rounded-lg sm:col-span-2"
                />
                <input
                  type="text"
                  placeholder="Services (e.g., Cardiology, Emergency)"
                  value={manualServices}
                  onChange={(e) => setManualServices(e.target.value)}
                  className="px-3 py-2 text-sm border border-slate-200 rounded-lg sm:col-span-2"
                />
                <input
                  type="text"
                  placeholder="Treating doctor name"
                  value={manualDoctor}
                  onChange={(e) => setManualDoctor(e.target.value)}
                  className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
                <input
                  type="text"
                  placeholder="Specialty"
                  value={manualSpecialty}
                  onChange={(e) => setManualSpecialty(e.target.value)}
                  className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold bg-[#0F766E] text-white rounded-lg cursor-pointer"
                >
                  {t('common.save')}
                </button>
                <button
                  type="button"
                  onClick={() => setShowManualForm(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 border border-slate-200 rounded-lg cursor-pointer"
                >
                  {t('common.cancel')}
                </button>
              </div>
            </form>
          )}

          {/* Split map + list */}
          <div className="grid lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden h-[460px]">
              {mapsApiKey ? (
                <APIProvider apiKey={mapsApiKey} language={languageCode}>
                  <GoogleMap
                    mapId="DEMO_MAP_ID"
                    internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                    defaultCenter={DEFAULT_CENTER}
                    defaultZoom={11}
                    gestureHandling="greedy"
                    style={{ width: '100%', height: '100%' }}
                  >
                    <HospitalMapContent
                      userLocation={userLocation}
                      results={results}
                      selected={selected}
                      onSelect={setSelected}
                      routeTarget={routeTarget}
                      onSearchResults={setResults}
                      searchTriggerKey={searchTriggerKey}
                      searchQuery={submittedSearch}
                      onLoadingChange={setLoading}
                      onError={setMapError}
                    />
                  </GoogleMap>
                </APIProvider>
              ) : (
                <div className="h-full flex flex-col items-center justify-center p-8 text-center bg-slate-50">
                  <Hospital className="w-8 h-8 text-slate-400 mb-3" />
                  <p className="text-sm font-semibold text-slate-800">Interactive map key unavailable</p>
                  <p className="text-xs text-slate-500 mt-1 max-w-sm">
                    Use "Add Hospital Manually" to record your treatment hospital and doctor details.
                  </p>
                </div>
              )}
            </div>

            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 max-h-[460px] overflow-y-auto space-y-3">
              <h2 className="text-sm font-semibold text-slate-900">
                {results.length > 0 ? `Verified Results (${results.length})` : t('hospitals.nearbyTab')}
              </h2>

              {results.length === 0 ? (
                <p className="text-xs text-slate-500 leading-relaxed py-6">
                  {t('hospitals.noNearbyYet')}
                </p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {results.map((h) => (
                    <li
                      key={h.placeId}
                      className={`py-3.5 space-y-2 ${selected?.placeId === h.placeId ? 'bg-teal-50/40 -mx-2 px-2 rounded-lg' : ''}`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelected(h)}
                        className="text-left w-full cursor-pointer"
                      >
                        <p className="text-sm font-semibold text-slate-900">{h.name}</p>
                        <p className="text-xs text-slate-600 mt-0.5">{h.address}</p>
                        <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                          {t('common.verified')}
                          {h.distanceKm !== undefined ? ` · ${h.distanceKm.toFixed(1)} km` : ''}
                          {h.rating !== undefined ? ` · ${h.rating.toFixed(1)} / 5` : ''}
                          {h.phone ? ` · ${h.phone}` : ''}
                        </p>
                      </button>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void handleSaveFromVerified(h, true)}
                          className="px-2.5 py-1.5 text-[11px] font-semibold bg-[#0F766E] text-white rounded-md hover:bg-[#115E59] cursor-pointer"
                        >
                          {t('common.setTreatment')}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleSaveFromVerified(h, false)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                        >
                          <Heart className="w-3 h-3" />
                          {t('common.favorite')}
                        </button>
                        {userLocation && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelected(h);
                              setRouteTarget({ lat: h.lat, lng: h.lng });
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                          >
                            <Navigation className="w-3 h-3" />
                            Route
                          </button>
                        )}
                        <a
                          href={directionsLink(h)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-[#0F766E] hover:underline"
                        >
                          {t('common.directions')}
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'treatment' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-3xl space-y-6">
          {!treatmentHospital ? (
            <div className="py-10 text-center space-y-3">
              <Hospital className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-sm font-semibold text-slate-900">
                {t('dashboard.noTreatmentTitle')}
              </p>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                {t('dashboard.noTreatmentDesc')}
              </p>
              <div className="flex justify-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setTab('nearby')}
                  className="px-4 py-2 text-xs font-semibold bg-[#0F766E] text-white rounded-lg cursor-pointer"
                >
                  {t('hospitals.nearbyTab')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTab('nearby');
                    setShowManualForm(true);
                  }}
                  className="px-4 py-2 text-xs font-medium border border-slate-200 rounded-lg cursor-pointer"
                >
                  {t('hospitals.addManual')}
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-slate-100">
                <div>
                  <p className="text-xs text-slate-500 mb-1">
                    {treatmentHospital.sourceType === 'verified_google'
                      ? t('hospitals.verifiedSource')
                      : t('hospitals.patientSource')}
                  </p>
                  <h2 className="text-xl font-bold text-slate-900">{treatmentHospital.name}</h2>
                  <p className="text-sm text-slate-600 mt-1">{treatmentHospital.address}</p>
                  {treatmentHospital.services && (
                    <p className="text-xs text-slate-500 mt-1.5">
                      {t('hospitals.services')}: {treatmentHospital.services}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  {treatmentHospital.phone && (
                    <a
                      href={`tel:${treatmentHospital.phone}`}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#0F766E] text-white rounded-lg"
                    >
                      <PhoneCall className="w-3.5 h-3.5" />
                      {t('common.callNow')}
                    </a>
                  )}
                  <a
                    href={directionsLink(treatmentHospital)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50"
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    {t('common.directions')}
                  </a>
                </div>
              </div>

              <div className="bg-amber-50 border border-amber-200 rounded-lg p-3.5 flex items-start gap-2.5 text-xs text-amber-900">
                <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <span>
                  {t('hospitals.integrationWarning')}. In an emergency, dial{' '}
                  <a href="tel:112" className="font-bold underline">
                    112
                  </a>{' '}
                  or call this hospital directly.
                </span>
              </div>

              <form onSubmit={handleSaveDoctorDetails} className="space-y-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Stethoscope className="w-4 h-4 text-[#0F766E]" />
                  {t('hospitals.doctorDetails')} ({t('hospitals.patientSource')})
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Hospital Contact Number
                    </label>
                    <input
                      type="tel"
                      value={hospitalPhoneEdit}
                      onChange={(e) => setHospitalPhoneEdit(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t('hospitals.doctorName')}
                    </label>
                    <input
                      type="text"
                      value={docName}
                      onChange={(e) => setDocName(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t('hospitals.specialty')}
                    </label>
                    <input
                      type="text"
                      value={docSpecialty}
                      onChange={(e) => setDocSpecialty(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t('hospitals.doctorPhone')}
                    </label>
                    <input
                      type="tel"
                      value={docPhone}
                      onChange={(e) => setDocPhone(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t('hospitals.patientNotes')}
                  </label>
                  <textarea
                    rows={3}
                    value={patientNotes}
                    onChange={(e) => setPatientNotes(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>

                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0F766E] text-white text-xs font-semibold rounded-lg hover:bg-[#115E59] cursor-pointer"
                >
                  {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                  {t('common.save')}
                </button>
              </form>
            </>
          )}
        </div>
      )}

      {tab === 'favorites' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          {favorites.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">{t('common.noData')}</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {favorites.map((h) => (
                <li
                  key={h.id}
                  className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {h.name}
                      {h.isTreatmentHospital && (
                        <span className="text-xs font-medium text-[#0F766E]">
                          {' '}
                          · {t('common.treatmentActive')}
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5">{h.address}</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {h.sourceType === 'verified_google'
                        ? t('hospitals.verifiedSource')
                        : t('hospitals.patientSource')}
                      {h.phone ? ` · ${h.phone}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {!h.isTreatmentHospital && (
                      <button
                        type="button"
                        onClick={async () => {
                          await updateSavedHospital(
                            uid,
                            h.id,
                            { isTreatmentHospital: true },
                            savedHospitals
                          );
                          await onRefresh();
                        }}
                        className="px-3 py-1.5 text-xs font-semibold text-[#0F766E] border border-teal-200 bg-teal-50 rounded-lg cursor-pointer"
                      >
                        {t('common.setTreatment')}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteSavedHospital(uid, h.id);
                        await onRefresh();
                      }}
                      aria-label={t('common.delete')}
                      className="p-2 text-slate-400 hover:text-red-600 rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
