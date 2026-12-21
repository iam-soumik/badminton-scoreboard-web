// Supplemental release diagnostics only, not part of the 626 baseline.
// Existing fixture refuses anything other than the loopback demo emulators.
import assert from "node:assert/strict";
import { mkdtemp,readFile,unlink,rmdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fixture } from "../security-tests/phase8-fixture.mjs";
import * as fs from "../security-tests/phase8-firestore.mjs";
import { prepareTeamRegistration } from "../src/utils/teamRegistration.js";
import { pairEntries } from "../src/utils/registrationIntegrity.js";
import { migrateIntegrity } from "../scripts/phase10h-migrate.mjs";
import { backupReadOnly } from "./phase10h-readonly-backup.mjs";

const project="demo-badminton-security-tests";
const f=await fixture("10h-release");
const dir=await mkdtemp(join(tmpdir(),"phase10h-release-fixture-"));
try {
  const admin=await f.account(["admin","referee"],"admin",f.main);
  const referee=await f.account(["referee"],"referee");
  const t=f.prefix+"-names", cfg={id:t,name:t,teamCount:32,firstRound:"SUPER32",gameFormat:15};
  await f.tournament.createTournament(cfg);
  await f.tournament.setActiveTournament(t);
  const save=(await f.load("firebase/teamRegistration.js")).saveRegisteredTeam;
  const input=(name,partner)=>({player1:name,player2:partner,teamName:"Fixture team",ageGroup:"Open",address:""});
  const examples=["Soumik Maity","soumik maity","SOUMIK MAITY","\u09b8\u09cc\u09ae\u09bf\u0995 \u09ae\u09be\u0987\u09a4\u09bf","\u0985\u09ad\u09bf\u099c\u09bf\u09ce \u09a6\u09be\u09b8","Sk. Rahim","Md. Arif Hossain","D'Souza","Jean-Paul","Jos\u00e9","Jos\u00c9","JOS\u00c9","Jose","D\u2019Souza","Jean Paul","Md.  Arif Hossain"];
  const records=[];
  for (const [idx,name] of examples.entries()) {
    const partner="Fixture Partner "+idx, teamId="name"+idx, args=input(name,partner);
    if (idx===9) {
      assert.throws(()=>prepareTeamRegistration(args,[],cfg),/uppercase spelling/);
      await assert.rejects(save(referee.db,t,{action:"create",teamId,input:args}),/uppercase spelling/);
      records.push({name,application:"rejected",server:"checked below"});
    } else {
      const proposed=prepareTeamRegistration(args,[],cfg);
      assert.equal(proposed.players[0],name);
      await save(referee.db,t,{action:"create",teamId,input:args});
      const stored=(await fs.getDocFromServer(fs.doc(admin.db,"tournaments",t,"teams",teamId))).data();
      assert.equal(stored.players[0],name);
      records.push({name,application:"accepted",server:"persisted unchanged"});
    }
  }
  const guardRef=fs.doc(referee.db,"tournaments",t,"teamRegistration","revision");
  const direct=async(id,name,partner,pairs)=>{
    const old=(await fs.getDocFromServer(guardRef)).data();
    const batch=fs.writeBatch(referee.db);
    batch.set(fs.doc(referee.db,"tournaments",t,"teams",id),{teamName:"Fixture direct",players:[name,partner],ageGroup:"Open",address:"",createdAt:fs.serverTimestamp()});
    batch.set(guardRef,{revision:old.revision+1,teamId:id,action:"create",count:old.count+1,pairs:[...old.pairs,...pairs]});
    await batch.commit();
  };
  const deny=p=>assert.rejects(p,e=>e.code==="permission-denied");
  for (const normal of [s=>s.toUpperCase(),s=>s.replace(/[a-z]/g,c=>c.toUpperCase())]) {
    const a=normal("Jos\u00e9"),b=normal("Accent Direct");
    await deny(direct("accent","Jos\u00e9","Accent Direct",[{a,b},{a:b,b:a}]));
  }
  records[9].server="denied for both JS and ASCII guard keys";
  for (const [name,partner] of [["soumik maity","Fixture Partner 0"],["FIXTURE PARTNER 0","SOUMIK MAITY"],["Jos\u00c9","Fixture Partner 10"],["Fixture Partner 10","JOS\u00c9"]]) {
    await assert.rejects(save(referee.db,t,{action:"create",input:input(name,partner)}),/already registered/);
    await deny(direct("duplicate",name,partner,pairEntries({players:[name,partner]})));
  }
  assert.throws(()=>prepareTeamRegistration(input("Soumik Maity","soumik maity"),[],cfg),/two different/);
  assert.deepEqual(prepareTeamRegistration(input("  Soumik Maity  "," Partner "),[],cfg).players,["Soumik Maity","Partner"]);
  await assert.rejects(save(referee.db,t,{action:"create",input:input("  Soumik Maity  "," Fixture Partner 0 ")}),/already registered/);
  // The previous policy does not fold accents, punctuation or inner spacing.
  for (const [idx,[name,partner]] of [["Jose","Fixture Partner 10"],["D\u2019Souza","Fixture Partner 7"],["Jean Paul","Fixture Partner 8"],["Md.  Arif Hossain","Fixture Partner 6"]].entries()) {
    await save(referee.db,t,{action:"create",teamId:"distinct"+idx,input:input(name,partner)});
  }
  // Direct boundary whitespace cannot be used to manufacture a different key.
  await deny(direct("padded"," Soumik Maity ","Fixture Partner 0",[{a:" SOUMIK MAITY ",b:"FIXTURE PARTNER 0"},{a:"FIXTURE PARTNER 0",b:" SOUMIK MAITY "}]));
  console.log("NAME MATRIX "+JSON.stringify(records));
  console.log("Duplicate, reversed, same-player and boundary-whitespace cases passed.");
  const before=await migrateIntegrity({project,id:t});
  assert.equal(before.alreadyVerified,true); assert.deepEqual(before.conflicts,[]);
  const filename=join(dir,"snapshot.json");
  const backup=await backupReadOnly({project,id:t,backup:filename});
  assert.equal(backup.digest,before.digest);
  const raw=JSON.parse(await readFile(filename,"utf8"));
  assert.equal(raw.raw.teams.length,examples.length-1+4);
  assert.equal(raw.raw.proof.fields.version.integerValue,"1");
  await assert.rejects(backupReadOnly({project,id:t,backup:filename}),e=>e.code==="EEXIST");
  const after=await migrateIntegrity({project,id:t});
  assert.equal(after.digest,before.digest);
  assert.deepEqual(after.conflicts,[]);
  console.log("READ-ONLY BACKUP PASS: snapshot matches dry-run digest, raw records retained, exclusive file, no document changes.");
} finally {
  await f.close();
  // Only the exact generated synthetic fixture file and its unique empty dir.
  await unlink(join(dir,"snapshot.json")).catch(error=>{if(error.code!=="ENOENT")throw error;});
  await rmdir(dir);
}
