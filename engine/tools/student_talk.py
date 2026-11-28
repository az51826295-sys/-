"""
학생에게 말 걸기 (11-29) — 남의 AI 서비스를 안 부르고, 우리가 띄운 열린 모델(Qwen3-1.7B)과 우리 어댑터(v1)로만 대화.
같은 그릇에서 학습 전(바탕)·학습 후(v1) 둘 다 같은 질문 3개를 이어서 묻는다. 수학만 배웠으니 대화는 시험이다.

    python -m modal run engine/tools/student_talk.py
"""
import json, time
import modal

BASE = "Qwen/Qwen3-1.7B"
ADAPTER = "/vol/rookery-student-v1"
app = modal.App("rookery-student-talk")
vol = modal.Volume.from_name("rookery-student")
image = (modal.Image.debian_slim(python_version="3.12")
         .pip_install("vllm", "peft", "accelerate")
         .env({"HF_HOME": "/vol/hf"}))

QS = [
    "지금까지 만든 로키(일을 어느 AI에게 맡길지 정하고, 결과를 장부에 적어 다음 판단을 고치는 판단 엔진)가 "
    "인터넷 세상에 뿌려져서 아주 많은 판단과 결정을 하게 되면, 지능을 가질 수 있을까? 네 생각을 짧게 말해 줘.",
    "그럼 로키가 진짜 지능을 가지려면 뭐가 더 필요해?",
    "그걸 돈 적게 들이고 싸게 하려면 어떻게 해야 해?",
]


def chat_prompt(turns):
    s = ""
    for role, text in turns:
        s += f"<|im_start|>{role}\n{text}<|im_end|>\n"
    return s + "<|im_start|>assistant\n"


@app.function(gpu="T4", image=image, volumes={"/vol": vol}, timeout=1800, single_use_containers=True)
def talk():
    from vllm import LLM, SamplingParams
    from vllm.lora.request import LoRARequest
    t0 = time.time()
    llm = LLM(model=BASE, dtype="half", enable_lora=True, max_lora_rank=16, max_model_len=6144, gpu_memory_utilization=0.9, seed=0)
    sp = SamplingParams(temperature=0.6, top_p=0.95, top_k=20, max_tokens=2500, seed=0)
    out = {}
    for name, lr in [("base", None), ("v1", LoRARequest("student", 1, ADAPTER))]:
        turns, log = [], []
        for q in QS:
            turns.append(("user", q))
            c = llm.generate([chat_prompt(turns)], sp, lora_request=lr)[0].outputs[0]
            text = c.text
            think, ans = (text.split("</think>", 1) if "</think>" in text else ("", text))
            ans = ans.strip()
            log.append({"q": q, "answer": ans, "tokens": len(c.token_ids), "think_chars": len(think), "cut": c.finish_reason == "length"})
            turns.append(("assistant", ans))
        out[name] = log
    out["minutes"] = (time.time() - t0) / 60
    return out


@app.local_entrypoint()
def main():
    r = talk.remote()
    with open("engine/data/student/talk-2026-11-29.json", "w", encoding="utf-8") as f:
        json.dump(r, f, ensure_ascii=False, indent=1)
    print(f"minutes {r['minutes']:.1f}")
    for name in ("base", "v1"):
        print(f"\n===== {name} =====")
        for t in r[name]:
            print(f"\nQ: {t['q'][:40]}…  ({t['tokens']}토큰{' · 잘림' if t['cut'] else ''})")
            print(t["answer"][:1200])
