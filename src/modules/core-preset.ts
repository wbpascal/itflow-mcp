/**
 * The Core Preset (ADR-0001): the most used tools across several Modules, for MCP clients that
 * load every tool up front. At most 40. Update CORE_PRESET_SUMMARIES in src/instructions.ts along.
 */
export const CORE_PRESET_TOOL_NAMES: readonly string[] = [
  // Clients
  'itflow_list_clients',
  'itflow_get_client',
  'itflow_list_contacts',
  'itflow_get_contact',
  'itflow_create_contact',
  'itflow_update_contact',
  'itflow_list_locations',
  'itflow_list_vendors',
  // Support
  'itflow_list_tickets',
  'itflow_get_ticket',
  'itflow_create_ticket',
  'itflow_update_ticket',
  'itflow_resolve_ticket',
  'itflow_close_ticket',
  'itflow_reopen_ticket',
  'itflow_list_ticket_replies',
  'itflow_add_ticket_internal_note',
  'itflow_send_ticket_public_reply',
  'itflow_list_ticket_tasks',
  'itflow_create_ticket_task',
  'itflow_complete_ticket_task',
  // Docs
  'itflow_list_assets',
  'itflow_get_asset',
  'itflow_create_asset',
  'itflow_update_asset',
  'itflow_list_documents',
  'itflow_get_document',
  'itflow_create_document',
  'itflow_update_document',
  'itflow_list_networks',
  'itflow_list_domains',
  'itflow_list_certificates',
  'itflow_list_software',
  'itflow_list_kb_articles',
  'itflow_get_kb_article',
  // Ops, needed to assign Tickets
  'itflow_list_agents',
];
