import {
  MarketingCampaign,
  ContentPublication,
  CreativeBrief,
  HotelDeal,
  HotelSpaceInfo,
  HotelRoomType,
  MarketingTask
} from './types';

// =============================================================
// HOTELES OFICIALES DE GRUPO ORGÁNICO HOTEL BOUTIQUE
// =============================================================
export const CAMPAIGN_HOTEL_TARGETS = [
  'Todos los Hoteles (Grupo Orgánico)',
  'Orgánico Ajusco',
  'Orgánico Valle de Bravo',
  'Orgánico Tepoztlán',
  'Orgánico Veracruz',
  'Centro Cultural Quinta Soledad',
  'Frontera 49 Roma Norte'
];

export const HOTEL_PROPERTIES = [
  'Orgánico Ajusco',
  'Orgánico Valle de Bravo',
  'Orgánico Tepoztlán',
  'Orgánico Veracruz',
  'Centro Cultural Quinta Soledad',
  'Frontera 49 Roma Norte'
];

export const MARKETING_REQUIREMENT_TARGETS = [
  ...HOTEL_PROPERTIES,
  'Origen'
];

// =============================================================
// ESPACIOS OFICIALES EXTRAÍDOS DIRECTAMENTE DE:
// https://www.gohb.com.mx/nuestros-espacios (Nombres 100% exactos)
// =============================================================
export const HOTEL_SPACES: Record<string, HotelSpaceInfo[]> = {
  'Orgánico Ajusco': [
    { id: 'aj-aud-isa', name: 'Auditorio Isaura', description: 'Capacidad: 60 personas', type: 'salon' },
    { id: 'aj-sal-vic', name: 'Salón Victoria', description: 'Capacidad: 150 personas', type: 'salon' },
    { id: 'aj-cas-clu', name: 'Casa Club', description: 'Capacidad: 20 personas', type: 'salon' },
    { id: 'aj-res-pet', name: 'Restaurante Don Petro', description: 'Capacidad: 100 personas', type: 'restaurante' },
    { id: 'aj-bar-mie', name: 'Bar Miel Sobre Limón', description: 'Capacidad: 50 personas', type: 'restaurante' },
    { id: 'aj-jar-cas', name: 'Jardín Casa Club', description: 'Capacidad: 50 personas', type: 'jardin' },
    { id: 'aj-jar-chu', name: 'Jardín Chula Vista', description: 'Capacidad: 120 personas', type: 'jardin' },
    { id: 'aj-jar-lal', name: 'Jardín Loma Alta', description: 'Capacidad: 60 personas', type: 'jardin' },
    { id: 'aj-jar-les', name: 'Jardín Loma Escondida', description: 'Capacidad: 30 personas', type: 'jardin' },
    { id: 'aj-jar-lli', name: 'Jardín Loma Linda', description: 'Capacidad: 200 personas', type: 'jardin' },
    { id: 'aj-ter-bar', name: 'Terraza Bar', description: 'Área de terraza y bar', type: 'terraza' },
    { id: 'aj-ter-fue', name: 'Terraza Fuego', description: 'Área de terraza al aire libre', type: 'terraza' }
  ],
  'Orgánico Tepoztlán': [
    { id: 'tp-jar-equ', name: 'Jardín Equilibrio', description: 'Capacidad: 150 personas', type: 'jardin' },
    { id: 'tp-alb', name: 'Alberca', description: 'Capacidad: 100 personas', type: 'terraza' },
    { id: 'tp-can-squ', name: 'Cancha de Squash', description: 'Capacidad: 30 personas', type: 'salon' },
    { id: 'tp-cas-clu', name: 'Casa Club', description: 'Capacidad: 30 personas', type: 'salon' },
    { id: 'tp-sal-imp', name: 'Salón Imperfecto', description: 'Capacidad: 80 personas', type: 'salon' },
    { id: 'tp-res-inf', name: 'Restaurante Infinito', description: 'Capacidad: 100 personas', type: 'restaurante' }
  ],
  'Orgánico Valle de Bravo': [
    { id: 'vb-cas-clu', name: 'Casa Club', description: 'Capacidad: 40 personas', type: 'salon' },
    { id: 'vb-sal-por', name: 'Salón Porvenir', description: 'Capacidad: 80 personas', type: 'salon' },
    { id: 'vb-can-ten', name: 'Cancha de Tenis', description: 'Capacidad: 30 personas', type: 'salon' },
    { id: 'vb-fog', name: 'Fogatero', description: 'Capacidad: 30 personas', type: 'terraza' },
    { id: 'vb-jar-cnu', name: 'Jardín Casa Nueva', description: 'Capacidad: 100 personas', type: 'jardin' },
    { id: 'vb-jar-rec', name: 'Jardín Recepción', description: 'Capacidad: 50 personas', type: 'jardin' },
    { id: 'vb-res-mil', name: 'Restaurante Milagro', description: 'Capacidad: 100 personas', type: 'restaurante' },
    { id: 'vb-bar-bie', name: 'Bar Bienaventurado', description: 'Capacidad: 50 personas', type: 'restaurante' },
    { id: 'vb-alb', name: 'Alberca', description: 'Capacidad: 80 personas', type: 'terraza' }
  ],
  'Frontera 49 Roma Norte': [
    { id: 'f49-cow', name: 'Coworking', description: 'Capacidad: 40 personas', type: 'salon' },
    { id: 'f49-for-cul', name: 'Foro Cultural', description: 'Capacidad: 70 personas', type: 'salon' },
    { id: 'f49-res-gar', name: 'Restaurante Garnachería Única', description: 'Capacidad: 100 personas', type: 'restaurante' },
    { id: 'f49-ter', name: 'Terraza', description: 'Capacidad: 80 personas', type: 'terraza' }
  ],
  'Centro Cultural Quinta Soledad': [
    { id: 'qs-aud-pie', name: 'Auditorio Pierre Damian', description: 'Capacidad: 100 personas', type: 'salon' },
    { id: 'qs-bar-alp', name: 'Bar Alpestre', description: 'Capacidad: 100 personas', type: 'restaurante' },
    { id: 'qs-res-cap', name: 'Restaurante Capitular', description: 'Capacidad: 100 personas', type: 'restaurante' },
    { id: 'qs-sal-gua', name: 'Salón Guadalupe', description: 'Capacidad: 50 personas', type: 'salon' },
    { id: 'qs-sal-bas', name: 'Salón Basilio', description: 'Capacidad: 12 personas', type: 'salon' },
    { id: 'qs-sal-con', name: 'Salón Concilio', description: 'Capacidad: 45 personas', type: 'salon' },
    { id: 'qs-sal-lav', name: 'Salón La Valla', description: 'Capacidad: 16 personas', type: 'salon' },
    { id: 'qs-sal-min', name: 'Salón Ministerio', description: 'Capacidad: 40 personas', type: 'salon' },
    { id: 'qs-sal-ova', name: 'Salón Oval', description: 'Capacidad: 45 personas', type: 'salon' },
    { id: 'qs-cap', name: 'Capilla', description: 'Capacidad: 60 personas', type: 'salon' },
    { id: 'qs-jar', name: 'Jardines', description: 'Áreas ajardinadas de la casona', type: 'jardin' },
    { id: 'qs-mal-que', name: 'La Mal Querida', description: 'Espacio / salón en Quinta Soledad', type: 'salon' },
    { id: 'qs-caf', name: 'Cafetería', description: 'Área de cafetería en Quinta Soledad', type: 'restaurante' }
  ],
  'Orgánico Veracruz': [
    { id: 'vr-pla-pri', name: 'Zona de Playa Privada', description: 'Bodas y eventos frente al mar en Costa Esmeralda', type: 'jardin' },
    { id: 'vr-res-mue', name: 'Restaurante El Muelle', description: 'Capacidad: 100 personas · Cocina de mar y gastronomía local', type: 'restaurante' },
    { id: 'vr-poo-dec', name: 'Pool Deck & Alberca', description: 'Piscina exterior con tumbonas y palmeras', type: 'terraza' },
    { id: 'vr-jar-tro', name: 'Jardines Tropicales', description: 'Áreas verdes para cócteles y montajes al atardecer', type: 'jardin' },
    { id: 'vr-sui-pla', name: 'Suites de Playa', description: 'Hospedaje costero para eventos y retiros', type: 'hospedaje' }
  ]
};

