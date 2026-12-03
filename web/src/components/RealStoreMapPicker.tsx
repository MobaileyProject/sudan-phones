import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import { Layers, Loader2, MapPin, Search, X } from 'lucide-react';
import { Language } from '../types';

export interface PickedMapPoint {
  lat: number;
  lng: number;
  labelAr: string;
  labelEn: string;
}

interface RealStoreMapPickerProps {
  lat: number;
  lng: number;
  lang: Language;
  cityHintEn?: string;
  onChange: (point: PickedMapPoint) => void;
}

interface GooglePlacePrediction {
  place_id: string;
  description: string;
  main_text: string;
  secondary_text: string;
}

interface NominatimResult {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
  name?: string;
}

const GOOGLE_MAPS_API_KEY = (
  import.meta.env.VITE_GOOGLE_MAPS_API_KEY || ''
).trim();

const rawFetch: typeof fetch = (input, init) => {
  const fn: typeof fetch =
    (typeof window !== 'undefined' && (window as any).CapacitorWebFetch) || fetch;
  return fn(input, init);
};

let googleMapsLoaderPromise: Promise<any> | null = null;

function loadGoogleMapsApi(apiKey: string, lang: Language): Promise<any> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('No window'));
  }
  const win = window as any;
  if (win.google?.maps?.places) {
    return Promise.resolve(win.google.maps);
  }
  if (googleMapsLoaderPromise) {
    return googleMapsLoaderPromise;
  }

  googleMapsLoaderPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-mobiely-gmaps="1"]'
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(win.google?.maps));
      existing.addEventListener('error', () =>
        reject(new Error('Failed to load Google Maps'))
      );
      return;
    }

    const script = document.createElement('script');
    script.dataset.mobielyGmaps = '1';
    script.async = true;
    script.defer = true;
    script.src =
      `https://maps.googleapis.com/maps/api/js` +
      `?key=${encodeURIComponent(apiKey)}` +
      `&libraries=places` +
      `&language=${lang === 'ar' ? 'ar' : 'en'}` +
      `&region=SD` +
      `&v=weekly`;
    script.onload = () => {
      if (win.google?.maps) {
        resolve(win.google.maps);
      } else {
        googleMapsLoaderPromise = null;
        reject(new Error('Google Maps loaded without window.google.maps'));
      }
    };
    script.onerror = () => {
      googleMapsLoaderPromise = null;
      reject(new Error('Failed to load Google Maps script'));
    };
    document.head.appendChild(script);
  });

  return googleMapsLoaderPromise;
}

async function getCurrentDevicePosition(): Promise<{
  lat: number;
  lng: number;
  accuracy: number;
}> {
  if (Capacitor.isNativePlatform()) {
    const perm = await Geolocation.checkPermissions();
    if (perm.location !== 'granted' && perm.coarseLocation !== 'granted') {
      const req = await Geolocation.requestPermissions();
      if (req.location !== 'granted' && req.coarseLocation !== 'granted') {
        throw new Error('PERMISSION_DENIED');
      }
    }
    const pos = await Geolocation.getCurrentPosition({
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: 10000,
    });
    return {
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracy: pos.coords.accuracy || 30,
    };
  }

  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    throw new Error('UNSUPPORTED');
  }

  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy || 30,
        }),
      (err) => reject(err),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 }
    );
  });
}

function shortPlaceName(displayName: string): string {
  const parts = displayName
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  return parts.slice(0, 2).join('، ') || displayName;
}

