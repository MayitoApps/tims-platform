import { NextResponse } from 'next/server';
import { getDb, ensureTables, mapRowToDeal } from '@/lib/db';
import { INITIAL_DEALS, HOTEL_ROOM_TYPES } from '@/lib/initial-data';
import { HotelDeal, TEAM_USERS_DIRECTORY, isUserAdmin, matchesUserIdentity } from '@/lib/types';
import { requireAuthSession, NO_STORE_HEADERS } from '@/lib/auth';
import { findContractedConflicts, validateContractedRoomCapacity } from '@/lib/utils';


export async function GET() {
  const auth = await requireAuthSession();
  if (auth.errorResponse) return auth.errorResponse;
  const { session } = auth;

  const sql = getDb();

  // If no DB is connected, fallback gracefully to initial deals
  if (!sql) {
    return NextResponse.json(
      { source: 'local', deals: INITIAL_DEALS },
      { headers: NO_STORE_HEADERS }
    );
  }

  try {
    await ensureTables();
    const rows = await sql`
      SELECT * FROM hotel_deals
      ORDER BY check_in_date ASC, created_at DESC;
    `;

    let deals = rows.map(mapRowToDeal);

    // Todos ven los eventos apartados en el calendario, pero usuarios normales
    // no reciben datos confidenciales (contacto, montos, facturas, notas) de otros compañeros.
    if (!isUserAdmin(session)) {
      deals = deals.map((d) => {
        const isOwn = matchesUserIdentity(session, d.assignedEmail, d.assignedRep);
        if (isOwn) return d;
        return {
          ...d,
          clientName: 'Evento Reservado',
          totalValue: 0,
          depositAmount: 0,
          balanceDue: 0,
          paymentDueDate: undefined,
          contactEmail: undefined,
          contactPhone: undefined,
          notes: '',
          comments: [],
          invoices: [],
          requirements: [],
          timeline: [],
          alternateDates: [],
          contractUrl: undefined,
          contractFileName: undefined,
          expediente: undefined
        };
      });
    }

    return NextResponse.json(
      { source: 'postgres', deals },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error('Error fetching deals from DB:', error);
    return NextResponse.json(
      { source: 'local_fallback', deals: INITIAL_DEALS },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireAuthSession();
    if (auth.errorResponse) return auth.errorResponse;
    const { session } = auth;

    const raw: Partial<HotelDeal> = await request.json();
    const sql = getDb();

    const dealId = raw.id || `deal-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const createdAt = raw.createdAt || new Date().toISOString().split('T')[0];
    const totalValNum = Number(raw.totalValue) || 0;
    const depValNum = Number(raw.depositAmount) || 0;

    // El propietario del evento se toma de quien lo da de alta (obligatorio para usuarios normales)
    const userIsAdmin = isUserAdmin(session);
    const resolvedRep = userIsAdmin
      ? (raw.assignedRep?.trim() || session.name || 'Equipo Comercial')
      : (session.name || raw.assignedRep?.trim() || 'Equipo Comercial');
    const matchedDir = TEAM_USERS_DIRECTORY.find(
      (u) => u.name.toLowerCase().trim() === resolvedRep.toLowerCase().trim()
    );
    const resolvedEmail = userIsAdmin
      ? (raw.assignedEmail || matchedDir?.email || (resolvedRep === session.name ? session.email : undefined))
      : session.email;

    const deal: HotelDeal = {
      ...raw,
      id: dealId,
      code: raw.code || `RFP-${Date.now().toString().slice(-4)}`,
      clientName: raw.clientName || 'Cliente',
      companyOrAgency: raw.companyOrAgency || raw.clientName || 'Sin Empresa',
      hotelName: raw.hotelName || 'Orgánico Ajusco',
      category: raw.category || 'bodas_sociales',
      selectedSpaces: Array.isArray(raw.selectedSpaces) ? raw.selectedSpaces : [],
      requestedRooms: Array.isArray(raw.requestedRooms) ? raw.requestedRooms : [],
      stage: raw.stage || 'rfp_recibido',
      totalValue: totalValNum,
      currency: raw.currency || 'MXN',
      depositAmount: depValNum,
      paymentStatus: raw.paymentStatus || 'pendiente',
      paymentDueDate: raw.paymentDueDate || undefined,
      roomNights: Number(raw.roomNights) || 0,
      attendeesCount: Number(raw.attendeesCount) || 0,
      checkInDate: (raw.checkInDate || new Date().toISOString().split('T')[0]).slice(0, 10),
      checkOutDate: (raw.checkOutDate || new Date().toISOString().split('T')[0]).slice(0, 10),
      isHourlyEvent: Boolean(raw.isHourlyEvent),
      eventStartTime: raw.eventStartTime || undefined,
      eventEndTime: raw.eventEndTime || undefined,
      alternateDates: Array.isArray(raw.alternateDates) ? raw.alternateDates : [],
      noRoomsRequired: Boolean(raw.noRoomsRequired),
      assignedRep: resolvedRep,
      assignedEmail: resolvedEmail,
      notes: raw.notes || '',
      comments: Array.isArray(raw.comments) ? raw.comments : [],
      contactEmail: raw.contactEmail || '',
      contactPhone: raw.contactPhone || '',
      requirements: Array.isArray(raw.requirements) ? raw.requirements : [],
      timeline: Array.isArray(raw.timeline) ? raw.timeline : [],
      invoices: Array.isArray(raw.invoices) ? raw.invoices : [],
      contractUrl: raw.contractUrl || undefined,
      contractFileName: raw.contractFileName || undefined,
      expediente: raw.expediente || undefined,
      createdAt
    };

    const mxToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date());
    if (!raw.id && deal.checkInDate < mxToday) {
      return NextResponse.json(
        { error: 'No se pueden dar de alta eventos en fechas del pasado.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    if (!sql) {
      // Offline/local fallback
      return NextResponse.json({ success: true, source: 'local', deal });
    }

    await ensureTables();

    if (deal.stage === 'contratado') {
      const allRows = await sql`SELECT * FROM hotel_deals;`;
      const allDeals = allRows.map(mapRowToDeal);
      const conflicts = findContractedConflicts(deal, allDeals);
      if (conflicts.length > 0) {
        return NextResponse.json(
          {
            error: `Conflicto de contrato: los espacios (${conflicts[0].conflictingSpaces.join(', ')}) ya están contratados en esas fechas.`
          },
          { status: 409, headers: NO_STORE_HEADERS }
        );
      }

      const roomError = validateContractedRoomCapacity(
        deal,
        HOTEL_ROOM_TYPES[deal.hotelName] || [],
        allDeals
      );
      if (roomError) {
        return NextResponse.json({ error: roomError }, { status: 409, headers: NO_STORE_HEADERS });
      }
    }

    await sql`
      INSERT INTO hotel_deals (
        id, code, client_name, company_or_agency, hotel_name, category,
        selected_spaces, requested_rooms, stage, total_value, currency,
        deposit_amount, payment_status, payment_due_date,
        room_nights, attendees_count, check_in_date, check_out_date,
        is_hourly_event, event_start_time, event_end_time, alternate_dates, no_rooms_required,
        assigned_rep, assigned_email, notes, comments, contact_email, contact_phone,
        requirements, timeline, invoices, contract_url, contract_file_name, expediente, created_at
      ) VALUES (
        ${deal.id}, ${deal.code}, ${deal.clientName}, ${deal.companyOrAgency},
        ${deal.hotelName}, ${deal.category},
        ${JSON.stringify(deal.selectedSpaces)}::jsonb,
        ${JSON.stringify(deal.requestedRooms)}::jsonb,
        ${deal.stage}, ${deal.totalValue}, ${deal.currency},
        ${deal.depositAmount || 0}, ${deal.paymentStatus || 'pendiente'}, ${deal.paymentDueDate || null},
        ${deal.roomNights || 0}, ${deal.attendeesCount || 0},
        ${deal.checkInDate}, ${deal.checkOutDate},
        ${Boolean(deal.isHourlyEvent)}, ${deal.eventStartTime || null}, ${deal.eventEndTime || null},
        ${JSON.stringify(deal.alternateDates || [])}::jsonb,
        ${Boolean(deal.noRoomsRequired)},
        ${deal.assignedRep},
        ${deal.assignedEmail || null},
        ${deal.notes || ''},
        ${JSON.stringify(deal.comments)}::jsonb,
        ${deal.contactEmail || ''}, ${deal.contactPhone || ''},
        ${JSON.stringify(deal.requirements)}::jsonb,
        ${JSON.stringify(deal.timeline)}::jsonb,
        ${JSON.stringify(deal.invoices)}::jsonb,
        ${deal.contractUrl || null},
        ${deal.contractFileName || null},
        ${JSON.stringify(deal.expediente || {})}::jsonb,
        ${deal.createdAt}
      )
      ON CONFLICT (id) DO UPDATE SET
        code = EXCLUDED.code,
        client_name = EXCLUDED.client_name,
        company_or_agency = EXCLUDED.company_or_agency,
        hotel_name = EXCLUDED.hotel_name,
        category = EXCLUDED.category,
        selected_spaces = EXCLUDED.selected_spaces,
        requested_rooms = EXCLUDED.requested_rooms,
        stage = EXCLUDED.stage,
        total_value = EXCLUDED.total_value,
        currency = EXCLUDED.currency,
        deposit_amount = EXCLUDED.deposit_amount,
        payment_status = EXCLUDED.payment_status,
        payment_due_date = EXCLUDED.payment_due_date,
        room_nights = EXCLUDED.room_nights,
        attendees_count = EXCLUDED.attendees_count,
        check_in_date = EXCLUDED.check_in_date,
        check_out_date = EXCLUDED.check_out_date,
        is_hourly_event = EXCLUDED.is_hourly_event,
        event_start_time = EXCLUDED.event_start_time,
        event_end_time = EXCLUDED.event_end_time,
        alternate_dates = EXCLUDED.alternate_dates,
        no_rooms_required = EXCLUDED.no_rooms_required,
        assigned_rep = EXCLUDED.assigned_rep,
        assigned_email = EXCLUDED.assigned_email,
        notes = EXCLUDED.notes,
        comments = EXCLUDED.comments,
        contact_email = EXCLUDED.contact_email,
        contact_phone = EXCLUDED.contact_phone,
        requirements = EXCLUDED.requirements,
        timeline = EXCLUDED.timeline,
        invoices = EXCLUDED.invoices,
        contract_url = EXCLUDED.contract_url,
        contract_file_name = EXCLUDED.contract_file_name,
        expediente = EXCLUDED.expediente,
        updated_at = CURRENT_TIMESTAMP;
    `;

    return NextResponse.json({ success: true, source: 'postgres', deal });
  } catch (error) {
    console.error('Error saving deal to DB:', error);
    return NextResponse.json(
      { success: false, error: (error as Error).message },
      { status: 500 }
    );
  }
}
