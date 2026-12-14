'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  HotelDeal,
  HotelDealStage,
  DealCategory,
  DealRequirement,
  DealTimelineItem,
  DealDateOption,
  UserProfile,
  RequestedRoomType,
  PaymentStatus,
  TaskComment,
  AppNotification,
  CommercialTask,
  CommercialTaskStage,
  ADMIN_EMAILS,
  COMMERCIAL_EXECUTIVE_GOALS,
  getCommercialExecutiveGoal,
  isAdminEmail,
  isUserAdmin,
  matchesUserIdentity
} from '@/lib/types';
import { HOTEL_PROPERTIES, HOTEL_SPACES, HOTEL_ROOM_TYPES } from '@/lib/initial-data';
import { formatCurrency, formatDate, formatMoneyInput, parseMoneyInput, getHotelDealStageBadge, getDealCategoryLabel, safeExternalUrl, getLocalDateStr, calculateProgressPercent, readPersistedNavValue, writePersistedNavValue, findContractedConflicts, getDealAllDateRanges, doDealDateRangesOverlap, getRemainingRoomsForHotelDate, validateContractedRoomCapacity } from '@/lib/utils';
import { SharedCalendar } from '@/components/SharedCalendar';
import { QuotationPrintModal } from './QuotationPrintModal';
import { InvoicesTab } from './InvoicesTab';
import { CommercialMetricsTab } from './CommercialMetricsTab';
import { ExpedientesTab } from './ExpedientesTab';
import { ConfettiBurst } from '@/components/ConfettiBurst';

interface CommercialSectionProps {
  deals: HotelDeal[];
  allDealsForCalendar?: HotelDeal[];
  commercialTasks?: CommercialTask[];
  currentUser?: UserProfile | null;
  registeredUsers?: UserProfile[];
  selectedDealId?: string | null;
  onClearSelectedDealId?: () => void;
  onAddDeal: (deal: Omit<HotelDeal, 'id' | 'code' | 'createdAt'>) => void;
  onUpdateDeal: (deal: HotelDeal) => void;
  onDeleteDeal: (dealId: string) => void;
  onUpdateDealStage: (id: string, stage: HotelDealStage) => void;
  onAddCommercialTask?: (task: Omit<CommercialTask, 'id' | 'code' | 'createdAt'>) => void;
  onUpdateCommercialTask?: (task: CommercialTask) => void;
  onDeleteCommercialTask?: (taskId: string) => void;
  onUpdateCommercialTaskStage?: (taskId: string, stage: CommercialTaskStage) => void;
  onAddNotification?: (notif: AppNotification) => void;
}

const STAGES: { id: HotelDealStage; title: string; colorDot: string }[] = [
  { id: 'rfp_recibido', title: 'RFP / Solicitud Recibida', colorDot: 'bg-purple-500' },
  { id: 'propuesta_enviada', title: 'Cotización Enviada', colorDot: 'bg-blue-500' },
  { id: 'negociacion', title: 'En Negociación', colorDot: 'bg-amber-500' },
  { id: 'contratado', title: 'Contrato Firmado (Ganado)', colorDot: 'bg-emerald-600' },
  { id: 'perdido', title: 'No Concretado', colorDot: 'bg-rose-500' }
];

const COMMERCIAL_TASK_STAGES: { id: CommercialTaskStage; title: string; colorDot: string; bgBadge: string; icon: string }[] = [
  { id: 'solicitud', title: 'Solicitud', colorDot: 'bg-stone-500', bgBadge: 'bg-stone-100 text-stone-800 border-stone-300', icon: '📥' },
  { id: 'en_proceso', title: 'En Proceso', colorDot: 'bg-amber-500', bgBadge: 'bg-amber-100 text-amber-900 border-amber-300', icon: '⚡' },
  { id: 'terminada', title: 'Terminada', colorDot: 'bg-emerald-600', bgBadge: 'bg-emerald-100 text-emerald-900 border-emerald-300', icon: '✅' },
  { id: 'cancelada', title: 'Cancelada', colorDot: 'bg-rose-500', bgBadge: 'bg-rose-100 text-rose-900 border-rose-300', icon: '🚫' }
];

// Helper para calcular el dinero real que entra según si hubo anticipo, liquidación o adelanto
export const getDealRealIncome = (deal: HotelDeal): number => {
  if (deal.stage === 'perdido') return 0;
  if (deal.paymentStatus === 'liquidado') {
    return Number(deal.totalValue) || 0;
  }
  if (deal.paymentStatus === 'anticipo_pagado' || (deal.depositAmount && Number(deal.depositAmount) > 0)) {
    return Number(deal.depositAmount) || 0;
  }
  return 0;
};

function getFutureLocalDateStr(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return getLocalDateStr(d);
}

