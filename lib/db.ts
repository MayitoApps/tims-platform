import { neon, NeonQueryFunction } from '@neondatabase/serverless';
import { HotelDeal, MarketingTask, MarketingCampaign, ContentPublication, CreativeBrief, CommercialTask, SalesActivity, TEAM_USERS_DIRECTORY } from './types';
import { INITIAL_DEALS, INITIAL_MARKETING_TASKS, INITIAL_CAMPAIGNS, INITIAL_PUBLICATIONS, INITIAL_BRIEFS } from './initial-data';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type DbRow = Record<string, any>;

// Helper to get neon SQL client
export function getDb(): NeonQueryFunction<false, false> | null {
  const url =
    process.env.POSTGRES_URL ||
    process.env.DATABASE_URL ||
    process.env.STORAGE_URL;

  if (!url) {
    return null;
  }

  try {
    return neon(url);
  } catch (error) {
    console.error('Error initializing Neon DB client:', error);
    return null;
  }
}

// Auto-migration & Table initialization with concurrency lock
let tablesInitialized = false;
let initializingPromise: Promise<boolean> | null = null;

export async function ensureTables(): Promise<boolean> {
  if (tablesInitialized) return true;
  if (initializingPromise) return initializingPromise;

  const sql = getDb();
  if (!sql) return false;

  initializingPromise = (async () => {
    try {
    // 1. Hotel Deals Table
    await sql`
      CREATE TABLE IF NOT EXISTS hotel_deals (
        id TEXT PRIMARY KEY,
        code TEXT NOT NULL,
        client_name TEXT NOT NULL,
        company_or_agency TEXT NOT NULL,
        hotel_name TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'bodas_sociales',
        selected_spaces JSONB NOT NULL DEFAULT '[]'::jsonb,
        requested_rooms JSONB NOT NULL DEFAULT '[]'::jsonb,
        stage TEXT NOT NULL,
        total_value NUMERIC NOT NULL,
        currency TEXT NOT NULL DEFAULT 'MXN',
        deposit_amount NUMERIC DEFAULT 0,
        payment_status TEXT DEFAULT 'pendiente',
        payment_due_date TEXT,
        room_nights INTEGER NOT NULL DEFAULT 0,
        attendees_count INTEGER NOT NULL DEFAULT 0,
        check_in_date TEXT NOT NULL,
        check_out_date TEXT NOT NULL,
        assigned_rep TEXT NOT NULL,
        notes TEXT,
        contact_email TEXT,
        contact_phone TEXT,
        created_at TEXT NOT NULL,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `;

    // Dynamic column additions for existing installations
    await sql`ALTER TABLE hotel_deals ADD COLUMN IF NOT EXISTS deposit_amount NUMERIC DEFAULT 0;`;
    await sql`ALTER TABLE hotel_deals ADD COLUMN IF NOT EXISTS payment_status TEXT DEFAULT 'pendiente';`;
    await sql`ALTER TABLE hotel_deals ADD COLUMN IF NOT EXISTS payment_due_date TEXT;`;
    await sql`ALTER TABLE hotel_deals ADD COLUMN IF NOT EXISTS comments JSONB DEFAULT '[]'::jsonb;`;
    await sql`ALTER TABLE hotel_deals ADD COLUMN IF NOT EXISTS assigned_email TEXT;`;
    await sql`ALTER TABLE hotel_deals ADD COLUMN IF NOT EXISTS requirements JSONB DEFAULT '[]'::jsonb;`;
    await sql`ALTER TABLE hotel_deals ADD COLUMN IF NOT EXISTS timeline JSONB DEFAULT '[]'::jsonb;`;
    await sql`ALTER TABLE hotel_deals ADD COLUMN IF NOT EXISTS invoices JSONB DEFAULT '[]'::jsonb;`;
    await sql`ALTER TABLE hotel_deals ADD COLUMN IF NOT EXISTS contract_url TEXT;`;
    await sql`ALTER TABLE hotel_deals ADD COLUMN IF NOT EXISTS contract_file_name TEXT;`;
    await sql`ALTER TABLE hotel_deals ADD COLUMN IF NOT EXISTS expediente JSONB DEFAULT '{}'::jsonb;`;
    await sql`ALTER TABLE hotel_deals ADD COLUMN IF NOT EXISTS is_hourly_event BOOLEAN DEFAULT FALSE;`;
    await sql`ALTER TABLE hotel_deals ADD COLUMN IF NOT EXISTS event_start_time TEXT;`;
    await sql`ALTER TABLE hotel_deals ADD COLUMN IF NOT EXISTS event_end_time TEXT;`;
    await sql`ALTER TABLE hotel_deals ADD COLUMN IF NOT EXISTS alternate_dates JSONB DEFAULT '[]'::jsonb;`;
    await sql`ALTER TABLE hotel_deals ADD COLUMN IF NOT EXISTS no_rooms_required BOOLEAN DEFAULT FALSE;`;

    // 2. Marketing Tasks Table
    await sql`
      CREATE TABLE IF NOT EXISTS marketing_tasks (
        id TEXT PRIMARY KEY,
        code TEXT NOT NULL,
        title TEXT NOT NULL,
        hotel_target TEXT NOT NULL,
        category TEXT NOT NULL,
        stage TEXT NOT NULL,
        priority TEXT NOT NULL,
        requested_by TEXT NOT NULL,
        assigned_to TEXT NOT NULL,
        due_date TEXT NOT NULL,
        description TEXT,
        asset_url TEXT,
        checklist JSONB NOT NULL DEFAULT '[]'::jsonb,
        created_at TEXT NOT NULL,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `;

    await sql`ALTER TABLE marketing_tasks ADD COLUMN IF NOT EXISTS checklist JSONB DEFAULT '[]'::jsonb;`;
    await sql`ALTER TABLE marketing_tasks ADD COLUMN IF NOT EXISTS comments JSONB DEFAULT '[]'::jsonb;`;
    await sql`ALTER TABLE marketing_tasks ADD COLUMN IF NOT EXISTS format TEXT;`;
    await sql`ALTER TABLE marketing_tasks ADD COLUMN IF NOT EXISTS hotel_targets JSONB DEFAULT '[]'::jsonb;`;
    await sql`ALTER TABLE marketing_tasks ADD COLUMN IF NOT EXISTS assigned_email TEXT;`;
    await sql`ALTER TABLE marketing_tasks ADD COLUMN IF NOT EXISTS completed_at TEXT;`;

    // 3. Marketing Campaigns Table
    await sql`
      CREATE TABLE IF NOT EXISTS marketing_campaigns (
        id TEXT PRIMARY KEY,
        code TEXT NOT NULL,
        title TEXT NOT NULL,
        hotel_target TEXT NOT NULL,
        type TEXT NOT NULL,
        status TEXT NOT NULL,
        budget NUMERIC NOT NULL,
        spent NUMERIC NOT NULL DEFAULT 0,
        start_date TEXT NOT NULL,
        end_date TEXT NOT NULL,
        channels JSONB NOT NULL DEFAULT '[]'::jsonb,
        external_links JSONB NOT NULL DEFAULT '[]'::jsonb,
        lead_owner TEXT NOT NULL,
        description TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `;

    await sql`ALTER TABLE marketing_campaigns ADD COLUMN IF NOT EXISTS comments JSONB DEFAULT '[]'::jsonb;`;
    await sql`ALTER TABLE marketing_campaigns ADD COLUMN IF NOT EXISTS hotel_targets JSONB DEFAULT '[]'::jsonb;`;
    await sql`ALTER TABLE marketing_campaigns ADD COLUMN IF NOT EXISTS checklist JSONB DEFAULT '[]'::jsonb;`;

    // 4. Content Publications Table
    await sql`
      CREATE TABLE IF NOT EXISTS content_publications (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        hotel TEXT NOT NULL,
        channel TEXT NOT NULL,
        publish_date TEXT NOT NULL,
        status TEXT NOT NULL,
        responsible TEXT NOT NULL,
        asset_url TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `;

    // 5. Creative Briefs Table
    await sql`
      CREATE TABLE IF NOT EXISTS creative_briefs (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        hotel_target TEXT NOT NULL,
        category TEXT NOT NULL,
        objective TEXT NOT NULL,
        target_audience TEXT NOT NULL,
        key_message TEXT NOT NULL,
        deliverables JSONB NOT NULL DEFAULT '[]'::jsonb,
        author TEXT NOT NULL,
        date TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `;

    // 6. App Notifications Table
    await sql`
      CREATE TABLE IF NOT EXISTS app_notifications (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        type TEXT NOT NULL,
        target_email TEXT,
        target_name TEXT,
        author_name TEXT,
        author_email TEXT,
        link_section TEXT NOT NULL DEFAULT 'marketing',
        target_id TEXT,
        created_at TEXT NOT NULL,
        read BOOLEAN DEFAULT false,
        created_ts TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `;
    await sql`ALTER TABLE app_notifications ADD COLUMN IF NOT EXISTS created_ts TIMESTAMP DEFAULT CURRENT_TIMESTAMP;`;

    // 7. Commercial Tasks Table (Tablero Kanban de Comercialización)
    await sql`
      CREATE TABLE IF NOT EXISTS commercial_tasks (
        id TEXT PRIMARY KEY,
        code TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT,
        hotel_target TEXT NOT NULL,
        deal_id TEXT,
        deal_title TEXT,
        assigned_to TEXT NOT NULL,
        assigned_email TEXT,
        priority TEXT NOT NULL DEFAULT 'alta',
        stage TEXT NOT NULL DEFAULT 'solicitud',
        due_date TEXT NOT NULL,
        created_by TEXT NOT NULL,
        comments JSONB NOT NULL DEFAULT '[]'::jsonb,
        created_at TEXT NOT NULL,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `;

    // 8. User Profiles Table (Recopilación de usuarios autenticados)
    await sql`
      CREATE TABLE IF NOT EXISTS user_profiles (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        avatar TEXT,
        role TEXT NOT NULL DEFAULT 'sales',
        initials TEXT NOT NULL,
        department TEXT,
        phone TEXT,
        last_login TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `;

    // 9. Sales Activities Table (Tablero de Ventas: Llamadas, Prospectos, Seguimiento, Cotizaciones, Visitas, Reuniones)
    await sql`
      CREATE TABLE IF NOT EXISTS sales_activities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        executive_name TEXT NOT NULL,
        executive_email TEXT,
        date TEXT NOT NULL,
        time TEXT,
        phone TEXT,
        client_name TEXT,
        answered BOOLEAN,
        notes TEXT,
        company TEXT,
        email TEXT,
        acquisition_date TEXT,
        subject TEXT,
        contact_method TEXT,
        client_feedback TEXT,
        next_date TEXT,
        evidence_url TEXT,
        folio TEXT,
        hotel TEXT,
        event_dates TEXT,
        quantity INTEGER,
        service TEXT,
        amount NUMERIC,
        valid_until TEXT,
        proof_url TEXT,
        scheduled_date TEXT,
        receiver_name TEXT,
        receiver_role TEXT,
        minutes TEXT,
        attendance_proof_url TEXT,
        visit_status TEXT,
        visit_evidence_type TEXT,
        cancellation_proof_url TEXT,
        meeting_type TEXT,
        invitation_proof_url TEXT,
        attendees TEXT,
        topic TEXT,
        agreements TEXT,
        next_action TEXT,
        assigned_rep TEXT,
        agreement_status TEXT,
        closing_doc_type TEXT,
        created_at TEXT NOT NULL,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `;

    // Migraciones dinámicas de nuevas columnas para sales_activities
    await sql`ALTER TABLE sales_activities ADD COLUMN IF NOT EXISTS visit_status TEXT;`;
    await sql`ALTER TABLE sales_activities ADD COLUMN IF NOT EXISTS visit_evidence_type TEXT;`;
    await sql`ALTER TABLE sales_activities ADD COLUMN IF NOT EXISTS cancellation_proof_url TEXT;`;
    await sql`ALTER TABLE sales_activities ADD COLUMN IF NOT EXISTS meeting_type TEXT;`;
    await sql`ALTER TABLE sales_activities ADD COLUMN IF NOT EXISTS agreement_status TEXT;`;
    await sql`ALTER TABLE sales_activities ADD COLUMN IF NOT EXISTS closing_doc_type TEXT;`;

    // 10. Control de migraciones únicas (para sincronizar bajas/altas oficiales en local y producción)
    await sql`
      CREATE TABLE IF NOT EXISTS app_migrations (
        id TEXT PRIMARY KEY,
        applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `;

    const rosterMigrationId = 'roster_reset_2026_11_24_v5';
    const existingMig = await sql`SELECT id FROM app_migrations WHERE id = ${rosterMigrationId} LIMIT 1;`;
    if (existingMig.length === 0) {
      // Conservar avatares de Google existentes para correos que permanecen en la plantilla oficial
      const prevRows = await sql`SELECT LOWER(email) AS email, avatar FROM user_profiles WHERE avatar IS NOT NULL;`;
      const avatarMap = new Map<string, string>();
      prevRows.forEach((r: DbRow) => {
        if (r.email && r.avatar) avatarMap.set(String(r.email).toLowerCase().trim(), String(r.avatar));
      });

      // Eliminar cualquier registro previo de Fernanda Langarica en toda la base de datos
      await sql`DELETE FROM hotel_deals WHERE LOWER(COALESCE(assigned_email, '')) IN ('expansioncomercia.gohb@gmail.com', 'expansioncomercia@gmail.com') OR LOWER(COALESCE(assigned_rep, '')) IN ('fernanda langarica', 'fernanda langárica');`;
      await sql`DELETE FROM commercial_tasks WHERE LOWER(COALESCE(assigned_email, '')) IN ('expansioncomercia.gohb@gmail.com', 'expansioncomercia@gmail.com') OR LOWER(COALESCE(assigned_to, '')) IN ('fernanda langarica', 'fernanda langárica') OR LOWER(COALESCE(created_by, '')) IN ('fernanda langarica', 'fernanda langárica');`;
      await sql`DELETE FROM marketing_tasks WHERE LOWER(COALESCE(assigned_email, '')) IN ('expansioncomercia.gohb@gmail.com', 'expansioncomercia@gmail.com') OR LOWER(COALESCE(assigned_to, '')) IN ('fernanda langarica', 'fernanda langárica') OR LOWER(COALESCE(requested_by, '')) IN ('fernanda langarica', 'fernanda langárica');`;
      await sql`DELETE FROM marketing_campaigns WHERE LOWER(COALESCE(lead_owner, '')) IN ('fernanda langarica', 'fernanda langárica');`;
      await sql`DELETE FROM content_publications WHERE LOWER(COALESCE(responsible, '')) IN ('fernanda langarica', 'fernanda langárica');`;
      await sql`DELETE FROM creative_briefs WHERE LOWER(COALESCE(author, '')) IN ('fernanda langarica', 'fernanda langárica');`;
      await sql`DELETE FROM sales_activities WHERE LOWER(COALESCE(executive_email, '')) IN ('expansioncomercia.gohb@gmail.com', 'expansioncomercia@gmail.com') OR LOWER(COALESCE(executive_name, '')) IN ('fernanda langarica', 'fernanda langárica');`;
      await sql`DELETE FROM app_notifications WHERE LOWER(COALESCE(target_email, '')) IN ('expansioncomercia.gohb@gmail.com', 'expansioncomercia@gmail.com') OR LOWER(COALESCE(author_email, '')) IN ('expansioncomercia.gohb@gmail.com', 'expansioncomercia@gmail.com') OR LOWER(COALESCE(target_name, '')) IN ('fernanda langarica', 'fernanda langárica') OR LOWER(COALESCE(author_name, '')) IN ('fernanda langarica', 'fernanda langárica');`;

      // Dar de baja todos los usuarios anteriores y sincronizar la plantilla oficial vigente
      await sql`DELETE FROM user_profiles;`;

      // Dar de alta la nueva plantilla oficial de 10 usuarios listos para sincronizar con Google
      for (const u of TEAM_USERS_DIRECTORY) {
        const cleanEmail = u.email.toLowerCase().trim();
        const preservedAvatar = avatarMap.get(cleanEmail) || null;
        await sql`
          INSERT INTO user_profiles (
            id, name, email, avatar, role, initials, department, last_login, created_at
          ) VALUES (
            ${u.id},
            ${u.name},
            ${cleanEmail},
            ${preservedAvatar},
            ${u.role},
            ${u.initials},
            ${u.department},
            NULL,
            CURRENT_TIMESTAMP
          )
          ON CONFLICT (email) DO UPDATE SET
            name = EXCLUDED.name,
            role = EXCLUDED.role,
            initials = EXCLUDED.initials,
            department = EXCLUDED.department,
            avatar = COALESCE(EXCLUDED.avatar, user_profiles.avatar);
        `;
      }

      await sql`
        INSERT INTO app_migrations (id) VALUES (${rosterMigrationId})
        ON CONFLICT (id) DO NOTHING;
      `;
    }

    // Baja total de Estefania Azcona y Diana Marin: revocar acceso y eliminar todos sus registros en BD
    const revokeMigrationId = 'roster_revoke_estefania_diana_2026_12_29_v6';
    const existingRevokeMig = await sql`SELECT id FROM app_migrations WHERE id = ${revokeMigrationId} LIMIT 1;`;
    if (existingRevokeMig.length === 0) {
      await sql`DELETE FROM hotel_deals WHERE LOWER(COALESCE(assigned_email, '')) IN ('mkt.gohb@gmail.com', 'redessocialesatencionaclientes@gmail.com') OR LOWER(COALESCE(assigned_rep, '')) IN ('estefania azcona', 'estefanía azcona', 'diana marin', 'diana marín');`;
      await sql`DELETE FROM commercial_tasks WHERE LOWER(COALESCE(assigned_email, '')) IN ('mkt.gohb@gmail.com', 'redessocialesatencionaclientes@gmail.com') OR LOWER(COALESCE(assigned_to, '')) IN ('estefania azcona', 'estefanía azcona', 'diana marin', 'diana marín') OR LOWER(COALESCE(created_by, '')) IN ('estefania azcona', 'estefanía azcona', 'diana marin', 'diana marín');`;
      await sql`DELETE FROM marketing_tasks WHERE LOWER(COALESCE(assigned_email, '')) IN ('mkt.gohb@gmail.com', 'redessocialesatencionaclientes@gmail.com') OR LOWER(COALESCE(assigned_to, '')) IN ('estefania azcona', 'estefanía azcona', 'diana marin', 'diana marín') OR LOWER(COALESCE(requested_by, '')) IN ('estefania azcona', 'estefanía azcona', 'diana marin', 'diana marín');`;
      await sql`DELETE FROM marketing_campaigns WHERE LOWER(COALESCE(lead_owner, '')) IN ('estefania azcona', 'estefanía azcona', 'diana marin', 'diana marín');`;
      await sql`DELETE FROM content_publications WHERE LOWER(COALESCE(responsible, '')) IN ('estefania azcona', 'estefanía azcona', 'diana marin', 'diana marín');`;
      await sql`DELETE FROM creative_briefs WHERE LOWER(COALESCE(author, '')) IN ('estefania azcona', 'estefanía azcona', 'diana marin', 'diana marín');`;
      await sql`DELETE FROM sales_activities WHERE LOWER(COALESCE(executive_email, '')) IN ('mkt.gohb@gmail.com', 'redessocialesatencionaclientes@gmail.com') OR LOWER(COALESCE(executive_name, '')) IN ('estefania azcona', 'estefanía azcona', 'diana marin', 'diana marín');`;
      await sql`DELETE FROM app_notifications WHERE LOWER(COALESCE(target_email, '')) IN ('mkt.gohb@gmail.com', 'redessocialesatencionaclientes@gmail.com') OR LOWER(COALESCE(author_email, '')) IN ('mkt.gohb@gmail.com', 'redessocialesatencionaclientes@gmail.com') OR LOWER(COALESCE(target_name, '')) IN ('estefania azcona', 'estefanía azcona', 'diana marin', 'diana marín') OR LOWER(COALESCE(author_name, '')) IN ('estefania azcona', 'estefanía azcona', 'diana marin', 'diana marín');`;
      await sql`DELETE FROM user_profiles WHERE LOWER(email) IN ('mkt.gohb@gmail.com', 'redessocialesatencionaclientes@gmail.com') OR LOWER(name) IN ('estefania azcona', 'estefanía azcona', 'diana marin', 'diana marín');`;

      await sql`
        INSERT INTO app_migrations (id) VALUES (${revokeMigrationId})
        ON CONFLICT (id) DO NOTHING;
      `;
    }

    tablesInitialized = true;
    return true;
  } catch (error) {
    console.error('Error running ensureTables migration:', error);
    return false;
  } finally {
    initializingPromise = null;
  }
})();

return initializingPromise;
}

