import test from "node:test";
import assert from "node:assert/strict";
import { getDeviceInfo, buildSystemName } from "./device.js";
import { modelMetadata, deviceModelPatch, deviceLabels, deviceDisplayName } from "./deviceModel.js";

const reduced = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36";
const traditional = reduced.replace("Android 10; K", "Android 14; SM-S911B Build/UP1A.231005.007");
const hints = getHighEntropyValues => ({ platform: "Android", brands: [{ brand: "Google Chrome" }], mobile: true, getHighEntropyValues });

test("UA Client Hints requests only model and maps actual Samsung model", async () => {
  const info = await getDeviceInfo({userAgent: reduced, userAgentData: hints(async keys => {
    assert.deepEqual(keys, ["model"]); return {model: "SM-S911B"};
  })});
  assert.deepEqual(info, {platform:"Android",browser:"Chrome",deviceType:"Mobile",deviceModel:"SM-S911B",deviceModelName:"Samsung Galaxy S23"});
  assert.equal(buildSystemName(info), "Android · Chrome · Mobile");
});
test("exact Samsung mappings, verified variants, Pixel and unknown codes", () => {
  for (const [code, name] of [
    ["SM-S911B","Samsung Galaxy S23"],["SM-S916B","Samsung Galaxy S23+"],["SM-S918B","Samsung Galaxy S23 Ultra"],
    ["SM-S921B","Samsung Galaxy S24"],["SM-S926B","Samsung Galaxy S24+"],["SM-S928B","Samsung Galaxy S24 Ultra"],
    ["SM-S911U1","Samsung Galaxy S23"],["SM-S916B/DS","Samsung Galaxy S23+"],["SM-S918U","Samsung Galaxy S23 Ultra"],
    ["SM-S928B/DS","Samsung Galaxy S24 Ultra"],["SM-S926U1","Samsung Galaxy S24+"],
    ["Pixel 9","Google Pixel 9"],["Pixel 9 Pro","Google Pixel 9 Pro"],["SM-XXXX","SM-XXXX"],["SM-S911Z","SM-S911Z"]
  ]) assert.deepEqual(modelMetadata(code), {deviceModel:code,deviceModelName:name});
});
test("unsupported, empty, rejected, thrown and timed-out model hints safely fall back", async () => {
  for (const api of [undefined, async()=>({model:""}), async()=>{throw Error("not allowed");}, ()=>{throw Error("unavailable");}, ()=>new Promise(()=>{})]) {
    for (const [userAgent, expected] of [[traditional,"SM-S911B"],[reduced,undefined]]) {
      const result = await getDeviceInfo({userAgent,userAgentData:hints(api)},{timeoutMs:5});
      assert.equal(result.deviceModel,expected);
      assert.equal(buildSystemName(result),"Android · Chrome · Mobile");
    }
  }
  assert.equal((await getDeviceInfo({userAgent:traditional})).deviceModelName,"Samsung Galaxy S23");
  assert.equal((await getDeviceInfo({userAgent:reduced})).deviceModel,undefined);
});
test("UA fallback reports only Apple device family and never guesses desktop model", async () => {
  const iphone = await getDeviceInfo({userAgent:"Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile Safari/604.1"});
  assert.equal(iphone.deviceModelName,"iPhone"); assert.equal(buildSystemName(iphone),"iOS · Safari · Mobile");
  const ipad = await getDeviceInfo({userAgent:"Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) Mobile Safari/604.1"});
  assert.equal(ipad.deviceModelName,"iPad");
  const desktop = await getDeviceInfo({userAgent:"Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.0.0 Safari/537.36",userAgentData:{platform:"Windows",brands:[{brand:"Google Chrome"}],mobile:false,getHighEntropyValues:()=>assert.fail("desktop hint should not be collected")}});
  assert.equal(desktop.deviceModel,undefined); assert.equal(buildSystemName(desktop),"Windows · Chrome · Desktop");
});
test("model patch only adds meaningful supported metadata, preserving prior valid values", () => {
  const info = modelMetadata("SM-S911B");
  assert.deepEqual(deviceModelPatch({},info),info);
  assert.deepEqual(deviceModelPatch(info,info),{});
  for(const value of [undefined,"","K","Unknown","123456789","A".repeat(81),"ABC\nXYZ",null]) assert.deepEqual(deviceModelPatch(info,{deviceModel:value}),{});
  assert.deepEqual(deviceModelPatch({deviceModel:"SM-S911B",deviceModelName:"SM-S911B"},info),info);
  assert.deepEqual(deviceModelPatch(info,{deviceModel:"Pixel 9"}),modelMetadata("Pixel 9"));
});
test("presentation preserves nicknames, model and generic system without duplication", () => {
  const device = {nickName:"Court mobile",systemName:"Android · Chrome · Mobile",...modelMetadata("SM-S911B")};
  assert.deepEqual(deviceLabels(device),{title:"Court mobile",model:"Samsung Galaxy S23",system:device.systemName,raw:"SM-S911B"});
  assert.equal(deviceDisplayName(device),"Court mobile · Samsung Galaxy S23");
  assert.deepEqual(deviceLabels({...device,nickName:""}),{title:"Samsung Galaxy S23",model:"",system:device.systemName,raw:"SM-S911B"});
  assert.deepEqual(deviceLabels({...modelMetadata("SM-XXXX"),systemName:device.systemName}),{title:"SM-XXXX",model:"",system:device.systemName,raw:""});
  assert.equal(deviceDisplayName({systemName:device.systemName}),device.systemName);
});
