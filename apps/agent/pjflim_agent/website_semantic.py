"""Private CPU E5 ranker. Only current public metadata supplied by the gateway."""
from __future__ import annotations
import hashlib,hmac,json,math,os,re,sys,threading,time,unicodedata
from collections import OrderedDict
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
MODEL="intfloat/multilingual-e5-small"
REVISION="614241f622f53c4eeff9890bdc4f31cfecc418b3"
class SemanticRanker:
    def __init__(self,encode=None,capacity=4096):
        self.encode=encode;self.capacity=capacity;self.cache=OrderedDict();self.lock=threading.RLock()
    def load(self,offline=True):
        if self.encode is not None:return
        import torch
        from sentence_transformers import SentenceTransformer
        torch.set_num_threads(2)
        model=SentenceTransformer(MODEL,revision=REVISION,device="cpu",trust_remote_code=False,
            local_files_only=offline,model_kwargs={"use_safetensors":True})
        model.max_seq_length=512
        self.encode=lambda texts:model.encode(texts,normalize_embeddings=True,batch_size=16,show_progress_bar=False)
    def rank(self,value):
        if not isinstance(value,dict) or set(value)!={"query","documents","limit"}:raise ValueError("INVALID")
        query,docs,limit=value["query"],value["documents"],value["limit"]
        if not isinstance(query,str) or not 1<=len(query)<=500 or type(limit)!=int or not 1<=limit<=80 or not isinstance(docs,list) or len(docs)>500:raise ValueError("INVALID")
        ids=set()
        for d in docs:
            if not isinstance(d,dict) or set(d)!={"id","text"} or not isinstance(d["id"],str) or not re.fullmatch(r"[a-fA-F0-9-]{36}",d["id"]) or d["id"] in ids or not isinstance(d["text"],str) or not 1<=len(d["text"])<=3000:raise ValueError("INVALID")
            ids.add(d["id"])
        query=unicodedata.normalize("NFC",query).lower().strip()
        import numpy as np
        started=time.monotonic()
        with self.lock:
            self.load()
            keys=[hashlib.sha256((REVISION+"\0"+d["text"]).encode()).hexdigest() for d in docs]
            missing=list(dict.fromkeys(k for k in keys if k not in self.cache))
            texts={k:d["text"] for k,d in zip(keys,docs)}
            encoded=self.encode(["passage: "+texts[k] for k in missing]) if missing else []
            local={}
            for key,v in zip(missing,encoded):
                vector=np.asarray(v,dtype="float32")
                if vector.shape!=(384,) or not np.isfinite(vector).all() or not np.linalg.norm(vector)>0:raise ValueError("EMBEDDING_INVALID")
                local[key]=vector/np.linalg.norm(vector)
            # Build this request before bounded eviction; a batch may exceed a test cache capacity.
            vectors=[self.cache[k] if k in self.cache else local[k] for k in keys]
            for k in keys:
                self.cache[k]=self.cache[k] if k in self.cache else local[k]
                self.cache.move_to_end(k)
            while len(self.cache)>self.capacity:self.cache.popitem(last=False)
            q=np.asarray(self.encode(["query: "+query])[0],dtype="float32")
            if q.shape!=(384,) or not np.isfinite(q).all() or not np.linalg.norm(q)>0:raise ValueError("EMBEDDING_INVALID")
            q=q/np.linalg.norm(q)
            scores=[{"id":d["id"],"score":float(np.dot(v,q))} for d,v in zip(docs,vectors)]
        return {"ranking":sorted(scores,key=lambda x:(-x["score"],x["id"]))[:limit],
                "model":MODEL,"revision":REVISION,"documentCacheHits":len(keys)-len(missing),
                "durationMs":round((time.monotonic()-started)*1000)}
ranker=SemanticRanker()
class Handler(BaseHTTPRequestHandler):
    protocol_version="HTTP/1.1"
    def log_message(self,*args):pass
    def reply(self,status,data):
        raw=json.dumps(data,allow_nan=False).encode()
        self.send_response(status);self.send_header("Content-Type","application/json")
        self.send_header("Cache-Control","no-store");self.send_header("Content-Length",str(len(raw)));self.end_headers()
        try:self.wfile.write(raw)
        except (BrokenPipeError,ConnectionResetError):pass
    def do_GET(self):
        if self.path!="/health":return self.reply(404,{"code":"NOT_FOUND"})
        self.reply(200,{"status":"READY","model":MODEL,"revision":REVISION})
    def do_POST(self):
        if self.path!="/rank":return self.reply(404,{"code":"NOT_FOUND"})
        secret=os.environ.get("ASSISTANT_SERVICE_SECRET","")
        if len(secret)<64 or not hmac.compare_digest(self.headers.get("X-Assistant-Service-Key",""),secret):return self.reply(403,{"code":"AUTH_FORBIDDEN"})
        if self.headers.get("Transfer-Encoding") or self.headers.get("Content-Type","").split(";")[0]!="application/json":return self.reply(415,{"code":"REQUEST_INVALID"})
        try:size=int(self.headers.get("Content-Length","0"))
        except ValueError:return self.reply(400,{"code":"REQUEST_INVALID"})
        if not 1<=size<=8_000_000:return self.reply(413,{"code":"REQUEST_TOO_LARGE"})
        try:
            self.connection.settimeout(15)
            result=ranker.rank(json.loads(self.rfile.read(size)))
            self.reply(200,result)
        except (ValueError,TypeError,KeyError):self.reply(422,{"code":"VALIDATION_FAILED"})
        except Exception:self.reply(503,{"code":"SEMANTIC_UNAVAILABLE"})
def main():
    if "google.colab" in sys.modules or os.path.isdir("/content"):raise RuntimeError("COLAB_SERVER_NOT_SUPPORTED")
    if len(os.environ.get("ASSISTANT_SERVICE_SECRET",""))<64 and "--warm" not in sys.argv:raise RuntimeError("SEMANTIC_CONFIGURATION_INVALID")
    ranker.load(offline="--warm" not in sys.argv)
    smoke=ranker.rank({"query":"phim du hành thời gian","documents":[{"id":"00000000-0000-4000-8000-000000000001","text":"Một chuyến phiêu lưu trở về quá khứ bằng cỗ máy thời gian."}],"limit":1})
    if not smoke["ranking"] or not math.isfinite(smoke["ranking"][0]["score"]):raise RuntimeError("SEMANTIC_SMOKE_FAILED")
    print(json.dumps({"event":"semantic.ready","model":MODEL,"revision":REVISION}),flush=True)
    if "--warm" in sys.argv:return
    ThreadingHTTPServer(("0.0.0.0",8011),Handler).serve_forever()
if __name__=="__main__":main()
