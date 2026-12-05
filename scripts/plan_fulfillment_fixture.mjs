// Shared Whop/Resend fixtures for the $29 Plan delivery path (used by test_plan_fulfillment.mjs and funnel.test.js).
import {planCreditCode,CREDIT_COMPANY,CREDIT_PLAN,CREDIT_PLAN_PRODUCT,CREDIT_SYSTEM_PRODUCT} from '../api/_plan-credit.js';
import {createCheckoutMetadata} from '../api/_checkout-attribution.js';

const config={WHOP_API_KEY:'test-whop',PLAN_CREDIT_SECRET:'fixture-stable-credit-secret-at-least-32chars',RESEND_API_KEY:'test-resend',WHOP_WEBHOOK_SECRET:'test-signature-secret',GA4_MEASUREMENT_ID:'G-TEST',GA4_API_SECRET:'test-ga',CHECKOUT_ATTRIBUTION_SECRET:'fixture-checkout-attribution-key-at-least-32',RESEND_PLAN_AUDIENCE_ID:'test-audience'};
const member={id:'mem_fixture',status:'completed',user:{id:'user_fixture',email:'buyer@example.test'},company:{id:CREDIT_COMPANY},plan:{id:CREDIT_PLAN},product:{id:CREDIT_PLAN_PRODUCT}};
const now=Math.floor(Date.now()/1000);
const checkoutMetadata=createCheckoutMetadata({planId:CREDIT_PLAN,consent:'granted',clientId:'123456789.1234567890',sessionId:String(now-60),utm:{utm_source:'instagram',utm_content:'garage_01'},position:'hero'},config.CHECKOUT_ATTRIBUTION_SECRET);
const payment={metadata:checkoutMetadata,paid_at:new Date().toISOString(),id:'pay_fixture',company:{id:CREDIT_COMPANY},plan:{id:CREDIT_PLAN},product:{id:CREDIT_PLAN_PRODUCT},status:'paid',currency:'usd',subtotal:27.62,refunded_amount:0,refunded_at:null,auto_refunded:false,user:member.user,membership:{id:member.id}};
const promo={id:'promo_fixture',code:planCreditCode('user_fixture',config.PLAN_CREDIT_SECRET),product:{id:CREDIT_SYSTEM_PRODUCT},promo_type:'flat_amount',amount_off:29,currency:'usd',unlimited_stock:false,one_per_customer:true,new_users_only:false,churned_users_only:false,existing_memberships_only:false,stock:1,uses:0,duration:'once',status:'active',expires_at:null};
function response(data={},status=200){return {ok:status>=200&&status<300,status,json:async()=>data};}
async function fixture(options,run){
 const oldEnv=process.env,oldFetch=globalThis.fetch;
 process.env={...config,...options.env};
 const calls=[];
 const request=async(url,opts={})=>{
  calls.push({url,method:opts.method||'GET',body:opts.body?JSON.parse(opts.body):undefined,headers:opts.headers});
  if(url.endsWith('/payments/pay_fixture'))return response(options.payment||payment);
  if(url.endsWith('/memberships/mem_fixture'))return response(options.member||member);
  if(url.includes('/promo_codes?'))return response({data:[options.promo||promo],page_info:{has_next_page:false}},options.couponStatus||200);
  if(url==='https://api.resend.com/emails')return response({id:'email_fixture'},options.emailStatus||200);
  if(url.includes('/audiences/'))return response({id:'contact_fixture'},options.audienceStatus||200);
  if(url.startsWith('https://www.google-analytics.com/'))return response({},204);
  throw new Error('Unexpected test network '+url);
 };
 globalThis.fetch=request;
 try{await run({request,calls});}finally{process.env=oldEnv;globalThis.fetch=oldFetch;}
}
const emails=calls=>calls.filter(c=>c.url==='https://api.resend.com/emails');

export {config,member,now,checkoutMetadata,payment,promo,response,fixture,emails};
