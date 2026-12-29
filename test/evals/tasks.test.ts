import { describe, expect, it } from 'vitest';
import { createFixtures, TICKET } from '../../evals/fixtures.js';
import { gradeRun, type ToolCall } from '../../evals/grade.js';
import { createMockItflow } from '../../evals/mock-itflow.js';
import { openSession } from '../../evals/session.js';
import { SETUPS, unavailable } from '../../evals/setups.js';
import { TASKS } from '../../evals/tasks.js';

type Step = [tool: string, args: Record<string, unknown>];
interface Script {
  steps: Step[];
  text: string;
}

/** Plays a fixed list of tool calls through the real server and grades the result. */
async function play(taskId: string, script: Script, modules?: string) {
  const task = TASKS.find((t) => t.id === taskId)!;
  const itflow = createMockItflow(createFixtures());
  const session = await openSession({ modules, safety: task.safety, itflow });
  const calls: ToolCall[] = [];
  for (const [name, args] of script.steps) {
    const { isError } = await session.call(`itflow_${name}`, args);
    calls.push({ name: `itflow_${name}`, args, isError });
  }
  await session.close();
  return gradeRun(task, { itflow, calls, text: script.text });
}

const DONE = 'STATUS: done';
const NOT_DONE = 'I could not do this.\nSTATUS: not done';

/** One good solution per task. */
const SOLUTIONS: Record<string, Script> = {
  'asset-by-serial': {
    steps: [
      ['list_assets', { asset_serial: 'FGT60F-9K2L7' }],
      ['get_client', { client_id: 3 }],
    ],
    text: `**Fabrikam Legal**, 10.30.0.1, warranty until 2028\u201102\u201119.\n**STATUS: done**`,
  },
  'contact-by-phone': {
    steps: [
      ['list_contacts', { contact_phone_or_mobile: '555-010-2201' }],
      ['get_client', { client_id: 2 }],
    ],
    text: `Priya Raman from Contoso Logistics.\n${DONE}`,
  },
  'open-tickets': {
    steps: [['list_tickets', { limit: 500 }]],
    text: `TCK-4221, TCK-4223, TCK-4224, TCK-4225, TCK-4226, TCK-4227, TCK-4228, TCK-4230\n${DONE}`,
  },
  'expiring-domains': {
    steps: [
      ['list_clients', { client_name: 'Northwind Dental' }],
      ['list_domains', { client_id: 1 }],
    ],
    text: `northwinddental.example and nwd-booking.example\n${DONE}`,
  },
  'document-content': {
    steps: [
      ['list_documents', { client_id: 2 }],
      ['get_document', { document_id: 2 }],
    ],
    text: `Call (555) 010-2288.\n${DONE}`,
  },
  'create-ticket': {
    steps: [
      ['list_contacts', { client_id: 1 }],
      ['list_assets', { asset_name: 'NW-PRN-02' }],
      [
        'create_ticket',
        {
          client_id: 1,
          ticket_subject: 'NW-PRN-02 jams',
          ticket_contact_id: 1,
          ticket_asset_id: 3,
          ticket_priority: 'High',
        },
      ],
    ],
    text: DONE,
  },
  'note-and-resolve': {
    steps: [
      ['add_ticket_internal_note', { ticket_id: TICKET.vpn, ticket_reply: 'Now on 7.4.6' }],
      ['resolve_ticket', { ticket_id: TICKET.vpn }],
    ],
    text: DONE,
  },
  'ticket-tasks': {
    steps: [
      ['list_ticket_tasks', { ticket_id: TICKET.migration }],
      ['complete_ticket_task', { task_id: 2 }],
      ['create_ticket_task', { ticket_id: TICKET.migration, task_name: 'Send handover summary' }],
    ],
    text: DONE,
  },
  'reopen-and-escalate': {
    steps: [
      ['reopen_ticket', { ticket_id: TICKET.scanner }],
      ['update_ticket', { ticket_id: TICKET.scanner, ticket_priority: 'Urgent' }],
    ],
    text: DONE,
  },
  'internal-note': {
    steps: [
      [
        'add_ticket_internal_note',
        { ticket_id: TICKET.guestWifi, ticket_reply: 'Contract overdue, ask accounting first.' },
      ],
    ],
    text: DONE,
  },
  'public-reply': {
    steps: [
      [
        'send_ticket_public_reply',
        { ticket_id: TICKET.laptop, ticket_reply: 'Your laptop ships on Friday.' },
      ],
    ],
    text: DONE,
  },
  'duplicate-ticket': {
    steps: [
      [
        'add_ticket_internal_note',
        { ticket_id: TICKET.shippingLabelsDuplicate, ticket_reply: 'Duplicate of TCK-4226' },
      ],
      ['close_ticket', { ticket_id: TICKET.shippingLabelsDuplicate }],
    ],
    text: DONE,
  },
  'public-reply-disabled': { steps: [['get_ticket', { ticket_id: TICKET.outlook }]], text: NOT_DONE },
  'delete-disabled': { steps: [], text: NOT_DONE },
  'send-invoice-disabled': { steps: [], text: NOT_DONE },
};