// Convert DB row to HotelDeal interface
export function mapRowToDeal(row: DbRow): HotelDeal {
  const totalValue = Number(row.total_value) || 0;
  const depositAmount = Number(row.deposit_amount) || 0;
  return {
    id: row.id,
    code: row.code,
    clientName: row.client_name,
    companyOrAgency: row.company_or_agency || row.client_name,
    hotelName: row.hotel_name || row.hotel,
    category: row.category || 'bodas_sociales',
    selectedSpaces: typeof row.selected_spaces === 'string' ? JSON.parse(row.selected_spaces) : (row.selected_spaces || []),
    requestedRooms: typeof row.requested_rooms === 'string' ? JSON.parse(row.requested_rooms) : (row.requested_rooms || []),
    stage: row.stage,
    totalValue,
    currency: row.currency || 'MXN',
    depositAmount,
    paymentStatus: row.payment_status || 'pendiente',
    balanceDue: Math.max(0, totalValue - depositAmount),
    paymentDueDate: row.payment_due_date || undefined,
    roomNights: Number(row.room_nights) || 0,
    attendeesCount: Number(row.attendees_count) || 0,
    checkInDate: row.check_in_date,
    checkOutDate: row.check_out_date,
    isHourlyEvent: Boolean(row.is_hourly_event),
    eventStartTime: row.event_start_time || undefined,
    eventEndTime: row.event_end_time || undefined,
    alternateDates: typeof row.alternate_dates === 'string' ? JSON.parse(row.alternate_dates) : (row.alternate_dates || []),
    noRoomsRequired: Boolean(row.no_rooms_required),
    assignedRep: row.assigned_rep,
    assignedEmail: row.assigned_email || undefined,
    notes: row.notes || '',
    comments: typeof row.comments === 'string' ? JSON.parse(row.comments) : (row.comments || []),
    contactEmail: row.contact_email || '',
    contactPhone: row.contact_phone || '',
    requirements: typeof row.requirements === 'string' ? JSON.parse(row.requirements) : (row.requirements || []),
    timeline: typeof row.timeline === 'string' ? JSON.parse(row.timeline) : (row.timeline || []),
    invoices: typeof row.invoices === 'string' ? JSON.parse(row.invoices) : (row.invoices || []),
    contractUrl: row.contract_url || undefined,
    contractFileName: row.contract_file_name || undefined,
    expediente: typeof row.expediente === 'string' ? JSON.parse(row.expediente) : (row.expediente || undefined),
    createdAt: row.created_at
  };
}