function GoogleStoreMapPicker({
  lat,
  lng,
  lang,
  onChange,
}: RealStoreMapPickerProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const storeMarkerRef = useRef<any>(null);
  const userDotMarkerRef = useRef<any>(null);
  const userAccuracyCircleRef = useRef<any>(null);
  const autocompleteServiceRef = useRef<any>(null);
  const placesServiceRef = useRef<any>(null);
  const geocoderRef = useRef<any>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const [mapsReady, setMapsReady] = useState(false);
  const [mapsError, setMapsError] = useState<string | null>(null);
  const [mapType, setMapType] = useState<'roadmap' | 'hybrid'>('roadmap');

  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [predictions, setPredictions] = useState<GooglePlacePrediction[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState<string | null>(null);

  const reverseGeocodeGoogle = (targetLat: number, targetLng: number) => {
    const geocoder = geocoderRef.current;
    const fallbackAr = `موقع محدد (${targetLat.toFixed(4)}، ${targetLng.toFixed(4)})`;
    const fallbackEn = `Pinned location (${targetLat.toFixed(4)}, ${targetLng.toFixed(4)})`;

    if (!geocoder) {
      onChangeRef.current({
        lat: Number(targetLat.toFixed(5)),
        lng: Number(targetLng.toFixed(5)),
        labelAr: fallbackAr,
        labelEn: fallbackEn,
      });
      return;
    }

    geocoder.geocode(
      { location: { lat: targetLat, lng: targetLng } },
      (results: any[] | null, status: string) => {
        if (status === 'OK' && results && results.length > 0) {
          const label = shortPlaceName(results[0].formatted_address || '');
          onChangeRef.current({
            lat: Number(targetLat.toFixed(5)),
            lng: Number(targetLng.toFixed(5)),
            labelAr: label || fallbackAr,
            labelEn: label || fallbackEn,
          });
        } else {
          onChangeRef.current({
            lat: Number(targetLat.toFixed(5)),
            lng: Number(targetLng.toFixed(5)),
            labelAr: fallbackAr,
            labelEn: fallbackEn,
          });
        }
      }
    );
  };

  useEffect(() => {
    let cancelled = false;

    loadGoogleMapsApi(GOOGLE_MAPS_API_KEY, lang)
      .then((gmaps) => {
        if (cancelled || !mapContainerRef.current) return;

        const map = new gmaps.Map(mapContainerRef.current, {
          center: { lat, lng },
          zoom: 15,
          mapTypeId: 'roadmap',
          disableDefaultUI: true,
          zoomControl: true,
          gestureHandling: 'greedy',
          clickableIcons: true,
        });

        const storeMarker = new gmaps.Marker({
          position: { lat, lng },
          map,
          draggable: true,
          animation: gmaps.Animation.DROP,
          title: lang === 'ar' ? 'موقع المتجر' : 'Store Location',
        });

        const updatePin = (newLat: number, newLng: number) => {
          storeMarker.setPosition({ lat: newLat, lng: newLng });
          onChangeRef.current({
            lat: Number(newLat.toFixed(5)),
            lng: Number(newLng.toFixed(5)),
            labelAr: `موقع محدد (${newLat.toFixed(4)}، ${newLng.toFixed(4)})`,
            labelEn: `Pinned location (${newLat.toFixed(4)}, ${newLng.toFixed(4)})`,
          });
          reverseGeocodeGoogle(newLat, newLng);
        };

        map.addListener('click', (e: any) => {
          if (!e?.latLng) return;
          updatePin(e.latLng.lat(), e.latLng.lng());
        });

        storeMarker.addListener('dragend', () => {
          const pos = storeMarker.getPosition();
          if (!pos) return;
          updatePin(pos.lat(), pos.lng());
        });

        mapRef.current = map;
        storeMarkerRef.current = storeMarker;
        geocoderRef.current = new gmaps.Geocoder();
        if (gmaps.places) {
          autocompleteServiceRef.current =
            new gmaps.places.AutocompleteService();
          placesServiceRef.current = new gmaps.places.PlacesService(map);
        }

        setMapsReady(true);
        setMapsError(null);
      })
      .catch(() => {
        if (!cancelled) {
          setMapsError(
            lang === 'ar'
              ? 'تعذر تحميل خرائط قوقل — تأكد من الاتصال بالإنترنت'
              : 'Could not load Google Maps — check your internet connection'
          );
        }
      });

    return () => {
      cancelled = true;
      mapRef.current = null;
      storeMarkerRef.current = null;
      userDotMarkerRef.current = null;
      userAccuracyCircleRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep map + store marker synced when city / quick landmark props change
  useEffect(() => {
    const map = mapRef.current;
    const marker = storeMarkerRef.current;
    if (!map || !marker) return;
    const cur = marker.getPosition();
    if (
      cur &&
      Math.abs(cur.lat() - lat) < 0.00002 &&
      Math.abs(cur.lng() - lng) < 0.00002
    ) {
      return;
    }
    marker.setPosition({ lat, lng });
    map.panTo({ lat, lng });
    if ((map.getZoom() || 15) < 15) {
      map.setZoom(15);
    }
  }, [lat, lng]);

  // Toggle roadmap / hybrid satellite
  useEffect(() => {
    if (mapRef.current) {
      mapRef.current.setMapTypeId(mapType);
    }
  }, [mapType]);

  // Debounced live Google Places Autocomplete as user types
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q || q.length < 2 || !mapsReady) {
      setPredictions([]);
      setSearchError(null);
      return;
    }

    const timer = window.setTimeout(() => {
      runGoogleSearch(q);
    }, 300);

    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery, mapsReady]);

  const runGoogleSearch = (rawQuery?: string) => {
    const q = (rawQuery ?? searchQuery).trim();
    if (!q) {
      setPredictions([]);
      return;
    }

    setSearching(true);
    setSearchError(null);

    const ac = autocompleteServiceRef.current;
    if (ac) {
      const mapBounds = mapRef.current?.getBounds?.();
      ac.getPlacePredictions(
        {
          input: q,
          componentRestrictions: { country: 'sd' },
          ...(mapBounds ? { bounds: mapBounds } : {}),
        },
        (preds: any[] | null, status: string) => {
          if (status === 'OK' && preds && preds.length > 0) {
            setPredictions(
              preds.slice(0, 6).map((p) => ({
                place_id: p.place_id,
                description: p.description,
                main_text:
                  p.structured_formatting?.main_text ||
                  shortPlaceName(p.description),
                secondary_text: p.structured_formatting?.secondary_text || '',
              }))
            );
            setSearching(false);
            return;
          }

          // Fallback without country restriction in case user searches an international landmark or English alias
          ac.getPlacePredictions(
            { input: q },
            (globalPreds: any[] | null, globalStatus: string) => {
              if (
                globalStatus === 'OK' &&
                globalPreds &&
                globalPreds.length > 0
              ) {
                setPredictions(
                  globalPreds.slice(0, 6).map((p) => ({
                    place_id: p.place_id,
                    description: p.description,
                    main_text:
                      p.structured_formatting?.main_text ||
                      shortPlaceName(p.description),
                    secondary_text:
                      p.structured_formatting?.secondary_text || '',
                  }))
                );
                setSearching(false);
                return;
              }

              // Final fallback: Google Geocoder text search
              const geocoder = geocoderRef.current;
              if (geocoder) {
                geocoder.geocode(
                  { address: q, region: 'SD' },
                  (geoRes: any[] | null, geoStatus: string) => {
                    setSearching(false);
                    if (geoStatus === 'OK' && geoRes && geoRes.length > 0) {
                      setPredictions(
                        geoRes.slice(0, 5).map((r) => ({
                          place_id: r.place_id,
                          description: r.formatted_address,
                          main_text: shortPlaceName(r.formatted_address),
                          secondary_text: r.formatted_address,
                        }))
                      );
                    } else {
                      setPredictions([]);
                      setSearchError(
                        lang === 'ar'
                          ? 'لم يتم العثور على نتائج — جرب اسم شارع أو سوق أو حي'
                          : 'No places found — try a street, market, or district'
                      );
                    }
                  }
                );
              } else {
                setSearching(false);
                setPredictions([]);
                setSearchError(
                  lang === 'ar'
                    ? 'لم يتم العثور على نتائج'
                    : 'No places found'
                );
              }
            }
          );
        }
      );
      return;
    }

    setSearching(false);
  };

  const handleSelectPrediction = (pred: GooglePlacePrediction) => {
    setPredictions([]);
    setSearchQuery(pred.main_text);
    setSearchError(null);

    const applyFoundLocation = (
      foundLat: number,
      foundLng: number,
      name: string
    ) => {
      const map = mapRef.current;
      const marker = storeMarkerRef.current;
      if (marker) marker.setPosition({ lat: foundLat, lng: foundLng });
      if (map) {
        map.panTo({ lat: foundLat, lng: foundLng });
        map.setZoom(17);
      }
      onChangeRef.current({
        lat: Number(foundLat.toFixed(5)),
        lng: Number(foundLng.toFixed(5)),
        labelAr: name,
        labelEn: name,
      });
    };

    const ps = placesServiceRef.current;
    if (ps) {
      ps.getDetails(
        {
          placeId: pred.place_id,
          fields: ['geometry', 'name', 'formatted_address'],
        },
        (place: any, status: string) => {
          if (status === 'OK' && place?.geometry?.location) {
            const foundLat = place.geometry.location.lat();
            const foundLng = place.geometry.location.lng();
            const label =
              place.name ||
              shortPlaceName(place.formatted_address || pred.description);
            applyFoundLocation(foundLat, foundLng, label);
            return;
          }
          // Fallback to Geocoder by placeId
          geocoderRef.current?.geocode(
            { placeId: pred.place_id },
            (res: any[] | null, gStatus: string) => {
              if (gStatus === 'OK' && res?.[0]?.geometry?.location) {
                const loc = res[0].geometry.location;
                applyFoundLocation(loc.lat(), loc.lng(), pred.main_text);
              }
            }
          );
        }
      );
      return;
    }

    geocoderRef.current?.geocode(
      { placeId: pred.place_id },
      (res: any[] | null, gStatus: string) => {
        if (gStatus === 'OK' && res?.[0]?.geometry?.location) {
          const loc = res[0].geometry.location;
          applyFoundLocation(loc.lat(), loc.lng(), pred.main_text);
        }
      }
    );
  };

  const handleLocateMe = async () => {
    setLocating(true);
    setLocateError(null);
    try {
      const pos = await getCurrentDevicePosition();
      const map = mapRef.current;
      const marker = storeMarkerRef.current;
      const gmaps = (window as any).google?.maps;

      if (map && gmaps) {
        const center = { lat: pos.lat, lng: pos.lng };

        if (userDotMarkerRef.current) {
          userDotMarkerRef.current.setPosition(center);
        } else {
          userDotMarkerRef.current = new gmaps.Marker({
            position: center,
            map,
            zIndex: 999,
            clickable: false,
            icon: {
              path: gmaps.SymbolPath.CIRCLE,
              scale: 8,
              fillColor: '#2563EB',
              fillOpacity: 1,
              strokeColor: '#FFFFFF',
              strokeWeight: 3,
            },
          });
        }

        if (userAccuracyCircleRef.current) {
          userAccuracyCircleRef.current.setCenter(center);
          userAccuracyCircleRef.current.setRadius(
            Math.min(Math.max(pos.accuracy, 20), 200)
          );
        } else {
          userAccuracyCircleRef.current = new gmaps.Circle({
            map,
            center,
            radius: Math.min(Math.max(pos.accuracy, 20), 200),
            fillColor: '#2563EB',
            fillOpacity: 0.16,
            strokeColor: '#2563EB',
            strokeOpacity: 0.4,
            strokeWeight: 1.5,
            clickable: false,
          });
        }

        if (marker) {
          marker.setPosition(center);
        }
        map.panTo(center);
        map.setZoom(17);
      }

      onChangeRef.current({
        lat: Number(pos.lat.toFixed(5)),
        lng: Number(pos.lng.toFixed(5)),
        labelAr: 'موقعي الحالي',
        labelEn: 'My Current Location',
      });
      reverseGeocodeGoogle(pos.lat, pos.lng);
    } catch (err: any) {
      const denied =
        err?.code === 1 ||
        String(err?.message || '').toLowerCase().includes('denied') ||
        String(err?.message || '').toLowerCase().includes('permission');
      setLocateError(
        denied
          ? lang === 'ar'
            ? 'يرجى السماح بصلاحية الموقع (GPS) لتحديد موقعك الحالي.'
            : 'Please allow location permission (GPS) to jump to your exact location.'
          : lang === 'ar'
            ? 'تعذر تحديد موقعك الحالي — تأكد من تفعيل GPS.'
            : 'Could not determine your location — ensure GPS is enabled.'
      );
    } finally {
      setLocating(false);
    }
  };

  return (
    <div className="space-y-2.5">
      {/* Google Places Search Bar */}
      <div className="relative z-30">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-[var(--text-secondary)] pointer-events-none absolute top-1/2 -translate-y-1/2 start-3.5"
              aria-hidden="true"
            />
            <input
              id="store-map-search-input"
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  runGoogleSearch();
                }
              }}
              placeholder={
                lang === 'ar'
                  ? 'ابحث في خرائط قوقل عن اسم الشارع، السوق، أو المعلم...'
                  : 'Search Google Maps for street, market, or landmark...'
              }
              className="auth-focus-ring w-full h-[44px] ps-10 pe-9 rounded-[12px] bg-[var(--field)] border border-[var(--border)] text-[14px] text-[var(--text)] placeholder:text-[var(--text-secondary)]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setPredictions([]);
                  setSearchError(null);
                }}
                aria-label={lang === 'ar' ? 'مسح البحث' : 'Clear search'}
                className="absolute top-1/2 -translate-y-1/2 end-2.5 w-6 h-6 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text)]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => runGoogleSearch()}
            disabled={searching || !searchQuery.trim()}
            className="auth-focus-ring h-[44px] px-4 rounded-[12px] bg-[var(--brand)] text-[var(--on-brand)] text-[13px] font-semibold flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-50"
          >
            {searching ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <span>{lang === 'ar' ? 'بحث' : 'Search'}</span>
            )}
          </button>
        </div>

        {/* Google Places Live Suggestions Dropdown */}
        {predictions.length > 0 && (
          <div className="absolute left-0 right-0 top-[48px] max-h-56 overflow-y-auto rounded-[12px] bg-[var(--bg)] border border-[var(--border)] shadow-xl divide-y divide-[var(--border)] z-40">
            {predictions.map((item) => (
              <button
                key={item.place_id}
                type="button"
                onClick={() => handleSelectPrediction(item)}
                className="w-full px-3.5 py-2.5 text-start flex items-start gap-2.5 hover:bg-[var(--field)] transition-colors"
              >
                <MapPin className="w-4 h-4 text-[var(--brand)] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-[var(--text)] truncate">
                    {item.main_text}
                  </p>
                  {item.secondary_text && (
                    <p className="text-[11px] text-[var(--text-secondary)] truncate">
                      {item.secondary_text}
                    </p>
                  )}
                </div>
              </button>
            ))}
          </div>
        )}

        {searchError && (
          <p className="mt-1.5 text-[12px] text-[var(--text-secondary)] px-1">
            {searchError}
          </p>
        )}
      </div>

      {/* Real Google Maps Canvas */}
      <div className="relative h-72 w-full rounded-[14px] overflow-hidden border border-[var(--border)] bg-[#e8ecea]">
        <div
          ref={mapContainerRef}
          className="w-full h-full z-10"
          aria-label={
            lang === 'ar'
              ? 'خريطة قوقل تفاعلية لتحديد موقع المتجر'
              : 'Interactive Google Map for store location'
          }
        />

        {!mapsReady && !mapsError && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-[var(--bg)]/80 backdrop-blur-[2px]">
            <div className="flex items-center gap-2 text-[13px] font-medium text-[var(--text)]">
              <Loader2 className="w-4 h-4 animate-spin text-[var(--brand)]" />
              <span>
                {lang === 'ar' ? 'جاري تحميل خرائط قوقل...' : 'Loading Google Maps...'}
              </span>
            </div>
          </div>
        )}

        {mapsError && (
          <div className="absolute inset-0 z-20 flex items-center justify-center p-4 text-center bg-[var(--bg)]/95">
            <p className="text-[13px] text-[var(--danger)]">{mapsError}</p>
          </div>
        )}

        {/* Map / Satellite Switcher */}
        <button
          type="button"
          onClick={() =>
            setMapType((prev) => (prev === 'roadmap' ? 'hybrid' : 'roadmap'))
          }
          title={lang === 'ar' ? 'تبديل نوع الخريطة' : 'Toggle Satellite View'}
          className="auth-focus-ring absolute top-3 start-3 z-20 h-[36px] px-2.5 rounded-[10px] bg-white/95 hover:bg-white shadow-md border border-black/10 flex items-center gap-1.5 text-[12px] font-semibold text-slate-800"
        >
          <Layers className="w-3.5 h-3.5 text-[var(--brand)]" />
          <span>
            {mapType === 'roadmap'
              ? lang === 'ar'
                ? 'قمر صناعي'
                : 'Satellite'
              : lang === 'ar'
                ? 'خريطة'
                : 'Map'}
          </span>
        </button>

        {/* Blue-Dot "My Exact Location" Button */}
        <button
          type="button"
          id="store-map-locate-me"
          onClick={handleLocateMe}
          disabled={locating}
          title={
            lang === 'ar'
              ? 'الانتقال إلى موقعي الحالي بدقة'
              : 'Go to my exact current location'
          }
          aria-label={
            lang === 'ar'
              ? 'الانتقال إلى موقعي الحالي'
              : 'Go to my exact current location'
          }
          className="auth-focus-ring absolute bottom-4 start-3 z-20 w-[46px] h-[46px] rounded-full bg-white hover:bg-slate-50 active:scale-95 transition-transform shadow-[0_4px_14px_rgba(0,0,0,0.28)] border border-black/10 flex items-center justify-center"
        >
          {locating ? (
            <Loader2 className="w-5 h-5 text-[#2563EB] animate-spin" />
          ) : (
            <span className="relative flex items-center justify-center w-7 h-7">
              <span className="absolute inset-0 rounded-full bg-[#2563EB]/20 border border-[#2563EB]/45" />
              <span className="relative w-3.5 h-3.5 rounded-full bg-[#2563EB] border-2 border-white shadow-sm" />
            </span>
          )}
        </button>
      </div>

      {locateError && (
        <p className="text-[12px] text-[var(--danger)] px-1">{locateError}</p>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Leaflet Fallback (used only if VITE_GOOGLE_MAPS_API_KEY is not configured) */
/* -------------------------------------------------------------------------- */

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

function LeafletFallbackStoreMapPicker({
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
  const [searchError, setSearchError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState<string | null>(null);

  const reverseGeocode = async (targetLat: number, targetLng: number) => {
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${targetLat}&lon=${targetLng}&accept-language=${lang === 'ar' ? 'ar,en' : 'en,ar'}`;
      const res = await rawFetch(url, { headers: { Accept: 'application/json' } });
      if (!res.ok) return null;
      const data = await res.json();
      const label = shortPlaceName(data.display_name || '');
      return label ? { labelAr: label, labelEn: label } : null;
    } catch {
      return null;
    }
  };

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [lat, lng],
      zoom: 15,
      zoomControl: true,
      attributionControl: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
    }).addTo(map);

    const storeMarker = L.marker([lat, lng], {
      icon: createStorePinIcon(),
      draggable: true,
    }).addTo(map);

    const updatePoint = async (newLat: number, newLng: number) => {
      storeMarker.setLatLng([newLat, newLng]);
      const fallbackAr = `موقع محدد (${newLat.toFixed(4)}، ${newLng.toFixed(4)})`;
      const fallbackEn = `Pinned location (${newLat.toFixed(4)}, ${newLng.toFixed(4)})`;
      onChangeRef.current({
        lat: Number(newLat.toFixed(5)),
        lng: Number(newLng.toFixed(5)),
        labelAr: fallbackAr,
        labelEn: fallbackEn,
      });
      const rev = await reverseGeocode(newLat, newLng);
      if (rev) {
        onChangeRef.current({
          lat: Number(newLat.toFixed(5)),
          lng: Number(newLng.toFixed(5)),
          labelAr: rev.labelAr,
          labelEn: rev.labelEn,
        });
      }
    };

    map.on('click', (e: L.LeafletMouseEvent) => {
      void updatePoint(e.latlng.lat, e.latlng.lng);
    });
    storeMarker.on('dragend', () => {
      const pos = storeMarker.getLatLng();
      void updatePoint(pos.lat, pos.lng);
    });

    mapRef.current = map;
    storeMarkerRef.current = storeMarker;

    const t1 = window.setTimeout(() => map.invalidateSize(), 120);
    const t2 = window.setTimeout(() => map.invalidateSize(), 420);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      map.remove();
      mapRef.current = null;
      storeMarkerRef.current = null;
      userDotMarkerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const marker = storeMarkerRef.current;
    if (!map || !marker) return;
    const cur = marker.getLatLng();
    if (Math.abs(cur.lat - lat) < 0.00002 && Math.abs(cur.lng - lng) < 0.00002) {
      return;
    }
    marker.setLatLng([lat, lng]);
    map.flyTo([lat, lng], Math.max(map.getZoom(), 15), { duration: 0.55 });
  }, [lat, lng]);

  const handleSearch = async () => {
    const q = searchQuery.trim();
    if (!q) {
      setResults([]);
      return;
    }
    setSearching(true);
    setSearchError(null);
    try {
      const photonUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(
        cityHintEn ? `${q} ${cityHintEn}` : q
      )}&limit=6`;
      const res = await rawFetch(photonUrl, { headers: { Accept: 'application/json' } });
      if (!res.ok) throw new Error('search_failed');
      const data = await res.json();
      const features = Array.isArray(data?.features) ? data.features : [];
      const mapped: NominatimResult[] = features.map((f: any, idx: number) => {
        const coords = f.geometry?.coordinates || [lng, lat];
        const props = f.properties || {};
        const name = [props.name, props.street, props.city, props.country]
          .filter(Boolean)
          .join(', ');
        return {
          place_id: idx + 1,
          display_name: name || q,
          lat: String(coords[1]),
          lon: String(coords[0]),
          name: props.name || name,
        };
      });
      setResults(mapped);
      if (mapped.length === 0) {
        setSearchError(
          lang === 'ar'
            ? 'لم يتم العثور على نتائج'
            : 'No places found'
        );
      }
    } catch {
      setSearchError(
        lang === 'ar'
          ? 'تعذر البحث حالياً — يمكنك تحديد الموقع مباشرة على الخريطة.'
          : 'Search unavailable right now — tap the map directly.'
      );
    } finally {
      setSearching(false);
    }
  };

  const handleSelectResult = (item: NominatimResult) => {
    const nextLat = Number(parseFloat(item.lat).toFixed(5));
    const nextLng = Number(parseFloat(item.lon).toFixed(5));
    const label = shortPlaceName(item.display_name);
    setResults([]);
    setSearchQuery(label);
    const map = mapRef.current;
    const marker = storeMarkerRef.current;
    if (marker) marker.setLatLng([nextLat, nextLng]);
    if (map) map.flyTo([nextLat, nextLng], 16, { duration: 0.65 });
    onChangeRef.current({ lat: nextLat, lng: nextLng, labelAr: label, labelEn: label });
  };

  const handleLocateMe = async () => {
    setLocating(true);
    setLocateError(null);
    try {
      const pos = await getCurrentDevicePosition();
      const map = mapRef.current;
      const marker = storeMarkerRef.current;
      if (map) {
        if (userDotMarkerRef.current) {
          userDotMarkerRef.current.setLatLng([pos.lat, pos.lng]);
        } else {
          userDotMarkerRef.current = L.marker([pos.lat, pos.lng], {
            icon: createBlueDotIcon(),
            interactive: false,
            zIndexOffset: 500,
          }).addTo(map);
        }
        if (marker) marker.setLatLng([pos.lat, pos.lng]);
        map.flyTo([pos.lat, pos.lng], 17, { duration: 0.8 });
      }
      onChangeRef.current({
        lat: Number(pos.lat.toFixed(5)),
        lng: Number(pos.lng.toFixed(5)),
        labelAr: 'موقعي الحالي',
        labelEn: 'My Current Location',
      });
      const rev = await reverseGeocode(pos.lat, pos.lng);
      if (rev) {
        onChangeRef.current({
          lat: Number(pos.lat.toFixed(5)),
          lng: Number(pos.lng.toFixed(5)),
          labelAr: rev.labelAr,
          labelEn: rev.labelEn,
        });
      }
    } catch {
      setLocateError(
        lang === 'ar'
          ? 'تعذر تحديد موقعك الحالي — تأكد من تفعيل GPS.'
          : 'Could not determine your location — ensure GPS is enabled.'
      );
    } finally {
      setLocating(false);
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="relative z-30">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-[var(--text-secondary)] pointer-events-none absolute top-1/2 -translate-y-1/2 start-3.5"
              aria-hidden="true"
            />
            <input
              id="store-map-search-input"
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleSearch();
                }
              }}
              placeholder={
                lang === 'ar'
                  ? 'ابحث عن اسم الشارع، السوق، أو الحي...'
                  : 'Search street, market, or district...'
              }
              className="auth-focus-ring w-full h-[44px] ps-10 pe-9 rounded-[12px] bg-[var(--field)] border border-[var(--border)] text-[14px] text-[var(--text)] placeholder:text-[var(--text-secondary)]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setResults([]);
                  setSearchError(null);
                }}
                aria-label={lang === 'ar' ? 'مسح البحث' : 'Clear search'}
                className="absolute top-1/2 -translate-y-1/2 end-2.5 w-6 h-6 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text)]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => void handleSearch()}
            disabled={searching || !searchQuery.trim()}
            className="auth-focus-ring h-[44px] px-4 rounded-[12px] bg-[var(--brand)] text-[var(--on-brand)] text-[13px] font-semibold flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-50"
          >
            {searching ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <span>{lang === 'ar' ? 'بحث' : 'Search'}</span>
            )}
          </button>
        </div>

        {results.length > 0 && (
          <div className="absolute left-0 right-0 top-[48px] max-h-52 overflow-y-auto rounded-[12px] bg-[var(--bg)] border border-[var(--border)] shadow-xl divide-y divide-[var(--border)] z-40">
            {results.map((item) => (
              <button
                key={item.place_id}
                type="button"
                onClick={() => handleSelectResult(item)}
                className="w-full px-3.5 py-2.5 text-start flex items-start gap-2.5 hover:bg-[var(--field)] transition-colors"
              >
                <MapPin className="w-4 h-4 text-[var(--brand)] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-[var(--text)] truncate">
                    {shortPlaceName(item.display_name)}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)] truncate">
                    {item.display_name}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}

        {searchError && (
          <p className="mt-1.5 text-[12px] text-[var(--text-secondary)] px-1">
            {searchError}
          </p>
        )}
      </div>

      <div className="relative h-64 w-full rounded-[14px] overflow-hidden border border-[var(--border)] bg-[#e8ecea]">
        <div ref={containerRef} className="w-full h-full z-10" />
        <button
          type="button"
          id="store-map-locate-me"
          onClick={() => void handleLocateMe()}
          disabled={locating}
          className="auth-focus-ring absolute bottom-3 end-3 z-[450] w-[44px] h-[44px] rounded-full bg-white hover:bg-slate-50 active:scale-95 transition-transform shadow-[0_4px_14px_rgba(0,0,0,0.28)] border border-black/10 flex items-center justify-center"
        >
          {locating ? (
            <Loader2 className="w-5 h-5 text-[#2563EB] animate-spin" />
          ) : (
            <span className="relative flex items-center justify-center w-7 h-7">
              <span className="absolute inset-0 rounded-full bg-[#2563EB]/20 border border-[#2563EB]/45" />
              <span className="relative w-3.5 h-3.5 rounded-full bg-[#2563EB] border-2 border-white shadow-sm" />
            </span>
          )}
        </button>
      </div>

      {locateError && (
        <p className="text-[12px] text-[var(--danger)] px-1">{locateError}</p>
      )}
    </div>
  );
}

export function RealStoreMapPicker(props: RealStoreMapPickerProps) {
  if (GOOGLE_MAPS_API_KEY) {
    return <GoogleStoreMapPicker {...props} />;
  }
  return <LeafletFallbackStoreMapPicker {...props} />;
}