export function CommercialSection({
  deals,
  allDealsForCalendar,
  commercialTasks = [],
  currentUser,
  registeredUsers = [],
  selectedDealId,
  onClearSelectedDealId,
  onAddDeal,
  onUpdateDeal,
  onDeleteDeal,
  onUpdateDealStage,
  onAddCommercialTask,
  onUpdateCommercialTask,
  onDeleteCommercialTask,
  onUpdateCommercialTaskStage,
  onAddNotification
}: CommercialSectionProps) {
  const isCurrentUserAdmin = isUserAdmin(currentUser);
  const calendarDeals = allDealsForCalendar || deals;

  const [subView, setSubView] = useState<'pipeline' | 'tareas' | 'calendario' | 'tabla' | 'historial' | 'expedientes' | 'reporte' | 'facturas'>(() => {
    const initial = readPersistedNavValue(
      'tims_commercial_subview',
      ['pipeline', 'tareas', 'calendario', 'tabla', 'historial', 'expedientes', 'reporte', 'facturas'] as const,
      'pipeline',
      1,
      'commercial'
    );
    return !isCurrentUserAdmin && initial === 'reporte' ? 'pipeline' : initial;
  });

  useEffect(() => {
    const safeView = !isCurrentUserAdmin && subView === 'reporte' ? 'pipeline' : subView;
    writePersistedNavValue('tims_commercial_subview', safeView, 'commercial', safeView);
  }, [subView, isCurrentUserAdmin]);
  const [selectedHotelFilter, setSelectedHotelFilter] = useState('all');
  const [selectedExecutiveFilter, setSelectedExecutiveFilter] = useState('all');
  const [filterDateFrom, setFilterDateFrom] = useState('');
  const [filterDateTo, setFilterDateTo] = useState('');
  const [eventSearchQuery, setEventSearchQuery] = useState('');
  const [historialGoalMonth, setHistorialGoalMonth] = useState(() => getLocalDateStr().slice(0, 7));
  const [confettiKey, setConfettiKey] = useState(0);
  const [confettiMessage, setConfettiMessage] = useState<string | null>(null);

  const totalInvoicesCount = useMemo(() => {
    return deals.reduce((acc, d) => acc + (d.invoices?.length || 0), 0);
  }, [deals]);

  const contractedDealsCount = useMemo(() => {
    return deals.filter((d) => d.stage === 'contratado').length;
  }, [deals]);
  const [draggedDealId, setDraggedDealId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<HotelDealStage | null>(null);
  const [boardLayout, setBoardLayout] = useState<'fit' | 'scroll'>('fit');
  const dealColRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const taskColRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // Commercial Tasks States
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dragOverTaskStage, setDragOverTaskStage] = useState<CommercialTaskStage | null>(null);
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [taskModalError, setTaskModalError] = useState<string | null>(null);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDescription, setTaskDescription] = useState('');
  const [taskHotel, setTaskHotel] = useState(HOTEL_PROPERTIES[0]);
  const [taskDealId, setTaskDealId] = useState('');
  const [taskAssignedTo, setTaskAssignedTo] = useState(currentUser?.name || '');
  const [taskAssignedEmail, setTaskAssignedEmail] = useState(currentUser?.email || '');
  const [taskPriority, setTaskPriority] = useState<'urgente' | 'alta' | 'media'>('alta');
  const [taskDueDate, setTaskDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 5);
    return d.toISOString().split('T')[0];
  });

  // Viewing Task Detail / Edit Modal & Comments
  const [viewingTask, setViewingTask] = useState<CommercialTask | null>(null);
  const [viewingTaskTab, setViewingTaskTab] = useState<'info' | 'comments'>('info');
  const [taskCommentText, setTaskCommentText] = useState('');
  const [isEditingTaskInfo, setIsEditingTaskInfo] = useState(false);
  const [editTaskTitle, setEditTaskTitle] = useState('');
  const [editTaskDescription, setEditTaskDescription] = useState('');
  const [editTaskHotel, setEditTaskHotel] = useState(HOTEL_PROPERTIES[0]);
  const [editTaskAssignedTo, setEditTaskAssignedTo] = useState('');
  const [editTaskAssignedEmail, setEditTaskAssignedEmail] = useState('');
  const [editTaskPriority, setEditTaskPriority] = useState<'urgente' | 'alta' | 'media'>('alta');
  const [editTaskStage, setEditTaskStage] = useState<CommercialTaskStage>('solicitud');
  const [editTaskDueDate, setEditTaskDueDate] = useState('');

  // Modal - Create
  const [isDealModalOpen, setIsDealModalOpen] = useState(false);
  const [conflictError, setConflictError] = useState<string | null>(null);

  // Modal - Edit & Delete
  const [editingDeal, setEditingDeal] = useState<HotelDeal | null>(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editConflictError, setEditConflictError] = useState<string | null>(null);
  const [dealToDelete, setDealToDelete] = useState<HotelDeal | null>(null);

  // Modal - Ver Detalle Completo en Grande & Cotización PDF & Checker
  const [viewingDeal, setViewingDeal] = useState<HotelDeal | null>(null);
  const [viewingTab, setViewingTab] = useState<'info' | 'comments' | 'invoices'>('info');
  const [dealCommentText, setDealCommentText] = useState('');
  const [quickPaymentInput, setQuickPaymentInput] = useState('');
  const [quotationDeal, setQuotationDeal] = useState<HotelDeal | null>(null);

  // Auto-open deal if passed via selectedDealId (e.g. from Notifications)
  useEffect(() => {
    if (selectedDealId) {
      const found = deals.find((d) => d.id === selectedDealId);
      if (found) {
        queueMicrotask(() => setViewingDeal(found));
      }
      if (onClearSelectedDealId) {
        onClearSelectedDealId();
      }
    }
  }, [selectedDealId, deals, onClearSelectedDealId]);

  // Edit form states
  const [editClientName, setEditClientName] = useState('');
  const [editCompany, setEditCompany] = useState('');
  const [editHotel, setEditHotel] = useState(HOTEL_PROPERTIES[0]);
  const [editSelectedSpaces, setEditSelectedSpaces] = useState<string[]>([]);
  const [editRoomQuantities, setEditRoomQuantities] = useState<Record<string, number>>({});
  const [editCategory, setEditCategory] = useState<DealCategory>('social');
  const [editStage, setEditStage] = useState<HotelDealStage>('rfp_recibido');
  const [editTotalValue, setEditTotalValue] = useState('350,000.00');
  const [editCurrency, setEditCurrency] = useState<'MXN' | 'USD'>('MXN');
  const [editDepositAmount, setEditDepositAmount] = useState('0.00');
  const todayStr = getLocalDateStr();
  const [defaultOutStr] = useState(() => getFutureLocalDateStr(2));
  const [calendarDate, setCalendarDate] = useState<Date>(() => new Date());

  const [editPaymentStatus, setEditPaymentStatus] = useState<PaymentStatus>('pendiente');
  const [editPaymentDueDate, setEditPaymentDueDate] = useState('');
  const [editRoomNights, setEditRoomNights] = useState('24');
  const [editNoRoomsRequired, setEditNoRoomsRequired] = useState(false);
  const [editAttendees, setEditAttendees] = useState('120');
  const [editCheckIn, setEditCheckIn] = useState(todayStr);
  const [editCheckOut, setEditCheckOut] = useState(defaultOutStr);
  const [editIsHourlyEvent, setEditIsHourlyEvent] = useState(false);
  const [editEventStartTime, setEditEventStartTime] = useState('10:00');
  const [editEventEndTime, setEditEventEndTime] = useState('16:00');
  const [editNotes, setEditNotes] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editAssignedRepName, setEditAssignedRepName] = useState(currentUser?.name || '');
  const [editAssignedRepEmail, setEditAssignedRepEmail] = useState(currentUser?.email || '');
  const [editRequirements, setEditRequirements] = useState<DealRequirement[]>([]);
  const [editReqInput, setEditReqInput] = useState('');
  const [editTimeline, setEditTimeline] = useState<DealTimelineItem[]>([]);
  const [editTimelineActivity, setEditTimelineActivity] = useState('');
  const [editTimelineDescription, setEditTimelineDescription] = useState('');
  const [editTimelineStart, setEditTimelineStart] = useState('09:00');
  const [editTimelineEnd, setEditTimelineEnd] = useState('10:00');
  const [editContractUrl, setEditContractUrl] = useState('');
  const [editContractFileName, setEditContractFileName] = useState('');
  const [isUploadingContract, setIsUploadingContract] = useState(false);
  const [contractUploadError, setContractUploadError] = useState<string | null>(null);
  const [pendingContractDeal, setPendingContractDeal] = useState<HotelDeal | null>(null);
  const [pendingContractUrl, setPendingContractUrl] = useState('');
  const [pendingContractFileName, setPendingContractFileName] = useState('');
  const [pendingContractDateId, setPendingContractDateId] = useState<string>('primary');
  const [editAlternateDates, setEditAlternateDates] = useState<DealDateOption[]>([]);

  // Form states - Deal
  const [clientName, setClientName] = useState('');
  const [company, setCompany] = useState('');
  const [hotel, setHotel] = useState(HOTEL_PROPERTIES[0]);
  const [selectedSpaces, setSelectedSpaces] = useState<string[]>([]);
  const [roomQuantities, setRoomQuantities] = useState<Record<string, number>>({});
  const [category, setCategory] = useState<DealCategory>('social');
  const [totalValue, setTotalValue] = useState('350,000.00');
  const [currency, setCurrency] = useState<'MXN' | 'USD'>('MXN');
  const [depositAmount, setDepositAmount] = useState('0.00');
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('pendiente');
  const [paymentDueDate, setPaymentDueDate] = useState('');
  const [roomNights, setRoomNights] = useState('24');
  const [noRoomsRequired, setNoRoomsRequired] = useState(false);
  const [attendees, setAttendees] = useState('120');
  const [checkIn, setCheckIn] = useState(todayStr);
  const [checkOut, setCheckOut] = useState(defaultOutStr);
  const [isHourlyEvent, setIsHourlyEvent] = useState(false);
  const [eventStartTime, setEventStartTime] = useState('10:00');
  const [eventEndTime, setEventEndTime] = useState('16:00');
  const [alternateDates, setAlternateDates] = useState<DealDateOption[]>([]);
  const [notes, setNotes] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [assignedRepName, setAssignedRepName] = useState(currentUser?.name || '');
  const [assignedRepEmail, setAssignedRepEmail] = useState(currentUser?.email || '');
  const [dealRequirements, setDealRequirements] = useState<DealRequirement[]>([]);
  const [dealReqInput, setDealReqInput] = useState('');
  const [dealTimeline, setDealTimeline] = useState<DealTimelineItem[]>([]);
  const [timelineActivity, setTimelineActivity] = useState('');
  const [timelineDescription, setTimelineDescription] = useState('');
  const [timelineStart, setTimelineStart] = useState('09:00');
  const [timelineEnd, setTimelineEnd] = useState('10:00');

  // Quick requirement input in viewingDeal modal
  const [viewingReqInput, setViewingReqInput] = useState('');

  const availableSpaces = HOTEL_SPACES[hotel] || [];
  const availableRoomTypes = HOTEL_ROOM_TYPES[hotel] || [];

  const getStayNights = (inDate: string, outDate: string) => {
    const d1 = new Date(inDate);
    const d2 = new Date(outDate);
    const diffTime = d2.getTime() - d1.getTime();
    const diffDays = Math.round(diffTime / (1000 * 3600 * 24));
    return diffDays > 0 ? diffDays : 1;
  };

  const handleToggleSpace = (spaceName: string) => {
    setConflictError(null);
    setSelectedSpaces((prev) =>
      prev.includes(spaceName) ? prev.filter((s) => s !== spaceName) : [...prev, spaceName]
    );
  };

  const createRoomAvailability = getRemainingRoomsForHotelDate(
    hotel,
    checkIn,
    isHourlyEvent ? checkIn : checkOut,
    availableRoomTypes,
    calendarDeals
  );

  const handleRoomQtyChange = (roomName: string, deltaOrVal: number | string) => {
    const maxAvail = createRoomAvailability[roomName]?.available ?? 999;
    setRoomQuantities((prev) => {
      const current = prev[roomName] || 0;
      let nextVal = 0;
      if (typeof deltaOrVal === 'number') {
        nextVal = Math.min(maxAvail, Math.max(0, current + deltaOrVal));
      } else {
        nextVal = Math.min(maxAvail, Math.max(0, parseInt(deltaOrVal) || 0));
      }
      const updated = { ...prev, [roomName]: nextVal };
      const totalRooms = Object.values(updated).reduce((acc, count) => acc + count, 0);
      const nights = getStayNights(checkIn, checkOut);
      if (totalRooms > 0) {
        setRoomNights(String(totalRooms * nights));
      }
      return updated;
    });
  };

  const handleHotelChangeInForm = (newHotel: string) => {
    setHotel(newHotel);
    setSelectedSpaces([]);
    setRoomQuantities({});
    setConflictError(null);
  };

  const getDealEndDate = (d: HotelDeal) =>
    d.isHourlyEvent || !d.checkOutDate ? d.checkInDate : d.checkOutDate;
  const isDealConcluded = (d: HotelDeal) => {
    const endDate = getDealEndDate(d);
    return Boolean(endDate && endDate < todayStr);
  };

  const normalizedSearch = eventSearchQuery.trim().toLowerCase();
  const matchesEventSearch = (d: HotelDeal) => {
    if (!normalizedSearch) return true;
    return (
      d.companyOrAgency.toLowerCase().includes(normalizedSearch) ||
      (d.clientName || '').toLowerCase().includes(normalizedSearch) ||
      (d.code || '').toLowerCase().includes(normalizedSearch)
    );
  };

  const dealExecutiveOptions = useMemo(() => {
    const names = new Set<string>();
    deals.forEach((d) => {
      if (d.assignedRep?.trim()) names.add(d.assignedRep.trim());
    });
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [deals]);

  const matchesCommercialFilters = (d: HotelDeal) => {
    if (selectedHotelFilter !== 'all' && d.hotelName !== selectedHotelFilter) return false;
    if (
      selectedExecutiveFilter !== 'all' &&
      (d.assignedRep || '').trim().toLowerCase() !== selectedExecutiveFilter.trim().toLowerCase()
    ) {
      return false;
    }
    const dealEnd = getDealEndDate(d);
    if (filterDateFrom && dealEnd && dealEnd < filterDateFrom) return false;
    if (filterDateTo && d.checkInDate && d.checkInDate > filterDateTo) return false;
    return matchesEventSearch(d);
  };

  const hasActiveFilters =
    selectedHotelFilter !== 'all' ||
    selectedExecutiveFilter !== 'all' ||
    Boolean(filterDateFrom) ||
    Boolean(filterDateTo) ||
    Boolean(eventSearchQuery.trim());

  const clearAllCommercialFilters = () => {
    setSelectedHotelFilter('all');
    setSelectedExecutiveFilter('all');
    setFilterDateFrom('');
    setFilterDateTo('');
    setEventSearchQuery('');
  };

  const handleQuickDeposit = (deal: HotelDeal, addAmount: number) => {
    if (!Number.isFinite(addAmount) || addAmount <= 0) return;
    const currentPaid = deal.paymentStatus === 'liquidado' ? deal.totalValue : (deal.depositAmount || 0);
    const nextPaid = deal.totalValue > 0 ? Math.min(deal.totalValue, currentPaid + addAmount) : currentPaid + addAmount;
    const isNowSettled = deal.totalValue > 0 && nextPaid >= deal.totalValue;
    const nextStatus: PaymentStatus = isNowSettled ? 'liquidado' : nextPaid > 0 ? 'anticipo_pagado' : 'pendiente';
    const nextBalance = isNowSettled ? 0 : Math.max(0, deal.totalValue - nextPaid);

    const logComment: TaskComment = {
      id: `cmt-pay-${Date.now()}`,
      authorName: currentUser?.name || 'Equipo Comercial',
      authorEmail: currentUser?.email || 'direccion@grupoorganico.com',
      authorAvatar: currentUser?.avatar,
      text: isNowSettled
        ? `✅ Abono registrado (+${formatCurrency(addAmount, deal.currency)}). Evento LIQUIDADO al 100% (${formatCurrency(nextPaid, deal.currency)}).`
        : `💳 Abono registrado: +${formatCurrency(addAmount, deal.currency)} (Total abonado: ${formatCurrency(nextPaid, deal.currency)} · Saldo: ${formatCurrency(nextBalance, deal.currency)}).`,
      createdAt: new Date().toLocaleDateString('es-MX', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit'
      })
    };

    const updatedDeal: HotelDeal = {
      ...deal,
      depositAmount: nextPaid,
      paymentStatus: nextStatus,
      balanceDue: nextBalance,
      comments: [...(deal.comments || []), logComment]
    };
    onUpdateDeal(updatedDeal);
    setViewingDeal(updatedDeal);
    setQuickPaymentInput('');
  };

  const handleQuickSettleDeal = (deal: HotelDeal) => {
    const remaining = deal.paymentStatus === 'liquidado' ? 0 : Math.max(0, deal.totalValue - (deal.depositAmount || 0));
    const logComment: TaskComment = {
      id: `cmt-settle-${Date.now()}`,
      authorName: currentUser?.name || 'Equipo Comercial',
      authorEmail: currentUser?.email || 'direccion@grupoorganico.com',
      authorAvatar: currentUser?.avatar,
      text: `✅ Evento LIQUIDADO al 100% (Pago final de ${formatCurrency(remaining, deal.currency)} · Total: ${formatCurrency(deal.totalValue, deal.currency)}).`,
      createdAt: new Date().toLocaleDateString('es-MX', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit'
      })
    };

    const updatedDeal: HotelDeal = {
      ...deal,
      depositAmount: deal.totalValue,
      paymentStatus: 'liquidado',
      balanceDue: 0,
      comments: [...(deal.comments || []), logComment]
    };
    onUpdateDeal(updatedDeal);
    setViewingDeal(updatedDeal);
    setQuickPaymentInput('');
  };

  const activeDeals = deals.filter((d) => !isDealConcluded(d));
  const concludedDealsAll = deals.filter((d) => isDealConcluded(d));

  const filteredDeals = activeDeals.filter(matchesCommercialFilters);

  const metricsFilteredDeals = deals.filter(matchesCommercialFilters);

  const filteredConcludedDeals = concludedDealsAll
    .filter(matchesCommercialFilters)
    .sort((a, b) => getDealEndDate(b).localeCompare(getDealEndDate(a)));

  // MANEJO DE COMENTARIOS Y NOTAS DE ADMINISTRADORES EN EVENTOS
  const handleAddDealComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!viewingDeal || !dealCommentText.trim()) return;

    const newComment: TaskComment = {
      id: `cmt-deal-${Date.now()}`,
      authorName: currentUser?.name || 'Administrador Comercial',
      authorEmail: currentUser?.email || 'direccion@grupoorganico.com',
      authorAvatar: currentUser?.avatar,
      text: dealCommentText.trim(),
      createdAt: new Date().toLocaleDateString('es-MX', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit'
      })
    };

    const updatedComments = [...(viewingDeal.comments || []), newComment];
    const updatedDeal: HotelDeal = {
      ...viewingDeal,
      comments: updatedComments
    };

    setViewingDeal(updatedDeal);
    onUpdateDeal(updatedDeal);
    setDealCommentText('');

    if (
      isCurrentUserAdmin &&
      onAddNotification &&
      (viewingDeal.assignedEmail || viewingDeal.assignedRep) &&
      !matchesUserIdentity(currentUser, viewingDeal.assignedEmail, viewingDeal.assignedRep)
    ) {
      onAddNotification({
        id: `notif-${Date.now()}`,
        title: `Nueva nota en evento: ${viewingDeal.code}`,
        message: `${newComment.authorName}: "${newComment.text.slice(0, 90)}..." (Evento: ${viewingDeal.companyOrAgency})`,
        type: 'comment',
        targetEmail: viewingDeal.assignedEmail,
        targetName: viewingDeal.assignedRep,
        authorName: newComment.authorName,
        authorEmail: newComment.authorEmail,
        linkSection: 'commercial',
        targetId: viewingDeal.id,
        createdAt: new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' }),
        read: false
      });
    }
  };

  const handleDeleteDealComment = (commentId: string) => {
    if (!viewingDeal) return;
    if (!isCurrentUserAdmin) {
      alert('Solo los administradores autorizados pueden eliminar notas y comentarios.');
      return;
    }
    const updatedComments = (viewingDeal.comments || []).filter((c) => c.id !== commentId);
    const updatedDeal: HotelDeal = {
      ...viewingDeal,
      comments: updatedComments
    };
    setViewingDeal(updatedDeal);
    onUpdateDeal(updatedDeal);
  };

  // -------------------------------------------------------------
  // TAREAS COMERCIALES - HELPERS & HANDLERS
  // -------------------------------------------------------------
  const filteredTasks = useMemo<CommercialTask[]>(() => {
    if (!commercialTasks) return [];
    if (selectedHotelFilter === 'all') return commercialTasks;
    return commercialTasks.filter((t: CommercialTask) => t.hotelTarget === selectedHotelFilter);
  }, [commercialTasks, selectedHotelFilter]);

  // Lista unificada de ejecutivos y usuarios registrados para asignación
  // Lista unificada de ejecutivos y usuarios registrados reales para asignación
  const combinedTeamList = useMemo(() => {
    if (!isCurrentUserAdmin && currentUser) {
      return [
        {
          name: currentUser.name || 'Usuario Actual',
          email: currentUser.email,
          role: 'Comercial',
          initials: currentUser.initials || (currentUser.name || 'U').slice(0, 2).toUpperCase(),
          avatar: currentUser.avatar
        }
      ];
    }

    const map = new Map<string, { name: string; email: string; role: string; initials: string; avatar?: string }>();

    if (registeredUsers && registeredUsers.length > 0) {
      registeredUsers.forEach((u) => {
        const emailKey = u.email.toLowerCase().trim();
        if (!map.has(emailKey)) {
          map.set(emailKey, {
            name: u.name,
            email: u.email,
            role: u.role === 'admin' ? 'Administrador' : u.role === 'marketing' ? 'Marketing' : 'Comercial',
            initials: u.initials || u.name.slice(0, 2).toUpperCase(),
            avatar: u.avatar
          });
        }
      });
    }

    if (currentUser && currentUser.email) {
      const curKey = currentUser.email.toLowerCase().trim();
      if (!map.has(curKey)) {
        map.set(curKey, {
          name: currentUser.name || 'Usuario Actual',
          email: currentUser.email,
          role: isAdminEmail(currentUser.email) ? 'Administrador' : 'Comercial',
          initials: (currentUser.name || 'U').slice(0, 2).toUpperCase(),
          avatar: currentUser.avatar
        });
      }
    }

    return Array.from(map.values());
  }, [registeredUsers, currentUser, isCurrentUserAdmin]);

  const openViewingTask = (task: CommercialTask) => {
    setViewingTask(task);
    setViewingTaskTab('info');
    setIsEditingTaskInfo(false);
    setEditTaskTitle(task.title);
    setEditTaskDescription(task.description || '');
    setEditTaskHotel(task.hotelTarget);
    setEditTaskAssignedTo(task.assignedTo);
    setEditTaskAssignedEmail(task.assignedEmail || '');
    setEditTaskPriority(task.priority || 'alta');
    setEditTaskStage(task.stage || 'solicitud');
    setEditTaskDueDate(task.dueDate);
  };

  const handleCreateTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) {
      setTaskModalError('Por favor ingresa el título o requerimiento de la tarea.');
      return;
    }

    const linkedDeal = deals.find((d) => d.id === taskDealId);
    const finalAssignedTo = taskAssignedTo.trim() || currentUser?.name || 'Comercial';
    const finalAssignedEmail = taskAssignedEmail.trim() || currentUser?.email || '';

    if (onAddCommercialTask) {
      onAddCommercialTask({
        title: taskTitle.trim(),
        description: taskDescription.trim(),
        hotelTarget: taskHotel,
        dealId: linkedDeal ? linkedDeal.id : undefined,
        dealTitle: linkedDeal ? (linkedDeal.companyOrAgency || linkedDeal.clientName) : undefined,
        assignedTo: finalAssignedTo,
        assignedEmail: finalAssignedEmail,
        priority: taskPriority,
        stage: 'solicitud',
        dueDate: taskDueDate,
        createdBy: currentUser?.name || 'Administración',
        comments: []
      });
    }

    if (
      onAddNotification &&
      (taskAssignedEmail || taskAssignedTo) &&
      !matchesUserIdentity(currentUser, taskAssignedEmail, taskAssignedTo)
    ) {
      onAddNotification({
        id: `notif-${Date.now()}`,
        title: 'Nueva Tarea Comercial Asignada',
        message: `Te han asignado la tarea: "${taskTitle.trim()}" (${taskHotel}).`,
        type: 'task_created',
        targetEmail: taskAssignedEmail,
        targetName: taskAssignedTo,
        authorName: currentUser?.name || 'Administración',
        authorEmail: currentUser?.email || 'admin@grupoorganico.com',
        linkSection: 'commercial',
        createdAt: new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' }),
        read: false
      });
    }

    // Reset & close
    setTaskTitle('');
    setTaskDescription('');
    setTaskModalError(null);
    setIsTaskModalOpen(false);
  };

  const handleSaveTaskInfo = () => {
    if (!viewingTask) return;
    const reassigned =
      (editTaskAssignedEmail || '').toLowerCase().trim() !== (viewingTask.assignedEmail || '').toLowerCase().trim() ||
      (editTaskAssignedTo || '').toLowerCase().trim() !== (viewingTask.assignedTo || '').toLowerCase().trim();

    const updated: CommercialTask = {
      ...viewingTask,
      title: editTaskTitle.trim() || viewingTask.title,
      description: editTaskDescription,
      hotelTarget: editTaskHotel,
      assignedTo: editTaskAssignedTo,
      assignedEmail: editTaskAssignedEmail,
      priority: editTaskPriority,
      stage: editTaskStage,
      dueDate: editTaskDueDate
    };

    setViewingTask(updated);
    if (onUpdateCommercialTask) {
      onUpdateCommercialTask(updated);
    }

    if (
      reassigned &&
      onAddNotification &&
      (editTaskAssignedEmail || editTaskAssignedTo) &&
      !matchesUserIdentity(currentUser, editTaskAssignedEmail, editTaskAssignedTo)
    ) {
      onAddNotification({
        id: `notif-${Date.now()}`,
        title: 'Tarea Comercial Asignada',
        message: `Te asignaron la tarea: "${updated.title}" (${updated.hotelTarget}).`,
        type: 'task_created',
        targetEmail: editTaskAssignedEmail,
        targetName: editTaskAssignedTo,
        authorName: currentUser?.name || 'Administración',
        authorEmail: currentUser?.email,
        linkSection: 'commercial',
        targetId: updated.id,
        createdAt: new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' }),
        read: false
      });
    }

    setIsEditingTaskInfo(false);
  };

  const handleAddTaskComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!viewingTask || !taskCommentText.trim()) return;

    const newComment = {
      id: `tcomm-${Date.now()}`,
      authorName: currentUser?.name || 'Administrador',
      authorEmail: currentUser?.email || 'admin@grupoorganico.com',
      text: taskCommentText.trim(),
      createdAt: new Date().toLocaleDateString('es-MX', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit'
      })
    };

    const updatedComments = [...(viewingTask.comments || []), newComment];
    const updatedTask: CommercialTask = {
      ...viewingTask,
      comments: updatedComments
    };

    setViewingTask(updatedTask);
    if (onUpdateCommercialTask) {
      onUpdateCommercialTask(updatedTask);
    }
    setTaskCommentText('');

    // Notificación personal dirigida al responsable de la tarea (solo cuando comenta un administrador)
    if (
      isCurrentUserAdmin &&
      onAddNotification &&
      (viewingTask.assignedEmail || viewingTask.assignedTo) &&
      !matchesUserIdentity(currentUser, viewingTask.assignedEmail, viewingTask.assignedTo)
    ) {
      onAddNotification({
        id: `notif-${Date.now()}`,
        title: `Comentario en tarea: ${viewingTask.code}`,
        message: `${newComment.authorName}: "${newComment.text.slice(0, 90)}..." (Tarea: ${viewingTask.title})`,
        type: 'comment',
        targetEmail: viewingTask.assignedEmail,
        targetName: viewingTask.assignedTo,
        authorName: newComment.authorName,
        authorEmail: newComment.authorEmail,
        linkSection: 'commercial',
        targetId: viewingTask.id,
        createdAt: new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' }),
        read: false
      });
    }
  };

  const handleDeleteTaskComment = (commentId: string) => {
    if (!viewingTask) return;
    if (!isCurrentUserAdmin) {
      alert('Solo los administradores autorizados pueden eliminar notas y comentarios.');
      return;
    }
    const updatedComments = (viewingTask.comments || []).filter((c) => c.id !== commentId);
    const updatedTask: CommercialTask = {
      ...viewingTask,
      comments: updatedComments
    };
    setViewingTask(updatedTask);
    if (onUpdateCommercialTask) {
      onUpdateCommercialTask(updatedTask);
    }
  };

  // EDIT MODAL HANDLERS
  const openEditModal = (deal: HotelDeal) => {
    setEditingDeal(deal);
    setEditClientName(deal.clientName);
    setEditCompany(deal.companyOrAgency);
    setEditHotel(deal.hotelName);
    setEditSelectedSpaces(deal.selectedSpaces || []);
    setEditCategory(deal.category);
    setEditStage(deal.stage);
    setEditTotalValue(formatMoneyInput(deal.totalValue, true));
    setEditCurrency(deal.currency);
    setEditDepositAmount(formatMoneyInput(deal.depositAmount || 0, true));
    setEditPaymentStatus(deal.paymentStatus || 'pendiente');
    setEditPaymentDueDate(deal.paymentDueDate || '');
    setEditRoomNights(String(deal.roomNights));
    setEditNoRoomsRequired(Boolean(deal.noRoomsRequired));
    setEditAttendees(String(deal.attendeesCount || 0));
    setEditCheckIn(deal.checkInDate);
    setEditCheckOut(deal.checkOutDate);
    setEditIsHourlyEvent(Boolean(deal.isHourlyEvent));
    setEditEventStartTime(deal.eventStartTime || '10:00');
    setEditEventEndTime(deal.eventEndTime || '16:00');
    setEditAlternateDates(deal.alternateDates ? [...deal.alternateDates] : []);
    setEditNotes(deal.notes || '');
    setEditEmail(deal.contactEmail || '');
    setEditPhone(deal.contactPhone || '');
    setEditAssignedRepName(deal.assignedRep || currentUser?.name || '');
    setEditAssignedRepEmail(deal.assignedEmail || currentUser?.email || '');
    setEditRequirements(deal.requirements ? [...deal.requirements] : []);
    setEditReqInput('');
    setEditTimeline(deal.timeline ? [...deal.timeline] : []);
    setEditTimelineActivity('');
    setEditTimelineDescription('');
    setEditTimelineStart('09:00');
    setEditTimelineEnd('10:00');
    setEditContractUrl(deal.contractUrl || '');
    setEditContractFileName(deal.contractFileName || '');
    setContractUploadError(null);
    setEditConflictError(null);

    const roomMap: Record<string, number> = {};
    if (deal.requestedRooms) {
      deal.requestedRooms.forEach((r) => {
        roomMap[r.roomTypeName] = r.count;
      });
    }
    setEditRoomQuantities(roomMap);
    setIsEditModalOpen(true);
  };

  // Requerimientos en el modal de nuevo evento
  const handleAddDealRequirement = () => {
    if (!dealReqInput.trim()) return;
    const newReq: DealRequirement = {
      id: `req-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text: dealReqInput.trim(),
      completed: false,
      createdAt: new Date().toISOString()
    };
    setDealRequirements((prev) => [...prev, newReq]);
    setDealReqInput('');
  };

  const handleRemoveDealRequirement = (reqId: string) => {
    setDealRequirements((prev) => prev.filter((r) => r.id !== reqId));
  };

  // Requerimientos en el modal de editar evento
  const handleAddEditRequirement = () => {
    if (!editReqInput.trim()) return;
    const newReq: DealRequirement = {
      id: `req-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text: editReqInput.trim(),
      completed: false,
      createdAt: new Date().toISOString()
    };
    setEditRequirements((prev) => [...prev, newReq]);
    setEditReqInput('');
  };

  const handleRemoveEditRequirement = (reqId: string) => {
    setEditRequirements((prev) => prev.filter((r) => r.id !== reqId));
  };

  const handleToggleEditRequirement = (reqId: string) => {
    setEditRequirements((prev) =>
      prev.map((r) => (r.id === reqId ? { ...r, completed: !r.completed } : r))
    );
  };

  const handleAddDealTimelineItem = () => {
    if (!timelineActivity.trim()) return;
    const item: DealTimelineItem = {
      id: `tl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      activity: timelineActivity.trim(),
      description: timelineDescription.trim() || undefined,
      startTime: timelineStart || '09:00',
      endTime: timelineEnd || '10:00'
    };
    setDealTimeline((prev) => [...prev, item].sort((a, b) => a.startTime.localeCompare(b.startTime)));
    setTimelineActivity('');
    setTimelineDescription('');
  };

  const handleRemoveDealTimelineItem = (tlId: string) => {
    setDealTimeline((prev) => prev.filter((t) => t.id !== tlId));
  };

  const handleAddEditTimelineItem = () => {
    if (!editTimelineActivity.trim()) return;
    const item: DealTimelineItem = {
      id: `tl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      activity: editTimelineActivity.trim(),
      description: editTimelineDescription.trim() || undefined,
      startTime: editTimelineStart || '09:00',
      endTime: editTimelineEnd || '10:00'
    };
    setEditTimeline((prev) => [...prev, item].sort((a, b) => a.startTime.localeCompare(b.startTime)));
    setEditTimelineActivity('');
    setEditTimelineDescription('');
  };

  const handleRemoveEditTimelineItem = (tlId: string) => {
    setEditTimeline((prev) => prev.filter((t) => t.id !== tlId));
  };

  // Palomear requerimiento directamente en la tarjeta o modal de vista
  const handleToggleDealRequirement = (targetDeal: HotelDeal, reqId: string) => {
    const updatedReqs = (targetDeal.requirements || []).map((r) =>
      r.id === reqId ? { ...r, completed: !r.completed } : r
    );
    const updatedDeal: HotelDeal = {
      ...targetDeal,
      requirements: updatedReqs
    };
    onUpdateDeal(updatedDeal);
    if (viewingDeal && viewingDeal.id === targetDeal.id) {
      setViewingDeal(updatedDeal);
    }
  };

  // Agregar requerimiento sobre la marcha en el modal de visualización de evento
  const handleAddRequirementToViewingDeal = () => {
    if (!viewingDeal || !viewingReqInput.trim()) return;
    const newReq: DealRequirement = {
      id: `req-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text: viewingReqInput.trim(),
      completed: false,
      createdAt: new Date().toISOString()
    };
    const updatedDeal: HotelDeal = {
      ...viewingDeal,
      requirements: [...(viewingDeal.requirements || []), newReq]
    };
    setViewingDeal(updatedDeal);
    onUpdateDeal(updatedDeal);
    setViewingReqInput('');
  };

  // Eliminar requerimiento en el modal de visualización de evento
  const handleDeleteRequirementFromViewingDeal = (reqId: string) => {
    if (!viewingDeal) return;
    const updatedDeal: HotelDeal = {
      ...viewingDeal,
      requirements: (viewingDeal.requirements || []).filter((r) => r.id !== reqId)
    };
    setViewingDeal(updatedDeal);
    onUpdateDeal(updatedDeal);
  };

  const handleToggleEditSpace = (spaceName: string) => {
    setEditConflictError(null);
    setEditSelectedSpaces((prev) =>
      prev.includes(spaceName) ? prev.filter((s) => s !== spaceName) : [...prev, spaceName]
    );
  };

  const editRoomAvailability = getRemainingRoomsForHotelDate(
    editHotel,
    editCheckIn,
    editIsHourlyEvent ? editCheckIn : editCheckOut,
    HOTEL_ROOM_TYPES[editHotel] || [],
    calendarDeals,
    editingDeal?.id
  );

  const handleEditRoomQtyChange = (roomName: string, deltaOrVal: number | string) => {
    const maxAvail = editRoomAvailability[roomName]?.available ?? 999;
    setEditRoomQuantities((prev) => {
      const current = prev[roomName] || 0;
      let nextVal = 0;
      if (typeof deltaOrVal === 'number') {
        nextVal = Math.min(maxAvail, Math.max(0, current + deltaOrVal));
      } else {
        nextVal = Math.min(maxAvail, Math.max(0, parseInt(deltaOrVal) || 0));
      }
      const updated = { ...prev, [roomName]: nextVal };
      const totalRooms = Object.values(updated).reduce((acc, count) => acc + count, 0);
      const nights = getStayNights(editCheckIn, editCheckOut);
      if (totalRooms > 0) {
        setEditRoomNights(String(totalRooms * nights));
      }
      return updated;
    });
  };

  const handleEditHotelChange = (newHotel: string) => {
    setEditHotel(newHotel);
    setEditSelectedSpaces([]);
    setEditRoomQuantities({});
    setEditConflictError(null);
  };

  const handleSaveEditDeal = (e: React.FormEvent) => {
    e.preventDefault();
    setEditConflictError(null);

    if (!editingDeal) return;
    if (!editClientName.trim()) return;

    // Solo se bloquean espacios/fechas cuando el evento tiene Contrato Firmado (contratado)
    if (editStage === 'contratado') {
      const targetSpaces = editSelectedSpaces.length > 0
        ? editSelectedSpaces
        : (HOTEL_SPACES[editHotel] || []).map((s) => s.name);

      const candidateRange: DealDateOption = {
        id: 'primary',
        checkInDate: editCheckIn,
        checkOutDate: editIsHourlyEvent ? editCheckIn : editCheckOut,
        isHourlyEvent: editIsHourlyEvent,
        eventStartTime: editIsHourlyEvent ? editEventStartTime : undefined,
        eventEndTime: editIsHourlyEvent ? editEventEndTime : undefined
      };

      const candidateDeal: HotelDeal = {
        ...editingDeal,
        hotelName: editHotel,
        selectedSpaces: targetSpaces
      };

      const contractedConflicts = findContractedConflicts(candidateDeal, calendarDeals, candidateRange);
      if (contractedConflicts.length > 0) {
        const first = contractedConflicts[0];
        setEditConflictError(
          `⛔ No se puede firmar contrato: el espacio ${first.conflictingSpaces.join(', ')} ya está contratado por "${first.contractedDeal.companyOrAgency}" (${first.contractedDeal.code}) del ${formatDate(first.contractedDeal.checkInDate)} al ${formatDate(first.contractedDeal.checkOutDate)}.`
        );
        return;
      }

      const candidateRooms = editNoRoomsRequired
        ? []
        : Object.entries(editRoomQuantities)
          .filter(([_, count]) => count > 0)
          .map(([roomTypeName, count]) => ({ roomTypeName, count }));
      const roomErr = validateContractedRoomCapacity(
        { ...candidateDeal, requestedRooms: candidateRooms, noRoomsRequired: editNoRoomsRequired },
        HOTEL_ROOM_TYPES[editHotel] || [],
        calendarDeals,
        candidateRange
      );
      if (roomErr) {
        setEditConflictError(`⛔ ${roomErr}`);
        return;
      }
    }

    const requestedRoomsBreakdown = editNoRoomsRequired
      ? []
      : Object.entries(editRoomQuantities)
        .filter(([_, count]) => count > 0)
        .map(([roomTypeName, count]) => ({ roomTypeName, count }));

    const editValNum = parseMoneyInput(editTotalValue) || editingDeal.totalValue;
    let editDepNum = parseMoneyInput(editDepositAmount);
    let finalEditPaymentStatus = editPaymentStatus;

    if (editPaymentStatus === 'liquidado') {
      editDepNum = editValNum;
    } else if (editDepNum > 0 && editPaymentStatus === 'pendiente') {
      finalEditPaymentStatus = 'anticipo_pagado';
    }

    const calculatedEditBalance = finalEditPaymentStatus === 'liquidado' ? 0 : Math.max(0, editValNum - editDepNum);

    const updated: HotelDeal = {
      ...editingDeal,
      clientName: editClientName,
      companyOrAgency: editCompany || editClientName,
      hotelName: editHotel,
      selectedSpaces: editSelectedSpaces,
      requestedRooms: requestedRoomsBreakdown,
      category: editCategory,
      stage: editStage,
      totalValue: editValNum,
      currency: editCurrency,
      depositAmount: editDepNum,
      paymentStatus: finalEditPaymentStatus,
      balanceDue: calculatedEditBalance,
      paymentDueDate: editPaymentDueDate || undefined,
      roomNights: editNoRoomsRequired ? 0 : (parseInt(editRoomNights) || 0),
      noRoomsRequired: editNoRoomsRequired,
      attendeesCount: parseInt(editAttendees) || 0,
      checkInDate: editCheckIn,
      checkOutDate: editIsHourlyEvent ? editCheckIn : editCheckOut,
      isHourlyEvent: editIsHourlyEvent,
      eventStartTime: editIsHourlyEvent ? editEventStartTime : undefined,
      eventEndTime: editIsHourlyEvent ? editEventEndTime : undefined,
      alternateDates: editAlternateDates,
      assignedRep: editAssignedRepName,
      assignedEmail: editAssignedRepEmail,
      notes: editNotes,
      contactEmail: editEmail,
      contactPhone: editPhone,
      requirements: editRequirements,
      timeline: editTimeline,
      contractUrl: editContractUrl.trim() || undefined,
      contractFileName: editContractFileName.trim() || undefined
    };

    onUpdateDeal(updated);
    if (updated.stage === 'contratado' && editingDeal.stage !== 'contratado') {
      notifyQuotedConflictsOnContract(updated);
    }
    setIsEditModalOpen(false);
    setEditingDeal(null);
  };

  const handleConfirmDelete = () => {
    if (!dealToDelete) return;
    onDeleteDeal(dealToDelete.id);
    setDealToDelete(null);
  };

  // Alta de cotización/evento: permite cotizar mismos espacios y fechas; solo se bloquea al firmar contrato
  const handleCreateDeal = (e: React.FormEvent) => {
    e.preventDefault();
    setConflictError(null);

    if (!clientName.trim() || !company.trim()) return;

    if (!checkIn || checkIn < todayStr) {
      setConflictError('⛔ No se pueden dar de alta eventos en fechas del pasado. Selecciona hoy o una fecha futura.');
      return;
    }

    const effectiveCheckOut = isHourlyEvent ? checkIn : checkOut;
    if (!effectiveCheckOut || effectiveCheckOut < checkIn) {
      setConflictError('⛔ La fecha de Check-out debe ser igual o posterior a la fecha de Check-in.');
      return;
    }

    const hasPastAlternate = alternateDates.some(
      (alt) => !alt.checkInDate || alt.checkInDate < todayStr || (!alt.isHourlyEvent && alt.checkOutDate && alt.checkOutDate < alt.checkInDate)
    );
    if (hasPastAlternate) {
      setConflictError('⛔ Las opciones de fechas alternativas deben ser de hoy en adelante.');
      return;
    }

    const spacesToBook = selectedSpaces.length > 0 ? selectedSpaces : [availableSpaces[0]?.name || 'Área Principal'];

    const requestedRoomsList: RequestedRoomType[] = noRoomsRequired
      ? []
      : Object.entries(roomQuantities)
        .filter(([_, count]) => count > 0)
        .map(([roomTypeName, count]) => ({ roomTypeName, count }));

    const totalValNum = parseMoneyInput(totalValue) || 150000;
    let depValNum = parseMoneyInput(depositAmount);
    let finalPaymentStatus = paymentStatus;

    if (paymentStatus === 'liquidado') {
      depValNum = totalValNum;
    } else if (depValNum > 0 && paymentStatus === 'pendiente') {
      finalPaymentStatus = 'anticipo_pagado';
    }

    const calculatedBalanceDue = finalPaymentStatus === 'liquidado' ? 0 : Math.max(0, totalValNum - depValNum);

    onAddDeal({
      clientName,
      companyOrAgency: company,
      hotelName: hotel,
      selectedSpaces: spacesToBook,
      requestedRooms: requestedRoomsList.length > 0 ? requestedRoomsList : undefined,
      category,
      stage: 'rfp_recibido',
      totalValue: totalValNum,
      currency,
      depositAmount: depValNum,
      paymentStatus: finalPaymentStatus,
      balanceDue: calculatedBalanceDue,
      paymentDueDate: paymentDueDate || undefined,
      roomNights: noRoomsRequired ? 0 : (parseInt(roomNights) || (requestedRoomsList.reduce((acc, r) => acc + r.count, 0) * getStayNights(checkIn, effectiveCheckOut)) || 10),
      noRoomsRequired,
      attendeesCount: parseInt(attendees) || 50,
      checkInDate: checkIn,
      checkOutDate: effectiveCheckOut,
      isHourlyEvent,
      eventStartTime: isHourlyEvent ? eventStartTime : undefined,
      eventEndTime: isHourlyEvent ? eventEndTime : undefined,
      alternateDates,
      assignedRep: currentUser?.name || 'Alejandra Ocaña',
      assignedEmail: currentUser?.email || 'marketinggrupoorganico@gmail.com',
      comments: [],
      notes: notes || 'Solicitud de bloqueo de espacios y cotización oficial.',
      contactEmail: email.trim() || undefined,
      contactPhone: phone.trim() || undefined,
      requirements: dealRequirements,
      timeline: dealTimeline
    });

    // Auto-enfocar el calendario en la fecha del nuevo evento
    if (checkIn) {
      const parts = checkIn.split('-').map(Number);
      if (parts[0] && parts[1]) {
        setCalendarDate(new Date(parts[0], parts[1] - 1, parts[2] || 1));
      }
    }

    setClientName('');
    setCompany('');
    setEmail('');
    setPhone('');
    setNotes('');
    setSelectedSpaces([]);
    setRoomQuantities({});
    setNoRoomsRequired(false);
    setRoomNights('24');
    setTotalValue('350,000.00');
    setDepositAmount('0.00');
    setPaymentStatus('pendiente');
    setPaymentDueDate('');
    setDealRequirements([]);
    setDealReqInput('');
    setDealTimeline([]);
    setTimelineActivity('');
    setTimelineDescription('');
    setIsHourlyEvent(false);
    setEventStartTime('10:00');
    setEventEndTime('16:00');
    setAlternateDates([]);
    setCheckIn(getLocalDateStr());
    setCheckOut(getFutureLocalDateStr(2));
    setIsDealModalOpen(false);
  };

  const openAddDealModal = (targetDate?: string) => {
    setConflictError(null);
    const safeTargetDate = targetDate && targetDate >= todayStr ? targetDate : undefined;
    if (safeTargetDate) {
      setCheckIn(safeTargetDate);
      const parts = safeTargetDate.split('-').map(Number);
      if (parts[0] && parts[1] && parts[2]) {
        const nextD = new Date(parts[0], parts[1] - 1, parts[2] + 2);
        setCheckOut(getLocalDateStr(nextD));
        setCalendarDate(new Date(parts[0], parts[1] - 1, parts[2]));
      }
    } else {
      setCheckIn(getLocalDateStr());
      setCheckOut(getFutureLocalDateStr(2));
    }
    setIsDealModalOpen(true);
  };

  const uploadContractFile = async (
    file: File,
    onDone: (url: string, fileName: string) => void
  ) => {
    if (file.size > 25 * 1024 * 1024) {
      setContractUploadError('El archivo supera el máximo permitido (25MB).');
      return;
    }
    try {
      setIsUploadingContract(true);
      setContractUploadError(null);
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/upload', { method: 'POST', body: formData });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Error al subir el contrato');
      }
      onDone(data.url, file.name);
    } catch (err) {
      setContractUploadError((err as Error).message || 'No se pudo subir el contrato.');
    } finally {
      setIsUploadingContract(false);
    }
  };

  const notifyQuotedConflictsOnContract = (signedDeal: HotelDeal) => {
    setConfettiMessage(`¡Contrato cerrado: ${signedDeal.companyOrAgency}!`);
    setConfettiKey((k) => k + 1);
    if (!onAddNotification) return;
    const signedRange: DealDateOption = {
      id: 'primary',
      checkInDate: signedDeal.checkInDate,
      checkOutDate: signedDeal.checkOutDate,
      isHourlyEvent: signedDeal.isHourlyEvent,
      eventStartTime: signedDeal.eventStartTime,
      eventEndTime: signedDeal.eventEndTime
    };
    const signedSpaces = signedDeal.selectedSpaces || [];
    if (signedSpaces.length === 0) return;

    calendarDeals.forEach((other) => {
      if (other.id === signedDeal.id) return;
      if (other.hotelName !== signedDeal.hotelName) return;
      if (other.stage === 'contratado' || other.stage === 'perdido') return;

      const sharedSpaces = (other.selectedSpaces || []).filter((sp) => signedSpaces.includes(sp));
      if (sharedSpaces.length === 0) return;

      const overlaps = getDealAllDateRanges(other).some((r) => doDealDateRangesOverlap(r, signedRange));
      if (!overlaps) return;

      if (!other.assignedEmail && !other.assignedRep) return;

      onAddNotification({
        id: `contract-conflict-${signedDeal.id}-${other.id}-${Date.now()}`,
        title: `⚠️ Espacio ya contratado: ${sharedSpaces.join(', ')}`,
        message: `El evento "${signedDeal.companyOrAgency}" firmó contrato para ${sharedSpaces.join(', ')} (${formatDate(signedDeal.checkInDate)}). Tu cotización "${other.companyOrAgency}" (${other.code}) ya no puede usar ese espacio en esa fecha.`,
        type: 'event_active',
        targetEmail: other.assignedEmail,
        targetName: other.assignedRep,
        authorName: currentUser?.name || 'Sistema TIMS',
        linkSection: 'commercial',
        targetId: other.id,
        createdAt: new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' }),
        read: false
      });
    });
  };

  const requestStageChange = (dealOrId: HotelDeal | string, nextStage: HotelDealStage) => {
    const targetDeal =
      typeof dealOrId === 'string'
        ? deals.find((d) => d.id === dealOrId)
        : dealOrId;
    if (!targetDeal) return;

    if (nextStage === 'contratado') {
      const hasMultipleDates = (targetDeal.alternateDates?.length || 0) > 0;
      const contractedConflicts = findContractedConflicts(targetDeal, calendarDeals);
      if (!targetDeal.contractUrl || hasMultipleDates || contractedConflicts.length > 0) {
        setPendingContractDeal(targetDeal);
        setPendingContractUrl(targetDeal.contractUrl || '');
        setPendingContractFileName(targetDeal.contractFileName || '');
        setPendingContractDateId('primary');
        setContractUploadError(
          contractedConflicts.length > 0
            ? `⛔ Conflicto: ${contractedConflicts[0].conflictingSpaces.join(', ')} ya está contratado por "${contractedConflicts[0].contractedDeal.companyOrAgency}" (${contractedConflicts[0].contractedDeal.code}) del ${formatDate(contractedConflicts[0].contractedDeal.checkInDate)} al ${formatDate(contractedConflicts[0].contractedDeal.checkOutDate)}.`
            : null
        );
        return;
      }
      onUpdateDealStage(targetDeal.id, 'contratado');
      notifyQuotedConflictsOnContract({ ...targetDeal, stage: 'contratado' });
      if (viewingDeal && viewingDeal.id === targetDeal.id) {
        setViewingDeal({ ...viewingDeal, stage: 'contratado' });
      }
      return;
    }

    onUpdateDealStage(targetDeal.id, nextStage);
    if (viewingDeal && viewingDeal.id === targetDeal.id) {
      setViewingDeal({ ...viewingDeal, stage: nextStage });
    }
  };

  const moveStage = (deal: HotelDeal, direction: 'prev' | 'next') => {
    const idx = STAGES.findIndex((s) => s.id === deal.stage);
    if (direction === 'prev' && idx > 0) {
      requestStageChange(deal, STAGES[idx - 1].id);
    } else if (direction === 'next' && idx < STAGES.length - 1) {
      requestStageChange(deal, STAGES[idx + 1].id);
    }
  };

  return (
    <div className="space-y-6">
      <ConfettiBurst
        triggerKey={confettiKey}
        message={confettiMessage}
        onComplete={() => setConfettiKey(0)}
      />
      {/* Hospitality Header with Warm Gold & Emerald Tones */}
      <div className="bg-linear-to-r from-emerald-800 via-teal-700 to-amber-700 rounded-2xl p-6 sm:p-8 text-white shadow-lg relative overflow-hidden">
        <div className="absolute right-0 top-0 w-80 h-80 bg-white/10 rounded-full blur-2xl pointer-events-none" />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/20 backdrop-blur-md text-xs font-semibold mb-2">
              <span>Grupo Orgánico</span>
            </div>
            <h2 className="font-editorial text-2xl sm:text-3xl font-extrabold tracking-tight">
              Comercialización & Ventas
            </h2>
            <p className="text-emerald-100 text-xs sm:text-sm mt-1 max-w-xl leading-relaxed">
              Grupos, bodas, MICE y bloqueo de espacios.
            </p>
          </div>

          {/* Quick Sub-View Selector (Salones y Tarifas retirado) */}
          <div className="flex flex-wrap items-center gap-1.5 bg-black/25 backdrop-blur-md p-1.5 rounded-xl text-xs font-semibold">
            <button
              onClick={() => setSubView('pipeline')}
              className={`px-3.5 py-2 rounded-lg transition-all ${subView === 'pipeline'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-white/80 hover:text-white hover:bg-white/10'
                }`}
            >
              Pipeline Grupos ({activeDeals.length})
            </button>
            <button
              onClick={() => setSubView('tareas')}
              className={`px-3.5 py-2 rounded-lg transition-all ${subView === 'tareas'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-white/80 hover:text-white hover:bg-white/10'
                }`}
            >
              📌 Tareas Comerciales ({commercialTasks.length})
            </button>
            <button
              onClick={() => setSubView('calendario')}
              className={`px-3.5 py-2 rounded-lg transition-all ${subView === 'calendario'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-white/80 hover:text-white hover:bg-white/10'
                }`}
            >
              📅 Calendario
            </button>
            <button
              onClick={() => setSubView('tabla')}
              className={`px-3.5 py-2 rounded-lg transition-all ${subView === 'tabla'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-white/80 hover:text-white hover:bg-white/10'
                }`}
            >
              Tabla de Negociaciones
            </button>
            <button
              onClick={() => setSubView('historial')}
              className={`px-3.5 py-2 rounded-lg transition-all flex items-center gap-1.5 ${subView === 'historial'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-white/80 hover:text-white hover:bg-white/10'
                }`}
            >
              <span>🗂️ Historial</span>
              {concludedDealsAll.length > 0 && (
                <span className="text-[10px] bg-stone-600 text-white font-bold px-1.5 py-0.5 rounded-full">
                  {concludedDealsAll.length}
                </span>
              )}
            </button>
            <button
              onClick={() => setSubView('expedientes')}
              className={`px-3.5 py-2 rounded-lg transition-all flex items-center gap-1.5 ${subView === 'expedientes'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-white/80 hover:text-white hover:bg-white/10'
                }`}
            >
              <span>📁 Expedientes</span>
              {contractedDealsCount > 0 && (
                <span className="text-[10px] bg-emerald-600 text-white font-bold px-1.5 py-0.5 rounded-full">
                  {contractedDealsCount}
                </span>
              )}
            </button>
            {isCurrentUserAdmin && (
              <button
                onClick={() => setSubView('reporte')}
                className={`px-3.5 py-2 rounded-lg transition-all ${subView === 'reporte'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-white/80 hover:text-white hover:bg-white/10'
                  }`}
              >
                Métricas
              </button>
            )}
            <button
              onClick={() => setSubView('facturas')}
              className={`px-3.5 py-2 rounded-lg transition-all flex items-center gap-1.5 ${subView === 'facturas'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-white/80 hover:text-white hover:bg-white/10'
                }`}
            >
              <span>🧾 Facturas</span>
              {totalInvoicesCount > 0 && (
                <span className="text-[10px] bg-emerald-600 text-white font-bold px-1.5 py-0.5 rounded-full">
                  {totalInvoicesCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Hotel, Executive & Date Filter Bar (Para Pipeline, Tabla, Historial y Reportes) */}
      {subView !== 'calendario' && subView !== 'tareas' && subView !== 'facturas' && (
        <div className="bg-white p-3.5 sm:p-4 rounded-xl border border-stone-200 shadow-2xs space-y-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-semibold text-stone-500 uppercase tracking-wider">
                Hotel:
              </span>
              <select
                value={selectedHotelFilter}
                onChange={(e) => setSelectedHotelFilter(e.target.value)}
                className="min-h-[40px] sm:min-h-0 text-xs bg-stone-50 border border-stone-200 rounded-lg px-2.5 py-1.5 text-stone-800 font-semibold focus:ring-2 focus:ring-emerald-500 focus:outline-none"
              >
                <option value="all">Todas las 6 Propiedades</option>
                {HOTEL_PROPERTIES.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-semibold text-stone-500 uppercase tracking-wider">
                Ejecutivo:
              </span>
              <select
                value={selectedExecutiveFilter}
                onChange={(e) => setSelectedExecutiveFilter(e.target.value)}
                className="min-h-[40px] sm:min-h-0 text-xs bg-stone-50 border border-stone-200 rounded-lg px-2.5 py-1.5 text-stone-800 font-semibold focus:ring-2 focus:ring-emerald-500 focus:outline-none"
              >
                <option value="all">Todos los Ejecutivos</option>
                {dealExecutiveOptions.map((rep) => (
                  <option key={rep} value={rep}>
                    {rep}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-stone-500 uppercase tracking-wider">
                Fechas:
              </span>
              <input
                type="date"
                value={filterDateFrom}
                onChange={(e) => setFilterDateFrom(e.target.value)}
                aria-label="Filtrar desde fecha"
                title="Desde fecha"
                className="min-h-[40px] sm:min-h-0 text-xs bg-stone-50 border border-stone-200 rounded-lg px-2.5 py-1.5 text-stone-800 font-medium focus:ring-2 focus:ring-emerald-500 focus:outline-none"
              />
              <span className="text-xs text-stone-400">–</span>
              <input
                type="date"
                value={filterDateTo}
                min={filterDateFrom || undefined}
                onChange={(e) => setFilterDateTo(e.target.value)}
                aria-label="Filtrar hasta fecha"
                title="Hasta fecha"
                className="min-h-[40px] sm:min-h-0 text-xs bg-stone-50 border border-stone-200 rounded-lg px-2.5 py-1.5 text-stone-800 font-medium focus:ring-2 focus:ring-emerald-500 focus:outline-none"
              />
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearAllCommercialFilters}
                className="min-h-[40px] sm:min-h-0 px-2.5 py-1.5 rounded-lg border border-stone-200 bg-stone-100 hover:bg-stone-200 text-stone-700 text-[11px] font-bold cursor-pointer"
              >
                ✕ Limpiar filtros
              </button>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2.5 border-t border-stone-100">
            <div className="relative w-full sm:w-72">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 text-xs pointer-events-none">
                🔍
              </span>
              <input
                type="search"
                value={eventSearchQuery}
                onChange={(e) => setEventSearchQuery(e.target.value)}
                placeholder="Buscar evento por nombre..."
                aria-label="Buscar evento por nombre"
                className="w-full min-h-[44px] sm:min-h-0 pl-8 pr-8 py-2 rounded-xl bg-stone-50 border border-stone-300 text-xs font-medium text-stone-800 placeholder:text-stone-400 focus:ring-2 focus:ring-emerald-500 focus:bg-white focus:outline-none"
              />
              {eventSearchQuery && (
                <button
                  type="button"
                  onClick={() => setEventSearchQuery('')}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 text-xs font-bold cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>
            <button
              onClick={() => openAddDealModal()}
              className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition-all shadow-xs flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>+ Nuevo Grupo / Cotización con Espacios</span>
            </button>
          </div>
        </div>
      )}

      {/* SUB-VIEW: CALENDARIO COMPARTIDO DE EVENTOS APARTADOS */}
      {subView === 'calendario' && (
        <SharedCalendar
          mode="commercial"
          deals={calendarDeals}
          currentUser={currentUser}
          calendarDate={calendarDate}
          onCalendarDateChange={setCalendarDate}
          onAddDealClick={(targetDate) => openAddDealModal(targetDate)}
          onEditDealClick={openEditModal}
          onDeleteDealClick={(d) => setDealToDelete(d)}
        />
      )}

      {/* SUB-VIEW: TABLERO KANBAN DE TAREAS COMERCIALES */}
      {subView === 'tareas' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-xl border border-stone-200 shadow-2xs">
            <div className="flex items-center gap-2 text-xs text-stone-600">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 animate-pulse" />
              <span className="font-bold text-stone-800">Tablero de Tareas y Asignaciones Comerciales</span>
              <span className="text-stone-400 hidden md:inline">· Arrastra tarjetas entre fases o haz clic para ver notas y detalles</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-stone-500 font-mono">
                {filteredTasks.length} {filteredTasks.length === 1 ? 'tarea registrada' : 'tareas registradas'}
              </span>
              <button
                onClick={() => {
                  setTaskModalError(null);
                  setIsTaskModalOpen(true);
                }}
                className="px-3.5 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold shadow-2xs flex items-center gap-1.5 cursor-pointer transition-all"
              >
                <span>+ Nueva Tarea</span>
              </button>
            </div>
          </div>

          {/* Mobile Quick-Jump Column Pills for Commercial Tasks */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 md:hidden">
            {COMMERCIAL_TASK_STAGES.map((col) => {
              const count = filteredTasks.filter((t: CommercialTask) => t.stage === col.id).length;
              return (
                <button
                  key={`jump-task-${col.id}`}
                  type="button"
                  onClick={() => {
                    taskColRefs.current[col.id]?.scrollIntoView({
                      behavior: 'smooth',
                      inline: 'center',
                      block: 'nearest'
                    });
                  }}
                  className="min-h-[44px] px-3.5 py-2 rounded-full border border-stone-200 bg-white text-stone-800 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs active:scale-95 transition-transform cursor-pointer"
                >
                  <span>{col.icon}</span>
                  <span>{col.title}</span>
                  <span className="px-1.5 py-0.5 rounded-full bg-stone-100 text-stone-600 text-[10px] font-mono">
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="mobile-kanban-track md:grid md:grid-cols-2 lg:grid-cols-4 md:gap-4 items-start">
            {COMMERCIAL_TASK_STAGES.map((col) => {
              const colTasks = filteredTasks.filter((t: CommercialTask) => t.stage === col.id);
              const isOver = dragOverTaskStage === col.id;

              return (
                <div
                  key={col.id}
                  ref={(el) => {
                    taskColRefs.current[col.id] = el;
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverTaskStage(col.id);
                  }}
                  onDragLeave={() => setDragOverTaskStage(null)}
                  onDrop={(e) => {
                    e.preventDefault();
                    const taskId = e.dataTransfer.getData('text/plain') || draggedTaskId;
                    if (taskId && onUpdateCommercialTaskStage) {
                      onUpdateCommercialTaskStage(taskId, col.id);
                    }
                    setDraggedTaskId(null);
                    setDragOverTaskStage(null);
                  }}
                  className={`mobile-kanban-col rounded-2xl border transition-all p-3.5 flex flex-col md:min-h-[500px] md:max-h-[82vh] ${isOver
                    ? 'bg-emerald-50/80 border-emerald-400 ring-2 ring-emerald-300'
                    : 'bg-stone-50/80 border-stone-200'
                    }`}
                >
                  {/* Column Header */}
                  <div className="flex items-center justify-between pb-3 border-b border-stone-200 mb-3">
                    <div className="flex items-center gap-2">
                      <span className="text-base">{col.icon}</span>
                      <span className="text-xs font-bold text-stone-800 uppercase tracking-wider">{col.title}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-full bg-white border border-stone-200 text-stone-700">
                        {colTasks.length}
                      </span>
                      {col.id === 'solicitud' && (
                        <button
                          onClick={() => {
                            setTaskModalError(null);
                            setIsTaskModalOpen(true);
                          }}
                          className="w-5 h-5 rounded-md bg-stone-200 hover:bg-stone-300 text-stone-700 flex items-center justify-center text-xs font-bold cursor-pointer"
                          title="Crear nueva tarea en Solicitud"
                        >
                          +
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Tasks List */}
                  <div className="space-y-2.5 flex-1 mobile-kanban-col-scroll">
                    {colTasks.length === 0 ? (
                      <div className="h-32 border-2 border-dashed border-stone-200 rounded-xl flex items-center justify-center text-stone-400 text-xs">
                        Sin tareas en esta fase
                      </div>
                    ) : (
                      colTasks.map((task: CommercialTask) => {
                        const isUrgent = task.priority === 'urgente';
                        const isHigh = task.priority === 'alta';

                        return (
                          <div
                            key={task.id}
                            draggable
                            onDragStart={(e) => {
                              e.dataTransfer.setData('text/plain', task.id);
                              setDraggedTaskId(task.id);
                            }}
                            onDragEnd={() => setDraggedTaskId(null)}
                            onClick={() => openViewingTask(task)}
                            className={`bg-white rounded-xl p-3.5 border transition-all cursor-pointer shadow-2xs hover:shadow-md hover:border-emerald-300 space-y-2.5 ${draggedTaskId === task.id ? 'opacity-40 scale-95' : 'opacity-100'
                              }`}
                          >
                            {/* Meta: Code + Priority */}
                            <div className="flex items-center justify-between text-[10px]">
                              <span className="font-mono font-bold text-stone-400">{task.code}</span>
                              <span
                                className={`font-bold px-2 py-0.5 rounded-full border ${isUrgent
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : isHigh
                                    ? 'bg-amber-50 text-amber-700 border-amber-200'
                                    : 'bg-slate-50 text-slate-700 border-slate-200'
                                  }`}
                              >
                                {task.priority === 'urgente' ? '🔴 Urgente' : task.priority === 'alta' ? '⚡ Alta' : '🔵 Media'}
                              </span>
                            </div>

                            {/* Title */}
                            <h4 className="text-xs font-bold text-stone-900 leading-snug line-clamp-2">
                              {task.title}
                            </h4>

                            {/* Hotel */}
                            <div className="flex items-center gap-1.5 text-[11px] text-stone-600">
                              <span className="text-stone-400 text-xs">🏨</span>
                              <span className="font-medium truncate">{task.hotelTarget}</span>
                            </div>

                            {/* Linked Deal */}
                            {task.dealTitle && (
                              <div className="text-[10px] text-indigo-700 bg-indigo-50/70 border border-indigo-200/60 px-2 py-1 rounded-lg truncate flex items-center gap-1">
                                <span>🔗</span>
                                <span className="truncate">{task.dealTitle}</span>
                              </div>
                            )}

                            {/* Assignee & Status */}
                            <div className="pt-2 border-t border-stone-100 flex items-center justify-between text-[11px]">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <div className="w-5 h-5 rounded-full bg-slate-800 text-white text-[9px] font-bold flex items-center justify-center shrink-0">
                                  {task.assignedTo.slice(0, 2).toUpperCase()}
                                </div>
                                <span className="text-stone-700 font-medium truncate text-[11px]">
                                  {task.assignedTo}
                                </span>
                              </div>

                              <span className="text-[10px] text-stone-400 font-mono">
                                📅 {task.dueDate?.slice(5) || 'Sin fecha'}
                              </span>
                            </div>

                            {/* Footer: Comments Count & Quick Move */}
                            <div className="flex items-center justify-between text-[10px] text-stone-400 pt-1">
                              <span className="flex items-center gap-1">
                                💬 {(task.comments || []).length} {task.comments?.length === 1 ? 'nota' : 'notas'}
                              </span>
                              <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                                {onUpdateCommercialTaskStage && (
                                  <select
                                    aria-label="Mover tarea de fase"
                                    value={task.stage}
                                    onChange={(e) => onUpdateCommercialTaskStage(task.id, e.target.value as CommercialTaskStage)}
                                    className="md:hidden min-h-[44px] px-2.5 py-1 rounded-xl border border-stone-200 bg-stone-50 text-xs font-bold text-stone-700"
                                  >
                                    {COMMERCIAL_TASK_STAGES.map((st) => (
                                      <option key={st.id} value={st.id}>
                                        Mover a: {st.title}
                                      </option>
                                    ))}
                                  </select>
                                )}
                                {col.id !== 'solicitud' && (
                                  <button
                                    onClick={() => {
                                      const prevStage: CommercialTaskStage =
                                        col.id === 'cancelada' ? 'en_proceso' :
                                          col.id === 'terminada' ? 'en_proceso' : 'solicitud';
                                      onUpdateCommercialTaskStage && onUpdateCommercialTaskStage(task.id, prevStage);
                                    }}
                                    className="hidden md:inline-flex px-1.5 py-0.5 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded text-[9px] font-bold cursor-pointer"
                                    title="Mover a fase previa"
                                  >
                                    ◀
                                  </button>
                                )}
                                {col.id !== 'terminada' && (
                                  <button
                                    onClick={() => {
                                      const nextStage: CommercialTaskStage =
                                        col.id === 'solicitud' ? 'en_proceso' :
                                          col.id === 'en_proceso' ? 'terminada' : 'terminada';
                                      onUpdateCommercialTaskStage && onUpdateCommercialTaskStage(task.id, nextStage);
                                    }}
                                    className="hidden md:inline-flex px-1.5 py-0.5 bg-emerald-100 hover:bg-emerald-200 text-emerald-800 rounded text-[9px] font-bold cursor-pointer"
                                    title="Avanzar de fase"
                                  >
                                    ▶
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* SUB-VIEW 1: KANBAN PIPELINE */}
      {subView === 'pipeline' && (
        <div className="space-y-3">
          {/* Board View Bar & D&D Helper */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2 text-xs text-stone-600">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span className="font-semibold text-stone-800">Pipeline Comercial:</span>
              <span className="text-stone-500 hidden md:inline">
                Arrastra las tarjetas libremente entre fases para cambiar su estatus en tiempo real.
              </span>
            </div>

            <div className="hidden md:flex items-center gap-1.5 self-end sm:self-auto bg-stone-100 p-1 rounded-xl border border-stone-200 text-xs">
              <button
                onClick={() => setBoardLayout('fit')}
                className={`px-3 py-1 rounded-lg font-semibold transition-all ${boardLayout === 'fit'
                  ? 'bg-white text-emerald-950 shadow-xs'
                  : 'text-stone-500 hover:text-stone-900'
                  }`}
              >
                Ajustar a Pantalla (Sin Scroll)
              </button>
              <button
                onClick={() => setBoardLayout('scroll')}
                className={`px-3 py-1 rounded-lg font-semibold transition-all ${boardLayout === 'scroll'
                  ? 'bg-white text-emerald-950 shadow-xs'
                  : 'text-stone-500 hover:text-stone-900'
                  }`}
              >
                Columnas Anchas
              </button>
            </div>
          </div>

          {/* Mobile Quick-Jump Column Pills for Pipeline */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 md:hidden">
            {STAGES.map((col) => {
              const count = filteredDeals.filter((d) => d.stage === col.id).length;
              return (
                <button
                  key={`jump-deal-${col.id}`}
                  type="button"
                  onClick={() => {
                    dealColRefs.current[col.id]?.scrollIntoView({
                      behavior: 'smooth',
                      inline: 'center',
                      block: 'nearest'
                    });
                  }}
                  className="min-h-[44px] px-3.5 py-2 rounded-full border border-stone-200 bg-white text-stone-800 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs active:scale-95 transition-transform cursor-pointer"
                >
                  <span className={`w-2 h-2 rounded-full shrink-0 ${col.colorDot}`} />
                  <span>{col.title}</span>
                  <span className="px-1.5 py-0.5 rounded-full bg-stone-100 text-stone-600 text-[10px] font-mono">
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <div
            className={
              boardLayout === 'fit'
                ? 'mobile-kanban-track md:grid md:grid-cols-2 xl:grid-cols-5 md:gap-3.5 md:pb-4 md:pt-1'
                : 'mobile-kanban-track md:flex md:gap-3.5 md:overflow-x-auto md:pb-4 md:pt-1'
            }
          >
            {STAGES.map((col) => {
              const columnDeals = filteredDeals.filter((d) => d.stage === col.id);
              const isOver = dragOverStage === col.id;

              return (
                <div
                  key={col.id}
                  ref={(el) => {
                    dealColRefs.current[col.id] = el;
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dragOverStage !== col.id) setDragOverStage(col.id);
                  }}
                  onDragLeave={(e) => {
                    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
                    setDragOverStage(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const dealId = e.dataTransfer.getData('text/plain') || draggedDealId;
                    if (dealId) {
                      requestStageChange(dealId, col.id);
                    }
                    setDraggedDealId(null);
                    setDragOverStage(null);
                  }}
                  className={`mobile-kanban-col transition-all duration-200 rounded-2xl p-3 flex flex-col md:min-h-[500px] md:max-h-[82vh] border ${boardLayout === 'scroll' ? 'md:w-80 md:shrink-0' : 'md:w-full'
                    } ${isOver
                      ? 'bg-emerald-50/90 border-emerald-400 ring-2 ring-emerald-400/60 shadow-md'
                      : 'bg-stone-100/70 border-stone-200'
                    }`}
                >
                  <div className="flex items-center justify-between pb-2 border-b border-stone-200/90 mb-2.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${col.colorDot}`} />
                      <span className="text-xs font-bold text-stone-800 tracking-tight truncate">
                        {col.title}
                      </span>
                    </div>
                    <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full bg-stone-200/70 text-stone-700 shrink-0 ml-1">
                      {columnDeals.length} {columnDeals.length === 1 ? 'evento' : 'eventos'}
                    </span>
                  </div>

                  <div className="space-y-2.5 mobile-kanban-col-scroll flex-1 pr-0.5">
                    {columnDeals.map((deal) => {
                      const isBeingDragged = draggedDealId === deal.id;
                      const hasContractConflict =
                        deal.stage !== 'contratado' &&
                        deal.stage !== 'perdido' &&
                        findContractedConflicts(deal, calendarDeals).length > 0;

                      return (
                        <div
                          key={deal.id}
                          draggable
                          onClick={() => setViewingDeal(deal)}
                          onDragStart={(e) => {
                            e.dataTransfer.setData('text/plain', deal.id);
                            setDraggedDealId(deal.id);
                          }}
                          onDragEnd={() => {
                            setDraggedDealId(null);
                            setDragOverStage(null);
                          }}
                          className={`bg-white border rounded-xl px-3 py-2.5 shadow-2xs hover:shadow-md transition-all space-y-1 cursor-pointer ${isBeingDragged
                            ? 'opacity-35 border-dashed border-emerald-500 scale-98 cursor-grabbing'
                            : hasContractConflict
                              ? 'border-rose-300 bg-rose-50/40 hover:border-rose-500'
                              : 'border-stone-200 hover:border-emerald-400 hover:ring-1 hover:ring-emerald-300/40'
                            }`}
                          title="Haz clic para ver toda la información del evento"
                        >
                          <h4 className="font-bold text-xs text-stone-900 truncate" title={deal.companyOrAgency}>
                            {deal.companyOrAgency}
                          </h4>
                          <div className="text-[11px] font-semibold text-emerald-800 truncate" title={deal.hotelName}>
                            🏨 {deal.hotelName.replace('Hotel Boutique ', '').replace('Hacienda ', '')}
                          </div>
                          <div className="text-[11px] text-stone-500 truncate" title={deal.assignedRep}>
                            👤 {deal.assignedRep}
                          </div>
                          {hasContractConflict && (
                            <div className="text-[9px] font-bold text-rose-700 bg-rose-100 border border-rose-200 rounded px-1.5 py-0.5 truncate">
                              ⚠️ Espacio ya contratado
                            </div>
                          )}
                          <div className="pt-1.5 mt-1 border-t border-stone-100 md:hidden" onClick={(e) => e.stopPropagation()}>
                            <select
                              aria-label="Mover evento de etapa"
                              value={deal.stage}
                              onChange={(e) => requestStageChange(deal, e.target.value as HotelDealStage)}
                              className="w-full min-h-[44px] px-2.5 py-1.5 rounded-xl border border-stone-200 bg-stone-50 text-xs font-bold text-stone-700"
                            >
                              {STAGES.map((s) => (
                                <option key={s.id} value={s.id}>
                                  Mover a: {s.title}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* SUB-VIEW 2: TABLA DE NEGOCIACIONES */}
      {subView === 'tabla' && (
        <div className="bg-white border border-stone-200 rounded-2xl overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-stone-50 border-b border-stone-200 text-stone-500 font-bold uppercase text-[10px] tracking-wider">
                  <th className="py-3 px-4">Código</th>
                  <th className="py-3 px-4">Empresa / Cliente</th>
                  <th className="py-3 px-4">Hotel & Espacios Elegidos</th>
                  <th className="py-3 px-4">Etapa</th>
                  <th className="py-3 px-4">Valor Total</th>
                  <th className="py-3 px-4">Room Nights</th>
                  <th className="py-3 px-4">Fechas</th>
                  <th className="py-3 px-4">Ejecutivo</th>
                  <th className="py-3 px-4 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {filteredDeals.map((deal) => {
                  const badge = getHotelDealStageBadge(deal.stage);
                  return (
                    <tr
                      key={deal.id}
                      onClick={() => setViewingDeal(deal)}
                      className="hover:bg-emerald-50/60 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4 font-mono font-bold text-emerald-800">
                        <div>{deal.code}</div>
                        {deal.requirements && deal.requirements.length > 0 && (
                          <span className={`inline-block mt-0.5 text-[9px] px-1.5 py-0.2 rounded font-sans font-bold border ${deal.requirements.every((r) => r.completed)
                            ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}>
                            ✓ {deal.requirements.filter((r) => r.completed).length}/{deal.requirements.length} reqs (
                            {calculateProgressPercent(
                              deal.requirements.filter((r) => r.completed).length,
                              deal.requirements.length
                            ).rounded}
                            %)
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-stone-900">{deal.companyOrAgency}</div>
                        <div className="text-[11px] text-stone-500">{deal.clientName}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-rose-700">{deal.hotelName}</div>
                        <div className="flex flex-wrap gap-1 mt-1">
                          {deal.selectedSpaces.map((sp, idx) => (
                            <span key={idx} className="text-[9px] bg-emerald-50 text-emerald-800 border border-emerald-200 px-1 py-0.2 rounded-xs font-semibold">
                              {sp}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <select
                          value={deal.stage}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => requestStageChange(deal, e.target.value as HotelDealStage)}
                          className={`text-[11px] font-semibold px-2.5 py-1 rounded-full border ${badge.bg} ${badge.text} ${badge.border} cursor-pointer focus:outline-none`}
                        >
                          <option value="rfp_recibido">RFP Recibido</option>
                          <option value="propuesta_enviada">Cotización Enviada</option>
                          <option value="negociacion">En Negociación</option>
                          <option value="contratado">Contrato Firmado</option>
                          <option value="perdido">No Concretado</option>
                        </select>
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-stone-900">
                        <div>{formatCurrency(deal.totalValue, deal.currency)}</div>
                        <div className="flex items-center gap-1 mt-0.5 font-sans font-normal text-[10px]">
                          <span
                            className={`px-1.5 py-0.2 rounded font-bold ${deal.paymentStatus === 'liquidado'
                              ? 'bg-emerald-100 text-emerald-800'
                              : deal.paymentStatus === 'anticipo_pagado'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-rose-100 text-rose-800'
                              }`}
                          >
                            {deal.paymentStatus === 'liquidado' ? 'Liquidado' : deal.paymentStatus === 'anticipo_pagado' ? 'Anticipo Pagado' : 'Pendiente'}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-stone-700 font-semibold">
                        <div>{deal.roomNights} RN</div>
                        {deal.requestedRooms && deal.requestedRooms.length > 0 && (
                          <div className="text-[10px] font-sans text-amber-800 font-normal mt-0.5">
                            {deal.requestedRooms.reduce((acc, r) => acc + r.count, 0)} habs solicitadas
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-stone-600 text-[11px] whitespace-nowrap">
                        {formatDate(deal.checkInDate)} al {formatDate(deal.checkOutDate)}
                      </td>
                      <td className="py-3 px-4 text-stone-600">{deal.assignedRep}</td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {deal.paymentStatus !== 'liquidado' && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setViewingTab('info');
                                setViewingDeal(deal);
                              }}
                              className="px-2 py-1 rounded-lg bg-amber-50 text-amber-900 border border-amber-200 text-xs font-semibold hover:bg-amber-100 transition-colors flex items-center gap-1 cursor-pointer"
                              title="Registrar anticipo o liquidar evento"
                            >
                              <span>💳</span> Cobrar
                            </button>
                          )}
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setQuotationDeal(deal);
                            }}
                            className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-semibold hover:bg-emerald-100 transition-colors flex items-center gap-1 cursor-pointer"
                            title="Generar e Imprimir Orden de Servicio / PDF"
                          >
                            <span>📄</span> Orden de Servicio
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setViewingDeal(deal);
                            }}
                            className="px-2 py-1 rounded-lg bg-stone-100 text-stone-800 border border-stone-200 text-xs font-semibold hover:bg-emerald-50 hover:text-emerald-900 transition-colors flex items-center gap-1 shadow-2xs cursor-pointer"
                            title="Ver ficha completa en grande"
                          >
                            <span>👁️</span> Ver
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              openEditModal(deal);
                            }}
                            className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-semibold hover:bg-emerald-100 transition-colors flex items-center gap-1"
                          >
                            <span>✏️</span> Editar
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setDealToDelete(deal);
                            }}
                            className="p-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 transition-colors text-xs"
                            title="Eliminar Evento"
                          >
                            🗑️
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-VIEW 3: HISTORIAL DE EVENTOS CONCLUIDOS */}
      {subView === 'historial' && (
        <div className="space-y-4">
          {/* Meta Mensual y Avance Real por Ejecutivo */}
          {(() => {
            const visibleExecs = !isCurrentUserAdmin && currentUser
              ? [
                  {
                    name: currentUser.name,
                    email: currentUser.email,
                    initials: currentUser.initials || currentUser.name.slice(0, 2).toUpperCase(),
                    goalMXN: getCommercialExecutiveGoal(currentUser.email, currentUser.name) || 0
                  }
                ]
              : COMMERCIAL_EXECUTIVE_GOALS.filter(
                  (u) =>
                    selectedExecutiveFilter === 'all' ||
                    u.name.toLowerCase().trim() === selectedExecutiveFilter.toLowerCase().trim()
                ).map((u) => ({
                  name: u.name,
                  email: u.email,
                  initials: u.initials,
                  goalMXN: u.commercialGoalMXN || 0
                }));

            const monthDeals = deals.filter((d) => {
              const refDate = (d.checkInDate || d.createdAt || '').trim();
              return refDate.startsWith(historialGoalMonth) && d.stage !== 'perdido';
            });

            return (
              <div className="bg-white border border-stone-200 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-100 pb-3">
                  <div>
                    <h4 className="font-editorial text-lg font-extrabold text-stone-900 flex items-center gap-2">
                      <span>🎯</span> Meta Mensual &amp; Venta Real por Ejecutivo
                    </h4>
                    <p className="text-[11px] text-stone-500">
                      Solo suma dinero real ingresado (anticipos y liquidaciones) del mes seleccionado.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold text-stone-500 uppercase tracking-wider">Mes:</span>
                    <input
                      type="month"
                      value={historialGoalMonth}
                      onChange={(e) => setHistorialGoalMonth(e.target.value)}
                      aria-label="Mes de meta mensual"
                      className="min-h-[38px] sm:min-h-0 text-xs bg-stone-50 border border-stone-200 rounded-xl px-2.5 py-1.5 font-mono font-bold text-stone-800 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div className={visibleExecs.length === 1 ? 'grid grid-cols-1 max-w-md gap-3' : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3'}>
                  {visibleExecs.map((exec) => {
                    const execMonthDeals = monthDeals.filter((d) =>
                      matchesUserIdentity({ email: exec.email, name: exec.name }, d.assignedEmail, d.assignedRep)
                    );
                    const soldReal = execMonthDeals.reduce((sum, d) => sum + getDealRealIncome(d), 0);
                    const paidCount = execMonthDeals.filter((d) => getDealRealIncome(d) > 0).length;
                    const prog = calculateProgressPercent(soldReal, exec.goalMXN);
                    const remaining = Math.max(0, exec.goalMXN - soldReal);

                    return (
                      <div
                        key={exec.email || exec.name}
                        className="bg-stone-50/80 border border-stone-200 rounded-2xl p-4 space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="w-8 h-8 rounded-xl bg-emerald-800 text-white text-xs font-bold flex items-center justify-center shrink-0">
                              {exec.initials}
                            </div>
                            <div className="min-w-0">
                              <div className="font-bold text-xs text-stone-900 truncate">{exec.name}</div>
                              <div className="text-[10px] text-stone-500">
                                {paidCount} {paidCount === 1 ? 'evento con pago' : 'eventos con pago'}
                              </div>
                            </div>
                          </div>
                          <span
                            className={`text-[11px] font-mono font-extrabold px-2 py-0.5 rounded-full border shrink-0 ${
                              prog.raw >= 100
                                ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                                : prog.raw >= 50
                                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                                  : 'bg-white text-stone-700 border-stone-200'
                            }`}
                          >
                            {prog.formatted}
                          </span>
                        </div>

                        <div className="h-2 w-full bg-stone-200 rounded-full overflow-hidden">
                          <div
                            className={`h-full transition-all duration-500 ${
                              prog.raw >= 100 ? 'bg-emerald-600' : 'bg-emerald-500'
                            }`}
                            style={{ width: `${Math.min(100, prog.capped)}%` }}
                          />
                        </div>

                        <div className="grid grid-cols-3 gap-1.5 text-[10px] pt-0.5">
                          <div>
                            <span className="text-stone-400 block">Vendido</span>
                            <span className="font-mono font-bold text-emerald-900">
                              {formatCurrency(soldReal, 'MXN')}
                            </span>
                          </div>
                          <div>
                            <span className="text-stone-400 block">Meta Mes</span>
                            <span className="font-mono font-bold text-stone-800">
                              {exec.goalMXN > 0 ? formatCurrency(exec.goalMXN, 'MXN') : 'Sin meta'}
                            </span>
                          </div>
                          <div className="text-right">
                            <span className="text-stone-400 block">Falta</span>
                            <span className="font-mono font-bold text-amber-800">
                              {exec.goalMXN > 0 ? formatCurrency(remaining, 'MXN') : '—'}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-white border border-stone-200 rounded-2xl p-4 shadow-2xs">
              <div className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                Eventos Concluidos
              </div>
              <div className="text-2xl font-bold text-stone-900 mt-1 font-mono">
                {filteredConcludedDeals.length}
              </div>
              <div className="text-[11px] text-stone-500 mt-0.5">
                Eventos cuya fecha de término ya pasó
              </div>
            </div>
            <div className="bg-white border border-stone-200 rounded-2xl p-4 shadow-2xs">
              <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                Realizados (Contratados)
              </div>
              <div className="text-2xl font-bold text-emerald-800 mt-1 font-mono">
                {filteredConcludedDeals.filter(
                  (d) =>
                    d.stage === 'contratado' ||
                    (d.stage !== 'perdido' &&
                      (d.paymentStatus === 'liquidado' ||
                        d.paymentStatus === 'anticipo_pagado' ||
                        (Number(d.depositAmount) || 0) > 0))
                ).length}
              </div>
              <div className="text-[11px] text-stone-500 mt-0.5">
                Con contrato firmado o pago recibido
              </div>
            </div>
            <div className="bg-white border border-stone-200 rounded-2xl p-4 shadow-2xs">
              <div className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                Valor Histórico Cobrado
              </div>
              <div className="text-2xl font-bold text-stone-900 mt-1 font-mono">
                {formatCurrency(
                  filteredConcludedDeals.reduce((acc, d) => acc + getDealRealIncome(d), 0),
                  'MXN'
                )}
              </div>
              <div className="text-[11px] text-stone-500 mt-0.5">
                Ingreso real de eventos concluidos
              </div>
            </div>
          </div>

          <div className="bg-white border border-stone-200 rounded-2xl overflow-hidden shadow-xs">
            {filteredConcludedDeals.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <div className="text-3xl">🗂️</div>
                <p className="text-sm font-bold text-stone-800">
                  No hay eventos concluidos en el historial
                </p>
                <p className="text-xs text-stone-500 max-w-md mx-auto">
                  Cuando un evento supere su fecha de término, desaparecerá automáticamente del Pipeline y de la Tabla de Negociaciones para conservar aquí su registro completo.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-stone-50 border-b border-stone-200 text-stone-500 font-bold uppercase text-[10px] tracking-wider">
                      <th className="py-3 px-4">Código</th>
                      <th className="py-3 px-4">Evento / Empresa</th>
                      <th className="py-3 px-4">Hotel & Espacios</th>
                      <th className="py-3 px-4">Fechas & Pax</th>
                      <th className="py-3 px-4">Estatus Final</th>
                      <th className="py-3 px-4">Valor & RN</th>
                      <th className="py-3 px-4">Ejecutivo</th>
                      <th className="py-3 px-4 text-right">Detalle</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {filteredConcludedDeals.map((deal) => {
                      const hasConcludedPayment =
                        deal.paymentStatus === 'liquidado' ||
                        deal.paymentStatus === 'anticipo_pagado' ||
                        (Number(deal.depositAmount) || 0) > 0;
                      const effectiveHistorialStage: HotelDealStage =
                        deal.stage === 'contratado' || (deal.stage !== 'perdido' && hasConcludedPayment)
                          ? deal.stage
                          : 'perdido';
                      const badge = getHotelDealStageBadge(effectiveHistorialStage);
                      const catInfo = getDealCategoryLabel(deal.category);
                      return (
                        <tr
                          key={deal.id}
                          onClick={() => setViewingDeal(deal)}
                          className="hover:bg-stone-50/90 transition-colors cursor-pointer"
                        >
                          <td className="py-3 px-4 font-mono font-bold text-stone-500 whitespace-nowrap">
                            <div>{deal.code}</div>
                            <span className={`inline-block mt-1 text-[9px] font-sans font-bold px-1.5 py-0.5 rounded border ${catInfo.badge}`}>
                              {catInfo.label}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-bold text-stone-900">{deal.companyOrAgency}</div>
                            <div className="text-[11px] text-stone-500">{deal.clientName}</div>
                            {deal.notes && (
                              <div className="text-[10px] text-stone-400 line-clamp-1 mt-0.5" title={deal.notes}>
                                {deal.notes}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-bold text-emerald-800">{deal.hotelName}</div>
                            <div className="flex flex-wrap gap-1 mt-1">
                              {(deal.selectedSpaces || []).map((sp, idx) => (
                                <span
                                  key={idx}
                                  className="text-[9px] bg-stone-100 text-stone-700 border border-stone-200 px-1.5 py-0.5 rounded font-semibold"
                                >
                                  {sp}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap text-stone-700">
                            <div className="font-semibold">
                              {formatDate(deal.checkInDate)}
                              {!deal.isHourlyEvent && deal.checkOutDate && deal.checkOutDate !== deal.checkInDate
                                ? ` → ${formatDate(deal.checkOutDate)}`
                                : ''}
                            </div>
                            <div className="text-[10px] text-stone-500">
                              {deal.isHourlyEvent && deal.eventStartTime
                                ? `⏰ ${deal.eventStartTime}–${deal.eventEndTime || ''}`
                                : ''}
                              {deal.attendeesCount ? ` · 👥 ${deal.attendeesCount} pax` : ''}
                            </div>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span className={`text-[10px] font-bold px-2.5 py-1 rounded-full border ${badge.bg} ${badge.text} ${badge.border}`}>
                              {badge.label}
                            </span>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap font-mono">
                            <div className="font-bold text-stone-900">
                              {formatCurrency(deal.totalValue, deal.currency)}
                            </div>
                            <div className="text-[10px] text-stone-500">
                              {deal.noRoomsRequired ? 'Sin habitaciones' : `${deal.roomNights} RN`}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-stone-700 font-medium whitespace-nowrap">
                            {deal.assignedRep}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setViewingDeal(deal);
                              }}
                              className="px-3 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-800 text-[11px] font-bold cursor-pointer"
                            >
                              Ver lo que fue →
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-VIEW 4: EXPEDIENTES DE EVENTOS FIRMADOS */}
      {subView === 'expedientes' && (
        <ExpedientesTab
          deals={deals}
          selectedHotelFilter={selectedHotelFilter}
          currentUser={currentUser}
          isCurrentUserAdmin={isCurrentUserAdmin}
          onUpdateDeal={onUpdateDeal}
          onOpenServiceOrder={(deal) => setQuotationDeal(deal)}
        />
      )}

      {/* SUB-VIEW 5: REPORTE & MÉTRICAS VISUALES EN PESOS MEXICANOS (MXN) */}
      {subView === 'reporte' && isCurrentUserAdmin && (
        <CommercialMetricsTab
          deals={deals}
          filteredDeals={metricsFilteredDeals}
          selectedHotelFilter={selectedHotelFilter}
          registeredUsers={registeredUsers}
          currentUser={currentUser}
          isCurrentUserAdmin={isCurrentUserAdmin}
          stages={STAGES}
          getDealRealIncome={getDealRealIncome}
        />
      )}

      {/* SUB-VIEW 5: GESTIÓN DE FACTURAS VINCULADAS A EVENTOS (EN CURSO O CONCLUIDOS) */}
      {subView === 'facturas' && (
        <InvoicesTab
          deals={deals}
          currentUser={currentUser}
          selectedHotelFilter={selectedHotelFilter}
          onUpdateDeal={onUpdateDeal}
        />
      )}

      {/* MODAL: NUEVA COTIZACIÓN / RFP CON PREVENCIÓN DE CONFLICTO DE FECHAS */}
      {isDealModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-stone-200 w-full max-w-2xl p-5 sm:p-8 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-5 max-h-[92dvh] sm:max-h-[90vh] overflow-y-auto overflow-x-hidden overscroll-contain">
            <div className="flex items-center justify-between border-b border-stone-200 pb-3">
              <div>
                <h3 className="font-editorial text-2xl font-bold text-stone-900">
                  Alta de Cliente & Reserva de Espacios
                </h3>
                <p className="text-xs text-stone-500">
                  Selecciona la propiedad de Grupo Orgánico y marca los espacios requeridos.
                </p>
              </div>
              <button onClick={() => setIsDealModalOpen(false)} className="text-stone-400 hover:text-stone-600 text-lg">
                ✕
              </button>
            </div>

            {/* ALERTA DE CONFLICTO DE FECHAS / ESPACIOS BLOQUEADOS */}
            {conflictError && (
              <div className="p-4 rounded-2xl bg-rose-50 border-2 border-rose-400 text-rose-950 text-xs font-semibold leading-relaxed animate-shake">
                {conflictError}
              </div>
            )}

            <form onSubmit={handleCreateDeal} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-stone-700 font-bold mb-1">Empresa / Nombre del Grupo *</label>
                  <input
                    type="text"
                    required
                    placeholder="ej. Boda García-Suárez / Retiro Deloitte"
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                    className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-stone-700 font-bold mb-1">Persona de Contacto *</label>
                  <input
                    type="text"
                    required
                    placeholder="ej. Lic. Andrea Suárez"
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Teléfono y Correo Electrónico del Cliente */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-stone-700 font-bold mb-1">Correo Electrónico del Cliente</label>
                  <input
                    type="email"
                    placeholder="ej. cliente@empresa.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-stone-700 font-bold mb-1">Teléfono / WhatsApp del Cliente</label>
                  <input
                    type="tel"
                    placeholder="ej. +52 55 1234 5678"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Selector de Hotel */}
              <div>
                <label className="block text-stone-700 font-bold mb-1">Hotel de Grupo Orgánico</label>
                <select
                  value={hotel}
                  onChange={(e) => handleHotelChangeInForm(e.target.value)}
                  className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 bg-white font-semibold text-xs focus:ring-2 focus:ring-emerald-500"
                >
                  {HOTEL_PROPERTIES.map((h) => (
                    <option key={h} value={h}>{h}</option>
                  ))}
                </select>
              </div>

              {/* ESPACIOS DISPONIBLES DE ESTE HOTEL (Checkboxes dinámicos de gohb.com.mx) */}
              <div className="space-y-2 bg-stone-50 p-3.5 rounded-2xl border border-stone-200">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold text-stone-800 uppercase tracking-wider">
                    Espacios Oficiales en {hotel}:
                  </label>
                  <span className="text-[10px] font-bold text-emerald-800">
                    {selectedSpaces.length} seleccionados
                  </span>
                </div>
                <p className="text-[11px] text-stone-500">
                  Elige uno o varios espacios para verificar disponibilidad en las fechas elegidas:
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 max-h-48 overflow-y-auto pr-1">
                  {availableSpaces.map((space) => {
                    const isSelected = selectedSpaces.includes(space.name);
                    return (
                      <div
                        key={space.id}
                        onClick={() => handleToggleSpace(space.name)}
                        className={`p-2 rounded-xl border cursor-pointer transition-all flex items-start gap-2 ${isSelected
                          ? 'bg-emerald-100/90 border-emerald-500 text-emerald-950 font-bold shadow-2xs'
                          : 'bg-white border-stone-200 text-stone-700 hover:bg-stone-100'
                          }`}
                      >
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => { }}
                          className="mt-0.5 rounded-sm accent-emerald-600"
                        />
                        <div className="leading-tight">
                          <div className="text-xs">{space.name}</div>
                          <div className="text-[9px] text-stone-500">{space.description}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* HABITACIONES Y CABAÑAS REQUERIDAS DE ESTE HOTEL (Tipos oficiales de sus páginas web) */}
              <div className="space-y-2 bg-stone-50 p-3.5 rounded-2xl border border-stone-200">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-[11px] font-bold text-stone-800 uppercase tracking-wider flex items-center gap-1.5">
                    <span>🛏️</span> Habitaciones Requeridas en {hotel}:
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const next = !noRoomsRequired;
                        setNoRoomsRequired(next);
                        if (next) {
                          setRoomQuantities({});
                          setRoomNights('0');
                        }
                      }}
                      className={`px-2.5 py-1 rounded-full text-[10px] font-bold border transition-all cursor-pointer ${noRoomsRequired
                        ? 'bg-rose-600 text-white border-rose-700 shadow-2xs'
                        : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-100'
                        }`}
                    >
                      {noRoomsRequired ? '✓ Sin habitaciones (desactivado)' : '🚫 Evento sin habitaciones'}
                    </button>
                    {!noRoomsRequired && (
                      <span className="text-[10px] font-bold text-emerald-800 bg-emerald-100 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                        {Object.values(roomQuantities).reduce((a, b) => a + b, 0)} habitaciones solicitadas
                      </span>
                    )}
                  </div>
                </div>
                {noRoomsRequired ? (
                  <div className="p-3 rounded-xl bg-white border border-dashed border-stone-300 text-xs text-stone-500 text-center">
                    Habitaciones y Room Nights desactivados para este evento (solo uso de salones / áreas).
                  </div>
                ) : (
                  <>
                    <p className="text-[11px] text-stone-500">
                      Especifica cuántas habitaciones o cabañas de cada tipo necesitará el evento:
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 max-h-52 overflow-y-auto pr-1">
                      {availableRoomTypes.map((rt) => {
                        const qty = roomQuantities[rt.name] || 0;
                        const availInfo = createRoomAvailability[rt.name] || { total: rt.totalCount, booked: 0, available: rt.totalCount };
                        const isAtMax = qty >= availInfo.available;
                        return (
                          <div
                            key={rt.id}
                            className={`p-2.5 rounded-xl border transition-all flex flex-col justify-between ${qty > 0
                              ? 'bg-emerald-50/90 border-emerald-500 text-stone-900 shadow-2xs'
                              : availInfo.available === 0
                                ? 'bg-rose-50/50 border-rose-200 text-stone-500'
                                : 'bg-white border-stone-200 text-stone-700'
                              }`}
                          >
                            <div>
                              <div className="flex items-center justify-between gap-1">
                                <span className="font-bold text-xs text-stone-900">{rt.name}</span>
                                <span className={`text-[9px] font-bold rounded px-1.5 py-0.2 shrink-0 border ${availInfo.available === 0
                                  ? 'text-rose-800 bg-rose-100 border-rose-200'
                                  : 'text-emerald-800 bg-emerald-50 border-emerald-200/80'
                                  }`}>
                                  {availInfo.available} disp. de {availInfo.total}
                                </span>
                              </div>
                              <p className="text-[10px] text-stone-500 mt-1 leading-tight">{rt.description}</p>
                            </div>

                            <div className="flex items-center justify-between pt-2 mt-2 border-t border-stone-200/60">
                              <span className="text-[10px] text-stone-600 font-medium">Cantidad:</span>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleRoomQtyChange(rt.name, -1)}
                                  disabled={qty <= 0}
                                  className="w-6 h-6 rounded-md bg-stone-100 hover:bg-stone-200 disabled:opacity-40 text-stone-700 font-bold flex items-center justify-center text-xs transition-colors"
                                >
                                  -
                                </button>
                                <input
                                  type="number"
                                  min="0"
                                  max={availInfo.available}
                                  value={qty}
                                  onChange={(e) => handleRoomQtyChange(rt.name, e.target.value)}
                                  className="w-12 text-center border border-stone-300 rounded-md py-0.5 text-xs font-mono font-bold bg-white focus:ring-1 focus:ring-emerald-500 focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleRoomQtyChange(rt.name, 1)}
                                  disabled={isAtMax}
                                  className="w-6 h-6 rounded-md bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold flex items-center justify-center text-xs transition-colors shadow-2xs"
                                >
                                  +
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {Object.values(roomQuantities).reduce((a, b) => a + b, 0) > 0 && (
                      <div className="bg-emerald-100/70 border border-emerald-300/80 rounded-xl p-2.5 flex items-center justify-between text-xs text-emerald-950 font-medium">
                        <span className="font-bold">
                          {Object.values(roomQuantities).reduce((a, b) => a + b, 0)} habitaciones x {getStayNights(checkIn, checkOut)} {getStayNights(checkIn, checkOut) === 1 ? 'noche' : 'noches'}
                        </span>
                        <span className="font-mono font-bold text-emerald-900">
                          = {Object.values(roomQuantities).reduce((a, b) => a + b, 0) * getStayNights(checkIn, checkOut)} Room Nights estimadas
                        </span>
                      </div>
                    )}
                  </>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-stone-700 font-bold mb-1">Categoría</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as DealCategory)}
                    className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 bg-white focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  >
                    <option value="empresarial">Empresarial</option>
                    <option value="otam">OTAM / Experiencias</option>
                    <option value="social">Social</option>
                    <option value="religioso">Religioso</option>
                    <option value="individual">Individual</option>
                  </select>
                </div>
                <div>
                  <label className="block text-stone-700 font-bold mb-1">Asistentes Estimados (Pax)</label>
                  <input
                    type="number"
                    value={attendees}
                    onChange={(e) => setAttendees(e.target.value)}
                    placeholder="ej. 80"
                    className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-stone-700 font-bold mb-1">Valor Total Estimado</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={totalValue}
                    onChange={(e) => setTotalValue(formatMoneyInput(e.target.value))}
                    onBlur={(e) => setTotalValue(formatMoneyInput(e.target.value, true))}
                    placeholder="350,000.00"
                    className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-stone-700 font-bold mb-1">Moneda</label>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value as 'MXN' | 'USD')}
                    className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 bg-white"
                  >
                    <option value="MXN">MXN ($)</option>
                    <option value="USD">USD ($)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-stone-700 font-bold mb-1">Room Nights</label>
                  <input
                    type="number"
                    disabled={noRoomsRequired}
                    value={noRoomsRequired ? '0' : roomNights}
                    onChange={(e) => setRoomNights(e.target.value)}
                    className={`w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 ${noRoomsRequired ? 'bg-stone-100 text-stone-400 cursor-not-allowed' : ''
                      }`}
                  />
                </div>
              </div>

              {/* Control de Anticipos y Pagos */}
              <div className="bg-amber-50/70 border border-amber-200/90 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
                    <span>💳</span> Control de Anticipos, Adelantos & Liquidación
                  </h4>
                  <span className="text-[11px] text-amber-800 font-semibold font-mono">
                    Saldo Restante: {formatCurrency(paymentStatus === 'liquidado' ? 0 : Math.max(0, parseMoneyInput(totalValue) - parseMoneyInput(depositAmount)), currency)}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-stone-700 mb-1">
                      Anticipo / Adelanto Recibido ($)
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={depositAmount}
                      onChange={(e) => {
                        const formatted = formatMoneyInput(e.target.value);
                        setDepositAmount(formatted);
                        const num = parseMoneyInput(formatted);
                        if (num > 0 && paymentStatus === 'pendiente') {
                          setPaymentStatus('anticipo_pagado');
                        }
                      }}
                      onBlur={(e) => setDepositAmount(formatMoneyInput(e.target.value, true))}
                      placeholder="0.00"
                      className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 bg-white text-xs font-bold font-mono focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-stone-700 mb-1">
                      Estado del Pago
                    </label>
                    <select
                      value={paymentStatus}
                      onChange={(e) => {
                        const val = e.target.value as PaymentStatus;
                        setPaymentStatus(val);
                        if (val === 'liquidado') {
                          setDepositAmount(totalValue || '0.00');
                        } else if (val === 'pendiente' && parseMoneyInput(depositAmount) === parseMoneyInput(totalValue)) {
                          setDepositAmount('0.00');
                        }
                      }}
                      className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 bg-white text-xs font-semibold focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                    >
                      <option value="pendiente">Pendiente (Sin anticipo ni adelanto)</option>
                      <option value="anticipo_pagado">Anticipo / Adelanto Pagado</option>
                      <option value="liquidado">Liquidado 100% (Pago Total)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-stone-700 mb-1">
                      Fecha Límite de Liquidación
                    </label>
                    <input
                      type="date"
                      value={paymentDueDate}
                      onChange={(e) => setPaymentDueDate(e.target.value)}
                      className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 bg-white text-xs font-semibold focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="bg-stone-50 p-3.5 rounded-2xl border border-stone-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-stone-700 uppercase tracking-wider">
                    📅 Fechas y Horario del Evento
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !isHourlyEvent;
                      setIsHourlyEvent(next);
                      if (next) {
                        setCheckOut(checkIn);
                      }
                    }}
                    className={`px-2.5 py-1 rounded-full text-[10px] font-bold border transition-all cursor-pointer ${isHourlyEvent
                      ? 'bg-blue-600 text-white border-blue-700 shadow-2xs'
                      : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-100'
                      }`}
                  >
                    {isHourlyEvent ? '✓ Evento de solo unas horas' : '⏱️ Evento de solo unas horas'}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-stone-700 font-bold mb-1">
                      {isHourlyEvent ? 'Fecha del Evento' : 'Fecha Check-in'}
                    </label>
                    <input
                      type="date"
                      min={todayStr}
                      value={checkIn}
                      onChange={(e) => {
                        const newCheckIn = e.target.value;
                        setCheckIn(newCheckIn);
                        if (isHourlyEvent) {
                          setCheckOut(newCheckIn);
                        }
                        setConflictError(null);
                        const totalRooms = Object.values(roomQuantities).reduce((acc, count) => acc + count, 0);
                        if (totalRooms > 0 && !noRoomsRequired) {
                          const nights = getStayNights(newCheckIn, isHourlyEvent ? newCheckIn : checkOut);
                          setRoomNights(String(totalRooms * nights));
                        }
                      }}
                      className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 bg-white"
                    />
                  </div>
                  {!isHourlyEvent ? (
                    <div>
                      <label className="block text-stone-700 font-bold mb-1">Fecha Check-out</label>
                      <input
                        type="date"
                        min={checkIn && checkIn >= todayStr ? checkIn : todayStr}
                        value={checkOut}
                        onChange={(e) => {
                          const newCheckOut = e.target.value;
                          setCheckOut(newCheckOut);
                          setConflictError(null);
                          const totalRooms = Object.values(roomQuantities).reduce((acc, count) => acc + count, 0);
                          if (totalRooms > 0 && !noRoomsRequired) {
                            const nights = getStayNights(checkIn, newCheckOut);
                            setRoomNights(String(totalRooms * nights));
                          }
                        }}
                        className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 bg-white"
                      />
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-stone-700 font-bold mb-1">Hora Inicio</label>
                        <input
                          type="time"
                          value={eventStartTime}
                          onChange={(e) => setEventStartTime(e.target.value)}
                          className="w-full border border-stone-300 rounded-xl px-2 py-2 text-stone-900 bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-stone-700 font-bold mb-1">Hora Fin</label>
                        <input
                          type="time"
                          value={eventEndTime}
                          onChange={(e) => setEventEndTime(e.target.value)}
                          className="w-full border border-stone-300 rounded-xl px-2 py-2 text-stone-900 bg-white"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Fechas alternativas / adicionales cotizadas */}
                <div className="pt-2 border-t border-stone-200/80 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold text-stone-600 uppercase tracking-wider">
                      Fechas alternativas cotizadas ({alternateDates.length})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setAlternateDates((prev) => [
                          ...prev,
                          {
                            id: `alt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                            checkInDate: checkIn,
                            checkOutDate: isHourlyEvent ? checkIn : checkOut,
                            isHourlyEvent,
                            eventStartTime: isHourlyEvent ? eventStartTime : '10:00',
                            eventEndTime: isHourlyEvent ? eventEndTime : '16:00'
                          }
                        ])
                      }
                      className="px-2.5 py-1 rounded-lg bg-white hover:bg-emerald-50 text-emerald-800 border border-emerald-300 text-[10px] font-bold cursor-pointer"
                    >
                      + Agregar otra fecha
                    </button>
                  </div>

                  {alternateDates.map((alt, idx) => (
                    <div key={alt.id} className="bg-white p-2.5 rounded-xl border border-stone-200 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold text-stone-700">Opción de fecha #{idx + 2}</span>
                        <div className="flex items-center gap-2">
                          <label className="flex items-center gap-1 text-[10px] font-semibold text-blue-800 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(alt.isHourlyEvent)}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                setAlternateDates((prev) =>
                                  prev.map((item) =>
                                    item.id === alt.id
                                      ? {
                                        ...item,
                                        isHourlyEvent: checked,
                                        checkOutDate: checked ? item.checkInDate : item.checkOutDate
                                      }
                                      : item
                                  )
                                );
                              }}
                              className="accent-blue-600 rounded"
                            />
                            Por horas
                          </label>
                          <button
                            type="button"
                            onClick={() => setAlternateDates((prev) => prev.filter((item) => item.id !== alt.id))}
                            className="text-stone-400 hover:text-rose-600 text-xs font-bold px-1 cursor-pointer"
                            title="Quitar fecha"
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="date"
                          value={alt.checkInDate}
                          onChange={(e) => {
                            const val = e.target.value;
                            setAlternateDates((prev) =>
                              prev.map((item) =>
                                item.id === alt.id
                                  ? {
                                    ...item,
                                    checkInDate: val,
                                    checkOutDate: item.isHourlyEvent ? val : item.checkOutDate
                                  }
                                  : item
                              )
                            );
                          }}
                          className="w-full border border-stone-300 rounded-lg px-2 py-1.5 text-xs text-stone-900"
                        />
                        {!alt.isHourlyEvent ? (
                          <input
                            type="date"
                            value={alt.checkOutDate}
                            onChange={(e) => {
                              const val = e.target.value;
                              setAlternateDates((prev) =>
                                prev.map((item) => (item.id === alt.id ? { ...item, checkOutDate: val } : item))
                              );
                            }}
                            className="w-full border border-stone-300 rounded-lg px-2 py-1.5 text-xs text-stone-900"
                          />
                        ) : (
                          <div className="grid grid-cols-2 gap-1.5">
                            <input
                              type="time"
                              value={alt.eventStartTime || '10:00'}
                              onChange={(e) => {
                                const val = e.target.value;
                                setAlternateDates((prev) =>
                                  prev.map((item) => (item.id === alt.id ? { ...item, eventStartTime: val } : item))
                                );
                              }}
                              className="w-full border border-stone-300 rounded-lg px-1.5 py-1.5 text-xs text-stone-900"
                            />
                            <input
                              type="time"
                              value={alt.eventEndTime || '16:00'}
                              onChange={(e) => {
                                const val = e.target.value;
                                setAlternateDates((prev) =>
                                  prev.map((item) => (item.id === alt.id ? { ...item, eventEndTime: val } : item))
                                );
                              }}
                              className="w-full border border-stone-300 rounded-lg px-1.5 py-1.5 text-xs text-stone-900"
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Sección de Requerimientos Específicos (1 por 1 para checklist de la tarjeta) */}
              <div className="bg-emerald-50/60 border border-emerald-200/90 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="block text-xs font-bold text-stone-900 uppercase tracking-wider flex items-center gap-1.5">
                      <span>☑️</span> Requerimientos del Evento (1 por 1)
                    </label>
                    <p className="text-[11px] text-stone-500 mt-0.5">
                      Registra cada requerimiento técnico, de montaje o banquete. Se generará una lista interactiva en la tarjeta para palomearlos.
                    </p>
                  </div>
                  {dealRequirements.length > 0 && (
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-mono font-bold border border-emerald-300">
                      {dealRequirements.length} {dealRequirements.length === 1 ? 'requerimiento' : 'requerimientos'}
                    </span>
                  )}
                </div>

                {/* Input y botón para agregar 1 por 1 */}
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={dealReqInput}
                    onChange={(e) => setDealReqInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddDealRequirement();
                      }
                    }}
                    placeholder="Ej. Proyector y cable HDMI, Coffee break 11:00 AM, Montaje herradura..."
                    className="flex-1 border border-stone-300 rounded-xl px-3 py-2 text-stone-900 bg-white text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddDealRequirement}
                    className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold transition-all shadow-2xs flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <span>+</span>
                    <span>Agregar</span>
                  </button>
                </div>

                {/* Lista interactiva de requerimientos agregados */}
                {dealRequirements.length > 0 ? (
                  <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                    {dealRequirements.map((req, idx) => (
                      <div
                        key={req.id}
                        className="flex items-center justify-between gap-2 p-2 bg-white rounded-xl border border-stone-200 text-xs shadow-2xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px] flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <span className="text-stone-800 font-medium break-words">
                            {req.text}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveDealRequirement(req.id)}
                          className="text-stone-400 hover:text-rose-600 p-1 rounded-md transition-colors shrink-0 text-sm"
                          title="Eliminar de la lista"
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-[11px] text-stone-400 italic bg-white/60 p-2.5 rounded-xl border border-dashed border-stone-200 text-center">
                    Aún no has agregado requerimientos. Escribe uno arriba y presiona &quot;Agregar&quot; o la tecla Enter.
                  </div>
                )}
              </div>

              {/* MINUTO A MINUTO (Actividades con horario para Orden de Servicio) */}
              <div className="bg-blue-50/50 border border-blue-200/90 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="block text-xs font-bold text-stone-900 uppercase tracking-wider flex items-center gap-1.5">
                      <span>⏱️</span> Minuto a Minuto
                    </label>
                    <p className="text-[11px] text-stone-500 mt-0.5">
                      Agrega las actividades del evento y su horario; aparecerán en la Orden de Servicio.
                    </p>
                  </div>
                  {dealTimeline.length > 0 && (
                    <span className="px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800 text-[11px] font-mono font-bold border border-blue-300">
                      {dealTimeline.length} {dealTimeline.length === 1 ? 'actividad' : 'actividades'}
                    </span>
                  )}
                </div>

                <div className="space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <input
                      type="text"
                      value={timelineActivity}
                      onChange={(e) => setTimelineActivity(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddDealTimelineItem();
                        }
                      }}
                      placeholder="Nombre de la actividad (ej. Recepción, Banquete, Ceremonia...)"
                      className="sm:col-span-6 border border-stone-300 rounded-xl px-3 py-2 text-stone-900 bg-white text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                    <input
                      type="time"
                      value={timelineStart}
                      onChange={(e) => setTimelineStart(e.target.value)}
                      title="Hora inicio"
                      className="sm:col-span-2 border border-stone-300 rounded-xl px-2 py-2 text-stone-900 bg-white text-xs"
                    />
                    <input
                      type="time"
                      value={timelineEnd}
                      onChange={(e) => setTimelineEnd(e.target.value)}
                      title="Hora fin"
                      className="sm:col-span-2 border border-stone-300 rounded-xl px-2 py-2 text-stone-900 bg-white text-xs"
                    />
                    <button
                      type="button"
                      onClick={handleAddDealTimelineItem}
                      className="sm:col-span-2 px-3 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-xl text-xs font-bold transition-all shadow-2xs cursor-pointer"
                    >
                      + Agregar
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={timelineDescription}
                    onChange={(e) => setTimelineDescription(e.target.value)}
                    placeholder="Descripción o detalles de la actividad (opcional: montaje, equipo, responsables, menú...)"
                    className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 bg-white text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none resize-y"
                  />
                </div>

                {dealTimeline.length > 0 ? (
                  <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                    {dealTimeline.map((tl) => (
                      <div
                        key={tl.id}
                        className="flex items-start justify-between gap-2 p-2.5 bg-white rounded-xl border border-stone-200 text-xs shadow-2xs"
                      >
                        <div className="flex items-start gap-2 min-w-0 flex-1">
                          <span className="font-mono font-bold text-blue-800 bg-blue-50 px-2 py-0.5 rounded border border-blue-200 shrink-0 mt-0.5">
                            {tl.startTime} – {tl.endTime}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="text-stone-900 font-semibold break-words">{tl.activity}</div>
                            {tl.description && (
                              <p className="text-[11px] text-stone-600 mt-0.5 whitespace-pre-wrap break-words leading-relaxed">
                                {tl.description}
                              </p>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveDealTimelineItem(tl.id)}
                          className="text-stone-400 hover:text-rose-600 p-1 rounded-md transition-colors shrink-0 text-sm"
                          title="Eliminar actividad"
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-[11px] text-stone-400 italic bg-white/60 p-2.5 rounded-xl border border-dashed border-stone-200 text-center">
                    Sin actividades en el minuto a minuto aún.
                  </div>
                )}
              </div>

              <div>
                <label className="block text-stone-700 font-bold mb-1">Notas u Observaciones Adicionales</label>
                <textarea
                  rows={2}
                  placeholder="Detalles adicionales sobre el cliente o evento..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 resize-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-stone-200">
                <button
                  type="button"
                  onClick={() => setIsDealModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-stone-200 text-stone-700 hover:bg-stone-50 font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold shadow-xs"
                >
                  Guardar y Bloquear en Calendario
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* MODAL: EDITAR EVENTO / COTIZACIÓN */}
      {isEditModalOpen && editingDeal && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-stone-200 w-full max-w-2xl p-5 sm:p-8 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-4 max-h-[92dvh] sm:max-h-[90vh] overflow-y-auto overflow-x-hidden overscroll-contain">
            <div className="flex items-center justify-between border-b border-stone-200 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                    {editingDeal.code}
                  </span>
                  <h3 className="font-editorial text-2xl font-bold text-stone-900">
                    Editar Evento / Cotización
                  </h3>
                </div>
                <p className="text-xs text-stone-500 mt-0.5">
                  Modifica fechas, espacios, habitaciones o condiciones comerciales. Se sincronizará en la base de datos.
                </p>
              </div>
              <button
                onClick={() => {
                  setIsEditModalOpen(false);
                  setEditingDeal(null);
                }}
                className="text-stone-400 hover:text-stone-600 text-lg"
              >
                ✕
              </button>
            </div>

            {/* Error por Traslape de Espacio */}
            {editConflictError && (
              <div className="bg-rose-50 border border-rose-200 rounded-xl p-3.5 text-xs text-rose-800 space-y-1">
                <div className="font-bold flex items-center gap-1.5 text-rose-900">
                  <span>🚫</span> Conflicto de Calendario Detectado
                </div>
                <p className="leading-relaxed">{editConflictError}</p>
              </div>
            )}

            <form onSubmit={handleSaveEditDeal} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-stone-700 font-bold mb-1">Empresa / Nombre del Evento</label>
                  <input
                    type="text"
                    required
                    value={editCompany}
                    onChange={(e) => setEditCompany(e.target.value)}
                    className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 focus:ring-2 focus:ring-emerald-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-stone-700 font-bold mb-1">Nombre del Contacto Principal</label>
                  <input
                    type="text"
                    required
                    value={editClientName}
                    onChange={(e) => setEditClientName(e.target.value)}
                    className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 focus:ring-2 focus:ring-emerald-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-stone-700 font-bold mb-1">Hotel Destino</label>
                  <select
                    value={editHotel}
                    onChange={(e) => handleEditHotelChange(e.target.value)}
                    className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 bg-white"
                  >
                    {HOTEL_PROPERTIES.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-stone-700 font-bold mb-1">Etapa Comercial</label>
                  <select
                    value={editStage}
                    onChange={(e) => setEditStage(e.target.value as HotelDealStage)}
                    className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 bg-white font-semibold"
                  >
                    {STAGES.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-stone-700 font-bold mb-1">Tipo de Evento</label>
                  <select
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value as DealCategory)}
                    className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 bg-white"
                  >
                    <option value="empresarial">Empresarial</option>
                    <option value="otam">OTAM / Experiencias</option>
                    <option value="social">Social</option>
                    <option value="religioso">Religioso</option>
                    <option value="individual">Individual</option>
                  </select>
                </div>
              </div>

              {/* CONTRATO FIRMADO (PDF, Imagen o Enlace) */}
              {(editStage === 'contratado' || editContractUrl) && (
                <div className="bg-emerald-50/80 border border-emerald-300 rounded-2xl p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-bold uppercase tracking-wider text-emerald-900 flex items-center gap-1.5">
                      <span>📄</span> Contrato Firmado (PDF, Imagen o Enlace)
                    </label>
                    {editContractUrl && (
                      <div className="flex items-center gap-2">
                        <a
                          href={safeExternalUrl(editContractUrl)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11px] font-bold text-emerald-800 underline hover:text-emerald-950"
                        >
                          {editContractFileName || 'Ver contrato'} ↗
                        </a>
                        <button
                          type="button"
                          onClick={() => {
                            setEditContractUrl('');
                            setEditContractFileName('');
                          }}
                          className="text-[10px] font-bold text-rose-700 hover:underline cursor-pointer"
                        >
                          Quitar
                        </button>
                      </div>
                    )}
                  </div>

                  {contractUploadError && (
                    <div className="text-[11px] font-semibold text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                      ⚠️ {contractUploadError}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <label className="cursor-pointer bg-white hover:bg-emerald-100/60 border border-emerald-300 text-emerald-900 font-bold py-2 px-3 rounded-xl text-xs flex items-center justify-center gap-1.5 transition-colors">
                      <span>{isUploadingContract ? '⏳ Subiendo...' : '📎 Subir PDF o Imagen'}</span>
                      <input
                        type="file"
                        accept="application/pdf,image/*"
                        disabled={isUploadingContract}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) {
                            uploadContractFile(f, (url, name) => {
                              setEditContractUrl(url);
                              setEditContractFileName(name);
                            });
                          }
                        }}
                        className="hidden"
                      />
                    </label>
                    <input
                      type="url"
                      placeholder="O pega el enlace (Drive, Dropbox...)"
                      value={editContractUrl}
                      onChange={(e) => {
                        setEditContractUrl(e.target.value);
                        if (!e.target.value) setEditContractFileName('');
                      }}
                      className="w-full border border-emerald-300 rounded-xl px-3 py-2 text-stone-900 bg-white text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {/* SELECCIÓN DE ESPACIOS */}
              <div className="space-y-2 bg-stone-50 p-3 rounded-xl border border-stone-200">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold text-stone-800 uppercase tracking-wider">
                    Espacios del Hotel a Reservar:
                  </label>
                  <span className="text-[10px] text-stone-500">
                    {editSelectedSpaces.length} seleccionados
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-36 overflow-y-auto">
                  {(HOTEL_SPACES[editHotel] || []).map((space) => {
                    const isSelected = editSelectedSpaces.includes(space.name);
                    return (
                      <div
                        key={space.id}
                        onClick={() => handleToggleEditSpace(space.name)}
                        className={'p-1.5 rounded-lg border text-[11px] cursor-pointer flex items-center gap-1.5 transition-colors ' + (
                          isSelected
                            ? 'bg-emerald-100 border-emerald-400 text-emerald-900 font-bold'
                            : 'bg-white border-stone-200 text-stone-700 hover:border-stone-300'
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => { }}
                          className="accent-emerald-600 rounded"
                        />
                        <span className="truncate" title={space.description}>
                          {space.name}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* HABITACIONES REQUERIDAS */}
              <div className="space-y-2 bg-amber-50/50 p-3 rounded-xl border border-amber-200/80">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-[11px] font-bold text-amber-950 uppercase tracking-wider flex items-center gap-1.5">
                    <span>🛏️</span> Habitaciones por Tipo ({editHotel}):
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const next = !editNoRoomsRequired;
                        setEditNoRoomsRequired(next);
                        if (next) {
                          setEditRoomQuantities({});
                          setEditRoomNights('0');
                        }
                      }}
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border transition-all cursor-pointer ${editNoRoomsRequired
                        ? 'bg-rose-600 text-white border-rose-700 shadow-2xs'
                        : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-100'
                        }`}
                    >
                      {editNoRoomsRequired ? '✓ Sin habitaciones (desactivado)' : '🚫 Evento sin habitaciones'}
                    </button>
                    {!editNoRoomsRequired && (
                      <span className="text-[11px] font-mono font-bold text-amber-900 bg-amber-100 px-2 py-0.5 rounded-md">
                        Total: {Object.values(editRoomQuantities).reduce((a, b) => a + b, 0)} habitaciones
                      </span>
                    )}
                  </div>
                </div>
                {editNoRoomsRequired ? (
                  <div className="p-2.5 rounded-xl bg-white border border-dashed border-stone-300 text-xs text-stone-500 text-center">
                    Habitaciones y Room Nights desactivados para este evento.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto pt-1">
                    {(HOTEL_ROOM_TYPES[editHotel] || []).map((room) => {
                      const count = editRoomQuantities[room.name] || 0;
                      const availInfo = editRoomAvailability[room.name] || { total: room.totalCount, booked: 0, available: room.totalCount };
                      const isAtMax = count >= availInfo.available;
                      return (
                        <div
                          key={room.id}
                          className="bg-white p-2 rounded-xl border border-amber-200/70 flex items-center justify-between gap-2 shadow-2xs"
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-stone-900 text-[11px] truncate">{room.name}</p>
                            <p className={`text-[9px] font-semibold truncate ${availInfo.available === 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                              {availInfo.available} disp. de {availInfo.total}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleEditRoomQtyChange(room.name, -1)}
                              disabled={count <= 0}
                              className="w-6 h-6 rounded-lg bg-stone-100 hover:bg-stone-200 disabled:opacity-40 text-stone-800 font-bold flex items-center justify-center text-xs"
                            >
                              -
                            </button>
                            <span className="w-6 text-center font-mono font-bold text-xs text-stone-900">
                              {count}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleEditRoomQtyChange(room.name, 1)}
                              disabled={isAtMax}
                              className="w-6 h-6 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold flex items-center justify-center text-xs"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Fechas de Check-In y Check-Out */}
              <div className="bg-stone-50 p-3 rounded-xl border border-stone-200 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-stone-700 uppercase tracking-wider">
                    📅 Fechas y Horario del Evento
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !editIsHourlyEvent;
                      setEditIsHourlyEvent(next);
                      if (next) {
                        setEditCheckOut(editCheckIn);
                      }
                    }}
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border transition-all cursor-pointer ${editIsHourlyEvent
                      ? 'bg-blue-600 text-white border-blue-700 shadow-2xs'
                      : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-100'
                      }`}
                  >
                    {editIsHourlyEvent ? '✓ Evento de solo unas horas' : '⏱️ Evento de solo unas horas'}
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-stone-700 font-bold mb-1">
                      {editIsHourlyEvent ? 'Fecha del Evento' : 'Fecha Check-In (Llegada)'}
                    </label>
                    <input
                      type="date"
                      required
                      value={editCheckIn}
                      onChange={(e) => {
                        const newIn = e.target.value;
                        setEditCheckIn(newIn);
                        if (editIsHourlyEvent) {
                          setEditCheckOut(newIn);
                        }
                        setEditConflictError(null);
                        const totalRooms = Object.values(editRoomQuantities).reduce((acc, c) => acc + c, 0);
                        if (totalRooms > 0 && !editNoRoomsRequired) {
                          const nights = getStayNights(newIn, editIsHourlyEvent ? newIn : editCheckOut);
                          setEditRoomNights(String(totalRooms * nights));
                        }
                      }}
                      className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 bg-white"
                    />
                  </div>
                  {!editIsHourlyEvent ? (
                    <div>
                      <label className="block text-stone-700 font-bold mb-1">Fecha Check-Out (Salida)</label>
                      <input
                        type="date"
                        required
                        value={editCheckOut}
                        onChange={(e) => {
                          const newOut = e.target.value;
                          setEditCheckOut(newOut);
                          setEditConflictError(null);
                          const totalRooms = Object.values(editRoomQuantities).reduce((acc, c) => acc + c, 0);
                          if (totalRooms > 0 && !editNoRoomsRequired) {
                            const nights = getStayNights(editCheckIn, newOut);
                            setEditRoomNights(String(totalRooms * nights));
                          }
                        }}
                        className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 bg-white"
                      />
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-stone-700 font-bold mb-1">Hora Inicio</label>
                        <input
                          type="time"
                          value={editEventStartTime}
                          onChange={(e) => setEditEventStartTime(e.target.value)}
                          className="w-full border border-stone-300 rounded-xl px-2 py-2 text-stone-900 bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-stone-700 font-bold mb-1">Hora Fin</label>
                        <input
                          type="time"
                          value={editEventEndTime}
                          onChange={(e) => setEditEventEndTime(e.target.value)}
                          className="w-full border border-stone-300 rounded-xl px-2 py-2 text-stone-900 bg-white"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Fechas alternativas / adicionales cotizadas (Edición) */}
                <div className="pt-2 border-t border-stone-200/80 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold text-stone-600 uppercase tracking-wider">
                      Fechas alternativas cotizadas ({editAlternateDates.length})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setEditAlternateDates((prev) => [
                          ...prev,
                          {
                            id: `alt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                            checkInDate: editCheckIn,
                            checkOutDate: editIsHourlyEvent ? editCheckIn : editCheckOut,
                            isHourlyEvent: editIsHourlyEvent,
                            eventStartTime: editIsHourlyEvent ? editEventStartTime : '10:00',
                            eventEndTime: editIsHourlyEvent ? editEventEndTime : '16:00'
                          }
                        ])
                      }
                      className="px-2.5 py-1 rounded-lg bg-white hover:bg-emerald-50 text-emerald-800 border border-emerald-300 text-[10px] font-bold cursor-pointer"
                    >
                      + Agregar otra fecha
                    </button>
                  </div>

                  {editAlternateDates.map((alt, idx) => (
                    <div key={alt.id} className="bg-white p-2.5 rounded-xl border border-stone-200 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold text-stone-700">Opción de fecha #{idx + 2}</span>
                        <div className="flex items-center gap-2">
                          <label className="flex items-center gap-1 text-[10px] font-semibold text-blue-800 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(alt.isHourlyEvent)}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                setEditAlternateDates((prev) =>
                                  prev.map((item) =>
                                    item.id === alt.id
                                      ? {
                                        ...item,
                                        isHourlyEvent: checked,
                                        checkOutDate: checked ? item.checkInDate : item.checkOutDate
                                      }
                                      : item
                                  )
                                );
                              }}
                              className="accent-blue-600 rounded"
                            />
                            Por horas
                          </label>
                          <button
                            type="button"
                            onClick={() => setEditAlternateDates((prev) => prev.filter((item) => item.id !== alt.id))}
                            className="text-stone-400 hover:text-rose-600 text-xs font-bold px-1 cursor-pointer"
                            title="Quitar fecha"
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="date"
                          value={alt.checkInDate}
                          onChange={(e) => {
                            const val = e.target.value;
                            setEditAlternateDates((prev) =>
                              prev.map((item) =>
                                item.id === alt.id
                                  ? {
                                    ...item,
                                    checkInDate: val,
                                    checkOutDate: item.isHourlyEvent ? val : item.checkOutDate
                                  }
                                  : item
                              )
                            );
                          }}
                          className="w-full border border-stone-300 rounded-lg px-2 py-1.5 text-xs text-stone-900"
                        />
                        {!alt.isHourlyEvent ? (
                          <input
                            type="date"
                            value={alt.checkOutDate}
                            onChange={(e) => {
                              const val = e.target.value;
                              setEditAlternateDates((prev) =>
                                prev.map((item) => (item.id === alt.id ? { ...item, checkOutDate: val } : item))
                              );
                            }}
                            className="w-full border border-stone-300 rounded-lg px-2 py-1.5 text-xs text-stone-900"
                          />
                        ) : (
                          <div className="grid grid-cols-2 gap-1.5">
                            <input
                              type="time"
                              value={alt.eventStartTime || '10:00'}
                              onChange={(e) => {
                                const val = e.target.value;
                                setEditAlternateDates((prev) =>
                                  prev.map((item) => (item.id === alt.id ? { ...item, eventStartTime: val } : item))
                                );
                              }}
                              className="w-full border border-stone-300 rounded-lg px-1.5 py-1.5 text-xs text-stone-900"
                            />
                            <input
                              type="time"
                              value={alt.eventEndTime || '16:00'}
                              onChange={(e) => {
                                const val = e.target.value;
                                setEditAlternateDates((prev) =>
                                  prev.map((item) => (item.id === alt.id ? { ...item, eventEndTime: val } : item))
                                );
                              }}
                              className="w-full border border-stone-300 rounded-lg px-1.5 py-1.5 text-xs text-stone-900"
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Valores Comerciales */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-stone-700 font-bold mb-1">Valor Total</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={editTotalValue}
                    onChange={(e) => setEditTotalValue(formatMoneyInput(e.target.value))}
                    onBlur={(e) => setEditTotalValue(formatMoneyInput(e.target.value, true))}
                    className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-stone-700 font-bold mb-1">Moneda</label>
                  <select
                    value={editCurrency}
                    onChange={(e) => setEditCurrency(e.target.value as 'MXN' | 'USD')}
                    className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 bg-white"
                  >
                    <option value="MXN">MXN ($)</option>
                    <option value="USD">USD ($)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-stone-700 font-bold mb-1">Room Nights</label>
                  <input
                    type="number"
                    disabled={editNoRoomsRequired}
                    value={editNoRoomsRequired ? '0' : editRoomNights}
                    onChange={(e) => setEditRoomNights(e.target.value)}
                    className={`w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 ${editNoRoomsRequired ? 'bg-stone-100 text-stone-400 cursor-not-allowed' : ''
                      }`}
                  />
                </div>
                <div>
                  <label className="block text-stone-700 font-bold mb-1">Asistentes</label>
                  <input
                    type="number"
                    value={editAttendees}
                    onChange={(e) => setEditAttendees(e.target.value)}
                    className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900"
                  />
                </div>
              </div>

              {/* Control de Anticipos y Pagos (Edición) */}
              <div className="bg-amber-50/70 border border-amber-200/90 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
                    <span>💳</span> Control de Anticipos, Adelantos & Liquidación
                  </h4>
                  <span className="text-[11px] text-amber-800 font-semibold font-mono">
                    Saldo Restante: {formatCurrency(editPaymentStatus === 'liquidado' ? 0 : Math.max(0, parseMoneyInput(editTotalValue) - parseMoneyInput(editDepositAmount)), editCurrency)}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-stone-700 mb-1">
                      Anticipo / Adelanto Recibido ($)
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={editDepositAmount}
                      onChange={(e) => {
                        const formatted = formatMoneyInput(e.target.value);
                        setEditDepositAmount(formatted);
                        const num = parseMoneyInput(formatted);
                        if (num > 0 && editPaymentStatus === 'pendiente') {
                          setEditPaymentStatus('anticipo_pagado');
                        }
                      }}
                      onBlur={(e) => setEditDepositAmount(formatMoneyInput(e.target.value, true))}
                      placeholder="0.00"
                      className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 bg-white text-xs font-bold font-mono focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-stone-700 mb-1">
                      Estado del Pago
                    </label>
                    <select
                      value={editPaymentStatus}
                      onChange={(e) => {
                        const val = e.target.value as PaymentStatus;
                        setEditPaymentStatus(val);
                        if (val === 'liquidado') {
                          setEditDepositAmount(editTotalValue || '0.00');
                        } else if (val === 'pendiente' && parseMoneyInput(editDepositAmount) === parseMoneyInput(editTotalValue)) {
                          setEditDepositAmount('0.00');
                        }
                      }}
                      className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 bg-white text-xs font-semibold focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                    >
                      <option value="pendiente">Pendiente (Sin anticipo ni adelanto)</option>
                      <option value="anticipo_pagado">Anticipo / Adelanto Pagado</option>
                      <option value="liquidado">Liquidado 100% (Pago Total)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-stone-700 mb-1">
                      Fecha Límite de Liquidación
                    </label>
                    <input
                      type="date"
                      value={editPaymentDueDate}
                      onChange={(e) => setEditPaymentDueDate(e.target.value)}
                      className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 bg-white text-xs font-semibold focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Contacto */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-stone-700 font-bold mb-1">Email del Cliente</label>
                  <input
                    type="email"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900"
                  />
                </div>
                <div>
                  <label className="block text-stone-700 font-bold mb-1">Teléfono</label>
                  <input
                    type="tel"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900"
                  />
                </div>
              </div>

              {/* Asignación de Ejecutivo Comercial (Edición) */}
              <div className="space-y-1.5">
                <label className="block text-stone-700 font-bold mb-1">
                  Ejecutivo Comercial Responsable
                </label>
                {combinedTeamList.length > 0 ? (
                  <select
                    value={editAssignedRepEmail}
                    onChange={(e) => {
                      const found = combinedTeamList.find((m) => m.email.toLowerCase() === e.target.value.toLowerCase());
                      if (found) {
                        setEditAssignedRepEmail(found.email);
                        setEditAssignedRepName(found.name);
                      } else {
                        setEditAssignedRepEmail('');
                        setEditAssignedRepName('');
                      }
                      setEditConflictError(null);
                    }}
                    className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 bg-white text-xs font-semibold focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  >
                    <option value="">-- Sin asignar / Equipo General --</option>
                    {combinedTeamList.map((exec) => (
                      <option key={exec.email} value={exec.email}>
                        {exec.name} ({exec.role})
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={editAssignedRepName}
                    onChange={(e) => {
                      setEditAssignedRepName(e.target.value);
                      setEditConflictError(null);
                    }}
                    placeholder="Nombre del ejecutivo responsable"
                    className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 text-xs font-semibold focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  />
                )}
              </div>

              {/* Sección de Requerimientos del Evento (Edición 1 por 1) */}
              <div className="bg-emerald-50/60 border border-emerald-200/90 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="block text-xs font-bold text-stone-900 uppercase tracking-wider flex items-center gap-1.5">
                      <span>☑️</span> Requerimientos del Evento (Lista para Palomear)
                    </label>
                    <p className="text-[11px] text-stone-500 mt-0.5">
                      Agrega o palomea requerimientos para la tarjeta y la ficha del evento.
                    </p>
                  </div>
                  {editRequirements.length > 0 && (
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-mono font-bold border border-emerald-300">
                      {editRequirements.filter((r) => r.completed).length}/{editRequirements.length} cumplidos
                    </span>
                  )}
                </div>

                {/* Input y botón para agregar en edición */}
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={editReqInput}
                    onChange={(e) => setEditReqInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddEditRequirement();
                      }
                    }}
                    placeholder="Ej. Proyector y cable HDMI, Coffee break 11:00 AM..."
                    className="flex-1 border border-stone-300 rounded-xl px-3 py-2 text-stone-900 bg-white text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddEditRequirement}
                    className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold transition-all shadow-2xs flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <span>+</span>
                    <span>Agregar</span>
                  </button>
                </div>

                {/* Lista interactiva en edición */}
                {editRequirements.length > 0 ? (
                  <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                    {editRequirements.map((req) => (
                      <div
                        key={req.id}
                        className="flex items-center justify-between gap-2 p-2 bg-white rounded-xl border border-stone-200 text-xs shadow-2xs"
                      >
                        <label className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={req.completed}
                            onChange={() => handleToggleEditRequirement(req.id)}
                            className="h-4 w-4 accent-emerald-600 rounded cursor-pointer shrink-0"
                          />
                          <span
                            className={`break-words ${req.completed
                              ? 'line-through text-stone-400 font-normal'
                              : 'text-stone-800 font-medium'
                              }`}
                          >
                            {req.text}
                          </span>
                        </label>
                        <button
                          type="button"
                          onClick={() => handleRemoveEditRequirement(req.id)}
                          className="text-stone-400 hover:text-rose-600 p-1 rounded-md transition-colors shrink-0 text-sm"
                          title="Eliminar requerimiento"
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-[11px] text-stone-400 italic bg-white/60 p-2.5 rounded-xl border border-dashed border-stone-200 text-center">
                    No hay requerimientos en la lista. Escribe uno arriba para agregarlo.
                  </div>
                )}
              </div>

              {/* MINUTO A MINUTO (EDICIÓN) */}
              <div className="bg-blue-50/50 border border-blue-200/90 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="block text-xs font-bold text-stone-900 uppercase tracking-wider flex items-center gap-1.5">
                      <span>⏱️</span> Minuto a Minuto
                    </label>
                    <p className="text-[11px] text-stone-500 mt-0.5">
                      Actividades y horarios del evento para la Orden de Servicio.
                    </p>
                  </div>
                  {editTimeline.length > 0 && (
                    <span className="px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800 text-[11px] font-mono font-bold border border-blue-300">
                      {editTimeline.length} {editTimeline.length === 1 ? 'actividad' : 'actividades'}
                    </span>
                  )}
                </div>

                <div className="space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <input
                      type="text"
                      value={editTimelineActivity}
                      onChange={(e) => setEditTimelineActivity(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddEditTimelineItem();
                        }
                      }}
                      placeholder="Nombre de la actividad (ej. Recepción, Banquete...)"
                      className="sm:col-span-6 border border-stone-300 rounded-xl px-3 py-2 text-stone-900 bg-white text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                    <input
                      type="time"
                      value={editTimelineStart}
                      onChange={(e) => setEditTimelineStart(e.target.value)}
                      title="Hora inicio"
                      className="sm:col-span-2 border border-stone-300 rounded-xl px-2 py-2 text-stone-900 bg-white text-xs"
                    />
                    <input
                      type="time"
                      value={editTimelineEnd}
                      onChange={(e) => setEditTimelineEnd(e.target.value)}
                      title="Hora fin"
                      className="sm:col-span-2 border border-stone-300 rounded-xl px-2 py-2 text-stone-900 bg-white text-xs"
                    />
                    <button
                      type="button"
                      onClick={handleAddEditTimelineItem}
                      className="sm:col-span-2 px-3 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-xl text-xs font-bold transition-all shadow-2xs cursor-pointer"
                    >
                      + Agregar
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={editTimelineDescription}
                    onChange={(e) => setEditTimelineDescription(e.target.value)}
                    placeholder="Descripción o detalles de la actividad (opcional: montaje, equipo, responsables, menú...)"
                    className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 bg-white text-xs focus:ring-2 focus:ring-blue-500 focus:outline-none resize-y"
                  />
                </div>

                {editTimeline.length > 0 ? (
                  <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                    {editTimeline.map((tl) => (
                      <div
                        key={tl.id}
                        className="flex items-start justify-between gap-2 p-2.5 bg-white rounded-xl border border-stone-200 text-xs shadow-2xs"
                      >
                        <div className="flex items-start gap-2 min-w-0 flex-1">
                          <span className="font-mono font-bold text-blue-800 bg-blue-50 px-2 py-0.5 rounded border border-blue-200 shrink-0 mt-0.5">
                            {tl.startTime} – {tl.endTime}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="text-stone-900 font-semibold break-words">{tl.activity}</div>
                            {tl.description && (
                              <p className="text-[11px] text-stone-600 mt-0.5 whitespace-pre-wrap break-words leading-relaxed">
                                {tl.description}
                              </p>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveEditTimelineItem(tl.id)}
                          className="text-stone-400 hover:text-rose-600 p-1 rounded-md transition-colors shrink-0 text-sm"
                          title="Eliminar actividad"
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-[11px] text-stone-400 italic bg-white/60 p-2.5 rounded-xl border border-dashed border-stone-200 text-center">
                    Sin actividades en el minuto a minuto aún.
                  </div>
                )}
              </div>

              <div>
                <label className="block text-stone-700 font-bold mb-1">Notas u Observaciones</label>
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 resize-none"
                />
              </div>

              <div className="flex justify-between items-center pt-3 border-t border-stone-200">
                <button
                  type="button"
                  onClick={() => {
                    const toDel = editingDeal;
                    setIsEditModalOpen(false);
                    setEditingDeal(null);
                    if (toDel) setDealToDelete(toDel);
                  }}
                  className="px-3 py-2 rounded-xl text-rose-600 hover:bg-rose-50 font-semibold flex items-center gap-1.5 transition-colors"
                >
                  <span>🗑️ Eliminar este Evento</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditModalOpen(false);
                      setEditingDeal(null);
                    }}
                    className="px-4 py-2 rounded-xl border border-stone-200 text-stone-700 hover:bg-stone-50 font-semibold"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold shadow-xs"
                  >
                    Guardar Cambios
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: CONFIRMACIÓN DE ELIMINACIÓN */}
      {dealToDelete && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-stone-200 w-full max-w-md p-5 sm:p-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-4">
            <div className="flex items-center gap-3 text-rose-600">
              <div className="w-10 h-10 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center text-xl shrink-0">
                ⚠️
              </div>
              <div>
                <h3 className="font-editorial text-xl font-bold text-stone-900">
                  ¿Eliminar este Evento?
                </h3>
                <p className="text-xs text-stone-500">
                  Esta acción liberará las fechas en el calendario y se sincronizará con la base de datos.
                </p>
              </div>
            </div>

            <div className="bg-stone-50 p-3.5 rounded-xl border border-stone-200 text-xs space-y-1">
              <div className="font-bold text-stone-900">
                {dealToDelete.code} · {dealToDelete.companyOrAgency}
              </div>
              <div className="text-stone-600">
                🏨 <strong>{dealToDelete.hotelName}</strong> ({dealToDelete.checkInDate} al {dealToDelete.checkOutDate})
              </div>
              {dealToDelete.selectedSpaces && dealToDelete.selectedSpaces.length > 0 && (
                <div className="text-[11px] text-stone-500 pt-0.5">
                  Espacios: {dealToDelete.selectedSpaces.join(', ')}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-stone-100">
              <button
                type="button"
                onClick={() => setDealToDelete(null)}
                className="px-4 py-2 rounded-xl border border-stone-200 text-stone-700 hover:bg-stone-50 font-semibold text-xs"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs shadow-xs"
              >
                Eliminar Definitivamente
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: VER DETALLE COMPLETO DEL EVENTO EN GRANDE */}
      {viewingDeal && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-5">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-stone-200 w-full max-w-3xl p-5 sm:p-8 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-6 max-h-[92dvh] sm:max-h-[90vh] overflow-y-auto overflow-x-hidden overscroll-contain">
            {/* Encabezado */}
            <div className="flex items-start justify-between border-b border-stone-200 pb-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-mono font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                    {viewingDeal.code}
                  </span>
                  {(() => {
                    const badge = getHotelDealStageBadge(viewingDeal.stage);
                    const catInfo = getDealCategoryLabel(viewingDeal.category);
                    return (
                      <>
                        <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${badge.bg} ${badge.text} ${badge.border}`}>
                          {badge.label}
                        </span>
                        <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border ${catInfo.badge}`}>
                          {catInfo.label}
                        </span>
                      </>
                    );
                  })()}
                </div>
                <h3 className="font-editorial text-2xl sm:text-3xl font-extrabold text-stone-900 leading-tight">
                  {viewingDeal.companyOrAgency}
                </h3>
                <div className="flex items-center gap-3 text-xs text-stone-600 flex-wrap">
                  <span>👤 Cliente: <strong className="text-stone-900 font-bold">{viewingDeal.clientName}</strong></span>
                  <span>•</span>
                  <span className="text-rose-700 font-bold flex items-center gap-1">
                    🏨 {viewingDeal.hotelName}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setQuotationDeal(viewingDeal)}
                  className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold shadow-md transition-all flex items-center gap-1.5 cursor-pointer"
                  title="Generar Orden de Servicio y Descargar PDF"
                >
                  <span>📄 Generar Orden de Servicio (PDF)</span>
                </button>
                <button
                  onClick={() => setViewingDeal(null)}
                  className="w-9 h-9 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-600 flex items-center justify-center text-lg font-bold transition-colors shrink-0 cursor-pointer"
                  title="Cerrar (Esc)"
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Tabs de Navegación de la Ficha */}
            <div className="flex border-b border-stone-200 gap-2">
              <button
                type="button"
                onClick={() => setViewingTab('info')}
                className={`pb-2.5 px-3 text-xs font-bold border-b-2 transition-all flex items-center gap-1.5 cursor-pointer ${viewingTab === 'info'
                  ? 'border-emerald-700 text-emerald-900 bg-emerald-50/60 rounded-t-lg'
                  : 'border-transparent text-stone-500 hover:text-stone-900'
                  }`}
              >
                <span>📋 Ficha del Evento & Cotización</span>
              </button>
              <button
                type="button"
                onClick={() => setViewingTab('comments')}
                className={`pb-2.5 px-3 text-xs font-bold border-b-2 transition-all flex items-center gap-1.5 cursor-pointer ${viewingTab === 'comments'
                  ? 'border-emerald-700 text-emerald-900 bg-emerald-50/60 rounded-t-lg'
                  : 'border-transparent text-stone-500 hover:text-stone-900'
                  }`}
              >
                <span>💬 Notas & Comentarios de Administradores</span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-mono font-bold">
                  {(viewingDeal.comments || []).length}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setViewingTab('invoices')}
                className={`pb-2.5 px-3 text-xs font-bold border-b-2 transition-all flex items-center gap-1.5 cursor-pointer ${viewingTab === 'invoices'
                  ? 'border-emerald-700 text-emerald-900 bg-emerald-50/60 rounded-t-lg'
                  : 'border-transparent text-stone-500 hover:text-stone-900'
                  }`}
              >
                <span>🧾 Facturas ({viewingDeal.invoices?.length || 0})</span>
              </button>
            </div>

            {viewingTab === 'invoices' ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-stone-200">
                  <div>
                    <h4 className="font-bold text-slate-900 text-sm">
                      Facturas Vinculadas al Evento ({viewingDeal.invoices?.length || 0})
                    </h4>
                    <p className="text-xs text-stone-500">
                      Comprobantes fiscales e imágenes asociadas a esta contratación
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setViewingDeal(null);
                      setSubView('facturas');
                    }}
                    className="px-3.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-800 text-xs font-bold flex items-center gap-1.5 transition-colors"
                  >
                    <span>Ir al Gestor de Facturas ➔</span>
                  </button>
                </div>

                {(!viewingDeal.invoices || viewingDeal.invoices.length === 0) ? (
                  <div className="p-8 bg-stone-50 rounded-2xl border border-dashed border-stone-300 text-center space-y-3">
                    <span className="text-3xl block">🧾</span>
                    <p className="text-xs text-stone-600 font-medium">
                      Este evento aún no tiene facturas adjuntas registradas.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setViewingDeal(null);
                        setSubView('facturas');
                      }}
                      className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs rounded-xl shadow-xs transition-colors"
                    >
                      + Adjuntar Factura en la Sección Facturas
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {viewingDeal.invoices.map((inv) => (
                      <div key={inv.id} className="p-4 bg-stone-50 border border-stone-200 rounded-2xl space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-lg">{inv.fileType === 'image' ? '🖼️' : '🔗'}</span>
                            <span className="font-bold text-xs text-slate-900">Folio: {inv.folio}</span>
                          </div>
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold border border-emerald-200">
                            {inv.concept || 'Factura'}
                          </span>
                        </div>
                        <div className="text-[11px] text-stone-500 flex items-center justify-between">
                          <span>Fecha: {formatDate(inv.invoiceDate)}</span>
                          {inv.amount && (
                            <span className="font-bold text-slate-900 font-editorial text-sm">
                              {formatCurrency(inv.amount)} {inv.currency || 'MXN'}
                            </span>
                          )}
                        </div>
                        {inv.notes && (
                          <p className="text-[11px] text-stone-600 bg-white p-2 rounded-lg border border-stone-200/60">
                            {inv.notes}
                          </p>
                        )}
                        <div className="pt-2 border-t border-stone-200/80 flex items-center justify-between">
                          <a
                            href={safeExternalUrl(inv.fileUrl)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs font-bold text-emerald-700 hover:text-emerald-900 hover:underline flex items-center gap-1"
                          >
                            <span>Abrir Comprobante</span>
                            <span>↗</span>
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : viewingTab === 'comments' ? (
              <div className="space-y-4">
                {/* Aviso Informativo de Seguridad y Permisos */}
                <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-950 flex items-start gap-2.5">
                  <span className="text-base shrink-0">🛡️</span>
                  <div className="space-y-0.5">
                    <strong className="block font-bold">Canal de Instrucciones & Notas de Dirección:</strong>
                    <p className="text-[11px] text-amber-900 leading-relaxed">
                      Los administradores pueden comunicarse directamente con el ejecutivo responsable (<strong>{viewingDeal.assignedRep}</strong>) para revisiones, alertas de cobro y cambios de fecha.
                      <strong className="block text-amber-950 mt-0.5">
                        Importante: Solo los administradores autorizados tienen permisos para eliminar notas y comentarios. Los usuarios estándar no pueden borrarlos.
                      </strong>
                    </p>
                  </div>
                </div>

                {/* Lista de Comentarios / Notas */}
                <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                  {(viewingDeal.comments || []).length > 0 ? (
                    (viewingDeal.comments || []).map((comment) => (
                      <div
                        key={comment.id}
                        className="p-4 bg-stone-50 rounded-2xl border border-stone-200 text-xs space-y-2 shadow-2xs"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <div className="w-7 h-7 rounded-full bg-emerald-800 text-white font-bold text-xs flex items-center justify-center shadow-xs">
                              {comment.authorName ? comment.authorName.split(' ').map((n) => n[0]).join('').slice(0, 2) : 'AD'}
                            </div>
                            <div>
                              <span className="font-bold text-stone-900 block leading-tight">{comment.authorName}</span>
                              <span className="text-[10px] text-stone-400 font-mono">{comment.authorEmail}</span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <span className="text-[10px] text-stone-400 font-mono">{comment.createdAt}</span>
                            {isCurrentUserAdmin && (
                              <button
                                type="button"
                                onClick={() => handleDeleteDealComment(comment.id)}
                                className="p-1 rounded-md text-stone-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                                title="Eliminar nota (Solo Administradores)"
                              >
                                🗑️
                              </button>
                            )}
                          </div>
                        </div>

                        <p className="text-stone-700 whitespace-pre-wrap leading-relaxed pl-9">
                          {comment.text}
                        </p>
                      </div>
                    ))
                  ) : (
                    <div className="p-10 text-center bg-stone-50 rounded-2xl border border-dashed border-stone-200 text-stone-400 space-y-1.5">
                      <span className="text-3xl">💬</span>
                      <p className="text-xs font-semibold text-stone-600">No hay notas registradas en este evento.</p>
                      <p className="text-[11px] text-stone-400">
                        Los administradores pueden publicar instrucciones, acuerdos y notas operativas aquí.
                      </p>
                    </div>
                  )}
                </div>

                {/* Formulario de Nueva Nota */}
                <form onSubmit={handleAddDealComment} className="pt-3 border-t border-stone-200 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-stone-800">
                      Publicar Nueva Nota para el Ejecutivo
                    </label>
                    <span className="text-[11px] text-stone-500">
                      Autor: <strong>{currentUser?.name || 'Administrador'}</strong> ({currentUser?.email || 'admin@grupoorganico.com'})
                    </span>
                  </div>
                  <textarea
                    rows={3}
                    required
                    value={dealCommentText}
                    onChange={(e) => setDealCommentText(e.target.value)}
                    placeholder="Escribe una instrucción, ajuste de cotización, requerimiento del cliente o nota de cobranza..."
                    className="w-full border border-stone-300 rounded-xl p-3 text-xs text-stone-900 focus:ring-2 focus:ring-emerald-500 focus:outline-none resize-none"
                  />
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      className="px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs shadow-xs transition-all flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>Publicar Nota en Evento</span>
                      <span>➤</span>
                    </button>
                  </div>
                </form>
              </div>
            ) : (
              <>
                {/* Tarjetas Métricas Principales */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="bg-emerald-50/80 border border-emerald-200 rounded-2xl p-3.5 space-y-0.5">
                    <span className="text-[10px] uppercase font-bold text-emerald-800 tracking-wider block">
                      Valor Total
                    </span>
                    <div className="font-mono text-lg sm:text-xl font-extrabold text-emerald-950">
                      {formatCurrency(viewingDeal.totalValue, viewingDeal.currency)}
                    </div>
                    <span className="text-[10px] text-emerald-700 font-medium">Cotizado</span>
                  </div>

                  <div className="bg-amber-50/80 border border-amber-200 rounded-2xl p-3.5 space-y-0.5">
                    <span className="text-[10px] uppercase font-bold text-amber-800 tracking-wider block">
                      Room Nights
                    </span>
                    <div className="font-mono text-lg sm:text-xl font-extrabold text-amber-950">
                      {viewingDeal.roomNights} <span className="text-xs font-sans text-amber-800 font-normal">RN</span>
                    </div>
                    <span className="text-[10px] text-amber-700 font-medium">Hospedaje Grupal</span>
                  </div>

                  <div className="bg-blue-50/80 border border-blue-200 rounded-2xl p-3.5 space-y-0.5">
                    <span className="text-[10px] uppercase font-bold text-blue-800 tracking-wider block">
                      Asistentes
                    </span>
                    <div className="font-mono text-lg sm:text-xl font-extrabold text-blue-950">
                      {viewingDeal.attendeesCount || 'N/A'} <span className="text-xs font-sans text-blue-800 font-normal">pax</span>
                    </div>
                    <span className="text-[10px] text-blue-700 font-medium">Banquete / Evento</span>
                  </div>

                  <div className="bg-purple-50/80 border border-purple-200 rounded-2xl p-3.5 space-y-0.5">
                    <span className="text-[10px] uppercase font-bold text-purple-800 tracking-wider block">
                      Estancia
                    </span>
                    <div className="font-mono text-lg sm:text-xl font-extrabold text-purple-950">
                      {getStayNights(viewingDeal.checkInDate, viewingDeal.checkOutDate)} <span className="text-xs font-sans text-purple-800 font-normal">noches</span>
                    </div>
                    <span className="text-[10px] text-purple-700 font-medium">{formatDate(viewingDeal.checkInDate)}</span>
                  </div>
                </div>

                {/* Control de Anticipos y Estado Financiero */}
                <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-amber-950 flex items-center gap-1.5">
                      <span>💳</span> Resumen de Anticipos y Cobranza
                    </h4>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${viewingDeal.paymentStatus === 'liquidado'
                        ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                        : viewingDeal.paymentStatus === 'anticipo_pagado'
                          ? 'bg-amber-100 text-amber-800 border-amber-300'
                          : 'bg-rose-100 text-rose-800 border-rose-300'
                        }`}
                    >
                      {viewingDeal.paymentStatus === 'liquidado'
                        ? 'LIQUIDADO 100%'
                        : viewingDeal.paymentStatus === 'anticipo_pagado'
                          ? 'ANTICIPO ABONADO'
                          : 'PENDIENTE DE PAGO'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-1">
                    <div className="bg-white p-3 rounded-xl border border-amber-200/80">
                      <span className="text-[10px] text-stone-500 uppercase font-semibold block">Anticipo / Pago Recibido:</span>
                      <span className="font-mono text-base font-extrabold text-stone-900">
                        {formatCurrency(viewingDeal.paymentStatus === 'liquidado' ? viewingDeal.totalValue : (viewingDeal.depositAmount || 0), viewingDeal.currency)}
                      </span>
                    </div>

                    <div className="bg-white p-3 rounded-xl border border-amber-200/80">
                      <span className="text-[10px] text-stone-500 uppercase font-semibold block">Saldo Pendiente:</span>
                      <span className="font-mono text-base font-extrabold text-emerald-950">
                        {formatCurrency(viewingDeal.paymentStatus === 'liquidado' ? 0 : Math.max(0, viewingDeal.totalValue - (viewingDeal.depositAmount || 0)), viewingDeal.currency)}
                      </span>
                    </div>

                    <div className="bg-white p-3 rounded-xl border border-amber-200/80">
                      <span className="text-[10px] text-stone-500 uppercase font-semibold block">Fecha Límite de Liquidación:</span>
                      <span className="font-bold text-stone-900">
                        {viewingDeal.paymentDueDate ? formatDate(viewingDeal.paymentDueDate) : 'Sin fecha límite registrada'}
                      </span>
                    </div>
                  </div>

                  {viewingDeal.paymentStatus !== 'liquidado' && (
                    <div className="pt-2.5 mt-1 border-t border-amber-200/80 space-y-2">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-amber-900">
                        Acciones Rápidas de Pago (se suma al anticipo actual)
                      </div>
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                        <div className="flex items-center gap-1.5 flex-1">
                          <input
                            type="text"
                            inputMode="decimal"
                            value={quickPaymentInput}
                            onChange={(e) => setQuickPaymentInput(formatMoneyInput(e.target.value))}
                            onBlur={(e) => setQuickPaymentInput(formatMoneyInput(e.target.value, true))}
                            placeholder="Monto a abonar (ej. 50,000.00)"
                            className="w-full min-h-[40px] sm:min-h-0 border border-amber-300 rounded-xl px-3 py-1.5 text-xs font-mono font-bold text-stone-900 bg-white focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleQuickDeposit(viewingDeal, parseMoneyInput(quickPaymentInput))}
                            disabled={parseMoneyInput(quickPaymentInput) <= 0}
                            className="min-h-[40px] sm:min-h-0 px-3 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 disabled:opacity-40 text-white text-xs font-bold whitespace-nowrap cursor-pointer transition-colors"
                          >
                            + Abonar
                          </button>
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={() => handleQuickDeposit(viewingDeal, Math.round(viewingDeal.totalValue * 0.3))}
                            className="min-h-[40px] sm:min-h-0 px-2.5 py-1.5 rounded-xl bg-white hover:bg-amber-100 border border-amber-300 text-amber-950 text-[11px] font-bold cursor-pointer transition-colors"
                            title="Sumar 30% del valor total"
                          >
                            +30%
                          </button>
                          <button
                            type="button"
                            onClick={() => handleQuickDeposit(viewingDeal, Math.round(viewingDeal.totalValue * 0.5))}
                            className="min-h-[40px] sm:min-h-0 px-2.5 py-1.5 rounded-xl bg-white hover:bg-amber-100 border border-amber-300 text-amber-950 text-[11px] font-bold cursor-pointer transition-colors"
                            title="Sumar 50% del valor total"
                          >
                            +50%
                          </button>
                          <button
                            type="button"
                            onClick={() => handleQuickSettleDeal(viewingDeal)}
                            className="min-h-[40px] sm:min-h-0 px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer transition-colors shadow-2xs"
                          >
                            ✓ Liquidar 100%
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Aviso de conflicto si otro evento ya firmó contrato en el mismo espacio/fecha */}
                {viewingDeal.stage !== 'contratado' && viewingDeal.stage !== 'perdido' && (() => {
                  const contractedConflicts = findContractedConflicts(viewingDeal, calendarDeals);
                  if (contractedConflicts.length === 0) return null;
                  return (
                    <div className="bg-rose-50 border border-rose-300 rounded-2xl p-4 text-xs text-rose-900 space-y-1.5">
                      <div className="font-bold flex items-center gap-1.5 text-rose-950">
                        <span>⛔</span> Espacio ya contratado por otro evento
                      </div>
                      {contractedConflicts.map(({ contractedDeal, conflictingSpaces }) => (
                        <p key={contractedDeal.id} className="leading-snug">
                          El evento <strong>{contractedDeal.companyOrAgency}</strong> ({contractedDeal.code}) ya firmó contrato para{' '}
                          <strong>{conflictingSpaces.join(', ')}</strong> ({formatDate(contractedDeal.checkInDate)} al {formatDate(contractedDeal.checkOutDate)}). Esta cotización ya no puede realizarse en ese espacio y fecha.
                        </p>
                      ))}
                    </div>
                  );
                })()}

                {/* Fechas de Evento */}
                <div className="bg-stone-50 border border-stone-200 rounded-2xl p-4 space-y-2.5 text-xs">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span className="w-10 h-10 rounded-xl bg-white border border-stone-200 flex items-center justify-center text-lg shrink-0">
                        📅
                      </span>
                      <div>
                        <span className="font-bold text-stone-900 block text-sm">
                          {viewingDeal.isHourlyEvent
                            ? `${formatDate(viewingDeal.checkInDate)} (${viewingDeal.eventStartTime || '10:00'} – ${viewingDeal.eventEndTime || '16:00'} hrs)`
                            : `${formatDate(viewingDeal.checkInDate)} → ${formatDate(viewingDeal.checkOutDate)}`}
                        </span>
                        <span className="text-stone-500 text-[11px]">
                          {viewingDeal.isHourlyEvent
                            ? `Evento por horas en ${viewingDeal.hotelName}${viewingDeal.noRoomsRequired ? ' · Sin habitaciones' : ''}`
                            : `Bloqueo de calendario en ${viewingDeal.hotelName} (${getStayNights(viewingDeal.checkInDate, viewingDeal.checkOutDate)} noches de ocupación${viewingDeal.noRoomsRequired ? ' · Sin habitaciones' : ''})`}
                        </span>
                      </div>
                    </div>
                    <span className="text-[11px] font-mono px-3 py-1 rounded-full bg-stone-200/80 text-stone-800 font-bold self-start sm:self-auto">
                      {viewingDeal.isHourlyEvent
                        ? `Horario: ${viewingDeal.eventStartTime || '10:00'} – ${viewingDeal.eventEndTime || '16:00'} hrs`
                        : 'Check-in: 15:00 hrs · Check-out: 12:00 hrs'}
                    </span>
                  </div>

                  {viewingDeal.alternateDates && viewingDeal.alternateDates.length > 0 && (
                    <div className="pt-2 border-t border-stone-200 flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-stone-500 mr-1">
                        Otras fechas cotizadas:
                      </span>
                      {viewingDeal.alternateDates.map((alt) => (
                        <span
                          key={alt.id}
                          className="px-2.5 py-0.5 rounded-full bg-white border border-stone-300 text-stone-700 font-mono text-[10px] font-semibold"
                        >
                          {alt.isHourlyEvent
                            ? `${formatDate(alt.checkInDate)} (${alt.eventStartTime || '10:00'}–${alt.eventEndTime || '16:00'})`
                            : `${formatDate(alt.checkInDate)} → ${formatDate(alt.checkOutDate)}`}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Espacios Reservados Oficiales */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="font-bold text-stone-900 text-xs uppercase tracking-wider flex items-center gap-1.5">
                      <span>🏛️</span> Espacios Reservados del Hotel:
                    </h4>
                    <span className="text-[11px] font-bold text-emerald-800">
                      {viewingDeal.selectedSpaces?.length || 0} área(s) bloqueada(s)
                    </span>
                  </div>
                  {viewingDeal.selectedSpaces && viewingDeal.selectedSpaces.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {viewingDeal.selectedSpaces.map((sp, idx) => {
                        const spaceInfo = (HOTEL_SPACES[viewingDeal.hotelName] || []).find((s) => s.name === sp);
                        return (
                          <div key={idx} className="bg-emerald-50/70 border border-emerald-200/90 rounded-xl p-3 space-y-1">
                            <div className="flex items-center gap-1.5">
                              <span className="text-emerald-800 font-bold">✓</span>
                              <span className="font-bold text-emerald-950 text-xs">{sp}</span>
                            </div>
                            {spaceInfo && (
                              <p className="text-[11px] text-stone-600 leading-snug">
                                {spaceInfo.description}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-stone-400 text-xs italic bg-stone-50 p-3 rounded-xl border border-dashed border-stone-200">
                      Sin espacios específicos asignados (Aplica a toda la propiedad o por definir).
                    </p>
                  )}
                </div>

                {/* Desglose de Habitaciones Solicitadas */}
                {viewingDeal.requestedRooms && viewingDeal.requestedRooms.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h4 className="font-bold text-stone-900 text-xs uppercase tracking-wider flex items-center gap-1.5">
                        <span>🛏️</span> Habitaciones Solicitadas por Tipo:
                      </h4>
                      <span className="text-[11px] font-bold text-amber-800">
                        {viewingDeal.requestedRooms.reduce((acc, r) => acc + r.count, 0)} habitaciones totales
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                      {viewingDeal.requestedRooms.map((rm, idx) => {
                        const roomInfo = (HOTEL_ROOM_TYPES[viewingDeal.hotelName] || []).find((r) => r.name === rm.roomTypeName);
                        return (
                          <div key={idx} className="bg-amber-50/70 border border-amber-200/90 rounded-xl p-3 space-y-1">
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-amber-950 text-xs">{rm.roomTypeName}</span>
                              <span className="font-mono font-extrabold bg-amber-200/80 text-amber-900 px-2 py-0.5 rounded-md text-xs">
                                {rm.count}x
                              </span>
                            </div>
                            {roomInfo && (
                              <div className="text-[10px] text-stone-600">
                                Capacidad: <strong>{roomInfo.capacity}</strong>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Datos de Contacto y Ejecutivo */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-stone-50 border border-stone-200 rounded-2xl p-4 text-xs">
                  <div>
                    <span className="text-stone-500 font-medium block">Ejecutivo Comercial:</span>
                    <span className="font-bold text-stone-900 text-sm">{viewingDeal.assignedRep}</span>
                  </div>
                  <div>
                    <span className="text-stone-500 font-medium block">Correo de Contacto:</span>
                    {viewingDeal.contactEmail ? (
                      <a
                        href={`mailto:${viewingDeal.contactEmail}`}
                        className="font-bold text-emerald-700 hover:text-emerald-900 underline block truncate"
                      >
                        ✉️ {viewingDeal.contactEmail}
                      </a>
                    ) : (
                      <span className="text-stone-400">No especificado</span>
                    )}
                  </div>
                  <div>
                    <span className="text-stone-500 font-medium block">Teléfono / WhatsApp:</span>
                    {viewingDeal.contactPhone ? (
                      <a
                        href={`tel:${viewingDeal.contactPhone}`}
                        className="font-bold text-emerald-700 hover:text-emerald-900 underline block"
                      >
                        📞 {viewingDeal.contactPhone}
                      </a>
                    ) : (
                      <span className="text-stone-400">No especificado</span>
                    )}
                  </div>
                </div>

                {/* Lista de Requerimientos Interactiva para Palomear */}
                <div className="bg-emerald-50/50 border border-emerald-200/90 rounded-2xl p-4 sm:p-5 space-y-3.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-emerald-200/70 pb-3">
                    <div className="flex items-center gap-2">
                      <span className="text-xl">☑️</span>
                      <div>
                        <h4 className="font-bold text-stone-900 text-xs sm:text-sm uppercase tracking-wider">
                          Lista de Requerimientos del Evento
                        </h4>
                        <span className="text-[11px] text-stone-500">
                          Palomea cada requerimiento conforme se prepare o cumpla en el hotel
                        </span>
                      </div>
                    </div>

                    {viewingDeal.requirements && viewingDeal.requirements.length > 0 && (
                      <div className="flex items-center gap-2 self-start sm:self-auto">
                        <span
                          className={`px-3 py-1 rounded-full text-xs font-mono font-bold border ${viewingDeal.requirements.every((r) => r.completed)
                            ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                            : 'bg-amber-100 text-amber-800 border-amber-300'
                            }`}
                        >
                          {viewingDeal.requirements.filter((r) => r.completed).length} de {viewingDeal.requirements.length} cumplidos (
                          {calculateProgressPercent(
                            viewingDeal.requirements.filter((r) => r.completed).length,
                            viewingDeal.requirements.length
                          ).rounded}
                          %)
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Barra de Progreso Global de Requerimientos */}
                  {viewingDeal.requirements && viewingDeal.requirements.length > 0 && (
                    <div className="space-y-1">
                      <div className="h-2.5 w-full bg-stone-200 rounded-full overflow-hidden">
                        <div
                          className={`h-full transition-all duration-500 ${viewingDeal.requirements.every((r) => r.completed) ? 'bg-emerald-600' : 'bg-emerald-500'
                            }`}
                          style={{
                            width: `${Math.round(
                              (viewingDeal.requirements.filter((r) => r.completed).length / viewingDeal.requirements.length) * 100
                            )}%`
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Items de Requerimientos */}
                  <div className="space-y-2">
                    {viewingDeal.requirements && viewingDeal.requirements.length > 0 ? (
                      viewingDeal.requirements.map((req, idx) => (
                        <div
                          key={req.id}
                          className={`flex items-center justify-between gap-3 p-3 rounded-xl border transition-all ${req.completed
                            ? 'bg-emerald-50/80 border-emerald-200'
                            : 'bg-white border-stone-200 shadow-2xs hover:border-emerald-300'
                            }`}
                        >
                          <label className="flex items-center gap-3 flex-1 min-w-0 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={req.completed}
                              onChange={() => handleToggleDealRequirement(viewingDeal, req.id)}
                              className="h-4 w-4 accent-emerald-600 rounded cursor-pointer shrink-0"
                            />
                            <div className="flex items-center gap-2 min-w-0">
                              <span className={`text-[10px] font-mono px-1.5 py-0.2 rounded font-bold shrink-0 ${req.completed ? 'bg-emerald-200/80 text-emerald-900' : 'bg-stone-100 text-stone-600'
                                }`}>
                                #{idx + 1}
                              </span>
                              <span
                                className={`text-xs break-words leading-snug ${req.completed
                                  ? 'line-through text-stone-400 font-normal'
                                  : 'text-stone-900 font-semibold'
                                  }`}
                              >
                                {req.text}
                              </span>
                            </div>
                          </label>

                          <button
                            type="button"
                            onClick={() => handleDeleteRequirementFromViewingDeal(req.id)}
                            className="text-stone-300 hover:text-rose-600 p-1.5 rounded-lg transition-colors shrink-0"
                            title="Eliminar requerimiento"
                          >
                            🗑️
                          </button>
                        </div>
                      ))
                    ) : (
                      <div className="text-center py-4 text-xs text-stone-400 italic bg-white/70 rounded-xl border border-dashed border-stone-200">
                        No hay requerimientos específicos dados de alta en este evento.
                      </div>
                    )}
                  </div>

                  {/* Input rápido para agregar un requerimiento adicional sobre la marcha */}
                  <div className="flex gap-2 pt-1 border-t border-emerald-200/60">
                    <input
                      type="text"
                      value={viewingReqInput}
                      onChange={(e) => setViewingReqInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddRequirementToViewingDeal();
                        }
                      }}
                      placeholder="+ Agregar requerimiento rápido (ej. Proyector extra, Coffee break a las 16:00)..."
                      className="flex-1 border border-stone-300 rounded-xl px-3 py-2 text-stone-900 bg-white text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleAddRequirementToViewingDeal}
                      className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold transition-all shadow-2xs shrink-0 cursor-pointer"
                    >
                      + Agregar
                    </button>
                  </div>
                </div>

                {/* Minuto a Minuto */}
                {viewingDeal.timeline && viewingDeal.timeline.length > 0 && (
                  <div className="bg-blue-50/50 border border-blue-200 rounded-2xl p-4 space-y-2.5">
                    <h4 className="font-bold text-stone-900 text-xs uppercase tracking-wider flex items-center gap-1.5">
                      <span>⏱️</span> Minuto a Minuto ({viewingDeal.timeline.length})
                    </h4>
                    <div className="space-y-1.5">
                      {[...viewingDeal.timeline]
                        .sort((a, b) => a.startTime.localeCompare(b.startTime))
                        .map((tl) => (
                          <div
                            key={tl.id}
                            className="flex items-start gap-2.5 p-2.5 bg-white rounded-xl border border-stone-200 text-xs"
                          >
                            <span className="font-mono font-bold text-blue-800 bg-blue-50 px-2 py-0.5 rounded border border-blue-200 shrink-0 mt-0.5">
                              {tl.startTime} – {tl.endTime}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="font-semibold text-stone-900 break-words">{tl.activity}</div>
                              {tl.description && (
                                <p className="text-[11px] text-stone-600 mt-0.5 whitespace-pre-wrap break-words leading-relaxed">
                                  {tl.description}
                                </p>
                              )}
                            </div>
                          </div>
                        ))}
                    </div>
                  </div>
                )}

                {/* Notas Generales Adicionales */}
                {viewingDeal.notes && (
                  <div className="space-y-1.5">
                    <h4 className="font-bold text-stone-900 text-xs uppercase tracking-wider flex items-center gap-1.5">
                      <span>📝</span> Notas y Observaciones Adicionales:
                    </h4>
                    <div className="bg-white p-4 rounded-2xl border border-stone-200 text-stone-700 text-xs leading-relaxed whitespace-pre-wrap">
                      {viewingDeal.notes}
                    </div>
                  </div>
                )}

                {/* Contrato Firmado adjunto */}
                {viewingDeal.contractUrl && (
                  <div className="bg-emerald-50/90 border border-emerald-300 rounded-2xl p-3.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-lg">📄</span>
                      <div className="min-w-0">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-800 block">
                          Contrato Firmado
                        </span>
                        <span className="text-xs font-semibold text-stone-800 truncate block">
                          {viewingDeal.contractFileName || 'Documento adjunto'}
                        </span>
                      </div>
                    </div>
                    <a
                      href={safeExternalUrl(viewingDeal.contractUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3.5 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shrink-0 shadow-2xs"
                    >
                      Ver Contrato ↗
                    </a>
                  </div>
                )}

                {/* Fase y Control de Pipeline */}
                <div className="space-y-2 pt-2 border-t border-stone-200">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-stone-800 uppercase tracking-wider">
                      Etapa en el Pipeline Comercial:
                    </span>
                    <span className="text-stone-500">Cambia la fase directamente:</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                    {STAGES.map((s) => {
                      const isCurrent = viewingDeal.stage === s.id;
                      return (
                        <button
                          key={s.id}
                          onClick={() => {
                            requestStageChange(viewingDeal, s.id);
                          }}
                          className={`px-2 py-1.5 rounded-xl text-[11px] font-bold border transition-all text-center flex items-center justify-center gap-1 ${isCurrent
                            ? 'bg-emerald-800 text-white border-emerald-900 shadow-xs'
                            : 'bg-stone-50 hover:bg-stone-100 text-stone-700 border-stone-200'
                            }`}
                        >
                          <span className={`w-2 h-2 rounded-full ${s.colorDot}`} />
                          <span className="truncate">{s.title.split(' ')[0]}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            {/* Acciones del Footer */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 border-t border-stone-200">
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => {
                    const d = viewingDeal;
                    setViewingDeal(null);
                    openEditModal(d);
                  }}
                  className="flex-1 sm:flex-initial px-4 py-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-900 text-xs font-bold transition-all flex items-center justify-center gap-1.5 shadow-2xs"
                >
                  <span>✏️</span> Editar Información Completa
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const d = viewingDeal;
                    setViewingDeal(null);
                    setDealToDelete(d);
                  }}
                  className="px-3.5 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold transition-all flex items-center justify-center gap-1"
                  title="Eliminar este evento"
                >
                  <span>🗑️</span> Eliminar
                </button>
              </div>

              <button
                type="button"
                onClick={() => setViewingDeal(null)}
                className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold transition-all shadow-xs"
              >
                Cerrar Ficha
              </button>
            </div>
          </div>
        </div>
      )}
      {/* MODAL RÁPIDO PARA ADJUNTAR CONTRATO FIRMADO AL MOVER TARJETA */}
      {pendingContractDeal && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-stone-200 w-full max-w-md p-5 sm:p-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-4">
            <div className="flex items-start justify-between border-b border-stone-200 pb-3">
              <div>
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                  Contrato Firmado
                </span>
                <h3 className="font-editorial text-xl font-bold text-stone-900 mt-1">
                  {pendingContractDeal.companyOrAgency}
                </h3>
                <p className="text-xs text-stone-500">
                  Sube el PDF, imagen o pega el enlace del contrato firmado.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPendingContractDeal(null)}
                className="text-stone-400 hover:text-stone-700 text-lg cursor-pointer"
              >
                ✕
              </button>
            </div>

            {(() => {
              const allDateOptions = getDealAllDateRanges(pendingContractDeal);
              const selectedRange = allDateOptions.find((r) => r.id === pendingContractDateId) || allDateOptions[0];
              const conflictsForSelected = findContractedConflicts(pendingContractDeal, calendarDeals, selectedRange);
              const roomCapacityError = validateContractedRoomCapacity(
                pendingContractDeal,
                HOTEL_ROOM_TYPES[pendingContractDeal.hotelName] || [],
                calendarDeals,
                selectedRange
              );
              const isBlockedByContract = conflictsForSelected.length > 0 || Boolean(roomCapacityError);

              const finalizeContract = (withAttachment: boolean) => {
                if (isBlockedByContract) return;
                const updated: HotelDeal = {
                  ...pendingContractDeal,
                  stage: 'contratado',
                  checkInDate: selectedRange.checkInDate,
                  checkOutDate: selectedRange.isHourlyEvent ? selectedRange.checkInDate : selectedRange.checkOutDate,
                  isHourlyEvent: selectedRange.isHourlyEvent,
                  eventStartTime: selectedRange.isHourlyEvent ? selectedRange.eventStartTime : undefined,
                  eventEndTime: selectedRange.isHourlyEvent ? selectedRange.eventEndTime : undefined,
                  alternateDates: [],
                  ...(withAttachment
                    ? {
                      contractUrl: pendingContractUrl.trim(),
                      contractFileName: pendingContractFileName.trim() || undefined
                    }
                    : {})
                };
                onUpdateDeal(updated);
                notifyQuotedConflictsOnContract(updated);
                if (viewingDeal && viewingDeal.id === updated.id) {
                  setViewingDeal(updated);
                }
                setPendingContractDeal(null);
              };

              return (
                <>
                  {allDateOptions.length > 1 && (
                    <div className="space-y-1.5 text-xs bg-stone-50 p-3 rounded-xl border border-stone-200">
                      <label className="block font-bold text-stone-800">
                        📅 Elige la fecha definitiva que se contrató:
                      </label>
                      <div className="space-y-1.5">
                        {allDateOptions.map((opt, idx) => (
                          <label
                            key={opt.id}
                            className={`flex items-center gap-2 p-2 rounded-lg border cursor-pointer ${selectedRange.id === opt.id
                              ? 'bg-emerald-50 border-emerald-400 text-emerald-950 font-bold'
                              : 'bg-white border-stone-200 text-stone-700'
                              }`}
                          >
                            <input
                              type="radio"
                              name="contract-date-choice"
                              checked={selectedRange.id === opt.id}
                              onChange={() => setPendingContractDateId(opt.id)}
                              className="accent-emerald-700"
                            />
                            <span>
                              Opción {idx + 1}:{' '}
                              {opt.isHourlyEvent
                                ? `${formatDate(opt.checkInDate)} (${opt.eventStartTime || '10:00'}–${opt.eventEndTime || '16:00'} hrs)`
                                : `${formatDate(opt.checkInDate)} al ${formatDate(opt.checkOutDate)}`}
                            </span>
                          </label>
                        ))}
                      </div>
                    </div>
                  )}

                  {isBlockedByContract && (
                    <div className="text-xs font-semibold text-rose-900 bg-rose-50 border border-rose-300 rounded-xl px-3 py-2.5 space-y-1">
                      {conflictsForSelected.length > 0 && (
                        <div>
                          ⛔ No puedes firmar esta fecha: el espacio{' '}
                          <strong>{conflictsForSelected[0].conflictingSpaces.join(', ')}</strong> ya tiene contrato firmado con{' '}
                          <strong>{conflictsForSelected[0].contractedDeal.companyOrAgency}</strong> ({conflictsForSelected[0].contractedDeal.code}).
                        </div>
                      )}
                      {roomCapacityError && <div>⛔ {roomCapacityError}</div>}
                    </div>
                  )}

                  {contractUploadError && !isBlockedByContract && (
                    <div className="text-xs font-semibold text-rose-800 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                      ⚠️ {contractUploadError}
                    </div>
                  )}

                  <div className="space-y-3 text-xs">
                    <label className="cursor-pointer bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-900 font-bold py-3 px-4 rounded-xl flex items-center justify-center gap-2 transition-colors">
                      <span>
                        {isUploadingContract
                          ? '⏳ Subiendo archivo...'
                          : pendingContractFileName
                            ? `✓ ${pendingContractFileName}`
                            : '📎 Subir PDF o Imagen del Contrato'}
                      </span>
                      <input
                        type="file"
                        accept="application/pdf,image/*"
                        disabled={isUploadingContract}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) {
                            uploadContractFile(f, (url, name) => {
                              setPendingContractUrl(url);
                              setPendingContractFileName(name);
                            });
                          }
                        }}
                        className="hidden"
                      />
                    </label>

                    <div>
                      <label className="block text-stone-700 font-bold mb-1">
                        O pega el enlace del contrato
                      </label>
                      <input
                        type="url"
                        placeholder="https://drive.google.com/..."
                        value={pendingContractUrl}
                        onChange={(e) => {
                          setPendingContractUrl(e.target.value);
                          if (!e.target.value) setPendingContractFileName('');
                        }}
                        className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-stone-200 text-xs">
                    <button
                      type="button"
                      disabled={isBlockedByContract}
                      onClick={() => finalizeContract(false)}
                      className="px-3 py-2 rounded-xl text-stone-600 hover:bg-stone-100 disabled:opacity-40 font-semibold cursor-pointer"
                    >
                      Mover sin adjuntar
                    </button>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPendingContractDeal(null)}
                        className="px-3.5 py-2 rounded-xl border border-stone-200 text-stone-700 hover:bg-stone-50 font-semibold cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        disabled={isUploadingContract || isBlockedByContract || !pendingContractUrl.trim()}
                        onClick={() => finalizeContract(true)}
                        className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 text-white font-bold shadow-xs cursor-pointer"
                      >
                        Guardar y Firmar
                      </button>
                    </div>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* MODAL DE ORDEN DE SERVICIO IMPRIMIBLE EN PDF */}
      {quotationDeal && (
        <QuotationPrintModal
          deal={quotationDeal}
          onClose={() => setQuotationDeal(null)}
          onUpdateDeal={onUpdateDeal}
        />
      )}

      {/* MODAL CREAR NUEVA TAREA COMERCIAL */}
      {isTaskModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl max-w-xl w-full max-h-[92dvh] sm:max-h-[90vh] pb-[max(1rem,env(safe-area-inset-bottom))] overflow-y-auto overflow-x-hidden overscroll-contain shadow-2xl border border-stone-200">
            <div className="p-6 border-b border-stone-200 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-stone-900">📌 Nueva Tarea Comercial</h3>
                <p className="text-xs text-stone-500">Asigna tareas operativas o de seguimiento comercial al equipo</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setTaskModalError(null);
                  setIsTaskModalOpen(false);
                }}
                className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-500 flex items-center justify-center text-sm font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateTask} className="p-6 space-y-4 text-xs">
              {taskModalError && (
                <div className="p-3.5 bg-rose-50 border border-rose-300 rounded-2xl text-rose-900 flex items-start gap-2.5">
                  <span className="text-base shrink-0">⚠️</span>
                  <div className="space-y-0.5">
                    <p className="font-bold">Restricción Operativa</p>
                    <p>{taskModalError}</p>
                  </div>
                </div>
              )}

              {/* Título de la tarea */}
              <div>
                <label className="block text-stone-700 font-bold mb-1">Título o Requerimiento *</label>
                <input
                  type="text"
                  required
                  value={taskTitle}
                  onChange={(e) => {
                    setTaskTitle(e.target.value);
                    setTaskModalError(null);
                  }}
                  placeholder="Ej: Enviar propuesta formal de menú para Boda Morales"
                  className="w-full border border-stone-300 rounded-xl px-3 py-2.5 text-stone-900 font-semibold focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                />
              </div>

              {/* Hotel & Prioridad */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-stone-700 font-bold mb-1">Hotel</label>
                  <select
                    value={taskHotel}
                    onChange={(e) => setTaskHotel(e.target.value)}
                    className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 bg-white focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  >
                    {HOTEL_PROPERTIES.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-stone-700 font-bold mb-1">Prioridad</label>
                  <select
                    value={taskPriority}
                    onChange={(e) => setTaskPriority(e.target.value as 'urgente' | 'alta' | 'media')}
                    className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 bg-white focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  >
                    <option value="urgente">🔴 Urgente</option>
                    <option value="alta">⚡ Alta</option>
                    <option value="media">🔵 Media</option>
                  </select>
                </div>
              </div>

              {/* Asignado a */}
              <div>
                <label className="block text-stone-700 font-bold mb-1">Responsable Asignado *</label>
                {combinedTeamList.length > 0 ? (
                  <select
                    value={taskAssignedEmail}
                    onChange={(e) => {
                      const found = combinedTeamList.find((m) => m.email.toLowerCase() === e.target.value.toLowerCase());
                      if (found) {
                        setTaskAssignedEmail(found.email);
                        setTaskAssignedTo(found.name);
                      } else {
                        setTaskAssignedEmail('');
                        setTaskAssignedTo('');
                      }
                      setTaskModalError(null);
                    }}
                    className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 bg-white focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  >
                    <option value="">-- Seleccionar Responsable --</option>
                    {combinedTeamList.map((m) => (
                      <option key={m.email} value={m.email}>
                        {m.name} ({m.role})
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={taskAssignedTo}
                    onChange={(e) => {
                      setTaskAssignedTo(e.target.value);
                      setTaskModalError(null);
                    }}
                    placeholder={currentUser?.name || 'Nombre del responsable'}
                    className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 bg-white focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  />
                )}
              </div>

              {/* Evento Vinculado (Opcional) */}
              <div>
                <label className="block text-stone-700 font-bold mb-1">Vincular a Evento / Cotización (Opcional)</label>
                <select
                  value={taskDealId}
                  onChange={(e) => setTaskDealId(e.target.value)}
                  className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 bg-white focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                >
                  <option value="">-- Ninguno / Tarea General --</option>
                  {deals.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.code} · {d.companyOrAgency || d.clientName} ({d.hotelName})
                    </option>
                  ))}
                </select>
              </div>

              {/* Fecha Límite */}
              <div>
                <label className="block text-stone-700 font-bold mb-1">Fecha Límite de Entrega</label>
                <input
                  type="date"
                  value={taskDueDate}
                  onChange={(e) => setTaskDueDate(e.target.value)}
                  className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 bg-white focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                />
              </div>

              {/* Descripción */}
              <div>
                <label className="block text-stone-700 font-bold mb-1">Descripción / Instrucciones</label>
                <textarea
                  rows={3}
                  value={taskDescription}
                  onChange={(e) => setTaskDescription(e.target.value)}
                  placeholder="Detalles sobre lo que se requiere realizar, teléfonos o especificaciones..."
                  className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-4 border-t border-stone-200">
                <button
                  type="button"
                  onClick={() => setIsTaskModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-stone-300 hover:bg-stone-100 text-stone-700 font-bold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold shadow-xs transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  <span>Guardar y Asignar Tarea</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL VER DETALLE, EDITAR Y COMENTARIOS DE TAREA COMERCIAL */}
      {viewingTask && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl max-w-2xl w-full max-h-[92dvh] sm:max-h-[90vh] pb-[max(1rem,env(safe-area-inset-bottom))] overflow-y-auto overflow-x-hidden overscroll-contain shadow-2xl border border-stone-200 flex flex-col">
            {/* Header */}
            <div className="p-6 border-b border-stone-200 flex items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded-md bg-stone-100 text-stone-700 border border-stone-200">
                    {viewingTask.code}
                  </span>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${COMMERCIAL_TASK_STAGES.find((s) => s.id === viewingTask.stage)?.bgBadge || 'bg-stone-100 text-stone-800'
                    }`}>
                    {COMMERCIAL_TASK_STAGES.find((s) => s.id === viewingTask.stage)?.title || viewingTask.stage}
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                    🏨 {viewingTask.hotelTarget}
                  </span>
                </div>
                <h3 className="text-lg font-bold text-stone-900 leading-snug">{viewingTask.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setViewingTask(null)}
                className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-500 flex items-center justify-center text-sm font-bold cursor-pointer shrink-0"
              >
                ✕
              </button>
            </div>

            {/* Tabs */}
            <div className="px-6 pt-3 border-b border-stone-200 flex items-center gap-2 text-xs font-bold">
              <button
                type="button"
                onClick={() => setViewingTaskTab('info')}
                className={`pb-2.5 px-3 border-b-2 transition-all cursor-pointer ${viewingTaskTab === 'info'
                  ? 'border-emerald-700 text-emerald-900'
                  : 'border-transparent text-stone-500 hover:text-stone-800'
                  }`}
              >
                📋 Información de la Tarea
              </button>
              <button
                type="button"
                onClick={() => setViewingTaskTab('comments')}
                className={`pb-2.5 px-3 border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${viewingTaskTab === 'comments'
                  ? 'border-emerald-700 text-emerald-900'
                  : 'border-transparent text-stone-500 hover:text-stone-800'
                  }`}
              >
                <span>💬 Notas & Comentarios</span>
                <span className="px-1.5 py-0.2 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-mono">
                  {(viewingTask.comments || []).length}
                </span>
              </button>
            </div>

            {/* Body */}
            <div className="p-6 flex-1 overflow-y-auto space-y-4 text-xs">
              {viewingTaskTab === 'info' ? (
                <>
                  {!isEditingTaskInfo ? (
                    <div className="space-y-4">
                      {/* Grid de atributos */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 bg-stone-50 p-4 rounded-2xl border border-stone-200">
                        <div>
                          <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">Responsable</span>
                          <span className="font-bold text-stone-900 text-sm">{viewingTask.assignedTo}</span>
                          {viewingTask.assignedEmail && (
                            <span className="block text-stone-500 text-[11px] font-mono">{viewingTask.assignedEmail}</span>
                          )}
                        </div>
                        <div>
                          <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">Prioridad</span>
                          <span className="font-bold text-stone-900">
                            {viewingTask.priority === 'urgente' ? '🔴 Urgente' : viewingTask.priority === 'alta' ? '⚡ Alta' : '🔵 Media'}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">Fecha Límite</span>
                          <span className="font-mono font-bold text-stone-800">{viewingTask.dueDate || 'Sin definir'}</span>
                        </div>
                        <div>
                          <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">Fase Actual</span>
                          <select
                            value={viewingTask.stage}
                            onChange={(e) => {
                              const nextStage = e.target.value as CommercialTaskStage;
                              if (onUpdateCommercialTaskStage) {
                                onUpdateCommercialTaskStage(viewingTask.id, nextStage);
                              }
                              setViewingTask({ ...viewingTask, stage: nextStage });
                            }}
                            className="mt-1 border border-stone-300 rounded-lg px-2.5 py-1 text-xs font-semibold bg-white text-stone-900"
                          >
                            {COMMERCIAL_TASK_STAGES.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.icon} {s.title}
                              </option>
                            ))}
                          </select>
                        </div>
                        {viewingTask.dealTitle && (
                          <div className="sm:col-span-2">
                            <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">Evento Vinculado</span>
                            <span className="font-semibold text-indigo-800 bg-indigo-50 px-2.5 py-1 rounded-lg border border-indigo-200/80 inline-block mt-0.5">
                              🔗 {viewingTask.dealTitle}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Descripción */}
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-stone-700 uppercase tracking-wider block">
                          Descripción / Instrucciones
                        </label>
                        <div className="bg-stone-50 p-4 rounded-2xl border border-stone-200 text-stone-800 whitespace-pre-wrap leading-relaxed">
                          {viewingTask.description || 'Sin instrucciones adicionales.'}
                        </div>
                      </div>

                      {/* Footer Actions */}
                      <div className="flex items-center justify-between pt-3 border-t border-stone-200">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setIsEditingTaskInfo(true)}
                            className="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-900 font-bold border border-emerald-300 flex items-center gap-1.5 cursor-pointer shadow-2xs"
                          >
                            <span>✏️</span> Editar Tarea
                          </button>
                          {isCurrentUserAdmin && onDeleteCommercialTask && (
                            <button
                              type="button"
                              onClick={() => {
                                if (confirm(`¿Deseas eliminar definitivamente la tarea "${viewingTask.title}"?`)) {
                                  onDeleteCommercialTask(viewingTask.id);
                                  setViewingTask(null);
                                }
                              }}
                              className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold border border-rose-200 flex items-center gap-1 cursor-pointer"
                              title="Solo administradores pueden eliminar tareas"
                            >
                              <span>🗑️</span> Eliminar
                            </button>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setViewingTask(null)}
                          className="px-5 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white font-bold cursor-pointer"
                        >
                          Cerrar
                        </button>
                      </div>
                    </div>
                  ) : (
                    /* MODO EDICIÓN */
                    <div className="space-y-3">
                      <div>
                        <label className="block text-stone-700 font-bold mb-1">Título</label>
                        <input
                          type="text"
                          value={editTaskTitle}
                          onChange={(e) => setEditTaskTitle(e.target.value)}
                          className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 font-bold"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-stone-700 font-bold mb-1">Hotel</label>
                          <select
                            value={editTaskHotel}
                            onChange={(e) => setEditTaskHotel(e.target.value)}
                            className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 bg-white"
                          >
                            {HOTEL_PROPERTIES.map((h) => (
                              <option key={h} value={h}>
                                {h}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-stone-700 font-bold mb-1">Prioridad</label>
                          <select
                            value={editTaskPriority}
                            onChange={(e) => setEditTaskPriority(e.target.value as 'urgente' | 'alta' | 'media')}
                            className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 bg-white"
                          >
                            <option value="urgente">🔴 Urgente</option>
                            <option value="alta">⚡ Alta</option>
                            <option value="media">🔵 Media</option>
                          </select>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-stone-700 font-bold mb-1">Fase / Estado</label>
                          <select
                            value={editTaskStage}
                            onChange={(e) => setEditTaskStage(e.target.value as CommercialTaskStage)}
                            className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 bg-white"
                          >
                            {COMMERCIAL_TASK_STAGES.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.title}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-stone-700 font-bold mb-1">Fecha Límite</label>
                          <input
                            type="date"
                            value={editTaskDueDate}
                            onChange={(e) => setEditTaskDueDate(e.target.value)}
                            className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900 bg-white"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-stone-700 font-bold mb-1">Descripción</label>
                        <textarea
                          rows={4}
                          value={editTaskDescription}
                          onChange={(e) => setEditTaskDescription(e.target.value)}
                          className="w-full border border-stone-300 rounded-xl px-3 py-2 text-stone-900"
                        />
                      </div>
                      <div className="flex items-center justify-end gap-2 pt-3 border-t border-stone-200">
                        <button
                          type="button"
                          onClick={() => setIsEditingTaskInfo(false)}
                          className="px-4 py-2 rounded-xl border border-stone-300 hover:bg-stone-100 text-stone-700 font-bold cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={handleSaveTaskInfo}
                          className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer shadow-xs"
                        >
                          Guardar Cambios
                        </button>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                /* TAB COMENTARIOS Y NOTAS */
                <div className="space-y-4">
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl text-[11px] text-amber-950 flex items-start gap-2.5">
                    <span className="text-base shrink-0">🛡️</span>
                    <div className="space-y-0.5">
                      <p className="font-bold">Control de Auditoría y Comentarios</p>
                      <p>
                        Puedes añadir notas de seguimiento a esta tarea. Por política de seguridad,{' '}
                        <strong>solo los administradores autorizados pueden eliminar notas</strong>.
                      </p>
                    </div>
                  </div>

                  {/* Lista de Comentarios */}
                  <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                    {(viewingTask.comments || []).length > 0 ? (
                      (viewingTask.comments || []).map((comment) => (
                        <div
                          key={comment.id}
                          className="p-3.5 bg-stone-50 rounded-2xl border border-stone-200 text-xs space-y-1.5 shadow-2xs"
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <div className="w-6 h-6 rounded-full bg-slate-800 text-white text-[9px] font-bold flex items-center justify-center">
                                {comment.authorName ? comment.authorName.slice(0, 2).toUpperCase() : 'US'}
                              </div>
                              <span className="font-bold text-stone-900">{comment.authorName}</span>
                              <span className="text-[10px] text-stone-400 font-mono">· {comment.createdAt}</span>
                            </div>

                            {/* Solo administradores pueden borrar notas */}
                            {isCurrentUserAdmin && (
                              <button
                                type="button"
                                onClick={() => handleDeleteTaskComment(comment.id)}
                                className="text-stone-400 hover:text-rose-600 p-1 text-xs transition-colors cursor-pointer"
                                title="Eliminar nota (Solo Administradores)"
                              >
                                🗑️
                              </button>
                            )}
                          </div>
                          <p className="text-stone-800 pl-8 whitespace-pre-wrap leading-relaxed">{comment.text}</p>
                        </div>
                      ))
                    ) : (
                      <div className="p-8 text-center text-stone-400 bg-stone-50 rounded-2xl border-2 border-dashed border-stone-200">
                        <span className="text-xl block mb-1">💬</span>
                        No hay comentarios registrados aún en esta tarea.
                      </div>
                    )}
                  </div>

                  {/* Formulario Agregar Comentario */}
                  <form onSubmit={handleAddTaskComment} className="space-y-2 pt-2 border-t border-stone-200">
                    <label className="text-[11px] font-bold text-stone-700 block">
                      Añadir Comentario o Nota de Seguimiento:
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={taskCommentText}
                        onChange={(e) => setTaskCommentText(e.target.value)}
                        placeholder="Escribe un comentario o actualización..."
                        className="flex-1 border border-stone-300 rounded-xl px-3 py-2 text-stone-900 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={!taskCommentText.trim()}
                        className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold transition-all disabled:opacity-40 cursor-pointer shadow-xs shrink-0"
                      >
                        Enviar
                      </button>
                    </div>
                  </form>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
