// Controlled JSX harness for the actual parent, dialog, Redux middleware and
// sync queue. Fake only browser effects, snapshot delivery and transport.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { transformSync } from "esbuild";
import { isValidElement } from "react";
import * as engine from "../src/logic/scoringEngine.js";
import * as recovery from "../src/utils/durableRecovery.js";
import * as review from "../src/utils/startReview.js";
import * as audio from "../src/utils/audioManagement.js";
import * as cancellation from "../src/utils/matchCancellation.js";
import * as authority from "../src/utils/deviceAuthority.js";
import * as listener from "../src/utils/liveMatchListener.js";
import * as queue from "../src/utils/latestStateSync.js";
import * as view from "../src/utils/scoreboardView.js";
import * as pull from "../src/utils/pullStage.js";
import * as handover from "../src/utils/primaryHandover.js";
import * as history from "../src/utils/rallyHistory.js";
import * as guidance from "../src/components/PrimaryHandoverGuidance.js";
import * as messages from "../src/components/Message.js";
import * as registration from "../src/utils/teamRegistration.js";

const require = createRequire(import.meta.url);
const noop = () => {};
const codes = new Map();
function load(path, deps, browser = {}) {
  if (!codes.has(path)) {
    const source = readFileSync(new URL("../src/" + path, import.meta.url), "utf8");
    codes.set(path, transformSync(source, {loader:"jsx", jsx:"automatic", format:"cjs"}).code);
  }
  const module = {exports:{}};
  new Function("require","module","exports","navigator","setInterval","clearInterval","console",codes.get(path))(name => {
    if (Object.hasOwn(deps,name)) return deps[name];
    if (name.startsWith("../") || name.endsWith(".css")) return {};
    return require(name);
  },module,module.exports,browser,noop,noop,{...console,log:noop,error:(message,error)=>{
    if (!error?.simulated) console.error(message,error);
  }});
  return module.exports;
}

function hooks() {
  const slots = [];
  let index, effects;
  const react = {
    useState(initial) {
      const i = index++;
      if (!(i in slots)) slots[i] = initial;
      return [slots[i], value => { slots[i] = typeof value === "function" ? value(slots[i]) : value; }];
    },
    useRef(initial) { return slots[index++] ??= {current:initial}; },
    useCallback(fn,deps) {
      const i = index++;
      if (!slots[i] || deps.some((d,j)=>d!==slots[i].deps[j])) slots[i]={fn,deps};
      return slots[i].fn;
    },
    useEffect(fn,deps) {
      const i = index++, old = slots[i];
      if (!old || !deps || deps.some((d,j)=>d!==old.deps[j])) {
        effects.push(()=>{ old?.cleanup?.(); slots[i]={deps,cleanup:fn()}; });
      }
    }
  };
  react.useLayoutEffect = react.useEffect;
  return {react, render(component,props) {
    index=0; effects=[];
    const root=component(props);
    for (const effect of effects) effect();
    return root;
  }};
}
function find(root, predicate) {
  if (Array.isArray(root)) return root.map(child=>find(child,predicate)).find(Boolean);
  if (isValidElement(root)) return predicate(root) ? root : find(root.props.children,predicate);
}
export function dialog(props) {
  const h=hooks();
  const Review=load("components/MatchReview.jsx",{react:{...h.react,useEffect:noop}}).default;
  const render=()=>h.render(Review,props);
  const button=name=>find(render(),n=>n.props.children===name).props;
  return {
    dismiss:()=>render().props.onCancel(), back:()=>button("Back to Edit").onClick(),
    keep:()=>button("Keep Match").onClick(),
    cancel(){const click=button("Cancel Match").onClick;click();click();},
    confirm() {
      assert.equal(button("Confirm & Start").disabled,true);
      button("Confirm & Start").onClick();
      find(render(),n=>n.type==="input").props.onChange({target:{checked:true}});
      const click=button("Confirm & Start").onClick;
      click(); click();
    }
  };
}

