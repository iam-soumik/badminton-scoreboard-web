import test from "node:test";
import assert from "node:assert/strict";
import { createAppNavigation, installCriticalUnload, matchNavigationReasons } from "./navigationSafety.js";
import { createUpdateGate } from "./updateSafety.js";

function fixture(initial="menu") {
  const handlers = new Map(), stack=[{external:true},null];
  let index=1, modal=null, screen=initial, prompts=0;
  const history={
    get state(){return stack[index];},
    replaceState(state){stack[index]=state;},
    pushState(state){stack.splice(index+1); stack.push(state); index++;},
    back(){if(index>0){index--; handlers.get("popstate")?.({state:stack[index]});}},
    forward(){if(index<stack.length-1){index++; handlers.get("popstate")?.({state:stack[index]});}},
  };
  const win={history,addEventListener:(name,fn)=>handlers.set(name,fn),removeEventListener:(name,fn)=>{if(handlers.get(name)===fn)handlers.delete(name);}};
  const allowed=new Set(["menu","scoreboard","teams"]);
  const controller=createAppNavigation({win,scope:"test",initialScreen:initial,commit:next=>{screen=next;},present:next=>{modal=next;if(next)prompts++;},reasons:()=>["Unsaved draft"],allowed:next=>allowed.has(next)});
  return {controller,win,history,allowed,handlers,get screen(){return screen;},get modal(){return modal;},get prompts(){return prompts;},get depth(){return stack.length;}};
}
test("10G app Back shows one confirmation; Cancel retains mounted screen, confirm returns to menu",()=>{
  const f=fixture(); f.controller.navigate("teams"); f.controller.navigate("menu"); f.controller.navigate("menu");
  assert.equal(f.prompts,1); assert.equal(f.screen,"teams"); assert.deepEqual(f.modal.reasons,["Unsaved draft"]);
  f.controller.cancel(); assert.equal(f.screen,"teams"); assert.equal(f.modal,null);
  f.controller.navigate("menu"); f.controller.confirm(); assert.equal(f.screen,"menu"); assert.equal(f.prompts,2);
  f.history.forward(); assert.equal(f.screen,"teams"); f.controller.dispose(); assert.equal(f.handlers.has("popstate"),false);
});
test("10G browser Back keeps one history entry, repeated Back cannot duplicate the confirmation",()=>{
  const f=fixture(); f.controller.navigate("scoreboard"); const depth=f.depth;
  f.history.back(); f.history.back(); assert.equal(f.prompts,1); assert.equal(f.depth,depth);
  f.controller.cancel(); assert.equal(f.screen,"scoreboard"); f.history.back(); f.controller.confirm();
  assert.equal(f.screen,"menu"); assert.equal(f.modal,null); assert.equal(f.prompts,2);
  f.history.back(); assert.equal(f.history.state.external,true); f.controller.dispose();
});
test("10G restored screen and changed access cannot bypass route authorization",()=>{
  const f=fixture("teams"); f.allowed.delete("teams"); f.controller.restrict(); assert.equal(f.screen,"menu");
  f.history.forward(); assert.equal(f.screen,"menu"); assert.equal(f.modal,null); f.controller.dispose();
});
test("10G unload warning exists only for actual critical state, cleans up and never writes",()=>{
  const gate=createUpdateGate(); const f=fixture(); const dispose=installCriticalUnload(f.win,gate);
  assert.equal(f.handlers.has("beforeunload"),false);
  let dirty=true; const token=Symbol("draft"); gate.setNavigation(token,()=>dirty?"Unsaved changes":"");
  let prevented=false; const event={preventDefault(){prevented=true;}}; f.handlers.get("beforeunload")(event); assert.equal(prevented,true); assert.equal(event.returnValue,"");
  dirty=false; gate.notify(); assert.equal(f.handlers.has("beforeunload"),false);
  const finish=gate.begin("save result"); assert.ok(f.handlers.has("beforeunload")); finish(); assert.equal(f.handlers.has("beforeunload"),false);
  gate.setNavigation(token,()=>"Unresolved recovery"); dispose(); assert.equal(f.handlers.has("beforeunload"),false);
});
test("10G critical scoring warnings distinguish live, paused, pending sync, result, recovery and handover",()=>{
  assert.deepEqual(matchNavigationReasons({game:{matchStatus:"idle"},primary:true,syncStatus:"synced",queueStatus:"synced",resultStatus:"saved"}),[]);
  const messages=matchNavigationReasons({game:{matchStatus:"live"},primary:true,recovery:true,pull:true,localSaveStatus:"failed",syncStatus:"failed",resultStatus:"delete-failed"});
  assert.equal(messages.length,6); assert.match(messages.join(" "),/live.*recovery.*handover.*durably saved.*synchronization.*deletion/i);
  assert.match(matchNavigationReasons({game:{matchStatus:"paused"}})[0],/paused/);
});
