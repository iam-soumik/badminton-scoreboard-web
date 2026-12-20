import test from "node:test";
import assert from "node:assert/strict";
import { accountChangeBlock, validAccountRoles, validateRegistration, onboardingStatus, assignmentAfterRevocation, acceptAccountSnapshot, scoringSessionKey } from "./accountPolicy.js";
const good = {name:" Test Referee ",email:"ref@example.test",password:"local-password",confirmation:"local-password"};
test("registration validates fields and exact password confirmation",()=>{
  assert.equal(validateRegistration(good), "");
  for(const patch of [{name:" "},{email:"invalid"},{password:"123",confirmation:"123"},{confirmation:"wrong"}]) assert.notEqual(validateRegistration({...good,...patch}), "");
});
test("only supported, nonduplicated roles are selectable",()=>{
  for(const roles of [["admin"],["referee"],["viewer"],["admin","referee"]]) assert.equal(validAccountRoles(roles),true);
  for(const roles of [[],["admin","admin"],["viewer","referee"],["primary"],null]) assert.equal(validAccountRoles(roles),false);
});
test("self management and Admin disabling blocked; combined role may be reduced to Referee",()=>{
  const args={actorUid:"a",uid:"b",previous:{roles:["admin","referee"]},roles:["admin"],disabled:false};
  assert.equal(accountChangeBlock(args),"");
  assert.ok(accountChangeBlock({...args,uid:"a"}));
  assert.equal(accountChangeBlock({...args,roles:["referee"]}),"");
  assert.ok(accountChangeBlock({...args,roles:["viewer"]}));
  assert.ok(accountChangeBlock({...args,previous:{roles:["admin"]},roles:["referee"]}));
  assert.ok(accountChangeBlock({...args,disabled:true}));
});
test("Primary and audio owner revocation require safe reassignment",()=>{
  const args={actorUid:"a",uid:"b",previous:{roles:["referee"]},roles:["viewer"],disabled:false,devices:[{id:"d",userId:"b",mode:"primary"}],authority:{deviceId:"d"}};
  assert.match(accountChangeBlock(args),/Transfer Primary/);
  assert.equal(accountChangeBlock({...args,roles:["referee"]}),"");
  assert.match(accountChangeBlock({...args,devices:[{id:"d",userId:"b",mode:"projector"}],authority:null,audio:{deviceId:"d"},disabled:true}),/audio/);
});
test("disabled account status distinct from missing authorization",()=>{
  assert.equal(onboardingStatus({disabled:true}),"disabled"); assert.equal(onboardingStatus(null),"unapproved");
});

test("a revoked Primary assignment cannot be reused after role restoration", () => {
  const revoked = {seconds: 20, nanoseconds: 105};
  assert.equal(assignmentAfterRevocation(null, null), true);
  assert.equal(assignmentAfterRevocation(null, revoked), false);
  assert.equal(assignmentAfterRevocation({seconds: 19, nanoseconds: 999999999}, revoked), false);
  assert.equal(assignmentAfterRevocation(revoked, revoked), false);
  assert.equal(assignmentAfterRevocation({seconds: 20, nanoseconds: 106}, revoked), true);
});


test("account snapshot reconciliation never grants privileges from cache or pending writes", () => {
  const old = { roles: ["referee"], disabled: false, updatedAt: { seconds: 10, nanoseconds: 0 } };
  const metadata = {fromCache:true,hasPendingWrites:false};
  const later = {seconds:11,nanoseconds:0};
  assert.equal(acceptAccountSnapshot({data:{...old,disabled:true,updatedAt:later},metadata,previous:old}),true);
  assert.equal(acceptAccountSnapshot({data:{...old,disabled:true},metadata,previous:old}),false);
  assert.equal(acceptAccountSnapshot({data:undefined,metadata,previous:old}),false);
  assert.equal(acceptAccountSnapshot({data:{...old,roles:["admin"],updatedAt:later},metadata,previous:old}),false);
  assert.equal(acceptAccountSnapshot({data:{...old,disabled:true,updatedAt:later},metadata:{...metadata,hasPendingWrites:true},previous:old}),false);
  assert.equal(acceptAccountSnapshot({data:old,metadata:{fromCache:false,hasPendingWrites:false},previous:null}),true);
  assert.equal(acceptAccountSnapshot({data:old,metadata:{fromCache:false,hasPendingWrites:false},previous:{...old,disabled:true,updatedAt:later}}),false);
});

test("10G additive Admin role changes do not reset live Referee session; loss of scoring access does", () => {
  const key = roles => scoringSessionKey("u",roles,"unapproved",null);
  assert.equal(key(["referee"]),key(["admin","referee"]));
  assert.notEqual(key(["admin"]),key(["admin","referee"]));
  assert.notEqual(key(["referee"]),key([]));
  assert.notEqual(key(["referee"]),scoringSessionKey("u",["referee"],"unapproved",{seconds:1,nanoseconds:1}));
  const currentPrimary={id:"p",mode:"primary",userId:"u"};
  assert.equal(accountChangeBlock({actorUid:"admin",uid:"u",previous:{roles:["admin","referee"]},roles:["referee"],disabled:false,devices:[currentPrimary],authority:{deviceId:"p"}}),"");
});
