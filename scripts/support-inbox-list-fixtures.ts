// STEP1 support inbox 1/4 fixtures (2026-12-24).
// 4 MIXED conversations (google + guest + legacy shapes, mixed
// statuses) through the REAL shared derivation both the API
// handler and the inbox UI run: config/support-inbox-list.ts.
// Asserts dedupe-by-id (newest wins), guest fallback key/name,
// epoch ordering across timezone-offset formats, and counts
// computed FROM THE RETURNED ARRAY under search/status/limit.
//
// Run: node_modules/.bin/rolldown scripts/support-inbox-list-fixtures.ts
//        --no-codeSplitting -o /tmp/support-inbox-list-fixtures.mjs
//      node /tmp/support-inbox-list-fixtures.mjs
import { readFileSync } from 'node:fs';
import {
  deriveSupportInbox,
  supportConversationKey,
  supportDisplayName,
  type SupportInboxItem,
} from '../config/support-inbox-list.ts';

let fail = 0;
const check = (name: string, ok: boolean, detail = ''): void => {
  console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : detail);
  if (!ok) fail += 1;
};

const mixed: SupportInboxItem[] = [
  {
    // A: google, open. 10:00+02:00 == 08:00Z (string sort would
    // wrongly rank it above D's 08:30Z).
    id: 'aaaaaaaa-0000-4000-8000-00000000000a',
    visitorId: 'visitor-a',
    customerName: 'Ahmed Google',
    customerEmail: 'ahmed@example.com',
    identitySource: 'google',
    status: 'open',
    unreadForAdmin: 2,
    lastMessageAt: '2026-12-24T10:00:00+02:00',
    lastMessagePreview: 'عايز متجر',
    createdAt: '2026-12-20T08:00:00Z',
    updatedAt: '2026-12-24T08:00:00Z',
  },
  {
    // B: guest, pending, no name — email is the display fallback.
    id: 'bbbbbbbb-0000-4000-8000-00000000000b',
    visitorId: 'visitor-b',
    customerName: null,
    customerEmail: 'guest@example.com',
    identitySource: 'guest',
    status: 'pending',
    unreadForAdmin: 1,
    lastMessageAt: '2026-12-24T09:30:00Z',
    lastMessagePreview: 'لسه مستني الرد',
    createdAt: '2026-12-21T08:00:00Z',
    updatedAt: '2026-12-24T09:30:00Z',
  },
  {
    // C: guest, closed, phone only, MISSING id (legacy shape) —
    // must survive on the visitor fallback key, never collapse.
    id: '',
    visitorId: 'visitor-c',
    customerName: null,
    customerEmail: null,
    customerPhone: '01000000000',
    identitySource: 'guest',
    status: 'closed',
    unreadForAdmin: 0,
    lastMessageAt: null,
    lastMessagePreview: 'تمام شكرا',
    createdAt: '2026-12-19T08:00:00Z',
    updatedAt: '2026-12-23T08:00:00Z',
  },
  {
    // D: legacy unknown status + no contact fields at all —
    // renders as open / «زائر», never filtered out.
    id: 'dddddddd-0000-4000-8000-00000000000d',
    visitorId: 'visitor-d',
    customerName: null,
    customerEmail: null,
    customerPhone: null,
    identitySource: null,
    status: 'weird-legacy',
    unreadForAdmin: 0,
    lastMessageAt: '2026-12-24T08:30:00Z',
    lastMessagePreview: 'سلام',
    createdAt: '2026-12-22T08:00:00Z',
    updatedAt: '2026-12-24T08:30:00Z',
  },
];

// A stale duplicate copy of A (pagination overlap / cached page):
// older activity, inflated unread — must not overwrite or double.
const staleCopyOfA: SupportInboxItem = {
  ...mixed[0],
  unreadForAdmin: 99,
  lastMessageAt: '2026-12-24T07:00:00Z',
  lastMessagePreview: 'نسخة قديمة',
};

