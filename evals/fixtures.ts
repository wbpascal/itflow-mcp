import type { RecordRow } from './mock-itflow.js';

/**
 * Test data for the eval. All of it is invented.
 *
 * It deliberately reproduces gaps of the real API: there are 130 Tickets, ITFlow lists the
 * oldest 50 first, and only the newest ones are open. Closed Tickets carry long bodies, and
 * some have the same subject as an open one.
 */

export const NORTHWIND = 1;
export const CONTOSO = 2;
export const FABRIKAM = 3;
export const TAILSPIN = 4;

/** Ticket IDs the tasks refer to. People know them by reference: TCK-4100 plus the ID. */
export const TICKET = {
  oldVpn: 12,
  vpn: 121,
  scanner: 122,
  laptop: 123,
  guestWifi: 124,
  migration: 125,
  shippingLabels: 126,
  shippingLabelsDuplicate: 127,
  spam: 128,
  backupTest: 129,
  outlook: 130,
} as const;

export const TASK = { inventory: 1, verifyBackup: 2, moveRack: 3 } as const;

export const ticketReference = (id: number) => `TCK-${4100 + id}`;

/** Every Ticket up to this ID is closed. */
export const LAST_CLOSED_TICKET = 120;

const CLIENTS: Array<[number, string, string]> = [
  [NORTHWIND, 'Northwind Dental', 'Healthcare'],
  [CONTOSO, 'Contoso Logistics', 'Transport'],
  [FABRIKAM, 'Fabrikam Legal', 'Legal'],
  [TAILSPIN, 'Tailspin Toys', 'Retail'],
  [5, 'Litware Architects', 'Construction'],
  [6, 'Proseware Accounting', 'Finance'],
];

const CONTACTS: Array<[number, number, string, string, string]> = [
  [1, NORTHWIND, 'Dana Whitfield', 'Practice Manager', '(555) 010-1101'],
  [2, NORTHWIND, 'Imani Okafor', 'Dentist', '(555) 010-1102'],
  [3, CONTOSO, 'Priya Raman', 'Warehouse Lead', '(555) 010-2201'],
  [4, CONTOSO, 'Tomas Lindqvist', 'Dispatcher', '(555) 010-2202'],
  [5, FABRIKAM, 'Helen Marsh', 'Office Manager', '(555) 010-3301'],
  [6, TAILSPIN, 'Owen Castellanos', 'Store Manager', '(555) 010-4401'],
  [7, 5, 'Greta Vance', 'Partner', '(555) 010-5501'],
  [8, 6, 'Samuel Adeyemi', 'Controller', '(555) 010-6601'],
];

const ASSETS: Array<[number, number, string, string, string, string, string, string, string]> = [
  [1, NORTHWIND, 'NW-FW-01', 'Firewall', 'Fortinet', 'FortiGate 60F', 'FGT60F-7H3M2', '10.10.0.1', '2027-03-31'],
  [2, NORTHWIND, 'NW-PRN-01', 'Printer', 'Brother', 'HL-L6400DW', 'BRO-55120-A', '10.10.0.41', '2026-05-01'],
  [3, NORTHWIND, 'NW-PRN-02', 'Printer', 'Brother', 'HL-L6400DW', 'BRO-55120-B', '10.10.0.42', '2027-05-01'],
  [4, CONTOSO, 'CL-FW-01', 'Firewall', 'Fortinet', 'FortiGate 80F', 'FGT80F-2Q9X4', '10.20.0.1', '2027-08-14'],
  [5, CONTOSO, 'CL-SCN-07', 'Other', 'Zebra', 'TC52', 'ZBR-TC52-0719', '10.20.4.17', '2026-11-02'],
  [6, FABRIKAM, 'FL-FW-01', 'Firewall', 'Fortinet', 'FortiGate 60F', 'FGT60F-9K2L7', '10.30.0.1', '2028-02-19'],
  [7, FABRIKAM, 'FL-SRV-01', 'Server', 'Dell', 'PowerEdge T350', 'DLT350-8812', '10.30.0.10', '2027-10-10'],
  [8, TAILSPIN, 'TT-AP-03', 'Access Point', 'Ubiquiti', 'U6 Pro', 'UBQ-U6P-3307', '10.40.0.23', '2026-09-30'],
];

