// Adversarial checks Part 2 slice. Run via rolldown like auth script.
import { canonicalJson, checkStepUpFreshness, payloadHash, stepUpRequiredBody } from '../api/_lib/step-up.ts';
import { maskDestination } from '../api/_lib/security-alert.ts';
let f=0; const check=(n:string,ok:boolean)=>{console.log(`${ok?'PASS':'FAIL'} ${n}`); if(!ok)f++;};
const now=1_800_000_000_000; const base={sub:'platform-admin' as const,session_version:1,iat:Math.floor(now/1000),exp:Math.floor(now/1000)+14400};
check('fresh password ok', checkStepUpFreshness({...base,auth_method:'password'},now).ok);
check('fresh google_gate ok', checkStepUpFreshness({...base,auth_method:'google_gate'},now).ok);
check('sso rejected', !checkStepUpFreshness({...base,auth_method:'google_sso'},now).ok);
check('legacy no-method rejected', !checkStepUpFreshness(base,now).ok);
check('stale 31m rejected', !checkStepUpFreshness({...base,auth_method:'password',iat:base.iat-31*60},now).ok);
check('future rejected', !checkStepUpFreshness({...base,auth_method:'password',iat:base.iat+3600},now).ok);
check('canonical order stable', canonicalJson({b:1,a:{d:2,c:3}})===canonicalJson({a:{c:3,d:2},b:1}));
check('payload tamper changes hash', payloadHash('PAYOUT_WITHDRAWAL_REQUEST',{amount:100})!==payloadHash('PAYOUT_WITHDRAWAL_REQUEST',{amount:101}));
check('action scope changes hash', payloadHash('BULK_DATA_EXPORT',{x:1})!==payloadHash('PAYOUT_DESTINATION_UPDATE',{x:1}));
check('403 body code', stepUpRequiredBody('PAYOUT_WITHDRAWAL_REQUEST').code==='STEP_UP_REQUIRED');
check('mask destination', maskDestination('01090678070')==='****8070');
if(f) process.exit(1);
