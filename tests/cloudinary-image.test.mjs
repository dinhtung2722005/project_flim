import test from "node:test";
import assert from "node:assert/strict";
import {cloudinaryImageUrl} from "../apps/web/src/lib/cloudinary-image.ts";

test("legacy public IDs keep the default account and image transforms",()=>{
 assert.equal(cloudinaryImageUrl("pj-flim/catalog/existing/poster","old-cloud",100),
  "https://res.cloudinary.com/old-cloud/image/upload/f_auto,q_auto,w_100/pj-flim/catalog/existing/poster");
});
test("explicit image account resolves without changing the video/default account",()=>{
 assert.equal(cloudinaryImageUrl("cloudinary-image/image-cloud/pj-flim/catalog/test/poster","video-cloud",200),
  "https://res.cloudinary.com/image-cloud/image/upload/f_auto,q_auto,w_200/pj-flim/catalog/test/poster");
});
test("qualified images work without a default image cloud",()=>{
 assert.equal(new URL(cloudinaryImageUrl("cloudinary-image/image-cloud/folder/poster",undefined)).pathname,
  "/image-cloud/image/upload/f_auto,q_auto,w_480/folder/poster");
 assert.equal(cloudinaryImageUrl("folder/poster",undefined),undefined);
});
test("arbitrary URLs, credentials, transforms and scripts are rejected",()=>{
 for(const ref of ["https://evil.test/a","javascript:alert(1)","cloudinary-image/u:p@host/id",
  "cloudinary-image/cloud/f_auto,q_1/id","cloudinary-image/cloud/poster?token=x",
  "cloudinary-image/cloud/poster#fragment","cloudinary-image/cloud\\poster",
  "cloudinary-image/cloud/poster\n","cloudinary-image/cloud//poster"]){
  assert.equal(cloudinaryImageUrl(ref,"default"),undefined,ref);
 }
});
test("dot segments and incomplete qualified references never fall back",()=>{
 for(const ref of ["../poster","folder/../poster","folder/./poster","/poster","poster/",
  "cloudinary-image","cloudinary-image/cloud","cloudinary-image//poster",
  "cloudinary-image/../poster","cloudinary-image/.cloud/poster"]){
  assert.equal(cloudinaryImageUrl(ref,"default"),undefined,ref);
 }
});
test("image width and bounded reference are validated",()=>{
 for(const width of [0,-1,1.5,4097,NaN,Infinity,"100/evil"]){
  assert.equal(cloudinaryImageUrl("poster","default",width),undefined);
 }
 assert.equal(cloudinaryImageUrl("x".repeat(501),"default"),undefined);
 assert.equal(cloudinaryImageUrl(undefined,"default"),undefined);
 assert.equal(cloudinaryImageUrl("poster","https://evil"),undefined);
});
test("valid dots and underscores in ordinary public IDs remain supported",()=>{
 assert.equal(cloudinaryImageUrl("pj-flim/poster_1.v2.webp","test_cloud",480),
  "https://res.cloudinary.com/test_cloud/image/upload/f_auto,q_auto,w_480/pj-flim/poster_1.v2.webp");
});