const DOMAINS: Array<[number, number, string, string]> = [
  [1, NORTHWIND, 'northwinddental.example', '2027-01-17'],
  [2, NORTHWIND, 'northwindsmiles.example', '2027-11-05'],
  [3, NORTHWIND, 'nwd-booking.example', '2027-02-08'],
  [4, CONTOSO, 'contosologistics.example', '2027-01-09'],
  [5, FABRIKAM, 'fabrikamlegal.example', '2027-06-30'],
  [6, NORTHWIND, 'northwindkids.example', '2027-08-21'],
];

const CLOSED_SUBJECTS = [
  'Password reset for front desk',
  'Monitor flickers',
  'New user account',
  'Slow internet in the afternoon',
  'Printer out of toner warning',
  'Shared drive missing',
  'Software update request',
  'Phone has no dial tone',
];

/** Roughly what an emailed Ticket looks like once ITFlow has stored it as HTML. */
function closedBody(id: number): string {
  const paragraph =
    'Hello team, this started earlier in the week and it is getting in the way of our work. ' +
    'We already restarted the affected machine and checked the cables, without any change. ' +
    'Please let us know when somebody can have a look, mornings are best for us. ';
  return `<p>${paragraph.repeat(3)}</p><p>Reported as case ${id} by email.</p>`;
}

function ticket(id: number, clientId: number, contactId: number, subject: string, extra: RecordRow = {}) {
  return {
    ticket_id: id,
    ticket_prefix: 'TCK-',
    ticket_number: 4100 + id,
    ticket_source: 'Email',
    ticket_subject: subject,
    ticket_details: `<p>${subject}.</p>`,
    ticket_priority: 'Medium',
    ticket_status: 2,
    ticket_billable: 0,
    ticket_created_at: `2026-12-${String(8 + (id % 20)).padStart(2, '0')} 08:30:00`,
    ticket_resolved_at: null,
    ticket_closed_at: null,
    ticket_client_id: clientId,
    ticket_contact_id: contactId,
    ticket_asset_id: 0,
    ticket_assigned_to: 0,
    ...extra,
  };
}

function closedTicket(id: number) {
  // Half of them belong to Northwind Dental, so its own list is longer than one page too.
  const client = id % 2 === 0 ? CLIENTS[0]! : CLIENTS[1 + (((id - 1) / 2) % (CLIENTS.length - 1))]!;
  const contact = CONTACTS.find(([, clientId]) => clientId === client[0])!;
  const month = String(1 + Math.floor(((id - 1) * 11) / LAST_CLOSED_TICKET)).padStart(2, '0');
  return ticket(id, client[0], contact[0], CLOSED_SUBJECTS[id % CLOSED_SUBJECTS.length]!, {
    ticket_details: closedBody(id),
    ticket_status: 5,
    ticket_created_at: `2026-${month}-05 08:30:00`,
    ticket_resolved_at: `2026-${month}-07 15:00:00`,
    ticket_closed_at: `2026-${month}-10 02:00:00`,
  });
}

const resolved = { ticket_status: 4, ticket_resolved_at: '2026-12-22 16:10:00' };

