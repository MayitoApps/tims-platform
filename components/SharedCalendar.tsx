'use client';

import React, { useState, useEffect } from 'react';
import {
  HotelDeal,
  MarketingCampaign,
  ContentPublication,
  UserProfile,
  isUserAdmin,
  matchesUserIdentity
} from '@/lib/types';
import { HOTEL_PROPERTIES } from '@/lib/initial-data';
import { formatCurrency, formatDate, getLocalDateStr } from '@/lib/utils';

interface SharedCalendarProps {
  mode: 'commercial' | 'marketing';
  deals?: HotelDeal[];
  campaigns?: MarketingCampaign[];
  publications?: ContentPublication[];
  currentUser?: UserProfile | null;
  calendarDate?: Date;
  onCalendarDateChange?: (date: Date) => void;
  onAddDealClick?: (targetDate?: string) => void;
  onAddCampaignClick?: () => void;
  onEditDealClick?: (deal: HotelDeal) => void;
  onDeleteDealClick?: (deal: HotelDeal) => void;
  onEditCampaignClick?: (campaign: MarketingCampaign) => void;
  onDeleteCampaignClick?: (campaign: MarketingCampaign) => void;
}

interface CalendarItem {
  id: string;
  code?: string;
  type: 'deal' | 'campaign' | 'publication';
  title: string;
  hotel: string;
  startDate: string;
  endDate: string;
  status: string;
  value?: number;
  currency?: 'MXN' | 'USD';
  spaces?: string[];
  requestedRooms?: { roomTypeName: string; count: number }[];
  clientOrLead?: string;
  attendees?: number;
  roomNights?: number;
  notes?: string;
  contactEmail?: string;
  contactPhone?: string;
  assignedRep?: string;
  assignedEmail?: string;
  channels?: string[];
  isOwnOrAdmin?: boolean;
}