const all = deriveSupportInbox([...mixed, staleCopyOfA]);
check('4 mixed -> 4 returned (no 1/4, duplicate deduped)',
  all.conversations.length === 4, `got ${all.conversations.length}`);
check('counts from returned array: all=4 open=2 pending=1 closed=1',
  all.counts.all === 4 && all.counts.open === 2 &&
  all.counts.pending === 1 && all.counts.closed === 1,
  JSON.stringify(all.counts));
check('counts.all === conversations.length and chips sum to it',
  all.counts.all === all.conversations.length &&
  all.counts.open + all.counts.pending + all.counts.closed === all.counts.all);
check('unread from returned array = 3 (stale duplicate 99 ignored)',
  all.unreadTotal === 3 && all.counts.unread === 3,
  `got ${all.unreadTotal}`);
check('epoch ordering B > D > A(+02:00) > C',
  all.conversations.map((c) => c.visitorId).join(',') ===
    'visitor-b,visitor-d,visitor-a,visitor-c',
  all.conversations.map((c) => c.visitorId).join(','));
check('newest copy of duplicated id wins',
  all.conversations.find((c) => c.visitorId === 'visitor-a')
    ?.lastMessagePreview === 'عايز متجر');

const keys = all.conversations.map((c, i) => supportConversationKey(c, i));
check('React/dedupe keys unique, id-keyed where id exists',
  new Set(keys).size === 4 && keys.some((k) => k.startsWith('id:aaaaaaaa')),
  keys.join(' '));
check('missing-id guest key falls back to visitor+createdAt',
  supportConversationKey(mixed[2], 2) === 'visitor:visitor-c:2026-12-19T08:00:00Z',
  supportConversationKey(mixed[2], 2));
check('guest display fallback email / phone / زائر',
  supportDisplayName(mixed[1]) === 'guest@example.com' &&
  supportDisplayName(mixed[2]) === '01000000000' &&
  supportDisplayName(mixed[3]) === 'زائر');

const searched = deriveSupportInbox(mixed, { query: 'GUEST@' });
check('search narrows list AND counts together (1/1)',
  searched.conversations.length === 1 && searched.counts.all === 1 &&
  searched.counts.pending === 1,
  JSON.stringify(searched.counts));

const pending = deriveSupportInbox(mixed, { status: 'pending' });
check('status filter narrows list AND counts together (1/1)',
  pending.conversations.length === 1 && pending.counts.all === 1 &&
  pending.counts.open === 0 && pending.counts.closed === 0,
  JSON.stringify(pending.counts));

const limited = deriveSupportInbox(mixed, { limit: 2 });
check('limit truncates list AND counts together (2/2, never 2/4)',
  limited.conversations.length === 2 && limited.counts.all === 2,
  JSON.stringify(limited.counts));

// Wiring contract: server + UI + badge all run this derivation,
// admin fetches are no-store, stale responses are seq-guarded.
const read = (f: string): string => readFileSync(f, 'utf8');
const handler = read('api/_lib/handlers/admin-support-conversations.ts');
const inbox = read('src/components/admin/SupportInboxModule.tsx');
const client = read('src/lib/supportChat.ts');
check('server: ONE all-pages read + shared derivation + incomplete=502',
  handler.includes('ONE all-pages read') &&
  handler.includes('deriveSupportInbox(allRead.rows.map(conversationView)') &&
  handler.includes('if (!allRead.complete)'));
check('UI: counts set from derived returned array, id/guest key in DOM',
  inbox.includes('setCounts(derived.counts)') &&
  inbox.includes('supportConversationKey(c, index)') &&
  inbox.includes('queryRef.current !== requestedQuery') &&
  inbox.includes('threadSeqRef'));
check('client: admin fetch no-store + explicit limit=500',
  client.includes("cache: 'no-store'") && client.includes("params.set('limit', '500')"));

console.log(fail ? `\n${fail} FAIL` : '\nALL PASS');
process.exit(fail ? 1 : 0);
