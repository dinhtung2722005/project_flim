import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import type {Pool} from "pg";

export async function runMetadataCatalogChecks(c: {
  api: (method: any, path: string, token?: string) => any;
  fixtures: Pool; rootToken: string; editorToken: string; memberToken: string;
}) {
  const {api,fixtures:f}=c;
  assert.match((await f.query("SELECT current_database() AS name")).rows[0].name,/^pj_flim_test_[a-f0-9]{12}$/);
  let checks=1;
  const eq=(a:unknown,b:unknown)=>{assert.deepEqual(a,b);checks++;};
  const response=async(p:PromiseLike<any>,status:number,code?:string)=>{
    const r=await p;eq(r.status,status);if(code)eq(r.body.code,code);return r;
  };
  const suffix=randomUUID(),name="Metadata Preview "+suffix;
  const created=await response(api("post","/api/v1/admin/titles",c.rootToken)
    .send({kind:"MOVIE",slug:"metadata-preview-"+suffix,localizedTitle:name,synopsis:"Metadata only; no video.",releaseYear:2026}),201);
  const id=created.body.id,route="/api/v1/admin/titles/"+id+"/publication";
  const episode=(await f.query("SELECT id FROM movie.episodes WHERE title_id=$1",[id])).rows[0].id;
  await response(api("get","/api/v1/titles/"+id),404);
  eq((await response(api("get","/api/v1/titles?q="+encodeURIComponent(name)),200)).body.data,[]);
  await response(api("put",route).send({status:"PUBLISHED",metadataOnly:true}),401);
  await response(api("put",route,c.editorToken).set("If-Match",created.headers.etag).send({status:"PUBLISHED",metadataOnly:true}),403);
  await response(api("put",route,c.rootToken).send({status:"PUBLISHED",metadataOnly:true}),428);
  await response(api("put",route,c.rootToken).set("If-Match",'"title:'+id+':0"').send({status:"PUBLISHED",metadataOnly:true}),412);
  await response(api("put",route,c.rootToken).set("If-Match",created.headers.etag).send({status:"PUBLISHED",metadataOnly:"true"}),422);
  await response(api("put",route,c.rootToken).set("If-Match",created.headers.etag).send({status:"PUBLISHED"}),409,"CATALOG_NO_PLAYABLE_EPISODE");
  const publication=await response(api("put",route,c.rootToken).set("If-Match",created.headers.etag)
    .send({status:"PUBLISHED",metadataOnly:true,reason:"Explicit metadata publication test"}),200);
  eq(publication.body.status,"PUBLISHED");
  const detail=await response(api("get","/api/v1/titles/"+id),200);
  eq(detail.body.hasPlayableVideo,false);
  eq(detail.body.localizedTitle,name);
  eq(detail.body.createdBy,undefined);
  const rows=(await response(api("get","/api/v1/titles?q="+encodeURIComponent(name)),200)).body.data;
  eq(rows.map((r:any)=>r.id),[id]);eq(rows[0].hasPlayableVideo,false);
  eq((await response(api("get","/api/v1/titles/"+id+"/seasons"),200)).body.data,[]);
  await response(api("get","/api/v1/episodes/"+episode),404);
  await response(api("post","/api/v1/episodes/"+episode+"/playback-sessions").set("Idempotency-Key",randomUUID()).set("X-Guest-Id","metadata-test-guest-"+randomUUID()).send({format:"HLS"}),404);
  await response(api("get","/api/v1/titles/"+id+"/viewer-reviews"),200);
  await response(api("get","/api/v1/titles/"+id+"/reviews"),200);
  await response(api("get","/api/v1/titles/"+id+"/views"),200);
  await response(api("put","/api/v1/me/watchlist/"+id,c.memberToken),201);
  const saved=(await response(api("get","/api/v1/me/watchlist",c.memberToken),200)).body.data.find((r:any)=>r.id===id);
  eq(saved.hasPlayableVideo,false);
  const epAdmin=await response(api("get","/api/v1/admin/episodes/"+episode,c.rootToken),200);
  await response(api("put","/api/v1/admin/episodes/"+episode+"/publication",c.rootToken)
    .set("If-Match",epAdmin.headers.etag).send({status:"PUBLISHED",metadataOnly:true}),422,"VALIDATION_FAILED");
  await response(api("put","/api/v1/admin/episodes/"+episode+"/publication",c.rootToken)
    .set("If-Match",epAdmin.headers.etag).send({status:"PUBLISHED"}),409,"MEDIA_NOT_READY");
  // A READY label alone cannot expose episodes without verified HLS and backup.
  const asset=randomUUID();
  await f.query("INSERT INTO movie.video_assets(id,episode_id,internal_version,provider_asset_id,public_id,provider_version,delivery_type,processing_status,backup_status,duration_seconds,bytes) VALUES($1,$2,1,$3,$3,'1','authenticated','READY','VERIFIED',100,100)",
    [asset,episode,"metadata-fixture-"+suffix]);
  await f.query("UPDATE movie.episodes SET active_asset_id=$2,publication_status='PUBLISHED',published_at=now() WHERE id=$1",[episode,asset]);
  eq((await response(api("get","/api/v1/titles/"+id),200)).body.hasPlayableVideo,false);
  await response(api("get","/api/v1/episodes/"+episode),404);
  await response(api("post","/api/v1/episodes/"+episode+"/playback-sessions").set("Idempotency-Key",randomUUID()).set("X-Guest-Id","metadata-test-guest-"+randomUUID()).send({format:"HLS"}),404);
  const latest=await response(api("get",route,c.rootToken),200);
  await response(api("put",route,c.rootToken).set("If-Match",latest.headers.etag).send({status:"UNPUBLISHED"}),200);
  await response(api("get","/api/v1/titles/"+id),404);
  eq((await response(api("get","/api/v1/titles?q="+encodeURIComponent(name)),200)).body.data,[]);
  eq((await response(api("get","/api/v1/me/watchlist",c.memberToken),200)).body.data.some((r:any)=>r.id===id),false);
  for(const suffix of ["/viewer-reviews","/reviews","/views"])
    await response(api("get","/api/v1/titles/"+id+suffix),404);
  return checks;
}
