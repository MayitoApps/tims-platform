import { describe, it, expect } from 'vitest';
import {
  doDealDateRangesOverlap,
  findContractedConflicts,
  getRemainingRoomsForHotelDate,
  validateContractedRoomCapacity,
  isSharedRestaurantSpace
} from '../utils';
import { HOTEL_ROOM_TYPES } from '../initial-data';
import { HotelDeal } from '../types';

function makeDeal(overrides: Partial<HotelDeal> = {}): HotelDeal {
  return {
    id: 'deal-1',
    code: 'RFP-0001',
    clientName: 'Cliente Prueba',
    companyOrAgency: 'Empresa Prueba',
    hotelName: 'Orgánico Ajusco',
    selectedSpaces: ['Salón Victoria'],
    category: 'empresarial',
    stage: 'contratado',
    totalValue: 100000,
    currency: 'MXN',
    roomNights: 10,
    checkInDate: '2026-12-10',
    checkOutDate: '2026-12-12',
    assignedRep: 'Alejandra Ocaña',
    notes: '',
    createdAt: '2026-12-01',
    ...overrides
  };
}

describe('doDealDateRangesOverlap', () => {
  it('permite eventos consecutivos cuando uno termina el mismo día que otro empieza', () => {
    const a = { id: 'a', checkInDate: '2026-12-10', checkOutDate: '2026-12-12' };
    const b = { id: 'b', checkInDate: '2026-12-12', checkOutDate: '2026-12-14' };
    expect(doDealDateRangesOverlap(a, b)).toBe(false);
    expect(doDealDateRangesOverlap(b, a)).toBe(false);
  });

  it('detecta traslape cuando dos eventos comparten noches', () => {
    const a = { id: 'a', checkInDate: '2026-12-10', checkOutDate: '2026-12-13' };
    const b = { id: 'b', checkInDate: '2026-12-12', checkOutDate: '2026-12-14' };
    expect(doDealDateRangesOverlap(a, b)).toBe(true);
  });

  it('permite dos eventos por horas en el mismo día si sus horarios no se empalman', () => {
    const a = { id: 'a', checkInDate: '2026-12-15', checkOutDate: '2026-12-15', isHourlyEvent: true, eventStartTime: '09:00', eventEndTime: '12:00' };
    const b = { id: 'b', checkInDate: '2026-12-15', checkOutDate: '2026-12-15', isHourlyEvent: true, eventStartTime: '12:00', eventEndTime: '16:00' };
    expect(doDealDateRangesOverlap(a, b)).toBe(false);
  });

  it('detecta traslape en eventos por horas cuando los horarios se cruzan', () => {
    const a = { id: 'a', checkInDate: '2026-12-15', checkOutDate: '2026-12-15', isHourlyEvent: true, eventStartTime: '10:00', eventEndTime: '14:00' };
    const b = { id: 'b', checkInDate: '2026-12-15', checkOutDate: '2026-12-15', isHourlyEvent: true, eventStartTime: '13:00', eventEndTime: '17:00' };
    expect(doDealDateRangesOverlap(a, b)).toBe(true);
  });
});

describe('isSharedRestaurantSpace y findContractedConflicts', () => {
  it('identifica correctamente los restaurantes compartidos', () => {
    expect(isSharedRestaurantSpace('Restaurante Don Petro')).toBe(true);
    expect(isSharedRestaurantSpace('Restaurante El Muelle')).toBe(true);
    expect(isSharedRestaurantSpace('Salón Victoria')).toBe(false);
  });

  it('bloquea salones exclusivos cuando otro evento contratado ya los ocupa en las mismas fechas', () => {
    const existing = makeDeal({ id: 'deal-a', selectedSpaces: ['Salón Victoria'] });
    const incoming = makeDeal({ id: 'deal-b', stage: 'negociacion', selectedSpaces: ['Salón Victoria'] });
    const conflicts = findContractedConflicts(incoming, [existing]);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].conflictingSpaces).toEqual(['Salón Victoria']);
  });

  it('NO bloquea restaurantes compartidos entre dos eventos el mismo día', () => {
    const existing = makeDeal({ id: 'deal-a', selectedSpaces: ['Restaurante Don Petro'] });
    const incoming = makeDeal({ id: 'deal-b', selectedSpaces: ['Restaurante Don Petro'] });
    expect(findContractedConflicts(incoming, [existing])).toHaveLength(0);
  });

  it('NO bloquea eventos consecutivos (check-out == check-in) en el mismo salón', () => {
    const existing = makeDeal({ id: 'deal-a', checkInDate: '2026-12-10', checkOutDate: '2026-12-12', selectedSpaces: ['Salón Victoria'] });
    const incoming = makeDeal({ id: 'deal-b', checkInDate: '2026-12-12', checkOutDate: '2026-12-14', selectedSpaces: ['Salón Victoria'] });
    expect(findContractedConflicts(incoming, [existing])).toHaveLength(0);
  });
});

describe('getRemainingRoomsForHotelDate y validateContractedRoomCapacity', () => {
  const ajuscoRooms = HOTEL_ROOM_TYPES['Orgánico Ajusco'];

  it('descuenta habitaciones de eventos contratados y libera el día de check-out', () => {
    const bookedDeal = makeDeal({
      id: 'deal-a',
      checkInDate: '2026-12-10',
      checkOutDate: '2026-12-12',
      requestedRooms: [{ roomTypeName: 'Mini estándar', count: 2 }]
    });

    const during = getRemainingRoomsForHotelDate('Orgánico Ajusco', '2026-12-11', '2026-12-12', ajuscoRooms, [bookedDeal]);
    expect(during['Mini estándar'].available).toBe(0);

    const onCheckout = getRemainingRoomsForHotelDate('Orgánico Ajusco', '2026-12-12', '2026-12-14', ajuscoRooms, [bookedDeal]);
    expect(onCheckout['Mini estándar'].available).toBe(2);
  });

  it('rechaza contratar más habitaciones que el inventario disponible', () => {
    const existing = makeDeal({
      id: 'deal-a',
      requestedRooms: [{ roomTypeName: 'Mini estándar', count: 1 }]
    });
    const overbooked = makeDeal({
      id: 'deal-b',
      selectedSpaces: ['Auditorio Isaura'],
      requestedRooms: [{ roomTypeName: 'Mini estándar', count: 2 }]
    });

    const error = validateContractedRoomCapacity(overbooked, ajuscoRooms, [existing]);
    expect(error).toContain('Mini estándar');
  });

  it('omite validación de habitaciones cuando noRoomsRequired es true', () => {
    const noRoomDeal = makeDeal({
      id: 'deal-c',
      noRoomsRequired: true,
      requestedRooms: [{ roomTypeName: 'Mini estándar', count: 99 }]
    });
    expect(validateContractedRoomCapacity(noRoomDeal, ajuscoRooms, [])).toBeNull();
  });
});