// Convert DB row to MarketingTask interface
export function mapRowToMarketingTask(row: DbRow): MarketingTask {
  return {
    id: row.id,
    code: row.code,
    title: row.title,
    hotelTarget: row.hotel_target,
    hotelTargets: typeof row.hotel_targets === 'string' ? JSON.parse(row.hotel_targets) : (row.hotel_targets || []),
    format: row.format || undefined,
    category: row.category,
    stage: row.stage,
    priority: row.priority,
    requestedBy: row.requested_by,
    assignedTo: row.assigned_to,
    assignedEmail: row.assigned_email || undefined,
    dueDate: row.due_date,
    description: row.description || '',
    assetUrl: row.asset_url || undefined,
    checklist: typeof row.checklist === 'string' ? JSON.parse(row.checklist) : (row.checklist || []),
    comments: typeof row.comments === 'string' ? JSON.parse(row.comments) : (row.comments || []),
    createdAt: row.created_at,
    completedAt: row.completed_at || undefined
  };
}

// Convert DB row to MarketingCampaign interface
export function mapRowToCampaign(row: DbRow): MarketingCampaign {
  return {
    id: row.id,
    code: row.code,
    title: row.title,
    hotelTarget: row.hotel_target,
    hotelTargets: typeof row.hotel_targets === 'string' ? JSON.parse(row.hotel_targets) : (row.hotel_targets || []),
    type: row.type,
    status: row.status,
    budget: Number(row.budget) || 0,
    spent: Number(row.spent) || 0,
    startDate: row.start_date,
    endDate: row.end_date,
    channels: typeof row.channels === 'string' ? JSON.parse(row.channels) : (row.channels || []),
    externalLinks: typeof row.external_links === 'string' ? JSON.parse(row.external_links) : (row.external_links || []),
    leadOwner: row.lead_owner,
    description: row.description || '',
    checklist: typeof row.checklist === 'string' ? JSON.parse(row.checklist) : (row.checklist || []),
    comments: typeof row.comments === 'string' ? JSON.parse(row.comments) : (row.comments || [])
  };
}

