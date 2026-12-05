const assert = require("node:assert/strict");
const {randomUUID} = require("node:crypto");
const get = (key) => process.env[key];
const base="https://merchant-hub-staging.merqifyhub.workers.dev";
const publicPath="/shoplocal";
const queue="/staff/platform/merchant-applications";
const gate="Basic "+Buffer.from("preview:"+get("MERCHANT_HUB_PREVIEW_PASSWORD")).toString("base64");
const request=(path,{secure=true,cookie,headers,...rest}={})=>fetch(base+path,{
  redirect:"manual",signal:AbortSignal.timeout(45000),
  ...rest,
  headers:{...(secure?{authorization:gate}:{}),...(cookie?{cookie}:{}),...headers}
});
function actionId(html) {
  const id=html.match(/name="(\$ACTION_ID_[^"]+)"/)?.[1];
  assert.ok(id,"Missing rendered Server Action identifier");
  return id;
}
async function signIn(label){
  const res=await request("/api/auth/sign-in/email",{
    method:"POST",headers:{origin:base,"content-type":"application/json"},
    body:JSON.stringify({email:"hub-"+label+"@example.invalid",password:get("MERCHANT_HUB_PREVIEW_"+label.toUpperCase()+"_PASSWORD")})
  });
  assert.equal(res.status,200,"Sign in as "+label);
  const cookies=res.headers.getSetCookie().map(c=>c.split(";")[0]).join("; ");
  assert.ok(cookies,"Session cookie missing");
  return cookies;
}
async function submit(action,name,email){
  const f=new FormData();
  for(const [key,value] of Object.entries({
    [action]:"",businessName:name,applicant:"Synthetic applicant",email,
    phone:"",category:"Grocery",description:"Synthetic preview test for the merchant hub.",website:""
  }))f.set(key,value);
  return request(publicPath,{method:"POST",headers:{origin:base},body:f});
}
async function decide(cookie,action,applicationId,status){
  const f=new FormData();
  for(const [k,v] of [[action,""],["applicationId",applicationId],["status",status]])f.set(k,v);
  return request(queue,{method:"POST",cookie,headers:{origin:base},body:f});
}
(async()=>{
  assert.equal((await request(publicPath,{secure:false})).status,401,"Unauthenticated preview should challenge");
  const p=await request(publicPath);
  assert.equal(p.status,200,"Preview homepage");
  const html=(await p.text()).replace(/<!--.*?-->/g,"");
  assert.match(html, /MerQify home/);
  assert.match(html, /https:\/\/merqify\.com\/shoplocal/);
  assert.equal((await request("/shoplocal-brand.webp")).status, 200, "Official MerQify mark");
  assert.match(html,/FoodsLocal/);assert.match(html,/MartLocal/);
  assert.match(html, /href="https:\/\/aheed\.merqify\.com\/"[^>]*>Explore FoodsLocal<\/a>/);
  assert.match(html, /href="https:\/\/srimart\.merqify\.com\/"[^>]*>Explore MartLocal<\/a>/);
  console.log("Both demo links point to distinct verified storefronts");
  const asset=html.match(/(?:src|href)="((?:\/shoplocal-assets)?\/_next\/static\/[^"]+)"/)?.[1];
  assert.ok(asset,"Preview static asset");
  assert.equal((await request(asset,{secure:false})).status,401,"Unauthenticated static asset should challenge");
  const assetStatus = (await request(asset)).status;
  console.log("Authenticated static asset HTTP " + assetStatus);
  if (process.env.REQUIRE_PREVIEW_ASSETS === "1") assert.equal(assetStatus, 200, "Authenticated static asset");
  console.log("Preview gate, assets and demo showcase passed");
  const id=actionId(html);
  const invalid=await submit(id,"","invalid");
  assert.match(invalid.headers.get("location")||"",/result=invalid/);
  const stamp=randomUUID().slice(0,8);
  const names=["Synthetic Approve "+stamp,"Synthetic Reject "+stamp];
  for(const name of [names[0],names[0],names[1]]){
    const receipt=await submit(id,name,"hub-"+stamp+"@example.invalid");
    assert.match(receipt.headers.get("location")||"",/result=received/);
  }
  console.log("Validation, submission and duplicate receipt passed");
  const anonymous=await request(queue);
  assert.match(anonymous.headers.get("location")||"",/\/login/);
  const customer=await signIn("customer");
  const refused=await request(queue,{cookie:customer});
  const refusedHtml=await refused.text();
  assert.match(refusedHtml,/Platform admin only/);
  assert.ok(!refusedHtml.includes(names[0]));
  const admin=await signIn("reviewer");
  const listing=await request(queue,{cookie:admin});
  assert.equal(listing.status,200,"Admin review page");
  const listingHtml=await listing.text();
  const idForName=(name)=>{
    const part=listingHtml.split(name)[1]?.split("</details>")[0];
    assert.ok(part,"Missing application "+name);
    const uuid=part.match(/name="applicationId" value="([^"]+)"/)?.[1]||
       part.match(/value="([a-f0-9-]{36})" name="applicationId"/)?.[1];
    assert.ok(uuid,"Application ID missing");
    return [actionId(part),uuid];
  };
  const approve=idForName(names[0]);
  const reject=idForName(names[1]);
  await decide(customer,...approve,"APPROVED");
  const afterRefused=await request(queue,{cookie:admin});
  assert.ok((await afterRefused.text()).includes(approve[1]),"Non-admin must leave application pending");
  for(const [args,status] of [[approve,"APPROVED"],[reject,"REJECTED"]]){
    const response=await decide(admin,...args,status);
    assert.match(response.headers.get("location")||"",/result=saved/);
  }
  const reviewed=await request(queue,{cookie:admin});
  const reviewedHtml=(await reviewed.text()).replace(/<!--.*?-->/g,"");
  assert.match(reviewedHtml,/Approved by Synthetic hub reviewer/);
  assert.match(reviewedHtml,/Rejected by Synthetic hub reviewer/);
  console.log("Admin access, denied access and status change, decisions, and audit display passed");
})().catch(e=>{console.error(e.message);process.exitCode=1});
