import test from "node:test";
import { setImmediate } from "node:timers/promises";
import assert from "node:assert/strict";
import { Timestamp } from "firebase/firestore";
import { activityLabel, formatActivityDate, latestUserActivity, deviceDeletionBlock, userDeletionBlock, deletionWindowBlock, deviceRetirementBlock } from "./adminDeletion.js";
import { selectDeviceGroups, selectUserItems, indexDevicesByAccount, userStatus } from "./adminSorting.js";
import { resolveRoles } from "./rolePolicy.js";
import { onboardingStatus } from "./accountPolicy.js";
import { audioEligible } from "./audioManagement.js";
import { startDeviceBootstrap } from "./deviceRegistration.js";

const now=Date.parse("2026-12-15T11:05:00Z"), stamp=Timestamp.fromMillis(now-300000);
const viewer={roles:["viewer"],approvedAt:stamp,refereeRevokedAt:null,disabled:false};
const device={id:"d",deviceId:"d",userId:"u",permissions:["viewer"],mode:"standby",createdAt:stamp,lastHeartbeat:stamp,systemName:"test",nickName:""};
const base={device,account:viewer,actorUid:"admin",actorDeviceId:"a",verified:true,live:{}};
const userBase={item:{uid:"u",account:viewer,request:{status:"approved",reviewedAt:stamp}},actorUid:"admin",devices:[device],live:{},verified:true};

test("activity uses local timezone and explicit relative age without inventing missing dates",()=>{
  assert.equal(activityLabel(stamp,now),formatActivityDate(stamp)+" (5 minutes ago)");
  assert.match(formatActivityDate(stamp),/15 Dec 2026, \d+:\d{2} [AP]M/);
  assert.match(activityLabel(now-3*86400000,now),/3 days ago/);
  assert.equal(activityLabel(null,now),"Last activity unavailable");
  assert.equal(activityLabel("2026-12-15",now),"Last activity unavailable");
  assert.equal(formatActivityDate(Infinity),"Not recorded");
  assert.match(activityLabel(now+1000,now),/clock discrepancy/);
  assert.equal(formatActivityDate("2026-12-15T11:00:00Z"),formatActivityDate(stamp));
});
test("user activity uses associated device events, not account modifications",()=>{
  assert.equal(latestUserActivity([device,{...device,createdAt:now,manualPullConfirmedAt:now-100}]),now);
  assert.equal(latestUserActivity([{updatedAt:now,authorityClaimedAt:now}]),null);
  assert.equal(latestUserActivity([]),null);
});
test("eligible never-primary standby and projector deletion; no heartbeat recency dependency",()=>{
  assert.equal(deviceDeletionBlock(base),"");
  assert.equal(deviceDeletionBlock({...base,device:{...device,mode:"projector",lastHeartbeat:1}}),"");
  assert.match(deviceDeletionBlock({...base,device:{...device,mode:"primary"}}),/Transfer Primary/);
  assert.match(deviceDeletionBlock({...base,live:{audioAssignment:{deviceId:"d"}}}),/audio/);
  assert.match(deviceDeletionBlock({...base,actorDeviceId:"d"}),/protected/);
  assert.match(deviceDeletionBlock({...base,actorUid:"u"}),/session protection/);
  assert.equal(deviceDeletionBlock({...base,account:{roles:["admin"]}}),"");
  assert.match(deviceDeletionBlock({...base,device:{...device,authorityReleasedAt:stamp}}),/Recovery safety/);
  assert.match(deviceDeletionBlock({...base,device:{...device,createdAt:null}}),/Recovery safety/);
  assert.match(deviceDeletionBlock({...base,verified:false}),/unavailable/);
});
test("unrelated match and handover do not block deletion; malformed or unavailable assignment state fails closed",()=>{
  for(const matchStatus of ["live","paused","finished","unknown"])assert.equal(deletionWindowBlock({gameState:{matchStatus}},null,true),"");
  assert.equal(deletionWindowBlock({authority:{deviceId:"other",epoch:2}},null,true),"");
  assert.equal(deletionWindowBlock({authority:{deviceId:"other",epoch:2}},{mode:"primary",requiresManualPull:true},true),"");
  assert.match(deletionWindowBlock({authority: false},null,true),/malformed/);
});
test("eligible viewer and unapproved registrations; protected admins, referee and uncertain history",()=>{
  assert.equal(userDeletionBlock(userBase),"");
  for(const status of ["pending","rejected"])assert.equal(userDeletionBlock({...userBase,item:{uid:"u",request:{status}},devices:[]}),"");
  assert.match(userDeletionBlock({...userBase,actorUid:"u"}),/protected/);
  assert.match(userDeletionBlock({...userBase,item:{uid:"u",account:{roles:["admin"]}}}),/protected/);
  assert.match(userDeletionBlock({...userBase,item:{uid:"u",account:{...viewer,roles:["referee"]}}}),/Recovery/);
  assert.match(userDeletionBlock({...userBase,item:{uid:"u",account:{...viewer,refereeRevokedAt:stamp}}}),/Recovery/);
  assert.match(userDeletionBlock({...userBase,devices:[{...device,mode:"primary"}]}),/Transfer Primary/);
  assert.match(userDeletionBlock({...userBase,live:{audioAssignment:{deviceId:"d"}}}),/audio/);
});
test("deleted filters isolate explicit and account-derived tombstones and preserve ordinary sorting",()=>{
  const devices=[device,{...device,id:"old",deleted:true},{...device,id:"revoked",userId:"x"}];
  const identities=new Map([["revoked",{deleted:true}]]);
  const opts={devices,identities,search:"",modeFilter:"all",isOnline:()=>true};
  assert.deepEqual(selectDeviceGroups({...opts,onlineFilter:"all"}).devices.map(d=>d.id),["d"]);
  assert.deepEqual(selectDeviceGroups({...opts,onlineFilter:"deleted"}).devices.map(d=>d.id),["old","revoked"]);
  const items=[{uid:"u",account:viewer},{uid:"x",account:{...viewer,deleted:true}},{uid:"r",request:{status:"deleted"}}];
  const options={devicesByAccount:indexDevicesByAccount(devices),isOnline:()=>true,role:"all",search:""};
  assert.deepEqual(selectUserItems(items,{...options,statusFilter:"all"}).map(i=>i.uid),["u"]);
  assert.equal(selectUserItems(items,{...options,statusFilter:"deleted"}).length,2);
  assert.equal(userStatus(items[1]),"deleted");
});
test("deleted account authorization and deleted device audio eligibility are denied",()=>{
  assert.deepEqual(resolveRoles({...viewer,deleted:true}),[]);
  assert.equal(onboardingStatus({...viewer,deleted:true}),"deleted");
  assert.equal(audioEligible({...device,mode:"projector",deleted:true},null,"t"),false);
});
test("existing device bootstrap terminates on confirmed deletion and leaves storage alone",async()=>{
  const updates=[];
  let next, stopped=false;
  const stop=startDeviceBootstrap({uid:"u",deviceId:"d",register:async()=>{},subscribe:cb=>{next=cb;return()=>{stopped=true;};},onState:s=>updates.push(s)});
  await setImmediate();
  const snapshot=data=>({exists:()=>true,data:()=>data,metadata:{fromCache:false,hasPendingWrites:false}});
  next(snapshot(device)); assert.equal(updates.at(-1).status,"ready");
  next(snapshot({...device,deleted:true})); assert.equal(updates.at(-1).status,"permission-denied"); assert.equal(stopped,true);
  stop();
});