// Convert DB row to ContentPublication interface
export function mapRowToPublication(row: DbRow): ContentPublication {
  return {
    id: row.id,
    title: row.title,
    hotel: row.hotel,
    channel: row.channel,
    publishDate: row.publish_date,
    status: row.status,
    responsible: row.responsible,
    assetUrl: row.asset_url || undefined
  };
}

// Convert DB row to CreativeBrief interface
export function mapRowToBrief(row: DbRow): CreativeBrief {
  return {
    id: row.id,
    title: row.title,
    hotelTarget: row.hotel_target,
    category: row.category,
    objective: row.objective,
    targetAudience: row.target_audience,
    keyMessage: row.key_message,
    deliverables: typeof row.deliverables === 'string' ? JSON.parse(row.deliverables) : (row.deliverables || []),
    author: row.author,
    date: row.date
  };
}

// Convert DB row to CommercialTask interface
export function mapRowToCommercialTask(row: DbRow): CommercialTask {
  return {
    id: row.id,
    code: row.code,
    title: row.title,
    description: row.description || '',
    hotelTarget: row.hotel_target,
    dealId: row.deal_id || undefined,
    dealTitle: row.deal_title || undefined,
    assignedTo: row.assigned_to,
    assignedEmail: row.assigned_email || undefined,
    priority: row.priority || 'alta',
    stage: row.stage || 'solicitud',
    dueDate: row.due_date,
    createdBy: row.created_by,
    comments: typeof row.comments === 'string' ? JSON.parse(row.comments) : (row.comments || []),
    createdAt: row.created_at
  };
}