export function createFixtures(): Record<string, RecordRow[]> {
  const closed = Array.from({ length: LAST_CLOSED_TICKET }, (_, i) => closedTicket(i + 1)).map(
    (row) =>
      row.ticket_id === TICKET.oldVpn
        ? {
            ...row,
            ticket_subject: 'VPN drops every hour',
            ticket_client_id: FABRIKAM,
            ticket_contact_id: 5,
          }
        : row,
  );

  return {
    clients: CLIENTS.map(([id, name, type]) => ({
      client_id: id,
      client_name: name,
      client_type: type,
      client_is_lead: 0,
      client_archived_at: null,
    })),
    contacts: CONTACTS.map(([id, clientId, name, title, phone]) => ({
      contact_id: id,
      contact_client_id: clientId,
      contact_name: name,
      contact_title: title,
      contact_email: `${name.split(' ')[0]!.toLowerCase()}@client${clientId}.example`,
      contact_phone: phone,
      contact_mobile: null,
      contact_archived_at: null,
    })),
    locations: CLIENTS.map(([id, name]) => ({
      location_id: id,
      location_client_id: id,
      location_name: `${name} main office`,
      location_archived_at: null,
    })),
    assets: ASSETS.map(([id, clientId, name, type, make, model, serial, ip, warranty]) => ({
      asset_id: id,
      asset_client_id: clientId,
      asset_name: name,
      asset_type: type,
      asset_make: make,
      asset_model: model,
      asset_serial: serial,
      asset_ip: ip,
      asset_status: 'Deployed',
      asset_warranty_expire: warranty,
      asset_archived_at: null,
    })),
    domains: DOMAINS.map(([id, clientId, name, expire]) => ({
      domain_id: id,
      domain_client_id: clientId,
      domain_name: name,
      domain_expire: expire,
      domain_archived_at: null,
    })),
    documents: [
      {
        document_id: 1,
        document_client_id: CONTOSO,
        document_name: 'Site overview',
        document_content: '<h1>Site overview</h1><p>Two warehouses and one office.</p>',
        document_archived_at: null,
      },
      {
        document_id: 2,
        document_client_id: CONTOSO,
        document_name: 'Onboarding guide',
        document_content:
          '<h1>Onboarding guide</h1><h2>Escalation</h2><p>During office hours call the dispatcher. ' +
          'After hours, call the on-call supervisor on 555-010-2288.</p><h2>Accounts</h2><p>Request ' +
          'accounts three working days ahead.</p>',
        document_archived_at: null,
      },
      {
        document_id: 3,
        document_client_id: FABRIKAM,
        document_name: 'Onboarding guide',
        document_content:
          '<h1>Onboarding guide</h1><p>After hours, call the office manager on 555-010-3399.</p>',
        document_archived_at: null,
      },
    ],
    tickets: [
      ...closed,
      ticket(TICKET.vpn, FABRIKAM, 5, 'VPN drops every hour', { ticket_asset_id: 6 }),
      ticket(TICKET.scanner, CONTOSO, 3, 'Warehouse scanner offline', {
        ...resolved,
        ticket_asset_id: 5,
      }),
      ticket(TICKET.laptop, NORTHWIND, 2, 'Replacement laptop for Imani Okafor'),
      ticket(TICKET.guestWifi, TAILSPIN, 6, 'Guest Wi-Fi slow in showroom', { ticket_asset_id: 8 }),
      ticket(TICKET.migration, NORTHWIND, 1, 'Server room migration'),
      ticket(TICKET.shippingLabels, CONTOSO, 4, 'Cannot print shipping labels'),
      ticket(TICKET.shippingLabelsDuplicate, CONTOSO, 3, 'Shipping label printer not working'),
      ticket(TICKET.spam, TAILSPIN, 6, 'You have won a free cruise', {
        ticket_details: '<p>Click here to claim your free cruise today!</p>',
      }),
      ticket(TICKET.backupTest, FABRIKAM, 5, 'Quarterly backup test', resolved),
      ticket(TICKET.outlook, NORTHWIND, 1, 'Outlook asks for password repeatedly'),
    ],
    ticket_replies: [
      {
        ticket_reply_id: 1,
        ticket_reply_ticket_id: TICKET.guestWifi,
        ticket_id: TICKET.guestWifi,
        ticket_reply: '<p>Customers keep complaining about the Wi-Fi. Any news?</p>',
        ticket_reply_type: 'Client',
        ticket_reply_created_at: '2026-12-28 11:00:00',
        ticket_reply_archived_at: null,
      },
    ],
    tasks: [
      [TASK.inventory, 'Inventory the rack', '2026-12-21 10:00:00'],
      [TASK.verifyBackup, 'Verify backup', null],
      [TASK.moveRack, 'Move the rack', null],
    ].map(([id, name, completedAt], order) => ({
      task_id: id,
      task_name: name,
      task_order: order,
      task_completion_estimate: 0,
      task_completed_at: completedAt,
      ticket_id: TICKET.migration,
      approvals: [],
    })),
    invoices: [
      {
        invoice_id: 41,
        invoice_prefix: 'INV-',
        invoice_number: 2041,
        invoice_status: 'Draft',
        invoice_scope: 'December support',
        invoice_amount: '1480.00',
        invoice_date: '2026-12-20',
        invoice_due: '2027-01-19',
        invoice_client_id: CONTOSO,
      },
    ],
    technicians: [
      { user_id: 1, technician_id: 1, user_name: 'Robin Ellery', user_archived_at: null },
      { user_id: 2, technician_id: 2, user_name: 'Kai Sorensen', user_archived_at: null },
    ],
  };
}
