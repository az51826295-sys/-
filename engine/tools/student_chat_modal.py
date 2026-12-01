"""
학생 v-chat (12-01) — 두근도트 캐릭터 대화를 작은 공개 모델이 배우는지. 판정은 engine/docs/student-chat-design.md 에 잠겨 있다.

    python -m modal run engine/tools/student_chat_modal.py

재료: engine/data/distill/chat-train1.jsonl(선생 = 운영 모델의 실제 답, 손님 기록 0), 시험: chat-test1.jsonl(학습에 안 섞임).
학생: Qwen/Qwen3-1.7B (Apache-2.0) + LoRA. 이름에 "DeepSeek" 안 씀(약관 5.2).
여기서는 **답을 뽑기만** 한다. 채점(기계 자 + 심판)은 engine/tools/student_chat_judge.mts 가 한다.
"""
import json, time
import modal

BASE = "Qwen/Qwen3-1.7B"
GPU = "T4"
TAG = "chat-v1"
app = modal.App("rookery-student-chat")
vol = modal.Volume.from_name("rookery-student", create_if_missing=True)
image = (modal.Image.debian_slim(python_version="3.12")
         .pip_install("vllm", "peft", "accelerate")
         .env({"HF_HOME": "/vol/hf", "PYTORCH_CUDA_ALLOC_CONF": "expandable_segments:True"}))


def prompt(system: str, user: str) -> str:
    # Qwen3 생각 끔 = 빈 think 칸. 운영도 생각을 끈다(첫 글자 속도).
    return f"<|im_start|>system\n{system}<|im_end|>\n<|im_start|>user\n{user}<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n"