export function setup(format, id="cup") {
  const tournament={id,name:"Cup",teamCount:8,firstRound:"QF",gameFormat:format,_serverVerified:true};
  const ready=records=>({records,status:"ready"});
  const data={teams:ready(["Alpha","Bravo"].map(id=>({id,teamName:id,players:[id+" One",id+" Two"]}))),
    matches:ready([{id:"QF1",label:"QF1",round:"QF",teamAId:"Alpha",teamBId:"Bravo",gameFormat:format}]),results:ready([])};
  return {tournament,data};
}
export async function screen({tournament,data,initial,epoch=1,userId="u",deviceId="d",push,verified=true,cancel}) {
  const scope={projectId:"demo-badminton-security-tests",tournamentId:tournament.id,userId,deviceId};
  const device={userId,deviceId,mode:"primary",permissions:["referee"],_serverVerified:verified,
    authorityTournamentId:tournament.id,authorityEpoch:epoch,primaryAssignmentEpoch:epoch,
    requiresManualPull:false,lastPulledAuthorityEpoch:epoch,manualPullConfirmedEpoch:epoch};
  const props={device,recoveryScope:scope,tabGranted:true};
  const live={gameState:initial,authority:{tournamentId:tournament.id,deviceId,epoch}};
  const browser={onLine:verified};
  const calls={writes:0,saves:0,audio:0,cancel:0,actions:0};
  let saved,receive,root,sync;
  const storage={get:async()=>structuredClone(saved),put:async r=>{
    if (storage.fail) throw Error("test storage failure");
    calls.saves++; saved=structuredClone(r);
  }};
  const journal=recovery.createRecoveryJournal(scope,{storage});
  const slice=load("redux/gameSlice.js",{"../logic/scoringEngine":engine});
  const redux=load("redux/store.js",{"./gameSlice":slice});
  const game=()=>redux.store.getState().game;
  const dispatch=action=>{calls.actions++; return redux.store.dispatch(action);};
  const h=hooks();
  const snapshot=()=>({data:()=>live,metadata:{fromCache:!props.device._serverVerified,hasPendingWrites:false}});
  const onSnapshot=(_,opts,callback)=>{receive=callback;callback(snapshot());return noop;};
  const audioHook={receive:()=>calls.audio++,invalidate:()=>{calls.stops=(calls.stops||0)+1;}};
  const Layout=()=>null, Review=()=>null;
  const Screen=load("pages/ScoreboardScreen.jsx",{
    react:h.react,"react-redux":{useSelector:selector=>selector({game:game()}),useDispatch:()=>dispatch},
    "../redux/gameSlice":slice,"../redux/store":redux,
    "../utils/startReview":review,"../utils/audioManagement":audio,"../utils/matchCancellation":cancellation,
    "../utils/deviceAuthority":authority,"../utils/liveMatchListener":listener,"../utils/scoreboardView":view,
    "../utils/rallyHistory":history,"../utils/primaryHandover":handover,"../utils/pullStage":pull,
    "../utils/durableRecovery":{...recovery,getRecoveryJournal:()=>journal},
    "../utils/latestStateSync":{createLatestStateSync:opts=>sync=queue.createLatestStateSync(opts)},
    "../utils/primaryAuthority":{initializeTournamentAuthority:async()=>{}},
    "../utils/tournament":{useActiveTournament:()=>tournament,useActiveTournamentError:()=>null,tournamentLiveDoc:noop},
    "../utils/useTournamentData":{useTournamentData:()=>({data,cache:{read:()=>data}})},
    "../utils/useMatchAudio":{useMatchAudio:()=>audioHook},
    "../utils/useUpdateGate":{useUpdateGuard:noop,useNavigationRisk:noop,protectUpdateOperation:(_,run)=>run()},
    "../components/PrimaryHandoverGuidance.js":guidance,"../components/Message.js":messages,
    "../components/ScoreboardLayout":{__esModule:true,default:Layout},
    "../components/MatchReview":{__esModule:true,default:Review},
    "../firebase/auth":{auth:{currentUser:{uid:userId}}},"firebase/firestore":{onSnapshot,doc:noop,
      getDocFromServer:async()=>({...snapshot(),data:()=>({...live,tournamentId:tournament.id,revision:live.gameState.revision})})},
    "../utils/teamRegistration.js":registration,
    "../firebase/matchCancellation":{cancelMatch:async args=>{
      calls.cancel++;
      if(!cancel)throw Error("unexpected cancel");
      const next=await cancel(args);
      live.gameState=next;
      receive(snapshot());
      return next;
    }},
    "../firebase/matchSync":{pushMatchState:async (...args)=>{
      calls.writes++;
      const ack=push ? await push(...args) : {written:true};
      if (ack.written) {live.gameState=args[0]; receive(snapshot());}
      return ack;
    }}
  },browser).default;
  const render=()=>{root=h.render(Screen,props);};
  async function settle() {
    for(let i=0;i<5;i++){render();await new Promise(resolve=>setImmediate(resolve));}
  }
  await settle();
  const layout=()=>find(root,n=>n.type===Layout)?.props;
  const modal=()=>find(root,n=>n.type===Review)?.props;
  return {game,journal,storage,scope,calls,props,browser,live,settle,render,layout,modal,
    notices:()=>{const texts=[];find(root,n=>{if(typeof n.props.children==="string")texts.push(n.props.children);return false;});return texts;},
    sync:()=>sync, emit:()=>receive(snapshot()),
    cancel:()=>find(root,n=>n.props.children==="Cancel Match")?.props,
    check:()=>find(root,n=>n.props.children==="Check cancellation")?.props,
    async offline() {
      browser.onLine=false;
      tournament._serverVerified=false;
      for (const item of Object.values(data)) item.status="stale";
      props.device={...props.device,_serverVerified:false};
      await settle();
    },
    async open() {layout().onStartGame(); await settle();return modal();},
    async finishGame() {
      for(let i=0;i<game().gameFormat;i++) layout().score("left");
      await settle();
      assert.ok(game().lastSetResult);
      layout().onSetPopupClose();
      layout().onSwap("teamA");layout().onSwap("teamB");
      await settle();
    }
  };
}
