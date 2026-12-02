'use client';

import React from 'react';
import { UserProfile, HotelDeal, AppNotification, getUserAllowedModules, isUserAdmin } from '@/lib/types';
import { UpcomingEventsNotification } from './UpcomingEventsNotification';

interface NavbarProps {
  currentUser: UserProfile;
  activeSection: 'marketing' | 'commercial' | 'sales';
  onSectionChange: (section: 'marketing' | 'commercial' | 'sales') => void;
  onLogout: () => void;
  deals?: HotelDeal[];
  notifications?: AppNotification[];
  onSelectDeal?: (deal: HotelDeal) => void;
  onSelectNotification?: (notif: AppNotification) => void;
  onMarkAllAsRead?: () => void;
}

export function Navbar({
  currentUser,
  activeSection,
  onSectionChange,
  onLogout,
  deals = [],
  notifications = [],
  onSelectDeal,
  onSelectNotification,
  onMarkAllAsRead
}: NavbarProps) {
  const allowedModules = getUserAllowedModules(currentUser);
  const userIsAdmin = isUserAdmin(currentUser);

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-stone-200 px-3 sm:px-8 py-2.5 sm:py-3 pt-[max(0.625rem,env(safe-area-inset-top))] transition-colors shadow-2xs">
      <div className="max-w-[1720px] mx-auto flex flex-col md:flex-row md:items-center justify-between gap-2.5 md:gap-4">
        
        {/* Top Row on Mobile: Brand + Right Actions */}
        <div className="flex items-center justify-between gap-3 md:gap-8 w-full md:w-auto">
          <div className="flex items-center gap-2">
            <span className="font-editorial text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
              TIMS
            </span>
            <span className="text-[10px] uppercase font-bold tracking-widest text-amber-800 bg-amber-50 border border-amber-200/80 px-2 py-0.5 rounded-full hidden sm:inline-block">
              Hospitality Group
            </span>
          </div>

          {/* Mobile quick actions (Bell + Profile/Logout) */}
          <div className="flex items-center gap-2 md:hidden">
            <UpcomingEventsNotification
              deals={deals}
              currentUser={currentUser}
              notifications={notifications}
              onSelectEvent={(deal) => {
                if (onSelectDeal) {
                  onSelectDeal(deal);
                }
              }}
              onSelectNotification={onSelectNotification}
              onMarkAllAsRead={onMarkAllAsRead}
            />
            {currentUser.avatar ? (
              <img
                src={currentUser.avatar}
                alt={currentUser.name}
                className="w-9 h-9 rounded-full border border-stone-300 object-cover"
              />
            ) : (
              <div className="w-9 h-9 rounded-full bg-linear-to-br from-slate-900 to-stone-700 text-white flex items-center justify-center text-xs font-bold font-serif shadow-xs">
                {currentUser.initials}
              </div>
            )}
            <button
              onClick={onLogout}
              title="Cerrar Sesión"
              className="min-h-[44px] px-3 rounded-xl text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition-colors cursor-pointer"
            >
              Salir
            </button>
          </div>

          {/* Master Section Switcher (Desktop inline) */}
          <div className="hidden md:flex items-center p-1 rounded-xl bg-stone-100 border border-stone-200 text-xs font-semibold">
            {allowedModules.includes('marketing') && (
              <button
                onClick={() => onSectionChange('marketing')}
                className={`flex items-center gap-2 px-3 sm:px-4 py-1.5 rounded-lg transition-all cursor-pointer ${
                  activeSection === 'marketing'
                    ? 'bg-linear-to-r from-rose-600 to-indigo-600 text-white shadow-xs font-bold'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <span>🎨 Marketing</span>
              </button>
            )}
            {allowedModules.includes('commercial') && (
              <button
                onClick={() => onSectionChange('commercial')}
                className={`flex items-center gap-2 px-3 sm:px-4 py-1.5 rounded-lg transition-all cursor-pointer ${
                  activeSection === 'commercial'
                    ? 'bg-linear-to-r from-emerald-700 to-teal-800 text-white shadow-xs font-bold'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <span>🏨 Comercialización</span>
              </button>
            )}
            {allowedModules.includes('sales') && (
              <button
                onClick={() => onSectionChange('sales')}
                className={`flex items-center gap-2 px-3 sm:px-4 py-1.5 rounded-lg transition-all cursor-pointer ${
                  activeSection === 'sales'
                    ? 'bg-linear-to-r from-blue-700 to-indigo-800 text-white shadow-xs font-bold'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <span>💼 Ventas</span>
              </button>
            )}
          </div>
        </div>

        {/* Mobile Section Switcher (Thumb-friendly 44px+) */}
        <div className="flex md:hidden items-center gap-1 p-1 rounded-xl bg-stone-100 border border-stone-200 text-xs font-semibold w-full overflow-x-auto">
          {allowedModules.includes('marketing') && (
            <button
              onClick={() => onSectionChange('marketing')}
              className={`flex-1 min-h-[44px] flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                activeSection === 'marketing'
                  ? 'bg-linear-to-r from-rose-600 to-indigo-600 text-white shadow-xs font-bold'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <span>🎨</span>
              <span>Marketing</span>
            </button>
          )}
          {allowedModules.includes('commercial') && (
            <button
              onClick={() => onSectionChange('commercial')}
              className={`flex-1 min-h-[44px] flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                activeSection === 'commercial'
                  ? 'bg-linear-to-r from-emerald-700 to-teal-800 text-white shadow-xs font-bold'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <span>🏨</span>
              <span>Comercial</span>
            </button>
          )}
          {allowedModules.includes('sales') && (
            <button
              onClick={() => onSectionChange('sales')}
              className={`flex-1 min-h-[44px] flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                activeSection === 'sales'
                  ? 'bg-linear-to-r from-blue-700 to-indigo-800 text-white shadow-xs font-bold'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <span>💼</span>
              <span>Ventas</span>
            </button>
          )}
        </div>

        {/* Desktop Realtime DB status, Notifications & User Profile */}
        <div className="hidden md:flex items-center gap-3 sm:gap-4">
          <div className="hidden lg:flex items-center gap-2 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-800 font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" />
            <span>En línea</span>
          </div>

          {/* Centro de Notificaciones & Eventos Próximos */}
          <UpcomingEventsNotification
            deals={deals}
            currentUser={currentUser}
            notifications={notifications}
            onSelectEvent={(deal) => {
              if (onSelectDeal) {
                onSelectDeal(deal);
              }
            }}
            onSelectNotification={onSelectNotification}
            onMarkAllAsRead={onMarkAllAsRead}
          />

          <div className="h-5 w-px bg-stone-200 hidden sm:block" />

          {/* Logged in User Pill */}
          <div className="flex items-center gap-2.5">
            <div className="text-right hidden md:block">
              <div className="text-xs font-bold text-stone-900 flex items-center justify-end gap-1.5">
                <span>{currentUser.name}</span>
                {userIsAdmin && (
                  <span className="text-[9px] font-mono font-bold px-1.5 py-0.2 rounded bg-amber-100 text-amber-900 border border-amber-300">
                    ADMIN
                  </span>
                )}
              </div>
              <div className="text-[10px] text-stone-500 truncate max-w-[180px]">{currentUser.email}</div>
            </div>

            {currentUser.avatar ? (
              <img
                src={currentUser.avatar}
                alt={currentUser.name}
                className="w-8 h-8 rounded-full border border-stone-300 object-cover"
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-linear-to-br from-slate-900 to-stone-700 text-white flex items-center justify-center text-xs font-bold font-serif shadow-xs">
                {currentUser.initials}
              </div>
            )}

            <button
              onClick={onLogout}
              title="Cerrar Sesión"
              className="text-[11px] font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 px-2.5 py-1 rounded-lg transition-colors"
            >
              Salir
            </button>
          </div>

        </div>

      </div>
    </header>
  );
}
