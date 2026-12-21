import test from "node:test";
import assert from "node:assert/strict";
import { fixture } from "./phase8-fixture.mjs";
import * as fs from "./phase8-firestore.mjs";

// Run only with the archived pre-10H rules (never default new rules).
if (process.env.PHASE10H_OLD_RULES_TEST !== "true") throw new Error("Explicit archived-rule fixture required.");

test("10H new client cannot partially initialize a tournament on pre-10H rules",async()=>{
  const f=await fixture("10h-oldrules");
  try{
    const admin=await f.account(["admin","referee"],"admin",f.main);
    const id=f.prefix+"-new";
    await assert.rejects(f.tournament.createTournament({id,name:id,teamCount:4}),e=>e.code==="permission-denied");
    const target=fs.doc(admin.db,"tournaments",id);
    assert.equal((await fs.getDocFromServer(target)).exists(),false);
    // Previous rules allow an arbitrary extra configuration marker. They do
    // not allow the new proof path, so the marker cannot attest to integrity.
    const legacy=f.prefix+"-legacy",legacyRef=fs.doc(admin.db,"tournaments",legacy);
    await fs.setDoc(legacyRef,{name:"Legacy",teamCount:4,firstRound:"SF",gameFormat:15,registrationIntegrityVersion:1});
    assert.equal((await fs.getDocFromServer(legacyRef)).data().registrationIntegrityVersion,1);
    await assert.rejects(fs.setDoc(fs.doc(admin.db,"tournaments",legacy,"rosterIntegrity","verified"),{version:1}),e=>e.code==="permission-denied");
    await f.tournament.setActiveTournament(legacy);
    const save=(await f.load("firebase/teamRegistration.js")).saveRegisteredTeam;
    await assert.rejects(save(admin.db,legacy,{action:"create",input:{teamName:"Pair",player1:"One",player2:"Two",ageGroup:"Open",address:""}}),e=>e.code==="permission-denied");
    assert.equal((await fs.getDocsFromServer(fs.collection(admin.db,"tournaments",legacy,"teams"))).size,0);
  }finally{await f.close();}
});
