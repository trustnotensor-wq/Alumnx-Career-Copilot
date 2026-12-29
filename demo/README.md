# Alumnx Career Copilot walkthrough

[Download the 2½-minute video](https://raw.githubusercontent.com/trustnotensor-wq/Alumnx-Career-Copilot/main/demo/Alumnx-Career-Copilot.mp4) · [Read the timed script](voiceover.md) · [English captions](english.srt) · [Narration](narration.m4a)

Nine listings came back. Why recommend none? Follow one [fictional candidate](../tests/fixtures/resume/candidate.pdf) through the [hosted chat](https://alumnx-career-copilot.vercel.app/) and see what changes when Hyderabad becomes an option.

This edited walkthrough combines Comet captures from 30 December 2026 IST with [GSAP](https://github.com/greensock/gsap) diagrams. The scenes group related turns together. Listings and costs reflect this session. The reviewer capture retains the authenticated aggregate overview and omits individual conversation records.

| Time | What to look for |
| --- | --- |
| 00:11 | Two jobs overlap for six months. Counting distinct months gives 36 months of experience. |
| 00:25 | Keyword and redacted résumé searches run in parallel. Seven listings conflict with the candidate’s requirements or experience. Two need confirmation. |
| 00:49 | Adding Hyderabad in a preview admits Heizen and DataBeat. Only the explicit confirmation changes the saved filters. DataBeat lists LangGraph, which the résumé leaves unverified. |
| 01:16 | Five skills tie. The candidate picks LangGraph for DataBeat. The curriculum places it in Week 2 and MCP in Week 6. The assistant cannot verify a pytest lesson. |
| 01:40 | Undo restores Bengaluru. Eight explicit follow-ups reuse the snapshot. Automatic ratings can still incur costs. |
| 01:49 | The reviewer dashboard separates one human vote from 16 AI assessments. Combined usage totals 2,190 input and 167 output tokens. The Gemini estimate of $0.0010745 includes ratings and excludes hosting. |
| 02:05 | Gemini can help interpret a request. Server rules decide eligibility and rank the jobs. The closing comparison uses [16 simulated searches](../docs/jobs-evaluation.md). Of 32 relevant results across the cases, 31 appeared. One ranked fourth. |

## Reproduce the film

The app runs independently of this directory. The renderer uses Bun, RTK, FFmpeg with libx264, and FFprobe. Run from the repository root. The included audio, timings and captures allow an offline render once the dependencies are installed.

```sh
rtk bun install --cwd demo --frozen-lockfile
rtk bun demo/render.ts
rtk bun demo/check.ts
```

The output is a 1920 × 1080 H.264 MP4 at 30 fps with AAC narration, eight chapter markers and captions burned into the picture. The SRT is available separately for editing. The check decodes the film, compares the audio with the standalone narration, verifies the captions and chapter timing, and reads the final QR code at 640 × 360.

## Record new lines

[story.ts](story.ts) contains the script. Ollama’s local `phonon:latest` model speaks the lines with the Imogen voice. With the local speech endpoint available, these commands regenerate the audio and text assets before a new render.

```sh
rtk bun demo/voice.ts
rtk bun demo/mix.ts
rtk bun demo/captions.ts
```

Takes are cached under `demo/.local/`. A new reading can change pacing. Listen to the revised takes and align the phrase offsets in [captions.ts](captions.ts) and the animation cues in [motion.ts](motion.ts) before exporting again.