export function SharedCalendar({
  mode,
  deals = [],
  campaigns = [],
  publications = [],
  currentUser = null,
  calendarDate,
  onCalendarDateChange,
  onAddDealClick,
  onAddCampaignClick,
  onEditDealClick,
  onDeleteDealClick,
  onEditCampaignClick,
  onDeleteCampaignClick
}: SharedCalendarProps) {
  const userIsAdmin = isUserAdmin(currentUser);
  // Navigation State (Starts at today's real date or passed calendarDate)
  const [currentDate, setCurrentDate] = useState(calendarDate || new Date());
  const [selectedHotel, setSelectedHotel] = useState<string>('all');
  const [activeItemModal, setActiveItemModal] = useState<CalendarItem | null>(null);
  const [activeDayModal, setActiveDayModal] = useState<{ dayNum: number; dateStr: string; items: CalendarItem[] } | null>(null);

  useEffect(() => {
    if (calendarDate) {
      setCurrentDate(calendarDate);
    }
  }, [calendarDate]);

  const changeDate = (newD: Date) => {
    setCurrentDate(newD);
    onCalendarDateChange?.(newD);
  };

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  const monthNames = [
    'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
    'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
  ];

  const handlePrevMonth = () => {
    changeDate(new Date(year, month - 1, 1));
  };

  const handleNextMonth = () => {
    changeDate(new Date(year, month + 1, 1));
  };

  const handleJumpToToday = () => {
    changeDate(new Date());
  };

  const todayStr = getLocalDateStr();

  // STRICT SEPARATION: Commercial ONLY sees deals; Marketing ONLY sees campaigns + PR
  // Eventos concluidos (fecha de término < hoy) desaparecen del calendario y pasan a Historial
  const items: CalendarItem[] = mode === 'commercial'
    ? deals
        .filter((d) => {
          const endDate = d.isHourlyEvent || !d.checkOutDate ? d.checkInDate : d.checkOutDate;
          return !endDate || endDate >= todayStr;
        })
        .map((d) => {
        const canManage =
          !currentUser ||
          userIsAdmin ||
          matchesUserIdentity(currentUser, d.assignedEmail, d.assignedRep);
        return {
          id: d.id,
          code: d.code,
          type: 'deal' as const,
          title: d.companyOrAgency,
          hotel: d.hotelName,
          startDate: d.checkInDate,
          endDate: d.checkOutDate,
          status: d.stage,
          value: canManage ? d.totalValue : undefined,
          currency: d.currency,
          spaces: d.selectedSpaces,
          requestedRooms: d.requestedRooms,
          clientOrLead: canManage ? d.clientName : 'Evento Reservado',
          attendees: d.attendeesCount,
          roomNights: d.roomNights,
          notes: canManage ? d.notes : undefined,
          contactEmail: canManage ? d.contactEmail : undefined,
          contactPhone: canManage ? d.contactPhone : undefined,
          assignedRep: d.assignedRep,
          assignedEmail: d.assignedEmail,
          isOwnOrAdmin: canManage
        };
      })
    : [
        ...campaigns.map((c) => ({
          id: c.id,
          code: c.code,
          type: 'campaign' as const,
          title: c.title,
          hotel: c.hotelTarget,
          startDate: c.startDate,
          endDate: c.endDate,
          status: c.status,
          value: c.budget,
          currency: 'MXN' as const,
          clientOrLead: c.leadOwner,
          notes: c.description,
          channels: c.channels,
          isOwnOrAdmin: !currentUser || userIsAdmin || matchesUserIdentity(currentUser, undefined, c.leadOwner)
        })),
        ...publications.map((p) => ({
          id: p.id,
          type: 'publication' as const,
          title: `[${p.channel.toUpperCase()}] ${p.title}`,
          hotel: p.hotel,
          startDate: p.publishDate,
          endDate: p.publishDate,
          status: p.status,
          clientOrLead: p.responsible,
          isOwnOrAdmin: !currentUser || userIsAdmin || matchesUserIdentity(currentUser, undefined, p.responsible)
        }))
      ];

  // Hotel filtering (Group-wide campaigns show across all hotels or when filtering 'all')
  const filteredItems = items.filter((item) => {
    if (selectedHotel !== 'all') {
      if (item.hotel === 'Todos los Hoteles (Grupo Orgánico)') return true;
      if (item.hotel !== selectedHotel) return false;
    }
    return true;
  });

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDayIndex = new Date(year, month, 1).getDay();
  const startOffset = (firstDayIndex + 6) % 7; // Monday start

  const getItemsForDay = (dayNum: number) => {
    const dayStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
    return filteredItems.filter((item) => {
      const sDate = (item.startDate || '').slice(0, 10);
      const eDate = (item.endDate || item.startDate || '').slice(0, 10);
      return dayStr >= sDate && dayStr <= eDate;
    });
  };

  const dayHeaders = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

  return (
    <div className="space-y-4 font-sans">
      {/* Time Navigation & Filter Header */}
      <div className="bg-white border border-stone-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          
          {/* Controls */}
          <div className="flex items-center gap-3">
            <div className="flex items-center bg-stone-100 p-1 rounded-xl border border-stone-200">
              <button
                onClick={handlePrevMonth}
                title="Mes Anterior"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-stone-700 hover:bg-white hover:shadow-xs transition-all font-bold"
              >
                ◀
              </button>
              <button
                onClick={handleJumpToToday}
                className="px-3 py-1.5 text-xs font-semibold text-stone-800 hover:bg-white rounded-lg transition-all"
              >
                Mes Actual
              </button>
              <button
                onClick={handleNextMonth}
                title="Mes Siguiente"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-stone-700 hover:bg-white hover:shadow-xs transition-all font-bold"
              >
                ▶
              </button>
            </div>

            <div>
              <h2 className="font-editorial text-2xl sm:text-3xl font-extrabold text-stone-900 tracking-tight flex items-baseline gap-2">
                <span>{monthNames[month]}</span>
                <span className="text-stone-400 font-sans text-xl font-normal">{year}</span>
              </h2>
              <p className="text-xs text-stone-500 font-medium">
                {mode === 'commercial'
                  ? 'Eventos, bodas y bloqueos'
                  : 'Campañas, pauta y PR'}
              </p>
            </div>
          </div>

          {/* Quick Action Button */}
          <div>
            {mode === 'commercial' && onAddDealClick && (
              <button
                onClick={() => onAddDealClick()}
                className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition-all shadow-xs flex items-center gap-2"
              >
                <span>🏨 + Reservar Espacios / Evento</span>
              </button>
            )}
            {mode === 'marketing' && onAddCampaignClick && (
              <button
                onClick={() => onAddCampaignClick()}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-all shadow-xs flex items-center gap-2"
              >
                <span>🎨 + Agendar Campaña</span>
              </button>
            )}
          </div>
        </div>

        {/* Hotel Filter */}
        <div className="flex items-center justify-between gap-3 pt-3 border-t border-stone-100">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold text-stone-500 uppercase tracking-wider">
              Filtrar por Hotel:
            </span>
            <select
              value={selectedHotel}
              onChange={(e) => setSelectedHotel(e.target.value)}
              className="text-xs bg-stone-50 border border-stone-200 rounded-lg px-3 py-1.5 font-semibold text-stone-800 focus:outline-none focus:ring-2 focus:ring-slate-400"
            >
              <option value="all">Todas las Propiedades ({filteredItems.length} registros)</option>
              {HOTEL_PROPERTIES.map((h) => (
                <option key={h} value={h}>
                  {h}
                </option>
              ))}
            </select>
          </div>

          <div className="text-xs text-stone-400 font-mono hidden sm:block">
            {mode === 'commercial' ? 'Protección contra doble reserva activa' : 'Vista de lanzamientos'}
          </div>
        </div>
      </div>

      {/* Main Calendar Grid */}
      <div className="bg-white border border-stone-200 rounded-2xl overflow-hidden shadow-xs">
        {/* Days of week */}
        <div className="grid grid-cols-7 border-b border-stone-200 bg-stone-50/80 text-[11px] font-bold text-stone-500 uppercase tracking-wider py-2.5 text-center">
          {dayHeaders.map((dh) => (
            <div key={dh} className="py-0.5">
              <span className="hidden md:inline">{dh}</span>
              <span className="md:hidden">{dh.slice(0, 3)}</span>
            </div>
          ))}
        </div>

        {/* Day cells */}
        <div className="grid grid-cols-7 divide-x divide-y divide-stone-100">
          {Array.from({ length: startOffset }).map((_, idx) => (
            <div key={`offset-${idx}`} className="min-h-32 bg-stone-50/30 p-2 text-stone-300 text-xs font-mono" />
          ))}

          {Array.from({ length: daysInMonth }).map((_, idx) => {
            const dayNum = idx + 1;
            const dayItems = getItemsForDay(dayNum);
            const today = new Date();
            const isToday = dayNum === today.getDate() && month === today.getMonth() && year === today.getFullYear();
            const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;

            return (
              <div
                key={`day-${dayNum}`}
                className={`min-h-36 sm:min-h-40 p-2 flex flex-col justify-between transition-colors hover:bg-stone-50/90 group ${
                  isToday ? 'bg-amber-50/50 ring-2 ring-amber-400/80 inset-0' : ''
                }`}
              >
                {/* Day Header */}
                <div className="flex items-center justify-between pb-1.5 border-b border-stone-100/60">
                  <div className="flex items-center gap-1">
                    <span
                      className={`text-xs font-mono font-bold ${
                        isToday
                          ? 'w-6 h-6 rounded-full bg-slate-900 text-white flex items-center justify-center text-[11px] shadow-xs'
                          : 'text-stone-800'
                      }`}
                    >
                      {dayNum}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (mode === 'commercial') {
                          onAddDealClick?.(dateStr);
                        } else {
                          onAddCampaignClick?.();
                        }
                      }}
                      title={`+ Agendar para ${dateStr}`}
                      className="opacity-0 group-hover:opacity-100 transition-opacity w-4 h-4 rounded hover:bg-emerald-100 hover:text-emerald-800 text-stone-400 text-[10px] flex items-center justify-center font-bold cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                  {dayItems.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveDayModal({ dayNum, dateStr, items: dayItems })}
                      title="Ver todos los eventos de este día"
                      className="text-[10px] font-mono font-bold px-1.5 py-0.2 rounded-full bg-stone-100 hover:bg-emerald-100 hover:text-emerald-900 text-stone-600 transition-colors cursor-pointer"
                    >
                      {dayItems.length} {dayItems.length === 1 ? 'ev' : 'evs'}
                    </button>
                  )}
                </div>

                {/* Prominent Day Items (Shows top 2 cleanly) */}
                <div className="space-y-1.5 flex-1 pt-1.5 overflow-hidden flex flex-col justify-start">
                  {dayItems.slice(0, 2).map((item) => {
                    const isDeal = item.type === 'deal';
                    const isCamp = item.type === 'campaign';

                    return (
                      <div
                        key={item.id}
                        onClick={() => setActiveItemModal(item)}
                        className={`p-1.5 rounded-lg border text-left cursor-pointer transition-all hover:scale-[1.01] shadow-2xs leading-tight ${
                          isDeal
                            ? 'bg-emerald-50/95 border-emerald-300 text-emerald-950 hover:bg-emerald-100'
                            : isCamp
                            ? 'bg-rose-50/95 border-rose-300 text-rose-950 hover:bg-rose-100'
                            : 'bg-indigo-50/95 border-indigo-300 text-indigo-950 hover:bg-indigo-100'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[9px] font-bold truncate text-slate-800">
                            {item.hotel.replace('Orgánico ', '').replace('Centro Cultural ', '')}
                          </span>
                          {item.value && (
                            <span className="text-[9px] font-mono font-bold shrink-0 text-emerald-900">
                              {formatCurrency(item.value, item.currency)}
                            </span>
                          )}
                        </div>

                        <div className="font-bold text-[10px] text-stone-900 truncate mt-0.5">
                          {item.title}
                        </div>

                        {/* Espacios bloqueados o habitaciones */}
                        {item.spaces && item.spaces.length > 0 && (
                          <div className="text-[8px] font-semibold text-emerald-900 truncate mt-0.5">
                            📍 {item.spaces[0]} {item.spaces.length > 1 ? `(+${item.spaces.length - 1})` : ''}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {/* Indicator if more than 2 items to prevent cramping */}
                  {dayItems.length > 2 && (
                    <button
                      type="button"
                      onClick={() => setActiveDayModal({ dayNum, dateStr, items: dayItems })}
                      className="w-full text-center py-1 px-1.5 rounded-md bg-stone-100 hover:bg-emerald-100 hover:text-emerald-900 text-stone-700 text-[10px] font-bold transition-all shadow-2xs"
                    >
                      +{dayItems.length - 2} más eventos →
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Day Overview Modal (Evita saturación cuando hay varios eventos) */}
      {activeDayModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl border border-stone-200 w-full max-w-xl p-6 sm:p-7 space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-stone-200 pb-3">
              <div>
                <span className="text-[10px] font-mono uppercase tracking-wider text-emerald-800 font-bold block">
                  Agenda del Día · {mode === 'commercial' ? 'Comercialización' : 'Marketing'}
                </span>
                <h3 className="font-editorial text-xl font-bold text-slate-900">
                  {activeDayModal.dayNum} de {monthNames[month]} de {year}
                </h3>
              </div>
              <button
                onClick={() => setActiveDayModal(null)}
                className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-600 flex items-center justify-center font-bold"
              >
                ✕
              </button>
            </div>

            <div className="overflow-y-auto space-y-3 flex-1 pr-1">
              {activeDayModal.items.map((item) => {
                const isDeal = item.type === 'deal';
                const isCamp = item.type === 'campaign';

                return (
                  <div
                    key={item.id}
                    onClick={() => {
                      setActiveItemModal(item);
                      setActiveDayModal(null);
                    }}
                    className={`p-3.5 rounded-2xl border text-left cursor-pointer transition-all hover:scale-[1.01] hover:shadow-xs space-y-2 ${
                      isDeal
                        ? 'bg-emerald-50/90 border-emerald-300 text-emerald-950 hover:bg-emerald-100'
                        : isCamp
                        ? 'bg-rose-50/90 border-rose-300 text-rose-950 hover:bg-rose-100'
                        : 'bg-indigo-50/90 border-indigo-300 text-indigo-950 hover:bg-indigo-100'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                        <span>🏨</span> {item.hotel}
                      </span>
                      {item.value && (
                        <span className="font-mono text-xs font-bold text-emerald-900">
                          {formatCurrency(item.value, item.currency)}
                        </span>
                      )}
                    </div>

                    <div className="font-editorial font-bold text-sm text-stone-900">
                      {item.title}
                    </div>

                    {item.spaces && item.spaces.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {item.spaces.map((sp, idx) => (
                          <span key={idx} className="text-[10px] font-semibold bg-white/80 border border-emerald-300 text-emerald-900 px-2 py-0.5 rounded-md">
                            ✓ {sp}
                          </span>
                        ))}
                      </div>
                    )}

                    {item.requestedRooms && item.requestedRooms.length > 0 && (
                      <div className="text-[10px] text-amber-900 font-semibold bg-amber-100/70 border border-amber-200/80 px-2 py-1 rounded-lg">
                        🛏️ {item.requestedRooms.map(r => `${r.count}x ${r.roomTypeName}`).join(', ')}
                      </div>
                    )}

                    <div className="flex items-center justify-between text-[11px] text-stone-600 pt-1 border-t border-stone-200/50">
                      <span>Fechas: {formatDate(item.startDate)} al {formatDate(item.endDate)}</span>
                      <span className="text-emerald-800 font-bold hover:underline">Ver detalles completos →</span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-stone-200">
              <button
                type="button"
                onClick={() => {
                  const target = activeDayModal.dateStr;
                  setActiveDayModal(null);
                  if (mode === 'commercial') {
                    onAddDealClick?.(target);
                  } else {
                    onAddCampaignClick?.();
                  }
                }}
                className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold shadow-xs flex items-center gap-1.5 cursor-pointer"
              >
                <span>🏨 + Reservar / Crear en este día</span>
              </button>
              <button
                onClick={() => setActiveDayModal(null)}
                className="px-4 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-semibold"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Detail Modal - Vista en Grande */}
      {activeItemModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl border border-stone-200 w-full max-w-2xl p-6 sm:p-8 space-y-5 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between border-b border-stone-200 pb-3">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  {activeItemModal.code && (
                    <span className="font-mono text-xs font-bold bg-stone-100 text-stone-700 px-2 py-0.5 rounded-md border border-stone-200">
                      {activeItemModal.code}
                    </span>
                  )}
                  <span
                    className={`text-[10px] uppercase font-bold tracking-wider px-2.5 py-0.5 rounded-full border ${
                      activeItemModal.type === 'deal'
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                        : activeItemModal.type === 'campaign'
                        ? 'bg-rose-50 text-rose-800 border-rose-300'
                        : 'bg-indigo-50 text-indigo-800 border-indigo-300'
                    }`}
                  >
                    {activeItemModal.type === 'deal'
                      ? 'Evento / Reservación Hotelera'
                      : activeItemModal.type === 'campaign'
                      ? 'Campaña de Marketing'
                      : 'Publicación de Medios / PR'}
                  </span>
                </div>
                <h3 className="font-editorial text-2xl sm:text-3xl font-bold text-stone-900 mt-1">
                  {activeItemModal.title}
                </h3>
                <p className="text-xs font-bold text-rose-700 flex items-center gap-1 mt-0.5">
                  <span>🏨</span> {activeItemModal.hotel}
                </p>
              </div>

              <button
                onClick={() => setActiveItemModal(null)}
                className="text-stone-400 hover:text-stone-600 text-lg"
              >
                ✕
              </button>
            </div>

            {/* Espacios bloqueados (Solo para reservas comerciales) */}
            {activeItemModal.type === 'deal' && activeItemModal.spaces && activeItemModal.spaces.length > 0 && (
              <div className="space-y-1.5">
                <span className="text-[11px] font-bold text-stone-600 uppercase tracking-wider block">
                  Espacios Reservados:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {activeItemModal.spaces.map((sp, idx) => (
                    <span
                      key={idx}
                      className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold"
                    >
                      ✓ {sp}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Habitaciones solicitadas */}
            {activeItemModal.requestedRooms && activeItemModal.requestedRooms.length > 0 && (
              <div className="space-y-1.5">
                <span className="text-[11px] font-bold text-stone-600 uppercase tracking-wider block">
                  Habitaciones Solicitadas ({activeItemModal.requestedRooms.reduce((a, b) => a + b.count, 0)} total):
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {activeItemModal.requestedRooms.map((rm, idx) => (
                    <span
                      key={idx}
                      className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold"
                    >
                      🛏️ {rm.count}x {rm.roomTypeName}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {activeItemModal.isOwnOrAdmin === false && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium flex items-center gap-2">
                <span>🔒</span>
                <span>
                  Evento apartado por otro compañero (solo lectura de fechas y espacios disponibles).
                </span>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-stone-50 p-4 rounded-2xl border border-stone-200">
              <div>
                <span className="text-stone-500 font-medium block">Fechas:</span>
                <p className="font-bold text-stone-900 text-xs mt-0.5">
                  {formatDate(activeItemModal.startDate)} al {formatDate(activeItemModal.endDate)}
                </p>
              </div>
              {activeItemModal.isOwnOrAdmin !== false && (
                <div>
                  <span className="text-stone-500 font-medium block">Monto / Presupuesto:</span>
                  <p className="font-mono font-bold text-emerald-800 text-sm mt-0.5">
                    {activeItemModal.value ? formatCurrency(activeItemModal.value, activeItemModal.currency) : 'N/A'}
                  </p>
                </div>
              )}
              {activeItemModal.clientOrLead && (
                <div>
                  <span className="text-stone-500 font-medium block">Cliente / Titular:</span>
                  <p className="font-bold text-stone-900 text-xs mt-0.5">{activeItemModal.clientOrLead}</p>
                </div>
              )}
              {activeItemModal.roomNights !== undefined && activeItemModal.roomNights > 0 && (
                <div>
                  <span className="text-stone-500 font-medium block">Room Nights:</span>
                  <p className="font-bold text-stone-900 text-xs mt-0.5">{activeItemModal.roomNights} RN</p>
                </div>
              )}
            </div>

            {/* Canales si es campaña */}
            {activeItemModal.channels && activeItemModal.channels.length > 0 && (
              <div className="space-y-1 text-xs">
                <span className="text-stone-500 font-medium block">Canales de Difusión:</span>
                <div className="flex flex-wrap gap-1.5">
                  {activeItemModal.channels.map((ch, idx) => (
                    <span key={idx} className="bg-rose-50 border border-rose-200 text-rose-800 px-2.5 py-0.5 rounded-md font-semibold text-xs">
                      {ch}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Contacto directo si existe */}
            {(activeItemModal.contactEmail || activeItemModal.contactPhone || activeItemModal.assignedRep) && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 bg-stone-50 p-3 rounded-xl border border-stone-200 text-xs">
                {activeItemModal.assignedRep && (
                  <div>
                    <span className="text-stone-500 block">Ejecutivo:</span>
                    <strong className="text-stone-800">{activeItemModal.assignedRep}</strong>
                  </div>
                )}
                {activeItemModal.isOwnOrAdmin !== false && activeItemModal.contactEmail && (
                  <div>
                    <span className="text-stone-500 block">Email:</span>
                    <a href={`mailto:${activeItemModal.contactEmail}`} className="text-emerald-700 font-semibold underline truncate block">
                      {activeItemModal.contactEmail}
                    </a>
                  </div>
                )}
                {activeItemModal.isOwnOrAdmin !== false && activeItemModal.contactPhone && (
                  <div>
                    <span className="text-stone-500 block">Teléfono:</span>
                    <a href={`tel:${activeItemModal.contactPhone}`} className="text-emerald-700 font-semibold underline block">
                      {activeItemModal.contactPhone}
                    </a>
                  </div>
                )}
              </div>
            )}

            {activeItemModal.isOwnOrAdmin !== false && activeItemModal.notes && (
              <div className="space-y-1 text-xs">
                <span className="text-stone-500 font-medium">Requerimientos & Notas:</span>
                <p className="text-stone-800 bg-white p-3 rounded-xl border border-stone-200 leading-relaxed">
                  {activeItemModal.notes}
                </p>
              </div>
            )}

            <div className="flex items-center justify-between pt-3 border-t border-stone-200">
              <div className="flex items-center gap-2">
                {activeItemModal.isOwnOrAdmin !== false && activeItemModal.type === 'deal' && onEditDealClick && (
                  <button
                    onClick={() => {
                      const d = deals.find((x) => x.id === activeItemModal.id);
                      setActiveItemModal(null);
                      if (d) onEditDealClick(d);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-800 text-xs font-bold hover:bg-emerald-100 transition-colors flex items-center gap-1.5 shadow-2xs"
                  >
                    <span>✏️ Editar Evento</span>
                  </button>
                )}
                {activeItemModal.isOwnOrAdmin !== false && activeItemModal.type === 'deal' && onDeleteDealClick && (
                  <button
                    onClick={() => {
                      const d = deals.find((x) => x.id === activeItemModal.id);
                      setActiveItemModal(null);
                      if (d) onDeleteDealClick(d);
                    }}
                    className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold hover:bg-rose-100 transition-colors flex items-center gap-1 shadow-2xs"
                  >
                    <span>🗑️ Eliminar</span>
                  </button>
                )}
                {activeItemModal.isOwnOrAdmin !== false && activeItemModal.type === 'campaign' && onEditCampaignClick && (
                  <button
                    onClick={() => {
                      const c = campaigns.find((x) => x.id === activeItemModal.id);
                      setActiveItemModal(null);
                      if (c) onEditCampaignClick(c);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 text-xs font-bold hover:bg-rose-100 transition-colors flex items-center gap-1.5 shadow-2xs"
                  >
                    <span>✏️ Editar Campaña</span>
                  </button>
                )}
                {activeItemModal.isOwnOrAdmin !== false && activeItemModal.type === 'campaign' && onDeleteCampaignClick && (
                  <button
                    onClick={() => {
                      const c = campaigns.find((x) => x.id === activeItemModal.id);
                      setActiveItemModal(null);
                      if (c) onDeleteCampaignClick(c);
                    }}
                    className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold hover:bg-rose-100 transition-colors flex items-center gap-1 shadow-2xs"
                  >
                    <span>🗑️ Eliminar</span>
                  </button>
                )}
              </div>
              <button
                onClick={() => setActiveItemModal(null)}
                className="px-5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition-colors"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
