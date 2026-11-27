"""
학생 첫 판 (11-28) — 선생 풀이 967줄로 작은 열린 모델을 LoRA 학습하고, **학습 전/후를 같은 시험지로** 잰다.

    python -m modal run engine/tools/student_modal.py

어디서: Modal(빌린 GPU, L4). 학습 1개 + 학습 전 시험 1개를 동시에, 끝나면 학습 후 시험.
학생: Qwen/Qwen3-1.7B (Apache-2.0). 우리 이름: rookery-student-v0 — "DeepSeek" 은 이름에 안 넣는다(약관 5.2).
재료: engine/data/distill/gsm8k-r.jsonl (선생이 맞힌 것만). 시험: engine/data/open/gsm8k/test.jsonl 1,319문항 전부 — 학습에 한 줄도 안 섞였다.

**잠근 판정(숫자 보기 전, 11-28 01:55)**
  - 같은 프롬프트·같은 표본 설정(temperature 0.6, top_p 0.95, top_k 20, seed 0, 최대 4,096토큰)으로 전/후 한 번씩.
  - 채점: 생각(</think>) 뒤 글에서 마지막 `Answer:` 줄의 숫자, 없으면 마지막 숫자. 정답과 같으면 맞음. 잘리면 틀림.
  - **성공 = 학습 후 정확도 − 학습 전 ≥ +3.0%p** (1,319문항 표준오차 ≈ 1.2%p 의 2.5배). −3.0%p 이하면 **나빠짐**, 사이면 **차이 없음**.
  - 평균 출력 토큰은 같이 적되 판정엔 안 쓴다.
"""
import json, os, re, time
import modal

BASE = "Qwen/Qwen3-1.7B"
SUFFIX = "\n\nEnd with a final line exactly: `Answer: <number>`."
app = modal.App("rookery-student")
vol = modal.Volume.from_name("rookery-student", create_if_missing=True)
image = (modal.Image.debian_slim(python_version="3.12")
         .pip_install("vllm", "peft", "accelerate")
         .env({"HF_HOME": "/vol/hf"}))


def prompt(q: str) -> str:
    return f"<|im_start|>user\n{q}{SUFFIX}<|im_end|>\n<|im_start|>assistant\n"


def num(s: str):
    s = s.replace(",", "").replace("$", "").replace("\\", "").strip()
    m = re.findall(r"-?\d+(?:\.\d+)?(?:/\d+(?:\.\d+)?)?", s)
    if not m:
        return None
    t = m[-1]
    try:
        if "/" in t:
            a, b = t.split("/")
            return float(a) / float(b)
        return float(t)
    except Exception:
        return None


def grade(out: str, gold: str):
    tail = out.split("</think>")[-1] if "</think>" in out else ""
    lines = [l for l in tail.strip().splitlines() if re.search(r"answer\s*[:：]", l, re.I)]
    got = num(re.split(r"answer\s*[:：]", lines[-1], flags=re.I)[-1]) if lines else num(tail)
    g = float(gold.replace(",", ""))
    return got is not None and abs(got - g) < 1e-6, got


