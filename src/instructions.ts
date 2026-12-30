import { MODULE_NAMES, type ItflowConfig, type ModuleName } from './config.js';
import { isTierEnabled, type ToolDefinition } from './tooling.js';

interface ModuleSummary {
  /** Everyday words a user would use, not glossary terms: the assistant matches requests against them. */
  topics: string;
  resources: string;
  /** Typical External Actions of the Module, worded to follow "this server cannot". */
  externalActions: string;
}

const MODULE_SUMMARIES: Record<ModuleName, ModuleSummary> = {
  clients: {
    topics: 'customers and the people who work for them, vendors',
    resources: 'Clients, Contacts, Locations, Vendors, Portal Invites',
    externalActions: 'send Portal Invites',
  },
  support: {
    topics: 'support tickets, projects',
    resources: 'Tickets, Internal Notes, Public Replies, Ticket tasks, Recurring Tickets, Projects',
    externalActions: 'send Public Replies',
  },
  docs: {
    topics: 'IT documentation, devices, software licenses, networks, domains',
    resources:
      'Assets, Software, Software Keys, Domains, Certificates, Networks, Racks, Services, Documents, Files, Knowledge Base Articles',
    externalActions: 'publish Knowledge Base Articles',
  },
  billing: {
    topics: 'invoices, quotes, payments, expenses',
    resources: 'Invoices, Quotes, Payments, Products, Expenses, Revenues, Accounts',
    externalActions: 'email Invoices, Quotes or receipts',
  },
  contracts: {
    topics: 'service contracts, prepaid hours',
    resources: 'Contracts and prepaid hours',
    externalActions: 'send Contracts for signature',
  },
  ops: {
    topics: 'calendars, trips, staff users and their time',
    resources: 'Calendars and Events, Trips, Tags, Categories, Roles, Agents and their time',
    externalActions: 'send Event invites',
  },
};

function describePurpose(modules: readonly ModuleName[]): string {
  const topics = modules.map((name) => MODULE_SUMMARIES[name].topics).join(', ');
  return `ITFlow is the system an IT service provider (MSP) runs its business in. Search for these tools whenever the user asks about: ${topics}.`;
}

function describeSafety({ modules, safety }: ItflowConfig): string {
  if (safety.readOnly) {
    return 'This server is read-only: it cannot create, change, send, Archive or Delete anything. If asked to, say so instead of searching for a tool.';
  }

  const lines: string[] = [];
  if (isTierEnabled('external', safety)) {
    lines.push(
      'External Actions are enabled: some tools email people or make content readable by Clients or the public. Use them only when the user asked for that.',
    );
  } else {
    const examples = modules.map((name) => MODULE_SUMMARIES[name].externalActions).join('; ');
    lines.push(
      `External Actions are disabled, so this server cannot, for example: ${examples}. If asked to, say so instead of searching for a tool or working around it with another one.`,
    );
  }
  lines.push(
    isTierEnabled('destructive', safety)
      ? 'Deletes are enabled and cannot be undone. Use them only when the user asked to Delete.'
      : 'Deletes are disabled. If asked to Delete, say so; where the record can be Archived, offer that instead.',
  );
  return lines.join('\n');
}

function describeModules(
  { modules }: ItflowConfig,
  registeredTools: readonly ToolDefinition[],
): string {
  const list = (names: readonly ModuleName[]) =>
    names.map((name) => `- ${name}: ${MODULE_SUMMARIES[name].resources}`).join('\n');

  const fileNote =
    modules.includes('docs') &&
    !registeredTools.some((tool) => tool.name === 'itflow_read_file_content')
      ? '\nReading File content is turned off.'
      : '';
  const enabled = `Enabled Modules:\n${list(modules)}${fileNote}`;
  const missing = MODULE_NAMES.filter((name) => !modules.includes(name));
  return missing.length === 0
    ? enabled
    : `${enabled}\n\nModules not enabled (no tools for these; the user can add them to ITFLOW_MODULES or --modules and restart the server):\n${list(missing)}`;
}

function describeTerms(modules: readonly ModuleName[]): string {
  const terms = [
    '- Client vs Contact: a Client is a customer organization; almost every record belongs to one. A Contact is a person at a Client.',
    '- Agent: a staff user of ITFlow, not an AI assistant and not a Contact.',
    '- Archive vs Delete: Archive hides a record and can be undone, except for Ticket replies and Internal Notes, which have no unarchive tool. Delete is permanent. Prefer Archive unless the user clearly wants the record gone for good.',
  ];
  if (modules.includes('support')) {
    terms.push(
      '- Internal Note vs Public Reply: an Internal Note on a Ticket is seen by staff only. A Public Reply is emailed to the Contact. When in doubt, do not send a Public Reply.',
    );
  }
  return `Terms:\n${terms.join('\n')}`;
}

/** Only names registered tools, because the assistant would search for the others in vain. */
function describeWorkflows(registeredTools: readonly ToolDefinition[]): string {
  const registered = new Set(registeredTools.map((tool) => tool.name));
  const has = (...names: string[]) => names.every((name) => registered.has(name));

  const steps: string[] = [];
  const clientLists = [
    'itflow_list_contacts',
    'itflow_list_tickets',
    'itflow_list_assets',
    'itflow_list_documents',
    'itflow_list_invoices',
    'itflow_list_contracts',
    'itflow_list_events',
  ].filter((name) => has(name));

  if (has('itflow_list_clients') && clientLists.length > 0) {
    steps.push(
      `- Records of a Client: get its client_id from itflow_list_clients (client_name matches only the exact name, so list without it if nothing is found), then pass it to ${clientLists.join(', ')} and similar tools.`,
    );
  } else if (clientLists.length > 0) {
    steps.push(
      '- Records of a Client: there is no tool to look up Clients here, so take the client_id from a record you already have or ask the user.',
    );
  }
  if (has('itflow_get_ticket', 'itflow_list_ticket_replies')) {
    steps.push(
      '- Working on a Ticket: read it with itflow_get_ticket and itflow_list_ticket_replies before changing it or summarizing it.',
    );
  }
  if (has('itflow_list_agents', 'itflow_update_ticket')) {
    steps.push(
      '- Assigning a Ticket: get the Agent ID from itflow_list_agents, then use itflow_update_ticket.',
    );
  }
  if (has('itflow_create_invoice', 'itflow_mark_invoice_sent')) {
    const send = has('itflow_send_invoice')
      ? ' itflow_send_invoice emails it.'
      : '';
    steps.push(
      `- Billing a Client: itflow_create_invoice makes a draft with its line items. itflow_mark_invoice_sent only records it as sent, without an email.${send}`,
    );
  }
  const cappedNote = has('itflow_list_tickets')
    ? ' If scan_complete is false, a higher offset finds nothing more: narrow the search, for example with client_id, or say that older records were not searched.'
    : '';
  steps.push(
    `- Lists are paged: while has_more is true, repeat the call with a higher offset if the tool takes one.${cappedNote}`,
  );
  return `Workflows:\n${steps.join('\n')}`;
}

/**
 * The MCP server instructions for this config. MCP clients may cut long instructions off,
 * so the most important parts come first.
 */
export function buildInstructions(
  config: ItflowConfig,
  registeredTools: readonly ToolDefinition[],
): string {
  return [
    describePurpose(config.modules),
    describeSafety(config),
    describeModules(config, registeredTools),
    describeTerms(config.modules),
    describeWorkflows(registeredTools),
  ].join('\n\n');
}
