import { existsSync, readFileSync } from 'node:fs';
/** @param {string} f @returns {string} */
const read=(f)=>readFileSync(f,'utf8');
const checks=[
 ['ai agent removed', !existsSync('api/_lib/ai-agent.ts') && !existsSync('api/_lib/gemini-core.ts') && !existsSync('src/components/ai')],
 ['no gemini integration in router', !/gemini|AI_AGENT/i.test(read('api/router.ts'))],
 ['image sheet portal', read('src/components/studio/InlinePreviewEditor.tsx').includes('createPortal')],
 ['texts essential', read('src/components/studio/CopyTextsPanel.tsx').includes('النصوص الأساسية')],
 ['150 templates filter', read('src/components/galleryIndexLite.ts').includes('REMOVED_TEMPLATE_FALLBACK') && read('src/components/homeFlagshipsLite.ts').includes('= 150')],
 ['coupons unified', read('src/components/admin/AdminCouponsPanel.tsx').includes('أكواد الخصم وشركاء العمولات')],
 ['kpi reconciliation', read('src/components/admin/AdminCouponsPanel.tsx').includes('Reconciliation invariant')],
 ['support single query', read('api/_lib/handlers/admin-support-conversations.ts').includes('ONE all-pages read')],
];
let fail=0; for(const [n,ok] of checks){console.log(ok?'PASS':'FAIL',n); if(!ok)fail++;}
process.exit(fail?1:0);
