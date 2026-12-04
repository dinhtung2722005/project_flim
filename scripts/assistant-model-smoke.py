"""Live local model probe; no gateway secrets, prompts or model prose in the report."""
from __future__ import annotations
import json, os, time
import httpx
from langchain_ollama import ChatOllama
from langchain_core.tools import StructuredTool
from pydantic import BaseModel, ConfigDict

class Lookup(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    title_id: str

class JsonProbe(BaseModel):
    ok: bool

def main():
    origin = os.environ["ASSISTANT_OLLAMA_ORIGIN"]
    model = "qwen2.5:7b"
    started = time.monotonic()
    llm = ChatOllama(model=model, base_url=origin, temperature=0, num_ctx=4096,
                     num_predict=600, client_kwargs={"timeout":90,"trust_env":False})
    reply = llm.invoke("Trả lời bằng tiếng Việt một câu ngắn: Bạn là trợ lý tìm phim.")
    if not isinstance(reply.content, str) or not reply.content.strip():
        raise RuntimeError("MODEL_TEXT_SMOKE_FAILED")
    tool = StructuredTool.from_function(func=lambda title_id: {"title_id": title_id},
        name="lookup_demo_title", description="Look up the demo title using its exact ID.", args_schema=Lookup)
    probe = llm.bind_tools([tool]).invoke("Call lookup_demo_title with title_id exactly demo-sao-hoa. Do not answer in text.")
    if len(probe.tool_calls) != 1 or probe.tool_calls[0]["name"] != "lookup_demo_title" or probe.tool_calls[0]["args"] != {"title_id":"demo-sao-hoa"}:
        raise RuntimeError("MODEL_TOOL_SMOKE_FAILED")
    typed = llm.with_structured_output(JsonProbe, method="json_schema").invoke('Return {"ok":true}.')
    if not isinstance(typed, JsonProbe) or typed.ok is not True:
        raise RuntimeError("MODEL_JSON_SMOKE_FAILED")
    with httpx.Client(base_url=origin, timeout=5, trust_env=False) as client:
        version = client.get("/api/version").raise_for_status().json()["version"]
        tags = client.get("/api/tags").raise_for_status().json()["models"]
        loaded = client.get("/api/ps").raise_for_status().json()["models"]
    tag = next(m for m in tags if m["name"] == model)
    active = next(m for m in loaded if m["name"] == model)
    if tag["digest"] != "845dbda0ea48ed749caafd9e6037047aa19acfcfd82e704d7ca97d631a0b697e":
        raise RuntimeError("MODEL_DIGEST_MISMATCH")
    print(json.dumps({"passed":True,"engine":"OLLAMA","model":model,"digest":tag["digest"],
        "ollamaVersion":version,"modelBytes":tag["size"],"textSmoke":True,"toolSmoke":True,
        "jsonSmoke":True,"contextLength":active.get("context_length"),
        "vramBytes":active.get("size_vram",0),"gpuOffload":active.get("size_vram",0)>0,
        "durationSeconds":round(time.monotonic()-started,3)}), flush=True)

if __name__ == "__main__":
    try: main()
    except Exception as exc:
        code = str(exc) if isinstance(exc, RuntimeError) and str(exc).startswith("MODEL_") else "MODEL_SMOKE_FAILED"
        print(json.dumps({"passed":False,"code":code,"errorType":type(exc).__name__}), flush=True)
        raise SystemExit(1)