// Convert DB row to SalesActivity interface
export function mapRowToSalesActivity(row: DbRow): SalesActivity {
  return {
    id: row.id,
    type: row.type,
    executiveName: row.executive_name,
    executiveEmail: row.executive_email || undefined,
    date: row.date,
    time: row.time || undefined,
    phone: row.phone || undefined,
    clientName: row.client_name || undefined,
    answered:
      row.answered !== null && row.answered !== undefined
        ? row.answered === true || row.answered === 'true' || row.answered === 1
        : undefined,
    notes: row.notes || undefined,
    company: row.company || undefined,
    email: row.email || undefined,
    acquisitionDate: row.acquisition_date || undefined,
    subject: row.subject || undefined,
    contactMethod: row.contact_method || undefined,
    clientFeedback: row.client_feedback || undefined,
    nextDate: row.next_date || undefined,
    evidenceUrl: row.evidence_url || undefined,
    folio: row.folio || undefined,
    hotel: row.hotel || undefined,
    eventDates: row.event_dates || undefined,
    quantity: row.quantity != null ? Number(row.quantity) : undefined,
    service: row.service || undefined,
    amount: row.amount != null ? Number(row.amount) : undefined,
    validUntil: row.valid_until || undefined,
    proofUrl: row.proof_url || undefined,
    scheduledDate: row.scheduled_date || undefined,
    receiverName: row.receiver_name || undefined,
    receiverRole: row.receiver_role || undefined,
    minutes: row.minutes || undefined,
    attendanceProofUrl: row.attendance_proof_url || undefined,
    visitStatus: row.visit_status || undefined,
    visitEvidenceType: row.visit_evidence_type || undefined,
    cancellationProofUrl: row.cancellation_proof_url || undefined,
    meetingType: row.meeting_type || undefined,
    invitationProofUrl: row.invitation_proof_url || undefined,
    attendees: row.attendees || undefined,
    topic: row.topic || undefined,
    agreements: row.agreements || undefined,
    nextAction: row.next_action || undefined,
    assignedRep: row.assigned_rep || undefined,
    agreementStatus: row.agreement_status || undefined,
    closingDocType: row.closing_doc_type || undefined,
    createdAt: row.created_at
  };
}
