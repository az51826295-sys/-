"""
학생 v-chat 체험 링크 (12-02 사장님 "스탑하고 사이트 링크 만들어서 줘 한번 해볼게").

    python -m modal deploy engine/tools/student_chat_demo.py
    → https://<워크스페이스>--rookery-student-demo-web.modal.run/?k=<열쇠>

가르친 작은 모델(Qwen3-1.7B + LoRA chat-v2, 절대 점수가 제일 높았던 판)과 직접 대화해 본다.
캐릭터 설정은 운영과 같은 시스템 프롬프트(첫 턴 것)를 쓴다 — engine/data/student/demo-personas.json.
지난 대화·시간 줄은 운영 입력 모양을 흉내 낸다(기억·친밀도·이야기 장은 안 넣는다 — 체험용).
GPU 는 쓸 때만 뜬다(5분 쉬면 내려감, T4 시간당 약 $0.6). 첫 마디는 그릇을 띄우느라 2~3분 걸린다.
열쇠(k)가 없으면 안 연다 — 링크가 새도 남이 GPU 값을 못 쓰게.
"""
import json, os, re, time
import modal

BASE = "Qwen/Qwen3-1.7B"
ADAPTER = "/vol/rookery-student-chat-v2"
app = modal.App("rookery-student-demo")
vol = modal.Volume.from_name("rookery-student", create_if_missing=True)
here = os.path.dirname(os.path.abspath(__file__))
# 학습·시험 판과 **같은 층**(vllm·peft·accelerate)을 먼저 쌓아 캐시된 그릇을 그대로 쓴다 — 12-02 첫 배포는 새로 받은 vllm 이
# flashinfer JIT 로 nvcc 를 찾다 죽었다(crash-loop). fastapi 는 그 위 층에만 얹는다.
image = (modal.Image.debian_slim(python_version="3.12")
         .pip_install("vllm", "peft", "accelerate")
         .env({"HF_HOME": "/vol/hf", "PYTORCH_CUDA_ALLOC_CONF": "expandable_segments:True"})
         .pip_install("fastapi[standard]")
         .env({"VLLM_USE_FLASHINFER_SAMPLER": "0"})
         .add_local_file(os.path.join(here, "..", "data", "student", "demo-personas.json"), "/app/personas.json"))
KEY = os.environ.get("DEMO_KEY", "")


def prompt(system: str, user: str) -> str:
    return f"<|im_start|>system\n{system}<|im_end|>\n<|im_start|>user\n{user}<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n"


@app.cls(gpu="T4", image=image, volumes={"/vol": vol}, scaledown_window=300, timeout=600,
         secrets=[modal.Secret.from_dict({"DEMO_KEY": KEY})] if KEY else [])
@modal.concurrent(max_inputs=4)
class Student:
    @modal.enter()
    def load(self):
        from vllm import LLM, SamplingParams
        from vllm.lora.request import LoRARequest
        self.personas = json.load(open("/app/personas.json", encoding="utf-8"))
        self.llm = LLM(model=BASE, dtype="half", enable_lora=True, max_lora_rank=16, max_model_len=6144, gpu_memory_utilization=0.9, seed=0)
        self.sp = SamplingParams(temperature=0.7, top_p=0.9, max_tokens=400)
        self.lr = LoRARequest("student", 1, ADAPTER)

    @modal.asgi_app()
    def web(self):
        from fastapi import FastAPI, Request
        from fastapi.responses import HTMLResponse, JSONResponse
        api = FastAPI()
        key = os.environ.get("DEMO_KEY", "")

        @api.get("/")
        def home(k: str = ""):
            if not key or k != key:
                return HTMLResponse("열쇠가 맞지 않아요.", status_code=403)
            opts = "".join(f'<option value="{s}">{p["name"]}</option>' for s, p in self.personas.items())
            return HTMLResponse(PAGE.replace("__OPTS__", opts).replace("__KEY__", k))

        @api.post("/chat")
        async def chat(req: Request):
            b = await req.json()
            if not key or b.get("k") != key:
                return JSONResponse({"error": "열쇠"}, status_code=403)
            p = self.personas.get(b.get("slug", ""))
            if not p:
                return JSONResponse({"error": "캐릭터"}, status_code=400)
            lines = [f"{'사람' if h['role'] == 'user' else p['name']}: {h['text']}" for h in b.get("history", [])[-16:]]
            lines.append(f"사람: {str(b.get('message', ''))[:500]}")
            hour = time.gmtime(time.time() + 9 * 3600).tm_hour
            lines.append(f"(지금 한국 시간 {hour}시.)")
            t0 = time.time()
            out = self.llm.generate([prompt(p["system"], "\n".join(lines))], self.sp, lora_request=self.lr)[0].outputs[0].text
            s = re.sub(r"<think>[\s\S]*?</think>", "", out)
            a, z = s.find("{"), s.rfind("}")
            try:
                j = json.loads(s[a:z + 1])
            except Exception:
                j = {"reply": s.strip()[:300], "emotion": "neutral"}
            return {"reply": str(j.get("reply", "")), "emotion": str(j.get("emotion", "")), "ms": int((time.time() - t0) * 1000)}

        return api


PAGE = """<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>학생 AI 체험</title><style>
body{margin:0;font-family:system-ui,sans-serif;background:#1b1c22;color:#eee}
.top{position:sticky;top:0;background:#24252d;padding:12px 16px;display:flex;gap:8px;align-items:center}
.top b{flex:1;font-size:15px}select{font-size:15px;padding:6px;border-radius:8px}
#log{padding:12px 16px 90px}.m{max-width:78%;margin:6px 0;padding:9px 12px;border-radius:14px;white-space:pre-wrap;line-height:1.4}
.u{margin-left:auto;background:#6a5acd}.c{background:#2e3038}.n{color:#9aa0a8;font-size:12px;text-align:center;margin:10px 0}
form{position:fixed;bottom:0;left:0;right:0;display:flex;gap:8px;padding:10px 16px;background:#24252d}
input{flex:1;font-size:16px;padding:10px;border-radius:10px;border:0}button{font-size:15px;padding:0 16px;border-radius:10px;border:0;background:#6a5acd;color:#fff;min-height:44px}
</style></head><body>
<div class="top"><b>학생 AI 체험 (작은 모델)</b><select id="who">__OPTS__</select></div>
<div id="log"><div class="n">첫 마디는 GPU 를 띄우느라 2~3분 걸려요. 그 뒤로는 몇 초.</div></div>
<form id="f"><input id="t" placeholder="메시지 입력" autocomplete="off"><button>보내기</button></form>
<script>
const K="__KEY__";let hist=[];const log=document.getElementById('log'),who=document.getElementById('who');
function add(c,t){const d=document.createElement('div');d.className='m '+c;d.textContent=t;log.appendChild(d);scrollTo(0,document.body.scrollHeight);return d}
who.onchange=()=>{hist=[];log.innerHTML='<div class="n">'+who.selectedOptions[0].text+'와(과) 새 대화</div>'};
document.getElementById('f').onsubmit=async e=>{e.preventDefault();const i=document.getElementById('t'),m=i.value.trim();if(!m)return;i.value='';
add('u',m);const w=add('c','…');try{const r=await fetch('chat',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({k:K,slug:who.value,history:hist,message:m})});
const j=await r.json();w.textContent=j.reply||('오류: '+(j.error||r.status));hist.push({role:'user',text:m},{role:'c',text:j.reply||''});}catch(x){w.textContent='연결 실패: '+x}};
</script></body></html>"""
