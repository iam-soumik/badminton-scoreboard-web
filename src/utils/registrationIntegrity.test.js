import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkedRoster, matchIntegrityStep, pairEntries, participantReferences, registrationStep, rosterPairs, ruleCompatiblePlayerName, verifyReferences } from "./registrationIntegrity.js";
const cfg={teamCount:4,registrationIntegrityVersion:1};
const a={id:"a",players:["Alice","Bob"]},b={id:"b",players:["Alice","Charlie"]};

test("10H normalized unordered pair identity is delimiter-safe and preserves permitted shared players",()=>{
  assert.throws(()=>rosterPairs([a,{id:"b",players:["BOB","alice"]}]),/Duplicate/);
  assert.equal(rosterPairs([a,b]).length,4);
  assert.equal(rosterPairs([{id:"a",players:["a|b","c"]},{id:"b",players:["a","b|c"]}]).length,4);
  assert.equal(pairEntries(a).length,2);
});
test("10H registration guard exact reconstruction and missing/invalid metadata fail closed",()=>{
  const guard=registrationStep(null,[],"create","a",a);
  assert.equal(guard.count,1);assert.deepEqual(checkedRoster(cfg,[a],guard),guard.pairs);
  assert.throws(()=>checkedRoster(cfg,[a],undefined),/inconsistent/);
  assert.throws(()=>checkedRoster(cfg,[a],{...guard,count:0}),/inconsistent/);
  assert.throws(()=>checkedRoster({teamCount:4},[],undefined),/migration/);
  const after=registrationStep(guard,[a],"delete","a",null);assert.equal(after.count,0);assert.deepEqual(after.pairs,[]);
});
test("10H participant reference delta preserves shared winner reference after pending match deletion",()=>{
  const first={id:"SF1",teamAId:"a",teamBId:"b"},later={id:"Final",teamAId:"a",teamBId:"d"};
  const matches=[first,later], guard={revision:2,references:participantReferences(matches)};
  assert.deepEqual(guard.references,{a:["Final","SF1"],b:["SF1"],d:["Final"]});
  assert.deepEqual(matchIntegrityStep(guard,matches,"delete","Final",null).references,{a:["SF1"],b:["SF1"]});
  assert.throws(()=>verifyReferences(matches,{...guard,references:{b:["SF1"]}}),/inconsistent/);
});
test("10H ASCII-only rules normalization rejects incompatible case mappings and generated patterns cover current ECMAScript mappings",()=>{
  assert.equal(ruleCompatiblePlayerName("Riv\u00e9"),false);
  assert.equal(ruleCompatiblePlayerName("Riv\u00c9"),true);
  assert.equal(ruleCompatiblePlayerName("\u09b8\u09cc\u09ae\u09bf\u0995"),true);
  const rules=readFileSync(new URL("../../firestore.rules",import.meta.url),"utf8");
  const slice=rules.slice(rules.indexOf("function registrationPlayerName"),rules.indexOf("function validRegistrationTournament"));
  const patterns=[...slice.matchAll(/!n\.matches\('\.\*\[([^\]]+)\]\.\*'\)/g)].map(m=>new RegExp("["+m[1].replaceAll("\\\\x{","\\u{")+"]","u"));
  assert.ok(patterns.length>=2);
  for(let p=128;p<=0x10ffff;p++){const ch=String.fromCodePoint(p);if(ch.toUpperCase()!==ch)assert.ok(patterns.some(pattern=>pattern.test(ch)),"Missing rules normalization guard for U+"+p.toString(16));}
});