// =============================================================
// TIPOS DE HABITACIONES Y SUITES OFICIALES DE CADA HOTEL
// Extraídos directamente de sus sitios oficiales (Ajusco, Tepoztlán,
// Valle de Bravo, Frontera 49, Quinta Soledad, Veracruz)
// =============================================================
export const HOTEL_ROOM_TYPES: Record<string, HotelRoomType[]> = {
  'Orgánico Ajusco': [
    { id: 'aj-rm-mini', name: 'Mini estándar', totalCount: 2, capacity: '2 habitaciones', description: 'Refugio íntimo en el bosque, calefacción y terraza privada' },
    { id: 'aj-rm-std', name: 'Estándar', totalCount: 5, capacity: '5 habitaciones', description: 'Cabaña-suite espaciosa con cama de lujo, sala de estar y vistas al bosque' },
    { id: 'aj-rm-prem', name: 'Premium', totalCount: 11, capacity: '11 habitaciones', description: 'Confort superior, chimenea de leña y balcón panorámico' },
    { id: 'aj-rm-mst', name: 'Master', totalCount: 12, capacity: '12 habitaciones', description: 'Máxima exclusividad, cama King Size, sala amplia y vistas al Pico del Águila' }
  ],
  'Orgánico Veracruz': [
    { id: 'vr-rm-dob', name: 'Doble grandes', totalCount: 2, capacity: '2 habitaciones', description: 'Habitaciones dobles amplias frente a la zona costera' },
    { id: 'vr-rm-fam', name: 'Familiares', totalCount: 8, capacity: '8 habitaciones', description: 'Espacio amplio para familias o grupos de eventos' },
    { id: 'vr-rm-ind', name: 'Individuales', totalCount: 5, capacity: '5 habitaciones', description: 'Habitación individual con aire acondicionado y amenidades' },
    { id: 'vr-rm-ind-alb', name: 'Individuales con alberca', totalCount: 6, capacity: '6 habitaciones', description: 'Habitación individual con acceso/vista directa a la alberca' }
  ],
  'Orgánico Valle de Bravo': [
    { id: 'vb-rm-fam', name: 'Familiares', totalCount: 9, capacity: '9 habitaciones', description: 'Cabaña/suite familiar rodeada de bosque y jardines' },
    { id: 'vb-rm-prem', name: 'Premium', totalCount: 14, capacity: '14 habitaciones', description: 'Balcón con vistas al bosque y jardines interiores' },
    { id: 'vb-rm-mst', name: 'Master', totalCount: 16, capacity: '16 habitaciones', description: 'Cama King Size, terraza privada, salita de estar y madera viva' }
  ],
  'Orgánico Tepoztlán': [
    { id: 'tp-rm-std', name: 'Estándar', totalCount: 10, capacity: '10 habitaciones', description: 'Cama King Size, terraza y jardín privado' },
    { id: 'tp-rm-prem', name: 'Premium', totalCount: 10, capacity: '10 habitaciones', description: 'Cama King Size, sala de estar independiente, terraza y jardín privado' }
  ],
  'Centro Cultural Quinta Soledad': [
    { id: 'qs-rm-uto', name: 'Utopía', totalCount: 24, capacity: '24 habitaciones', description: 'Habitaciones en la casona histórica del claustro' },
    { id: 'qs-rm-her-king', name: 'Hermitage King', totalCount: 22, capacity: '22 habitaciones', description: 'Ala Hotel Express Hermitage con cama King Size' },
    { id: 'qs-rm-her-queen', name: 'Hermitage Queen', totalCount: 10, capacity: '10 habitaciones', description: 'Ala Hotel Express Hermitage con cama Queen Size' },
    { id: 'qs-rm-ind', name: 'Individual', totalCount: 14, capacity: '14 habitaciones', description: 'Habitación individual funcional para grupos y eventos' }
  ],
  'Frontera 49 Roma Norte': [
    { id: 'f49-rm-comp', name: 'Habitaciones con baño compartido', totalCount: 23, capacity: '23 habitaciones', description: 'Habitación en casona Roma Norte con baño exterior compartido' },
    { id: 'f49-rm-dlx', name: 'Deluxe', totalCount: 3, capacity: '3 habitaciones', description: 'Máxima privacidad con baño y regadera privados en la habitación' }
  ]
};


// =============================================================
// DATOS EN BLANCO: LISTO PARA PROYECTOS REALES
// =============================================================
export const INITIAL_DEALS: HotelDeal[] = [];
export const INITIAL_CAMPAIGNS: MarketingCampaign[] = [];
export const INITIAL_PUBLICATIONS: ContentPublication[] = [];
export const INITIAL_BRIEFS: CreativeBrief[] = [];
export const INITIAL_MARKETING_TASKS: MarketingTask[] = [];
