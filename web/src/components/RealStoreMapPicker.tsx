import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import { Loader2, MapPin, Search, X } from 'lucide-react';
import { Language } from '../types';

export interface PickedMapPoint {
  lat: number;
  lng: number;
  labelAr: string;
  labelEn: string;
}

interface NominatimResult {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
  name?: string;
}

interface RealStoreMapPickerProps {
  lat: number;
  lng: number;
  lang: Language;
  cityHintEn?: string;
  onChange: (point: PickedMapPoint) => void;
}

const rawFetch: typeof fetch = (input, init) => {
  const fn: typeof fetch =
    (typeof window !== 'undefined' && (window as any).CapacitorWebFetch) || fetch;
  return fn(input, init);
};

function createStorePinIcon(): L.DivIcon {
  return L.divIcon({
    className: 'mobiely-store-pin',
    iconSize: [38, 46],
    iconAnchor: [19, 44],
    html: `
      <div style="display:flex;flex-direction:column;align-items:center;pointer-events:auto;">
        <div style="width:36px;height:36px;border-radius:9999px;background:#0F6B5D;border:3px solid #ffffff;box-shadow:0 6px 16px rgba(15,107,93,0.45);display:flex;align-items:center;justify-content:center;">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/>
            <circle cx="12" cy="10" r="3"/>
          </svg>
        </div>
        <div style="width:8px;height:8px;border-radius:9999px;background:#0F6B5D;margin-top:2px;box-shadow:0 2px 6px rgba(0,0,0,0.3);"></div>
      </div>
    `,
  });
}

function createBlueDotIcon(): L.DivIcon {
  return L.divIcon({
    className: 'mobiely-gps-blue-dot',
    iconSize: [36, 36],
    iconAnchor: [18, 18],
    html: `
      <div style="position:relative;width:36px;height:36px;display:flex;align-items:center;justify-content:center;">
        <div style="position:absolute;inset:2px;border-radius:9999px;background:rgba(37,99,235,0.22);border:1.5px solid rgba(37,99,235,0.45);"></div>
        <div style="width:14px;height:14px;border-radius:9999px;background:#2563EB;border:2.5px solid #ffffff;box-shadow:0 2px 8px rgba(37,99,235,0.65);position:relative;z-index:2;"></div>
      </div>
    `,
  });
}

function shortPlaceName(displayName: string): string {
  const parts = displayName
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  return parts.slice(0, 2).join('، ') || displayName;
}

