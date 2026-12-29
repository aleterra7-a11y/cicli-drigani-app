// Anteprima dell'interfaccia con dati finti (nessuna connessione a Firebase)
import React from 'react';
import { createRoot } from 'react-dom/client';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import '../src/index.css';
import { routes } from '../src/App';
import { AuthContext } from '../src/contexts/AuthContext';
import { DataContext } from '../src/contexts/DataContext';
import { ToastProvider } from '../src/contexts/ToastContext';
import { EditorsProvider } from '../src/contexts/EditorsContext';
import { ShareProvider } from '../src/contexts/ShareContext';
import { can } from '../src/lib/permissions';
import { GoodsType, GoodsStatus, QuoteStatus, AssemblyStatus, AssemblyDeliveryMethod } from '../src/lib/types';

const role = (new URLSearchParams(location.search).get('role') || 'admin') as any;
// Foto di esempio (riquadro grigio) per provare la galleria
const SAMPLE = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900"><rect width="600" height="900" fill="#94a3b8"/><text x="300" y="450" font-size="60" text-anchor="middle" fill="#fff">FOTO</text></svg>');
const path = new URLSearchParams(location.search).get('path') || '/';
const now = new Date();
const d = (days: number) => new Date(now.getTime() - days * 864e5).toISOString();
const sh = (n: number, party: string, status: GoodsStatus, notes: string, extra: any = {}) => ({
  id: `g${n}`, type: GoodsType.OUTGOING, party, photos: n % 2 === 0 ? [{ id: `p${n}`, src: SAMPLE, thumbnailSrc: SAMPLE }, { id: `q${n}`, src: SAMPLE, thumbnailSrc: SAMPLE }] : [], documents: [], notes, quantity: 1, registrationNumber: n,
  createdAt: d(n % 7), updatedAt: d(n % 5), status, createdBy: 'marco@x.it', createdByName: 'marco',
  statusHistory: [{ status, updatedAt: d(1), updatedBy: 'marco@x.it' }], isComplete: status !== GoodsStatus.IN_PREPARATION, ...extra,
});
const goods = [
  sh(660, 'Shopify #12401', GoodsStatus.IN_PREPARATION, 'Bici sotto scatola, accessori a scaffale', { isBoxed: true, deliveryDeadline: d(-2) }),
  sh(659, 'Enrico Calogero', GoodsStatus.IN_PREPARATION, 'Da preventivo 2026/0012\nCorona SRAM Red 46/33', { quoteLabel: '2026/0012' }),
  sh(658, 'Buycycle – Canyon Aeroad', GoodsStatus.PENDING_PICKUP, 'Presa BRT prenotata', { trackingInfo: 'BRT 0123456789', isCourierBooked: true }),
  { ...sh(657, 'Shimano Italia', GoodsStatus.PENDING_LOAD, 'DDT 4412 – 3 colli'), type: GoodsType.INCOMING },
];
const inventory = [
  { id: 'i1', code: 'SRAM-RED-4633', description: 'Corona SRAM Red 46/33', supplier: 'SRAM', quantity: 0, lastUpdated: d(3), sellingPrice: 289 },
  { id: 'i2', code: 'SHI-CN-M8100', description: 'Catena Shimano XT M8100', supplier: 'Shimano', quantity: 7, lastUpdated: d(2), sellingPrice: 42.9 },
  { id: 'i3', code: 'CON-GP5000-28', description: 'Copertone Continental GP5000 700x28', supplier: 'Continental', quantity: 12, lastUpdated: d(1), sellingPrice: 64.5 },
];
const customers = [
  { id: 'c1', name: 'Enrico Calogero', email: 'cliente@example.com', phone: '333 0000000', address: 'Via Esempio 1', zip: '57037', city: 'Portoferraio', province: 'LI', country: 'Italia', searchKey: 'enrico calogero cliente@example.com portoferraio', createdAt: d(10), updatedAt: d(10), createdBy: '' },
  { id: 'c2', name: 'Giulia Rinaldi', email: 'giulia@example.com', phone: '347 1112223', city: 'Treviso', province: 'TV', searchKey: 'giulia rinaldi treviso', createdAt: d(20), updatedAt: d(20), createdBy: '' },
  { id: 'c3', name: 'Team Velo Racing ASD', taxId: 'IT01234567890', city: 'Firenze', searchKey: 'team velo racing firenze', createdAt: d(30), updatedAt: d(30), createdBy: '' },
];
const quotes = [
  { id: 'q1', year: 2026, number: 12, customerId: 'c1', customerName: 'Enrico Calogero', customerEmail: 'cliente@example.com', lines: [{ inventoryId: 'i1', code: 'SRAM-RED-4633', description: 'Corona SRAM Red 46/33', quantity: 1, unitPrice: 289 }, { description: 'Montaggio e regolazione', quantity: 1, unitPrice: 35 }], shippingCost: 12, vatRate: 22, pricesIncludeVat: true, status: QuoteStatus.ACCEPTED, createdAt: d(4), updatedAt: d(1), createdBy: 'banco@x.it', createdByName: 'Sara', validUntil: d(-26) },
  { id: 'q2', year: 2026, number: 13, customerId: 'c2', customerName: 'Giulia Rinaldi', lines: [{ inventoryId: 'i3', description: 'Copertone Continental GP5000 700x28', quantity: 2, unitPrice: 64.5, discountPct: 10 }], vatRate: 22, pricesIncludeVat: true, status: QuoteStatus.SENT, createdAt: d(1), updatedAt: d(1), createdBy: 'banco@x.it', createdByName: 'Sara' },
];
const logs = [
  { id: 'l1', itemId: 'g660', itemParty: 'Shopify #12401', itemType: GoodsType.OUTGOING, action: 'CREATED', user: 'marco@x.it', userName: 'marco', timestamp: d(0.01), details: '' },
  { id: 'l2', itemId: 'q2', itemParty: 'Giulia Rinaldi', itemType: 'QUOTE', action: 'QUOTE_CREATED', user: 'sara@x.it', userName: 'Sara', timestamp: d(0.05), details: 'creato preventivo 2026/0013' },
  { id: 'l3', itemId: 'g658', itemParty: 'Buycycle – Canyon Aeroad', itemType: GoodsType.OUTGOING, action: 'STATUS_UPDATED', user: 'michael@x.it', userName: 'michael', timestamp: d(0.2), details: '' },
];
const assemblies = [
  { id: 'a1', customerOrOrder: 'Giulia Rinaldi', bikeBrandModel: 'Specialized Tarmac SL8', size: '52', operator: 'Andrea', retuilService: false, deliveryMethod: AssemblyDeliveryMethod.PICKUP, seller: 'Sara', location: 'Officina', status: AssemblyStatus.IN_PROGRESS, notes: '', createdAt: d(2), updatedAt: d(1), createdBy: 'x' },
];

const auth: any = {
  user: { uid: 'u1', email: 'aleterra7@gmail.com', getIdToken: async () => '' }, profile: { uid: 'u1', email: 'aleterra7@gmail.com', displayName: 'Alessio', role, active: true, recentSearches: ['12533', 'Calogero', 'BRT 0123'] },
  role, loading: false, pending: false, displayName: 'Alessio', can: (p: any) => can(role, p), logout: async () => {},
};
const data: any = { goods, logs, inventory, suppliers: ['Continental', 'Shimano', 'SRAM'], assemblies, quotes, customers, loading: false, unreadCount: 2, resetUnread: () => {} };

createRoot(document.getElementById('root')!).render(
  <ToastProvider>
    <AuthContext.Provider value={auth}>
      <DataContext.Provider value={data}>
        <ShareProvider><EditorsProvider>
          <RouterProvider router={createMemoryRouter(routes as any, { initialEntries: [path] })} />
        </EditorsProvider></ShareProvider>
      </DataContext.Provider>
    </AuthContext.Provider>
  </ToastProvider>,
);