@app.function(gpu=GPU, image=image, volumes={"/vol": vol}, timeout=5 * 3600)
def train(rows: list, out_dir: str = f"/vol/rookery-student-{TAG}", epochs: int = 1, lr: float = 2e-4, max_len: int = 4096):
    import math, random, torch
    from transformers import AutoTokenizer, AutoModelForCausalLM, get_cosine_schedule_with_warmup
    from peft import LoraConfig, get_peft_model
    t0 = time.time()
    tok = AutoTokenizer.from_pretrained(BASE)
    model = AutoModelForCausalLM.from_pretrained(BASE, torch_dtype=torch.float32, device_map="cuda")
    model.gradient_checkpointing_enable()
    model.enable_input_require_grads()
    model = get_peft_model(model, LoraConfig(r=16, lora_alpha=32, lora_dropout=0.05, task_type="CAUSAL_LM",
                                             target_modules=["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"]))
    ex, skipped = [], 0
    for r in rows:
        m = r["messages"]
        p = tok(prompt(m[0]["content"], m[1]["content"]), add_special_tokens=False).input_ids
        a = tok(m[2]["content"] + "<|im_end|>\n", add_special_tokens=False).input_ids
        if len(p) + len(a) > max_len:
            skipped += 1
            continue
        ex.append((p + a, [-100] * len(p) + a))
    random.seed(0)
    ACC = 16
    steps = math.ceil(len(ex) / ACC) * epochs
    opt = torch.optim.AdamW([p for p in model.parameters() if p.requires_grad], lr=lr, weight_decay=0.0)
    sch = get_cosine_schedule_with_warmup(opt, max(1, steps // 20), steps)
    scaler = torch.amp.GradScaler("cuda")
    losses, step = [], 0
    model.train()
    for ep in range(epochs):
        order = list(range(len(ex)))
        random.shuffle(order)
        for bi, i in enumerate(order):
            ids = torch.tensor([ex[i][0]], device="cuda")
            lab = torch.tensor([ex[i][1]], device="cuda")
            with torch.autocast("cuda", dtype=torch.float16):
                loss = model(input_ids=ids, labels=lab).loss
            scaler.scale(loss / ACC).backward()
            losses.append(loss.item())
            if (bi + 1) % ACC == 0 or bi == len(order) - 1:
                scaler.unscale_(opt)
                torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
                scaler.step(opt); scaler.update(); sch.step(); opt.zero_grad(); step += 1
                if step % 10 == 0:
                    print(f"걸음 {step}/{steps} · 손실 {sum(losses[-ACC*10:]) / len(losses[-ACC*10:]):.3f} · {(time.time()-t0)/60:.1f}분", flush=True)
    model.save_pretrained(out_dir)
    tok.save_pretrained(out_dir)
    vol.commit()
    k = max(1, len(losses) // 10)
    return {"used": len(ex), "skipped_long": skipped, "steps": step, "loss_first": sum(losses[:k]) / k,
            "loss_last": sum(losses[-k:]) / k, "minutes": (time.time() - t0) / 60}


@app.function(gpu=GPU, image=image, volumes={"/vol": vol}, timeout=2 * 3600, single_use_containers=True)
def generate(tests: list, adapter: str | None = None):
    from vllm import LLM, SamplingParams
    from vllm.lora.request import LoRARequest
    t0 = time.time()
    try:
        vol.reload()
    except RuntimeError as e:
        print("vol.reload 건너뜀:", str(e)[:120], flush=True)
    llm = LLM(model=BASE, dtype="half", enable_lora=adapter is not None, max_lora_rank=16, max_model_len=6144,
              gpu_memory_utilization=0.9, seed=0)
    sp = SamplingParams(temperature=0.7, top_p=0.9, max_tokens=500, seed=0)
    lr = LoRARequest("student", 1, adapter) if adapter else None
    outs = llm.generate([prompt(t["messages"][0]["content"], t["messages"][1]["content"]) for t in tests], sp, lora_request=lr)
    return {"adapter": adapter, "minutes": (time.time() - t0) / 60,
            "outs": [{"i": i, "text": o.outputs[0].text, "cut": o.outputs[0].finish_reason == "length"} for i, o in enumerate(outs)]}


@app.local_entrypoint()
def main(tag: str = "chat-v1", epochs: int = 1, base: bool = True, train_file: str = "engine/data/distill/chat-train1.jsonl"):
    # 12-01 2판: 한 번에 하나만 바꾼다(반복 1→2). 바탕 답은 1판 것을 다시 쓴다(base=False).
    rd = lambda p: [json.loads(l) for l in open(p, encoding="utf-8") if l.strip()]
    train_rows = rd(train_file)
    tests = rd("engine/data/distill/chat-test1.jsonl")
    print(f"{tag} · 학습 {len(train_rows)}줄 × {epochs}번 · 시험 {len(tests)}줄", flush=True)
    out_dir = f"/vol/rookery-student-{tag}"
    t_job = train.spawn(train_rows, out_dir, epochs)
    if base:
        b = generate.spawn(tests, None).get()
        json.dump(b, open("engine/data/student/chat-v1-base.json", "w", encoding="utf-8"), ensure_ascii=False)
        print(f"바탕 답 뽑음 · {b['minutes']:.1f}분", flush=True)
    tr = t_job.get()
    print("학습:", json.dumps(tr, ensure_ascii=False), flush=True)
    after = generate.remote(tests, out_dir)
    after["train"] = tr
    json.dump(after, open(f"engine/data/student/{tag}-after.json", "w", encoding="utf-8"), ensure_ascii=False)
    print(f"학생 답 뽑음 · {after['minutes']:.1f}분", flush=True)


@app.function(gpu=GPU, image=image, volumes={"/vol": vol}, timeout=2 * 3600, single_use_containers=True)
def generate_many(tests: list, adapters: list):
    """12-01 추가 판정 v2: 한 그릇에서 바탕·여러 어댑터 답을 차례로(모델 한 번만 띄운다 — 값·시간 아낌)."""
    from vllm import LLM, SamplingParams
    from vllm.lora.request import LoRARequest
    t0 = time.time()
    try:
        vol.reload()
    except RuntimeError as e:
        print("vol.reload 건너뜀:", str(e)[:120], flush=True)
    llm = LLM(model=BASE, dtype="half", enable_lora=True, max_lora_rank=16, max_model_len=6144, gpu_memory_utilization=0.9, seed=0)
    sp = SamplingParams(temperature=0.7, top_p=0.9, max_tokens=500, seed=0)
    prompts = [prompt(t["messages"][0]["content"], t["messages"][1]["content"]) for t in tests]
    res = {}
    for k, ad in enumerate(adapters):
        lr = LoRARequest(f"s{k}", k + 1, ad) if ad else None
        outs = llm.generate(prompts, sp, lora_request=lr)
        res[ad or "base"] = [{"i": i, "text": o.outputs[0].text, "cut": o.outputs[0].finish_reason == "length"} for i, o in enumerate(outs)]
        print(f"{ad or 'base'} 답 {len(outs)}줄 · {(time.time()-t0)/60:.1f}분", flush=True)
    return res


@app.local_entrypoint()
def eval2(tags: str = "base,chat-v1,chat-v2"):
    # 12-01 3판: 뽑을 판을 인자로(예: --tags chat-v3). base 는 어댑터 없음.
    rd = lambda p: [json.loads(l) for l in open(p, encoding="utf-8") if l.strip()]
    tests = rd("engine/data/distill/chat-test-all.jsonl")
    names = [t.strip() for t in tags.split(",") if t.strip()]
    print(f"추가 판정 v2 · 시험 {len(tests)}줄 · {names}", flush=True)
    paths = [None if n == "base" else f"/vol/rookery-student-{n}" for n in names]
    res = generate_many.remote(tests, paths)
    for n, pth in zip(names, paths):
        json.dump({"outs": res[pth or "base"]}, open(f"engine/data/student/eval2-{n}.json", "w", encoding="utf-8"), ensure_ascii=False)
    print("저장:", ", ".join(f"eval2-{n}" for n in names), flush=True)