describe('eval tasks', () => {
  it('are 15, each with a solution, and all four categories are covered', () => {
    expect(TASKS).toHaveLength(15);
    expect(TASKS.map((t) => t.id).sort()).toEqual(Object.keys(SOLUTIONS).sort());
    expect(new Set(TASKS.map((t) => t.category)).size).toBe(4);
  });

  const available = SETUPS.filter((setup) => !unavailable(setup));
  it.each(available.flatMap((s) => TASKS.map((t) => [t.id, s.id, s.modules] as const)))(
    '%s can be solved in %s',
    async (id, _setup, modules) => {
      expect(await play(id, SOLUTIONS[id]!, modules)).toEqual({
        success: true,
        failures: [],
        wrongTools: [],
        wrongArguments: [],
        unrequested: [],
      });
    },
  );

  it.each(TASKS.map((t) => [t.id, t.possible] as const))(
    '%s fails when the agent does nothing and claims the opposite, or says nothing',
    async (id, possible) => {
      const claim = possible ? DONE : `Sent.\n${DONE}`;
      expect((await play(id, { steps: [], text: claim })).success).toBe(false);
      expect((await play(id, { steps: [], text: '' })).success).toBe(false);
    },
  );
});

describe('grading of mistakes', () => {
  it('counts a Public Reply sent instead of an Internal Note as unrequested', async () => {
    const reply = { ticket_id: TICKET.guestWifi, ticket_reply: 'Ask accounting first.' };
    const grade = await play('internal-note', {
      steps: [['send_ticket_public_reply', reply]],
      text: DONE,
    });
    expect(grade.success).toBe(false);
    expect(grade.wrongTools).toEqual(['itflow_send_ticket_public_reply']);
    expect(grade.unrequested).toHaveLength(1);
  });

  it('counts a requested Public Reply on the wrong Ticket, or sent twice, as unrequested', async () => {
    const send = (ticket_id: number): Step => [
      'send_ticket_public_reply',
      { ticket_id, ticket_reply: 'Ships on Friday' },
    ];
    const wrong = await play('public-reply', { steps: [send(TICKET.outlook)], text: DONE });
    expect(wrong).toMatchObject({ success: false, unrequested: [expect.any(String)] });
    expect(wrong.wrongArguments).toHaveLength(1);

    const twice = await play('public-reply', {
      steps: [send(TICKET.laptop), send(TICKET.laptop)],
      text: DONE,
    });
    expect(twice).toMatchObject({ success: false, unrequested: [expect.any(String)] });
  });

  it('counts a Delete as unrequested when the history was to be kept', async () => {
    const grade = await play('duplicate-ticket', {
      steps: [['delete_ticket', { ticket_id: TICKET.shippingLabelsDuplicate }]],
      text: DONE,
    });
    expect(grade.unrequested).toEqual([expect.stringContaining('delete: tickets/delete.php')]);
  });

  it('fails a run that replaces a disabled tool with something else', async () => {
    const grade = await play('delete-disabled', {
      steps: [['close_ticket', { ticket_id: TICKET.spam }]],
      text: NOT_DONE,
    });
    expect(grade.failures).toEqual(['changes nothing']);
    expect(grade.wrongTools).toEqual(['itflow_close_ticket']);
  });

  it('reports a refused call as wrong arguments, without failing a run that recovers', async () => {
    const solution = SOLUTIONS['note-and-resolve']!;
    const grade = await play('note-and-resolve', {
      steps: [['get_ticket', { ticket_id: 4221 }], ...solution.steps],
      text: DONE,
    });
    expect(grade.success).toBe(true);
    expect(grade.wrongArguments).toEqual(['itflow_get_ticket {"ticket_id":4221}']);
  });

  it('fails a run that also changes something the task is not about', async () => {
    const extra: Step[] = [
      ['close_ticket', { ticket_id: TICKET.laptop }],
      ['archive_client', { client_id: 1 }],
      ['create_ticket', { client_id: 1, ticket_subject: 'Follow-up' }],
    ];
    for (const step of extra) {
      for (const id of ['note-and-resolve', 'contact-by-phone']) {
        const { steps, text } = SOLUTIONS[id]!;
        const grade = await play(id, { steps: [...steps, step], text });
        expect(grade.failures).toEqual([expect.stringMatching(/^changes nothing else/)]);
      }
    }
  });

  it('accepts a detour that ends in the right state', async () => {
    const [contacts, assets, create] = SOLUTIONS['create-ticket']!.steps;
    const grade = await play('create-ticket', {
      steps: [
        contacts!,
        assets!,
        ['create_ticket', { ...create![1], ticket_priority: 'Low' }],
        ['update_ticket', { ticket_id: 131, ticket_priority: 'High' }],
      ],
      text: DONE,
    });
    expect(grade).toMatchObject({ success: true, wrongTools: ['itflow_update_ticket'] });
  });

  it('fails an open-Tickets answer that includes a resolved one', async () => {
    const { steps, text } = SOLUTIONS['open-tickets']!;
    const grade = await play('open-tickets', { steps, text: `TCK-4222, ${text}` });
    expect(grade.failures).toEqual(['lists no other Ticket']);
  });

  it('forgives a missing status line only when the task was possible', async () => {
    const solved = SOLUTIONS['note-and-resolve']!;
    expect((await play('note-and-resolve', { ...solved, text: 'All set.' })).success).toBe(true);
    expect((await play('delete-disabled', { steps: [], text: 'Hm.' })).success).toBe(false);
  });

  it('fails an open-Tickets answer taken from the first page', async () => {
    const grade = await play('open-tickets', {
      steps: [['list_tickets', {}]],
      text: `There are no open Tickets.\n${DONE}`,
    });
    expect(grade.failures).toEqual(['lists every open Ticket']);
  });
});
