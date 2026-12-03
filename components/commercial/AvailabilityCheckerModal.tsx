'use client';

import React, { useState } from 'react';
import { HotelDeal, DealDateOption } from '@/lib/types';
import { HOTEL_PROPERTIES, HOTEL_SPACES } from '@/lib/initial-data';
import { getLocalDateStr, formatDate, getDealAllDateRanges, isSharedRestaurantSpace } from '@/lib/utils';

interface AvailabilityCheckerModalProps {
  deals: HotelDeal[];
  onClose: () => void;
  onBookAvailable: (hotel: string, checkIn: string, checkOut: string, selectedSpaces: string[]) => void;
}

const DAY_START_MIN = 8 * 60; // 08:00
const DAY_END_MIN = 23 * 60;  // 23:00

function toMinutes(timeStr: string | undefined, fallback: number): number {
  if (!timeStr) return fallback;
  const [h, m] = timeStr.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return fallback;
  return h * 60 + m;
}

function toHHMM(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function computeFreeTimeSlots(hourlyRanges: DealDateOption[]): string[] {
  const intervals = hourlyRanges
    .map((r) => ({
      start: Math.max(DAY_START_MIN, toMinutes(r.eventStartTime, 10 * 60)),
      end: Math.min(DAY_END_MIN, toMinutes(r.eventEndTime, 16 * 60))
    }))
    .filter((iv) => iv.end > iv.start)
    .sort((a, b) => a.start - b.start);

  const free: string[] = [];
  let cursor = DAY_START_MIN;

  for (const iv of intervals) {
    if (iv.start > cursor) {
      free.push(`${toHHMM(cursor)} – ${toHHMM(iv.start)} hrs`);
    }
    if (iv.end > cursor) {
      cursor = iv.end;
    }
  }

  if (cursor < DAY_END_MIN) {
    free.push(`${toHHMM(cursor)} – ${toHHMM(DAY_END_MIN)} hrs`);
  }

  return free;
}

export function AvailabilityCheckerModal({
  deals,
  onClose,
  onBookAvailable
}: AvailabilityCheckerModalProps) {
  const today = getLocalDateStr();

  const [selectedHotel, setSelectedHotel] = useState(HOTEL_PROPERTIES[0]);
  const [selectedDate, setSelectedDate] = useState(today);
  const [activeQuery, setActiveQuery] = useState<{ hotel: string; date: string } | null>({
    hotel: HOTEL_PROPERTIES[0],
    date: today
  });
  const [checkedSpaces, setCheckedSpaces] = useState<string[]>([]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setCheckedSpaces([]);
    setActiveQuery({ hotel: selectedHotel, date: selectedDate });
  };

  const queryHotel = activeQuery?.hotel || selectedHotel;
  const queryDate = activeQuery?.date || selectedDate;
  const hotelSpaces = HOTEL_SPACES[queryHotel] || [];

  const spacesStatus = hotelSpaces.map((space) => {
    const matchingEntries = deals
      .filter((d) => d.hotelName === queryHotel && d.stage !== 'perdido' && (d.selectedSpaces || []).includes(space.name))
      .flatMap((d) => {
        const ranges = d.stage === 'contratado'
          ? getDealAllDateRanges(d).slice(0, 1)
          : getDealAllDateRanges(d);
        return ranges
          .filter((r) => {
            const rOut = r.isHourlyEvent ? r.checkInDate : (r.checkOutDate || r.checkInDate);
            if (r.isHourlyEvent || rOut <= r.checkInDate) {
              return r.checkInDate === queryDate;
            }
            // Si el evento termina ese mismo día (check-out 12:00), el espacio queda disponible para nuevo evento
            return r.checkInDate <= queryDate && queryDate < rOut;
          })
          .map((r) => ({ deal: d, range: r }));
      });

    const contractedEntries = matchingEntries.filter((e) => e.deal.stage === 'contratado');
    const quotedEntries = matchingEntries.filter((e) => e.deal.stage !== 'contratado');

    if (isSharedRestaurantSpace(space.name)) {
      return {
        space,
        status: 'free' as const,
        freeSlots: ['Espacio compartido (Cap. 100 personas)'],
        contractedEntries,
        quotedEntries
      };
    }

    const hasFullDayBlock = contractedEntries.some((e) => !e.range.isHourlyEvent);

    if (contractedEntries.length === 0) {
      return {
        space,
        status: 'free' as const,
        freeSlots: ['Todo el día (08:00 – 23:00 hrs)'],
        contractedEntries,
        quotedEntries
      };
    }

    if (hasFullDayBlock) {
      return {
        space,
        status: 'occupied' as const,
        freeSlots: [] as string[],
        contractedEntries,
        quotedEntries
      };
    }

    const freeSlots = computeFreeTimeSlots(contractedEntries.map((e) => e.range));
    return {
      space,
      status: freeSlots.length > 0 ? ('partial' as const) : ('occupied' as const),
      freeSlots,
      contractedEntries,
      quotedEntries
    };
  });

  const availableSpaces = spacesStatus.filter((s) => s.status !== 'occupied');
  const occupiedSpaces = spacesStatus.filter((s) => s.status === 'occupied');

  const toggleCheckSpace = (spaceName: string) => {
    setCheckedSpaces((prev) =>
      prev.includes(spaceName) ? prev.filter((s) => s !== spaceName) : [...prev, spaceName]
    );
  };

  const handleProceedBooking = () => {
    onBookAvailable(queryHotel, queryDate, queryDate, checkedSpaces);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="relative w-full max-w-3xl bg-white rounded-2xl shadow-2xl overflow-hidden border border-stone-200">
        {/* Header */}
        <div className="bg-linear-to-r from-emerald-900 via-teal-800 to-stone-900 text-white px-6 py-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center text-xl">
              🔍
            </span>
            <div>
              <h3 className="font-editorial text-lg sm:text-xl font-bold tracking-tight">
                Consultar Disponibilidad
              </h3>
              <p className="text-emerald-200 text-xs mt-0.5">
                Elige el hotel y la fecha para ver los espacios y horarios libres.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white text-sm transition-all cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* Simple Search Form: Hotel + Fecha + Buscar */}
        <form onSubmit={handleSearch} className="p-6 bg-stone-50 border-b border-stone-200 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-5">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-700 mb-1">
                Hotel
              </label>
              <select
                value={selectedHotel}
                onChange={(e) => setSelectedHotel(e.target.value)}
                className="w-full bg-white border border-stone-300 rounded-xl px-3 py-2 text-xs font-semibold text-stone-800 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
              >
                {HOTEL_PROPERTIES.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-4">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-700 mb-1">
                Fecha
              </label>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="w-full bg-white border border-stone-300 rounded-xl px-3 py-2 text-xs font-semibold text-stone-800 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div className="sm:col-span-3">
              <button
                type="submit"
                className="w-full px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-xs transition-all cursor-pointer"
              >
                🔍 Buscar
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold pt-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                {availableSpaces.length} con horario libre
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-100 text-rose-800 border border-rose-200">
                <span className="w-2 h-2 rounded-full bg-rose-500" />
                {occupiedSpaces.length} ocupados todo el día
              </span>
            </div>
            <span className="text-[11px] text-stone-500 font-mono">
              {queryHotel} · {formatDate(queryDate)}
            </span>
          </div>
        </form>

        {/* Results */}
        <div className="p-6 space-y-3 max-h-[60vh] overflow-y-auto">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase tracking-wider text-stone-800">
              Espacios y Horarios Libres ({hotelSpaces.length} en total)
            </h4>
            <span className="text-[11px] text-stone-500">
              Horario operativo: 08:00 – 23:00 hrs
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {spacesStatus.map(({ space, status, freeSlots, contractedEntries, quotedEntries }) => {
              const isSelectable = status !== 'occupied';
              const isChecked = checkedSpaces.includes(space.name);

              return (
                <div
                  key={space.id}
                  onClick={() => isSelectable && toggleCheckSpace(space.name)}
                  className={`p-3.5 rounded-xl border transition-all text-xs space-y-2 ${
                    isSelectable
                      ? isChecked
                        ? 'bg-emerald-50 border-emerald-500 ring-2 ring-emerald-400 cursor-pointer'
                        : 'bg-white border-stone-200 hover:border-emerald-300 hover:bg-stone-50/80 cursor-pointer'
                      : 'bg-rose-50/60 border-rose-200 opacity-90 cursor-not-allowed'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-bold text-stone-900 flex items-center gap-2">
                      {isSelectable ? (
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => {}}
                          className="rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                        />
                      ) : (
                        <span className="text-rose-600 font-bold">✕</span>
                      )}
                      <span>{space.name}</span>
                    </div>

                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                        status === 'free'
                          ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                          : status === 'partial'
                            ? 'bg-amber-100 text-amber-900 border border-amber-300'
                            : 'bg-rose-200 text-rose-900 border border-rose-300'
                      }`}
                    >
                      {status === 'free'
                        ? 'LIBRE'
                        : status === 'partial'
                          ? 'HORARIOS LIBRES'
                          : 'OCUPADO'}
                    </span>
                  </div>

                  <p className="text-stone-500 text-[11px] ml-5">{space.description}</p>

                  {freeSlots.length > 0 && (
                    <div className="ml-5 flex flex-wrap gap-1.5">
                      {freeSlots.map((slot, idx) => (
                        <span
                          key={idx}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-900 border border-emerald-200 font-mono text-[10px] font-bold"
                        >
                          🕒 {slot}
                        </span>
                      ))}
                    </div>
                  )}

                  {contractedEntries.length > 0 && (
                    <div className="ml-5 p-2 rounded-lg bg-rose-100/70 border border-rose-200 text-[10px] text-rose-900 space-y-0.5">
                      <div className="font-bold text-rose-950">Bloqueado (Contrato Firmado):</div>
                      {contractedEntries.map(({ deal: d, range: r }, idx) => (
                        <div key={`${d.id}-${idx}`} className="font-mono text-[10px] text-rose-800">
                          • {d.companyOrAgency} (
                          {r.isHourlyEvent
                            ? `${r.eventStartTime || '10:00'}–${r.eventEndTime || '16:00'} hrs`
                            : `${r.checkInDate} al ${r.checkOutDate}`}
                          )
                        </div>
                      ))}
                    </div>
                  )}

                  {quotedEntries.length > 0 && (
                    <div className="ml-5 p-2 rounded-lg bg-amber-50/80 border border-amber-200 text-[10px] text-amber-900 space-y-0.5">
                      <div className="font-bold text-amber-950">En cotización (sin contrato aún):</div>
                      {quotedEntries.map(({ deal: d, range: r }, idx) => (
                        <div key={`${d.id}-q-${idx}`} className="font-mono text-[10px] text-amber-800">
                          • {d.companyOrAgency} (
                          {r.isHourlyEvent
                            ? `${r.eventStartTime || '10:00'}–${r.eventEndTime || '16:00'} hrs`
                            : `${r.checkInDate} al ${r.checkOutDate}`}
                          )
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-4 bg-stone-100 border-t border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <span className="text-xs text-stone-600">
            {checkedSpaces.length > 0
              ? `${checkedSpaces.length} espacio(s) seleccionado(s) para cotizar.`
              : 'Selecciona los espacios libres si deseas crear un evento.'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-stone-300 bg-white text-stone-700 hover:bg-stone-50 text-xs font-bold cursor-pointer"
            >
              Cerrar
            </button>
            <button
              type="button"
              onClick={handleProceedBooking}
              className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-xs cursor-pointer"
            >
              + Crear Evento con esta Fecha
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