export function RealStoreMapPicker({
  lat,
  lng,
  lang,
  cityHintEn,
  onChange,
}: RealStoreMapPickerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const storeMarkerRef = useRef<L.Marker | null>(null);
  const userDotMarkerRef = useRef<L.Marker | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<NominatimResult[]>([]);
  const [searchMessage, setSearchMessage] = useState('');
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState('');

  const reverseGeocode = async (targetLat: number, targetLng: number, fallbackAr: string, fallbackEn: string) => {
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
        targetLat
      )}&lon=${encodeURIComponent(targetLng)}&accept-language=${lang === 'ar' ? 'ar,en' : 'en,ar'}`;
      const res = await rawFetch(url, {
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) throw new Error('reverse failed');
      const data = await res.json();
      const label = data?.display_name ? shortPlaceName(String(data.display_name)) : '';
      if (label) {
        onChangeRef.current({
          lat: Number(targetLat.toFixed(6)),
          lng: Number(targetLng.toFixed(6)),
          labelAr: label,
          labelEn: label,
        });
        return;
      }
    } catch {
      // Fallback to coordinate/custom label
    }
    onChangeRef.current({
      lat: Number(targetLat.toFixed(6)),
      lng: Number(targetLng.toFixed(6)),
      labelAr: fallbackAr,
      labelEn: fallbackEn,
    });
  };

  // Initialize Leaflet map once
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [lat, lng],
      zoom: 14,
      zoomControl: true,
      attributionControl: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
    }).addTo(map);

    const marker = L.marker([lat, lng], {
      icon: createStorePinIcon(),
      draggable: true,
    }).addTo(map);

    marker.on('dragend', () => {
      const pos = marker.getLatLng();
      onChangeRef.current({
        lat: Number(pos.lat.toFixed(6)),
        lng: Number(pos.lng.toFixed(6)),
        labelAr: 'موقع المتجر المحدد',
        labelEn: 'Selected store location',
      });
      void reverseGeocode(pos.lat, pos.lng, 'موقع المتجر المحدد', 'Selected store location');
    });

    map.on('click', (e: L.LeafletMouseEvent) => {
      const { lat: clickLat, lng: clickLng } = e.latlng;
      marker.setLatLng([clickLat, clickLng]);
      onChangeRef.current({
        lat: Number(clickLat.toFixed(6)),
        lng: Number(clickLng.toFixed(6)),
        labelAr: 'موقع المتجر المحدد',
        labelEn: 'Selected store location',
      });
      void reverseGeocode(clickLat, clickLng, 'موقع المتجر المحدد', 'Selected store location');
    });

    mapRef.current = map;
    storeMarkerRef.current = marker;

    // Ensure Leaflet recalculates tile bounds after the sheet slide-up animation
    const t1 = window.setTimeout(() => map.invalidateSize(), 120);
    const t2 = window.setTimeout(() => map.invalidateSize(), 350);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      map.remove();
      mapRef.current = null;
      storeMarkerRef.current = null;
      userDotMarkerRef.current = null;
    };
  }, []);

  // Sync map & marker when parent updates lat/lng (e.g. clicking a quick landmark chip)
  useEffect(() => {
    const map = mapRef.current;
    const marker = storeMarkerRef.current;
    if (!map || !marker) return;
    const cur = marker.getLatLng();
    if (Math.abs(cur.lat - lat) > 0.00001 || Math.abs(cur.lng - lng) > 0.00001) {
      marker.setLatLng([lat, lng]);
      map.flyTo([lat, lng], Math.max(map.getZoom(), 15), { duration: 0.45 });
    }
  }, [lat, lng]);

  const handleSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const q = searchQuery.trim();
    if (!q) {
      setResults([]);
      setSearchMessage('');
      return;
    }
    setSearching(true);
    setSearchMessage('');
    setGeoError('');
    try {
      const queryWithContext =
        cityHintEn && !q.toLowerCase().includes(cityHintEn.toLowerCase()) && q.length < 24
          ? `${q}, ${cityHintEn}, Sudan`
          : q;
      const acceptLang = lang === 'ar' ? 'ar,en' : 'en,ar';
      let url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=sd&q=${encodeURIComponent(
        queryWithContext
      )}&accept-language=${acceptLang}`;
      let res = await rawFetch(url, { headers: { Accept: 'application/json' } });
      let data: NominatimResult[] = res.ok ? await res.json() : [];

      if (data.length === 0) {
        url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&q=${encodeURIComponent(
          q
        )}&accept-language=${acceptLang}`;
        res = await rawFetch(url, { headers: { Accept: 'application/json' } });
        data = res.ok ? await res.json() : [];
      }

      setResults(data);
      if (data.length === 0) {
        setSearchMessage(
          lang === 'ar'
            ? 'لم يتم العثور على هذا الموقع — جرّب اسماً أقرب أو اضغط على الخريطة.'
            : 'Location not found — try a nearby landmark or tap the map.'
        );
      }
    } catch {
      setSearchMessage(
        lang === 'ar'
          ? 'تعذر البحث حالياً — يمكنك تحديد الموقع مباشرة على الخريطة.'
          : 'Search unavailable right now — tap directly on the map.'
      );
    } finally {
      setSearching(false);
    }
  };

  const handleSelectResult = (item: NominatimResult) => {
    const rLat = Number(item.lat);
    const rLng = Number(item.lon);
    if (Number.isNaN(rLat) || Number.isNaN(rLng)) return;
    const label = shortPlaceName(item.display_name);
    setResults([]);
    setSearchMessage('');
    setSearchQuery(label);
    if (storeMarkerRef.current) {
      storeMarkerRef.current.setLatLng([rLat, rLng]);
    }
    if (mapRef.current) {
      mapRef.current.flyTo([rLat, rLng], 16, { duration: 0.6 });
    }
    onChangeRef.current({
      lat: Number(rLat.toFixed(6)),
      lng: Number(rLng.toFixed(6)),
      labelAr: label,
      labelEn: label,
    });
  };

  const handleLocateMe = async () => {
    setLocating(true);
    setGeoError('');
    try {
      let userLat: number | null = null;
      let userLng: number | null = null;

      if (Capacitor.isNativePlatform()) {
        const perm = await Geolocation.requestPermissions().catch(() => null);
        if (perm && perm.location === 'denied' && perm.coarseLocation === 'denied') {
          throw new Error('PERMISSION_DENIED');
        }
        const pos = await Geolocation.getCurrentPosition({
          enableHighAccuracy: true,
          timeout: 12000,
        });
        userLat = pos.coords.latitude;
        userLng = pos.coords.longitude;
      } else if (typeof navigator !== 'undefined' && navigator.geolocation) {
        const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: true,
            timeout: 12000,
            maximumAge: 10000,
          });
        });
        userLat = pos.coords.latitude;
        userLng = pos.coords.longitude;
      } else {
        throw new Error('UNSUPPORTED');
      }

      if (userLat != null && userLng != null) {
        const map = mapRef.current;
        if (map) {
          if (userDotMarkerRef.current) {
            userDotMarkerRef.current.setLatLng([userLat, userLng]);
          } else {
            userDotMarkerRef.current = L.marker([userLat, userLng], {
              icon: createBlueDotIcon(),
              interactive: false,
            }).addTo(map);
          }
          if (storeMarkerRef.current) {
            storeMarkerRef.current.setLatLng([userLat, userLng]);
          }
          map.flyTo([userLat, userLng], 17, { duration: 0.7 });
        }
        onChangeRef.current({
          lat: Number(userLat.toFixed(6)),
          lng: Number(userLng.toFixed(6)),
          labelAr: 'موقعي الحالي (GPS)',
          labelEn: 'My Current Location (GPS)',
        });
        void reverseGeocode(userLat, userLng, 'موقعي الحالي (GPS)', 'My Current Location (GPS)');
      }
    } catch {
      setGeoError(
        lang === 'ar'
          ? 'تعذر تحديد موقعك الحالي — تأكد من تفعيل خدمة الموقع (GPS) والسماح للتطبيق.'
          : 'Could not get your current location — please enable GPS and grant location permission.'
      );
    } finally {
      setLocating(false);
    }
  };

  return (
    <div className="space-y-2.5">
      {/* Real Location Search Bar */}
      <div className="relative z-30">
        <form onSubmit={handleSearch} className="flex items-center gap-2">
          <div className="flex-1 flex items-center gap-2 h-11 px-3 rounded-[12px] bg-[var(--field)] border border-[var(--border)] focus-within:border-[var(--brand)]">
            <Search className="w-4 h-4 text-[var(--text-secondary)] shrink-0" aria-hidden="true" />
            <input
              id="store-map-search-input"
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (!e.target.value.trim()) {
                  setResults([]);
                  setSearchMessage('');
                }
              }}
              placeholder={
                lang === 'ar'
                  ? 'ابحث عن شارع، حي، أو سوق (مثلاً السوق الكبير)...'
                  : 'Search street, district, or market...'
              }
              className="flex-1 min-w-0 bg-transparent text-[13.5px] text-[var(--text)] placeholder:text-[var(--placeholder)] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setResults([]);
                  setSearchMessage('');
                }}
                aria-label={lang === 'ar' ? 'مسح البحث' : 'Clear search'}
                className="p-1 text-[var(--text-secondary)] hover:text-[var(--text)]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <button
            type="submit"
            disabled={searching}
            className="h-11 px-3.5 rounded-[12px] bg-[var(--brand)] text-[var(--on-brand)] text-[13px] font-semibold shrink-0 inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
          >
            {searching ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <span>{lang === 'ar' ? 'بحث' : 'Search'}</span>
            )}
          </button>
        </form>

        {/* Search Results Dropdown */}
        {results.length > 0 && (
          <div className="absolute start-0 end-0 mt-1.5 rounded-[14px] bg-[var(--bg)] border border-[var(--border)] shadow-2xl max-h-48 overflow-y-auto divide-y divide-[var(--border-subtle)]">
            {results.map((item) => (
              <button
                key={item.place_id}
                type="button"
                onClick={() => handleSelectResult(item)}
                className="w-full px-3.5 py-2.5 text-start hover:bg-[var(--field-hover)] flex items-start gap-2.5 transition-colors"
              >
                <MapPin className="w-4 h-4 text-[var(--brand)] shrink-0 mt-0.5" aria-hidden="true" />
                <span className="text-[12.5px] leading-snug text-[var(--text)] line-clamp-2">
                  {item.display_name}
                </span>
              </button>
            ))}
          </div>
        )}

        {searchMessage && (
          <p className="text-[12px] text-[var(--text-secondary)] mt-1.5 px-1">{searchMessage}</p>
        )}
      </div>

      {/* Real Interactive Leaflet Map + Floating Blue-Dot My Location Button */}
      <div className="relative h-64 sm:h-72 w-full rounded-[14px] overflow-hidden border border-[var(--border)] bg-[#E8EFEA]">
        <div ref={containerRef} className="w-full h-full z-10" />

        {/* Blue-Dot "My Exact Location" Floating Button */}
        <button
          id="store-map-locate-me"
          type="button"
          onClick={handleLocateMe}
          disabled={locating}
          aria-label={lang === 'ar' ? 'الانتقال إلى موقعي الحالي' : 'Go to my current location'}
          title={lang === 'ar' ? 'موقعي الحالي (GPS)' : 'My exact location (GPS)'}
          className="absolute bottom-3 end-3 z-[400] w-11 h-11 rounded-full bg-white shadow-[0_4px_14px_rgba(0,0,0,0.28)] border border-slate-200 flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
        >
          {locating ? (
            <Loader2 className="w-5 h-5 text-[#2563EB] animate-spin" />
          ) : (
            <span className="relative flex items-center justify-center w-6 h-6">
              <span className="absolute inset-0 rounded-full bg-[#2563EB]/20 border border-[#2563EB]/45" />
              <span className="w-3 h-3 rounded-full bg-[#2563EB] border-2 border-white shadow-sm relative z-10" />
            </span>
          )}
        </button>
      </div>

      {geoError && (
        <p className="text-[12px] font-medium text-[#B4232C] px-1">{geoError}</p>
      )}
    </div>
  );
}