test("former Primary and same-account unused registrations become eligible only after owner retirement",()=>{
  const former={...device,authorityEpoch:2,authorityReleasedAt:stamp};
  const retired={...former,retired:true,retiredBy:"u",retiredAt:stamp,retiredEpoch:2};
  assert.match(deviceDeletionBlock({...base,device:former}),/original device/);
  assert.equal(deviceDeletionBlock({...base,device:retired,actorUid:"u",account:{roles:["admin"]}}),"");
  assert.match(deviceDeletionBlock({...base,device:retired,actorUid:"u",actorDeviceId:"d"}),/current Admin/);
  assert.match(deviceDeletionBlock({...base,device:{...retired,retiredEpoch:1}}),/Recovery safety/);
  assert.equal(deviceRetirementBlock({...base,device:former}),"");
  assert.match(deviceRetirementBlock({...base,device:former,live:{gameState:{matchStatus:"live"}}}),/successor Primary/);
  assert.match(deviceRetirementBlock({...base,device:former,live:{authority:{deviceId:"d"}}}),/Transfer Primary/);
  assert.match(deviceRetirementBlock({...base,device:former,live:{audioAssignment:{deviceId:"d"}}}),/audio/);
});
test("tracked Referee and former Referee require zero open devices",()=>{
  const tracked={...viewer,roles:["referee"],deviceRegistry:{open:1}};
  assert.match(userDeletionBlock({...userBase,item:{...userBase.item,account:tracked}}),/1 open/);
  for(const roles of [["referee"],["viewer"]]){
    const closed={...tracked,roles,refereeRevokedAt:stamp,deviceRegistry:{open:0}};
    assert.equal(userDeletionBlock({...userBase,item:{...userBase.item,account:closed},devices:[{...device,deleted:true}]}),"");
    assert.match(userDeletionBlock({...userBase,item:{...userBase.item,account:closed},devices:[device]}),/Retire/);
  }
});

test("optional model metadata does not change never-Primary or historical authority deletion safety",()=>{
  const enriched={...device,deviceModel:"SM-S911B",deviceModelName:"Samsung Galaxy S23"};
  assert.equal(deviceDeletionBlock({...base,device:enriched}),"");
  assert.match(deviceDeletionBlock({...base,device:{...enriched,authorityReleasedAt:stamp}}),/Recovery safety/);
});