@app.function(gpu="L4", image=image, volumes={"/vol": vol}, timeout=3 * 3600)
def train(rows: list, out_dir: str = "/vol/rookery-student-v0", epochs: int = 2, lr: float = 2e-4, max_len: int = 2048):
    import math, random, torch
    from transformers import AutoTokenizer, AutoModelForCausalLM, get_cosine_schedule_with_warmup
    from peft import LoraConfig, get_peft_model
    t0 = time.time()
    tok = AutoTokenizer.from_pretrained(BASE)
    model = AutoModelForCausalLM.from_pretrained(BASE, torch_dtype=torch.bfloat16, device_map="cuda")
    model.gradient_checkpointing_enable()
    model.enable_input_require_grads()
    model = get_peft_model(model, LoraConfig(r=16, lora_alpha=32, lora_dropout=0.05, task_type="CAUSAL_LM",
                                             target_modules=["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"]))
    ex, skipped = [], 0
    for r in rows:
        p = tok(prompt(r["messages"][0]["content"]), add_special_tokens=False).input_ids
        a = tok(r["messages"][1]["content"] + "<|im_end|>\n", add_special_tokens=False).input_ids
        if len(p) + len(a) > max_len:
            skipped += 1
            continue
        ex.append((p + a, [-100] * len(p) + a))
    random.seed(0)
    MB, ACC = 4, 4  # 한 걸음 = 16문항
    steps = math.ceil(len(ex) / (MB * ACC)) * epochs
    opt = torch.optim.AdamW([p for p in model.parameters() if p.requires_grad], lr=lr, weight_decay=0.0)
    sch = get_cosine_schedule_with_warmup(opt, max(1, steps // 20), steps)
    pad = tok.pad_token_id or tok.eos_token_id
    losses, step = [], 0
    model.train()
    for ep in range(epochs):
        order = list(range(len(ex)))
        random.shuffle(order)
        batches = [order[i:i + MB] for i in range(0, len(order), MB)]
        for bi, b in enumerate(batches):
            L = max(len(ex[i][0]) for i in b)
            ids = torch.tensor([ex[i][0] + [pad] * (L - len(ex[i][0])) for i in b], device="cuda")
            lab = torch.tensor([ex[i][1] + [-100] * (L - len(ex[i][1])) for i in b], device="cuda")
            att = torch.tensor([[1] * len(ex[i][0]) + [0] * (L - len(ex[i][0])) for i in b], device="cuda")
            loss = model(input_ids=ids, attention_mask=att, labels=lab).loss
            (loss / ACC).backward()
            losses.append(loss.item())
            if (bi + 1) % ACC == 0 or bi == len(batches) - 1:
                torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
                opt.step(); sch.step(); opt.zero_grad(); step += 1
                if step % 10 == 0:
                    print(f"걸음 {step}/{steps} · 손실 {sum(losses[-ACC*10:]) / len(losses[-ACC*10:]):.3f}", flush=True)
    model.save_pretrained(out_dir)
    tok.save_pretrained(out_dir)
    vol.commit()
    k = max(1, len(losses) // 10)
    return {"used": len(ex), "skipped_long": skipped, "steps": step, "loss_first": sum(losses[:k]) / k,
            "loss_last": sum(losses[-k:]) / k, "minutes": (time.time() - t0) / 60}


@app.function(gpu="L4", image=image, volumes={"/vol": vol}, timeout=3 * 3600)
def evaluate(tests: list, adapter: str | None = None):
    from vllm import LLM, SamplingParams
    from vllm.lora.request import LoRARequest
    t0 = time.time()
    vol.reload()
    llm = LLM(model=BASE, enable_lora=adapter is not None, max_lora_rank=16, max_model_len=6144,
              gpu_memory_utilization=0.9, seed=0)
    sp = SamplingParams(temperature=0.6, top_p=0.95, top_k=20, max_tokens=4096, seed=0)
    lr = LoRARequest("student", 1, adapter) if adapter else None
    outs = llm.generate([prompt(t["question"]) for t in tests], sp, lora_request=lr)
    rows, ok, toks, cut = [], 0, 0, 0
    for t, o in zip(tests, outs):
        c = o.outputs[0]
        hit, got = grade(c.text, t["gold"])
        trunc = c.finish_reason == "length"
        hit = hit and not trunc
        ok += hit; toks += len(c.token_ids); cut += trunc
        rows.append({"i": t["i"], "hit": hit, "got": got, "gold": t["gold"], "tokens": len(c.token_ids), "cut": trunc, "text": c.text[-1500:]})
    n = len(tests)
    return {"adapter": adapter, "n": n, "acc": ok / n, "mean_tokens": toks / n, "truncated": cut,
            "minutes": (time.time() - t0) / 60, "rows": rows}


@app.local_entrypoint()
def main():
    here = os.path.dirname(os.path.abspath(__file__))
    root = os.path.normpath(os.path.join(here, "..", ".."))
    rows = [json.loads(l) for l in open(os.path.join(root, "engine/data/distill/gsm8k-r.jsonl"), encoding="utf8") if l.strip()]
    tests = []
    for i, l in enumerate(open(os.path.join(root, "engine/data/open/gsm8k/test.jsonl"), encoding="utf8")):
        if l.strip():
            r = json.loads(l)
            tests.append({"i": i, "question": r["question"], "gold": r["answer"].split("####")[-1].strip()})
    print(f"재료 {len(rows)}줄 · 시험 {len(tests)}문항 · {time.strftime('%H:%M')}")
    before_call = evaluate.spawn(tests, None)
    tr = train.remote(rows)
    print("학습:", json.dumps(tr, ensure_ascii=False))
    after = evaluate.remote(tests, "/vol/rookery-student-v0")
    before = before_call.get()
    d = (after["acc"] - before["acc"]) * 100
    verdict = "성공" if d >= 3.0 else ("나빠짐" if d <= -3.0 else "차이 없음")
    out = {"at": time.strftime("%Y-%m-%d %H:%M"), "base": BASE, "train": tr,
           "before": {k: v for k, v in before.items() if k != "rows"}, "after": {k: v for k, v in after.items() if k != "rows"},
           "delta_pp": d, "verdict": verdict}
    os.makedirs(os.path.join(root, "engine/data/student"), exist_ok=True)
    json.dump(out, open(os.path.join(root, "engine/data/student/v0-result.json"), "w", encoding="utf8"), ensure_ascii=False, indent=1)
    for name, r in (("before", before), ("after", after)):
        with open(os.path.join(root, f"engine/data/student/v0-{name}.jsonl"), "w", encoding="utf8") as f:
            for x in r["rows"]:
                f.write(json.dumps(x, ensure_ascii=False) + "\n")
    print(f"\n학습 전 {before['acc']*100:.1f}% (평균 {before['mean_tokens']:.0f}토큰, 잘림 {before['truncated']})"
          f" → 학습 후 {after['acc']*100:.1f}% (평균 {after['mean_tokens']:.0f}토큰, 잘림 {after['truncated']})"
          f" · 차이 {d:+.1f}%p → {verdict}")
